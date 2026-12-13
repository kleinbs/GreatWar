  // FILE ui/net.js : the network client: talks to the game server (server/PROTOCOL.md). ui/lobby.js uses it to play
  // a friend; single player never touches it.
  /* ---------- network client ---------- */

  // One connection to the game server. Usage:
  //   Net.on.lobby = state => ...; Net.on.start = (seed, seat, side, message) => ...; Net.on.view = view => ...
  //   await Net.connect(Net.serverAddress()); Net.createRoom('Brian', { speed: 1 }) or Net.joinRoom('K7QF', 'Anna');
  //   Net.setReady(true); Net.sendOrder({ type: 'orderMove', unit: 12, x: 900, y: 640 }).then(ack => ack.ok || ...);
  // Every callback is optional. The server decides everything; this only sends requests and passes on answers.
  const Net = (() => {
    // Where the server is: ?server=wss://... in the address, else the deployed server (not deployed yet).
    const DEFAULT_SERVER = '';
    const on = { welcome: null, joined: null, lobby: null, countdown: null, start: null, view: null, ack: null, paused: null, seatLeft: null, end: null, closed: null, error: null, close: null };
    let socket = null, nextOrderId = 1, joined = null;
    const waitingAcks = new Map();          // order id -> resolve function
    const call = (name, ...args) => { const handler = on[name]; if (typeof handler === 'function') { try { handler(...args); } catch (problem) { console.error('Net.on.' + name + ' failed', problem); } } };

    function serverAddress() {
      const given = new URLSearchParams(location.search).get('server');
      if (!given) return DEFAULT_SERVER;
      return /^wss?:\/\//.test(given) ? given : (given.startsWith('localhost') || given.startsWith('127.') ? 'ws://' : 'wss://') + given;
    }
    // The link a host sends to a friend: this page with ?room=CODE (and ?server= when one was given).
    function inviteLink(code) {
      const address = new URL(location.href), server = new URLSearchParams(location.search).get('server');
      // Written out by hand so the link stays readable: ?room=K7QF&server=localhost:8080, not localhost%3A8080.
      const readable = text => encodeURIComponent(text).replace(/%3A/gi, ':').replace(/%2F/gi, '/');
      address.search = '?room=' + readable(code) + (server ? '&server=' + readable(server) : '');
      address.hash = '';
      return address.toString();
    }
    const roomFromAddress = () => (new URLSearchParams(location.search).get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '') || null;

    function send(message) {
      if (!socket || socket.readyState !== WebSocket.OPEN) return false;
      socket.send(JSON.stringify(message));
      return true;
    }

    // Opens the connection and says hello with this page's version. Resolves on the server's welcome;
    // rejects on a version mismatch (the error callback gets { code: 'version', message }) or a failed connection.
    function connect(serverUrl) {
      close();
      return new Promise((resolve, reject) => {
        let settled = false;
        const settle = (ok, value) => { if (!settled) { settled = true; (ok ? resolve : reject)(value); } };
        try { socket = new WebSocket(serverUrl); } catch (problem) { return settle(false, problem); }
        const thisSocket = socket;
        socket.onopen = () => send({ type: 'hello', version: window.GAME_VERSION, name: null });
        socket.onmessage = event => {
          if (socket !== thisSocket) return;          // an old connection's last words
          let message;
          try { message = JSON.parse(event.data); } catch (problem) { return; }
          if (message.type === 'welcome') { settle(true, message); call('welcome', message); return; }
          if (message.type === 'error' && !settled) settle(false, message);
          receive(message);
        };
        socket.onclose = event => {
          // A socket this page closed itself (close(), or a new connect()) says nothing more.
          const current = socket === thisSocket;
          if (!current) return settle(false, { code: 'closed', message: 'Closed' });
          socket = null;
          for (const resolveAck of waitingAcks.values()) resolveAck({ ok: false, why: 'Lost the connection to the server' });
          waitingAcks.clear();
          settle(false, { code: 'closed', message: 'Could not reach the game server' });
          call('close', { code: event.code, reason: event.reason });
        };
      });
    }

    function receive(message) {
      switch (message.type) {
        case 'joined': joined = message; return call('joined', message);
        case 'lobby': return call('lobby', message);
        case 'countdown': return call('countdown', message.seconds);
        case 'start': return call('start', message.seed, message.seat, message.side, message);
        case 'view': return call('view', message.view, message.tick);
        case 'ack': {
          const resolveAck = waitingAcks.get(message.id);
          if (resolveAck) { waitingAcks.delete(message.id); resolveAck({ ok: message.ok, why: message.why || null, answer: message.answer || null }); }
          return call('ack', message);
        }
        case 'paused': return call('paused', message.paused, message.by, message);
        case 'seatLeft': return call('seatLeft', message);
        case 'end': return call('end', message);
        case 'closed': return call('closed', message.why);
        case 'error': return call('error', message);
      }
    }

    // Lobby requests. The answer comes back as a lobby message (or an error).
    const createRoom = (name, settings) => send({ type: 'create', name, settings: settings || {} });
    const joinRoom = (code, name) => send({ type: 'join', code, name });
    const setReady = ready => send({ type: 'ready', ready: ready !== false });
    // Host only: seed (a number, or null for a random one) and speed.
    const setSettings = settings => send(Object.assign({ type: 'settings' }, settings));
    // Host only: who sits in a seat. kind: 'person' (with player: their id), 'computer' or 'empty'.
    const setSeat = (seat, kind, player) => send({ type: 'seat', seat, kind, player });
    const setPaused = paused => send({ type: 'pause', paused: !!paused });
    const leave = () => send({ type: 'leave' });

    // An order, as plain data: { type, unit: id, ...fields } (the same shape Sim.command takes).
    // Returns a promise of the server's answer: { ok, why, answer } (answer: what the order made, see PROTOCOL.md).
    function sendOrder(order) {
      const id = nextOrderId++;
      return new Promise(resolve => {
        if (!send({ type: 'order', id, order })) return resolve({ ok: false, why: 'Not connected to the server' });
        waitingAcks.set(id, resolve);
      });
    }

    function close() {
      if (socket) { const old = socket; socket = null; try { old.close(); } catch (problem) { /* already closed */ } }
      for (const resolveAck of waitingAcks.values()) resolveAck({ ok: false, why: 'Not connected to the server' });
      waitingAcks.clear();
      joined = null;
    }

    return { on, connect, createRoom, joinRoom, setReady, setSettings, setSeat, setPaused, leave, sendOrder, close, serverAddress, inviteLink, roomFromAddress,
      get connected() { return !!socket && socket.readyState === WebSocket.OPEN; }, get joined() { return joined; } };
  })();

