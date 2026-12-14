  // FILE ui/net.js : the network client: talks to the game server (server/PROTOCOL.md). ui/lobby.js uses it to play
  // a friend; single player never touches it.
  /* ---------- network client ---------- */

  // One connection to the game server. Usage:
  //   Net.on.lobby = state => ...; Net.on.start = (seed, seat, side, message) => ...; Net.on.view = view => ...
  //   await Net.connect(Net.serverAddress()); Net.createRoom('Brian', { speed: 1 }) or Net.joinRoom('K7QF', 'Anna');
  //   Net.setReady(true); Net.sendOrder({ type: 'orderMove', unit: 12, x: 900, y: 640 }).then(ack => ack.ok || ...);
  // Every callback is optional. The server decides everything; this only sends requests and passes on answers.
  const Net = (() => {
    // Where the server is: ?server=wss://... in the address, else the deployed server on Fly.io (server/fly.toml).
    const DEFAULT_SERVER = 'wss://empire-of-the-infantry.fly.dev';
    // The deployed server sleeps when nobody plays and wakes on the first connection, which can take a few seconds:
    // connectWaking tries this many times, this long apart, and says "waking" after the first wait.
    const WAKE_TRIES = 6, WAKE_RETRY_MS = 2500, WAKE_NOTICE_MS = 1500;
    // A connection with no welcome this long after it was asked for is given up (and, by connectWaking, tried again).
    const CONNECT_TIMEOUT_MS = 12000;
    // match: every match message (paused, seatLeft, takenOver, seatBack, claimable, speedProposal, speedProposalEnded,
    // speedChanged), each carrying the whole match state in message.match.
    const on = { welcome: null, joined: null, lobby: null, countdown: null, start: null, view: null, ack: null, match: null, end: null, closed: null, error: null, close: null };
    const MATCH_MESSAGES = new Set(['paused', 'seatLeft', 'takenOver', 'seatBack', 'claimable', 'speedProposal', 'speedProposalEnded', 'speedChanged']);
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

    // Which of two versions (0.9.0-alpha) is newer: below 0 when a is older, above 0 when newer, 0 when the same.
    // Numbers first; with the same numbers a version with no -suffix is newer, else the suffixes compare as text.
    function compareVersions(a, b) {
      const parse = text => { const [numbers, suffix] = String(text || '').split('-'); return { numbers: numbers.split('.').map(part => parseInt(part, 10) || 0), suffix: suffix || '' }; };
      const first = parse(a), second = parse(b);
      for (let i = 0; i < 3; i++) if ((first.numbers[i] || 0) !== (second.numbers[i] || 0)) return (first.numbers[i] || 0) - (second.numbers[i] || 0);
      if (first.suffix === second.suffix) return 0;
      if (!first.suffix || !second.suffix) return first.suffix ? -1 : 1;
      return first.suffix < second.suffix ? -1 : 1;
    }
    // What to tell the player when the server runs another version. The page and the server are published
    // separately, a minute or so apart: an older server is still being updated; an older page needs a refresh.
    function versionAdvice(problem) {
      const server = problem && problem.serverVersion, page = window.GAME_VERSION;
      if (server && compareVersions(server, page) < 0) return 'The game server is updating to version ' + page + '. Try again in a minute.';
      if (server && compareVersions(server, page) > 0) return 'A newer version of the game (' + server + ') is out. Refresh the page to update.';
      return (problem && problem.message) || 'This page and the game server run different versions. Refresh the page.';
    }

    // connect, tried again a few times when the server does not answer (a sleeping server takes a few seconds to
    // wake). waking(try) is called when it is taking a while, and before each new try. A version refusal is not retried.
    async function connectWaking(serverUrl, waking) {
      for (let attempt = 1; ; attempt++) {
        const notice = setTimeout(() => { if (waking) waking(attempt); }, WAKE_NOTICE_MS);
        try { return await connect(serverUrl); }
        catch (problem) {
          if ((problem && problem.code === 'version') || attempt >= WAKE_TRIES) throw problem;
          if (waking) waking(attempt + 1);
          await new Promise(resolve => setTimeout(resolve, WAKE_RETRY_MS));
        } finally { clearTimeout(notice); }
      }
    }

    // Opens the connection and says hello with this page's version. Resolves on the server's welcome;
    // rejects on a version mismatch (the error callback gets { code: 'version', message, serverVersion }) or a failed connection.
    function connect(serverUrl) {
      close();
      return new Promise((resolve, reject) => {
        let settled = false, giveUp = null;
        const settle = (ok, value) => { if (!settled) { settled = true; clearTimeout(giveUp); (ok ? resolve : reject)(value); } };
        try { socket = new WebSocket(serverUrl); } catch (problem) { return settle(false, problem); }
        const thisSocket = socket;
        giveUp = setTimeout(() => { if (socket === thisSocket) { socket = null; try { thisSocket.close(); } catch (problem) { /* never opened */ } } settle(false, { code: 'closed', message: 'The game server did not answer' }); }, CONNECT_TIMEOUT_MS);
        socket.onopen = () => send({ type: 'hello', version: window.GAME_VERSION, name: null, analyticsId: typeof Analytics !== 'undefined' ? Analytics.playerId() : null });   // the anonymous ID the server ties its battle events to (ui/analytics.js)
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
      if (MATCH_MESSAGES.has(message.type)) return call('match', message);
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
        case 'end': return call('end', message);
        case 'watching': return call('watching', message.side);
        case 'closed': return call('closed', message.why);
        case 'error': return call('error', message);
      }
    }

    // Lobby requests. The answer comes back as a lobby message (or an error).
    const createRoom = (name, settings) => send({ type: 'create', name, settings: settings || {} });
    const joinRoom = (code, name) => send({ type: 'join', code, name });
    const setReady = ready => send({ type: 'ready', ready: ready !== false });
    // Host only: seed (a number, or null for a random one), speed and points ('shared' or 'separate').
    const setSettings = settings => send(Object.assign({ type: 'settings' }, settings));
    // Host only: who sits in a seat. kind: 'person' (with player: their id), 'computer' or 'empty'.
    const setSeat = (seat, kind, player) => send({ type: 'seat', seat, kind, player });
    // Host only: add an empty seat to a side (0 west, 1 east), or take a seat away (its side keeps one).
    const addSeat = side => send({ type: 'addSeat', side });
    const removeSeat = seat => send({ type: 'removeSeat', seat });
    // Anyone: take an empty seat; or give up your seat to watch a side (in a battle: switch the side you watch).
    const sit = seat => send({ type: 'sit', seat });
    const watch = side => send({ type: 'watch', side });
    const setPaused = paused => send({ type: 'pause', paused: !!paused });
    // Take a seat back after a lost connection or a reload: tokens from joined messages. takeOver: this same page had
    // the seat (a reload), so a connection the server still holds for it is let go; without it, such a seat is refused.
    const rejoin = (code, tokens, name, takeOver) => send({ type: 'rejoin', code, tokens, name, takeOver: !!takeOver });
    // Mid-match: ask everyone to change the speed; answer someone's request; claim the win when the other side has left.
    const proposeSpeed = speed => send({ type: 'speed', speed });
    const answerSpeed = accept => send({ type: 'speedAnswer', accept: !!accept });
    const claimWin = () => send({ type: 'claimWin' });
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

    return { on, connect, connectWaking, createRoom, joinRoom, rejoin, setReady, setSettings, setSeat, addSeat, removeSeat, sit, watch, setPaused, proposeSpeed, answerSpeed, claimWin, leave, sendOrder, close,
      serverAddress, inviteLink, roomFromAddress, compareVersions, versionAdvice,
      get connected() { return !!socket && socket.readyState === WebSocket.OPEN; }, get joined() { return joined; } };
  })();

