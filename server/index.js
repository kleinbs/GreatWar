// The game server's front: the HTTP server (GET /health, GET /stats), the WebSocket the game talks over, the
// checks every connection must pass (allowed web page, connections per address, message size and rate), and the
// hello with its version check. Room and battle logic lives in rooms.js and battle.js.
//   cd server && npm install && node index.js        (PORT=8080 by default; see README.md)
const http = require('http');
const { WebSocketServer } = require('ws');
const settings = require('./settings');
const { VERSION, loadRules } = require('./game-code');
const { parseMessage, cleanName, rateLimiter, encode } = require('./protocol');
const rooms = require('./rooms');
const analytics = require('./analytics');

const startedAt = Date.now();
const connectionsByAddress = new Map();

function originAllowed(origin) {
  if (!origin) return true;                                   // not a browser (a test, a tool): nothing to check
  if (settings.allowedOrigins.includes(origin) || settings.allowedOrigins.includes('*')) return true;
  if (!settings.allowLocalOrigins) return false;
  if (origin === 'null') return true;                         // a page opened from a file
  return /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(origin);
}
function addressOf(request) {
  if (settings.trustProxy) {
    const forwarded = request.headers['fly-client-ip'] || (request.headers['x-forwarded-for'] || '').split(',')[0].trim();
    if (forwarded) return forwarded;
  }
  return request.socket.remoteAddress || 'unknown';
}
function sendJson(response, status, body, origin) {
  const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
  if (origin && originAllowed(origin)) headers['Access-Control-Allow-Origin'] = origin;
  response.writeHead(status, headers);
  response.end(JSON.stringify(body));
}

function createServer() {
  const server = http.createServer((request, response) => {
    const origin = request.headers.origin, route = (request.url || '').split('?')[0];
    if (request.method === 'GET' && route === '/health') return sendJson(response, 200, { ok: true, version: VERSION, rooms: rooms.roomCount() }, origin);
    if (request.method === 'GET' && route === '/stats') {
      const usage = process.cpuUsage(), uptime = (Date.now() - startedAt) / 1000;
      return sendJson(response, 200, Object.assign({ version: VERSION, uptime, cpuSeconds: (usage.user + usage.system) / 1e6, memoryMB: process.memoryUsage().rss / 1048576 }, rooms.stats()), origin);
    }
    sendJson(response, 404, { ok: false, error: 'Not found. The game connects with a WebSocket.' }, origin);
  });

  const sockets = new WebSocketServer({ noServer: true, maxPayload: settings.maxMessageBytes, perMessageDeflate: { threshold: 1024 } });

  server.on('upgrade', (request, socket, head) => {
    const origin = request.headers.origin, address = addressOf(request);
    const refuse = (status, text) => { socket.write('HTTP/1.1 ' + status + ' ' + text + '\r\nConnection: close\r\n\r\n'); socket.destroy(); };
    if (!originAllowed(origin)) return refuse(403, 'Forbidden');
    if ((connectionsByAddress.get(address) || 0) >= settings.maxConnectionsPerAddress) return refuse(429, 'Too Many Connections');
    sockets.handleUpgrade(request, socket, head, webSocket => welcome(webSocket, address));
  });

  function welcome(webSocket, address) {
    connectionsByAddress.set(address, (connectionsByAddress.get(address) || 0) + 1);
    const connection = {
      address, room: null, player: null, saidHello: false, alive: true,
      orderLimiter: rateLimiter(settings.orderBurst, settings.ordersPerSecond),
      messageLimiter: rateLimiter(settings.messageBurst, settings.messagesPerSecond), floods: 0,
      send(text) {
        if (webSocket.readyState !== webSocket.OPEN) return 0;
        webSocket.send(text);
        return text.length;
      },
      close() { try { webSocket.close(4001, 'replaced'); } catch (ignored) { /* already closing */ } },
    };
    const fail = (code, text) => connection.send(encode({ type: 'error', code, message: text }));
    webSocket.on('pong', () => { connection.alive = true; });
    webSocket.on('message', (raw, isBinary) => {
      try {
        if (!connection.messageLimiter.take()) {
          if (++connection.floods > 200) webSocket.close(1008, 'Too many messages');
          return fail('rate', 'Too many messages: slow down.');
        }
        const { message, error } = parseMessage(isBinary ? Buffer.alloc(settings.maxMessageBytes + 1) : raw);
        if (error) return fail('bad-message', error);
        if (message.type === 'hello') {
          if (message.version !== VERSION) {
            // serverVersion lets the page say which is behind: an older server is being updated (Pages and the server
            // deploy separately, a minute or so apart); an older page needs a refresh.
            connection.send(encode({ type: 'error', code: 'version', serverVersion: VERSION,
              message: 'This page is version ' + String(message.version).slice(0, 32) + ' but the server runs ' + VERSION + '. Refresh the page to update.' }));
            return webSocket.close(4000, 'version');
          }
          connection.saidHello = true;
          connection.name = cleanName(message.name, null);
          connection.analyticsId = analytics.cleanId(message.analyticsId);     // anonymous, from the page (analytics.js)
          return connection.send(encode({ type: 'welcome', version: VERSION, speeds: settings.speeds }));
        }
        if (!connection.saidHello) return fail('hello-first', 'Say hello (with your version) first.');
        if ((message.type === 'create' || message.type === 'join' || message.type === 'rejoin') && message.name == null) message.name = connection.name;
        rooms.handle(connection, message);
      } catch (problem) {
        console.error('message handling failed:', problem && problem.stack || problem);
        try { fail('server', 'Something went wrong on the server with that message.'); } catch (ignored) { /* the socket may be gone */ }
      }
    });
    webSocket.on('close', () => {
      try { rooms.disconnect(connection, 'connection closed'); } catch (problem) { console.error('disconnect failed:', problem); }
      const count = (connectionsByAddress.get(address) || 1) - 1;
      if (count > 0) connectionsByAddress.set(address, count); else connectionsByAddress.delete(address);
    });
    webSocket.on('error', problem => console.error('socket error:', problem && problem.message));
    webSocket.connection = connection;
  }

  // Connections that stopped answering pings are closed, which frees their seat to be marked disconnected.
  const heartbeat = setInterval(() => {
    for (const webSocket of sockets.clients) {
      if (!webSocket.connection.alive) { webSocket.terminate(); continue; }
      webSocket.connection.alive = false;
      try { webSocket.ping(); } catch (ignored) { /* closing anyway */ }
    }
  }, settings.heartbeatSeconds * 1000);
  heartbeat.unref();
  server.on('close', () => clearInterval(heartbeat));
  return server;
}

if (require.main === module) {
  loadRules();   // fail at once, with a clear message, if the game has not been built
  const server = createServer();
  server.listen(settings.port, () => console.log('Empire of the Infantry server ' + VERSION + ' listening on port ' + server.address().port + (analytics.enabled() ? ', sending statistics to PostHog' : '')));
  // Fly.io sends SIGINT before it stops the machine (a deploy, or no connections left): pages are told first.
  const stop = () => {
    console.log('shutting down');
    rooms.closeAll('The game server restarted for an update, and the battle was lost with it. Sorry: battles are not kept through a restart yet.');
    server.close();
    // The last statistics (the matches just cut off) go out first, if PostHog answers in time.
    Promise.race([analytics.flush(), new Promise(done => setTimeout(done, 2500))]).then(() => setTimeout(() => process.exit(0), 300));
  };
  process.on('SIGTERM', stop); process.on('SIGINT', stop);
}

module.exports = { createServer, originAllowed };
