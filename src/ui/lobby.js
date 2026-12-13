  // FILE ui/lobby.js : playing a friend over the game server (server/PROTOCOL.md): the lobby card (name, invite link,
  // sides, map, speed, ready, countdown), and a network game's views, orders, pause and end. ui/net.js is the wire.
  /* ---------- playing a friend ---------- */

  // What sendOrder returns in a network game: the order has gone to the server and its answer comes later. Callers that
  // count refusals take it as done; the page says so if the server refuses (refusedOrder).
  const NETWORK_ORDER = Object.freeze({ network: true });
  const PLAYER_NAME_KEY = 'empireOfTheInfantry.playerName';     // localStorage: the name typed last time
  const ROOM_KEY = 'empireOfTheInfantry.room';                  // sessionStorage: { code, token } to take a seat back (milestone 4)
  let lobbyRoom = null;          // the newest lobby message from the server
  let myPlayerId = null;         // this page's player number in the room
  let joiningCode = null;        // the room code from an invite link, until joined
  let countdownTicker = null;
  let networkEnded = false;      // the server has sent the end of the battle
  let pausedBy = '';             // who paused a network battle
  let leavingOnPurpose = false;  // this page closed the connection itself: no "connection lost"
  const ordersWaiting = new Map();   // unit id -> orders sent for it and not yet answered
  const answeredSince = new Set();   // unit ids whose orders were answered after the newest view (it may not show them yet)
  const attackWanted = new Map();    // army id -> { before: its order when an attack was sent, at }: marks the new order as an attack

  /* the orders of a network game */
  function sendNetworkOrder(order, unit, answer) {
    const unitId = order.unit;
    if (unitId != null) ordersWaiting.set(unitId, (ordersWaiting.get(unitId) || 0) + 1);
    Net.sendOrder(order).then(ack => {
      if (!networkGame) return;                    // left the battle since
      if (unitId != null) {
        const left = (ordersWaiting.get(unitId) || 1) - 1;
        if (left > 0) ordersWaiting.set(unitId, left); else ordersWaiting.delete(unitId);
        answeredSince.add(unitId);
      }
      if (!ack.ok) refusedOrder(order, unit, ack.why);
      if (answer) answer(ack.ok ? networkResult(order, ack.answer || {}) : order.type === 'planOffensive' ? { ok: false, why: ack.why || 'Refused' } : false);
    });
  }
  // An order for this unit is on its way, or answered but not yet in a view: waypoint queues wait for it.
  const orderPending = id => ordersWaiting.has(id) || answeredSince.has(id);
  // The server's answer as the page's own result: the unit bought, the plan made, the trenches joined.
  function networkResult(order, answer) {
    if (order.type === 'planOffensive') return { ok: true, plan: answer.plan != null ? sim.plans.find(plan => plan.id === answer.plan) || null : null };
    if (order.type === 'shapeTo') return { joins: (answer.joins || []).map(name => ({ name })) };
    if (answer.unit != null) return [...sim.armies, ...sim.guns, ...sim.planes].find(other => other.id === answer.unit) || { id: answer.unit };
    return true;
  }
  // Why the server turned an order down, said the way single player says it.
  const REFUSED_TEXT = {
    orderMove: unit => (unit ? unit.name : 'That army') + ' cannot move now. An entrenched army must leave its trench first.',
    orderOccupy: unit => (unit ? unit.name : 'That army') + ' cannot move into that trench now. Leave the trenches first.',
    charge: () => 'That army cannot charge now. It needs an enemy close enough (troops or guns within ' + C.OPEN_CHARGE_RANGE + ' in the open, ' + C.CHARGE_RANGE + ' from a trench) and no charge already under way.',
    retreat: () => 'That army cannot retreat now: it is charging, or already running.',
    shapeTo: () => NO_SHAPE,
    gunStorm: unit => 'No storm' + (unit && Sim.cantStorm(sim, unit) ? ': ' + Sim.cantStorm(sim, unit) : '') + '.',
    planGo: () => 'Zero hour cannot be brought forward now.',
    gunMove: unit => (unit ? unit.name : 'That battery') + ' cannot move there.',
    planeTo: unit => (unit ? unit.name : 'That aircraft') + ' cannot fly there now.',
    engineerJob: unit => (unit ? unit.name : 'The engineers') + ' cannot do that job there.',
    queueJob: unit => (unit ? unit.name : 'The engineers') + ' cannot queue that job there.',
    fortify: () => 'That trench cannot be fortified now.',
  };
  function refusedOrder(order, unit, why) {
    if (order.type === 'planOffensive' || order.type === 'buy') { if (order.type === 'buy' && why) toast(sentence(why)); return; }   // their own callers say why
    if (why && why !== 'Refused') { toast(sentence(why)); return; }
    if (REFUSED_TEXT[order.type]) toast(REFUSED_TEXT[order.type](unit));
  }
  const sentence = text => { const words = String(text); return /[.!?]$/.test(words) ? words : words + '.'; };

  /* the lobby card */
  const savedName = () => { try { return localStorage.getItem(PLAYER_NAME_KEY) || ''; } catch (err) { return ''; } };
  const saveName = name => { try { localStorage.setItem(PLAYER_NAME_KEY, name); } catch (err) { /* private browsing: the name is just not kept */ } };
  const lobbyError = text => { $('lbError').textContent = text || ''; };
  const lobbyStatus = text => { $('lbStatus').textContent = text || ''; };
  const SIDE_NAME = ['West (blue)', 'East (red)'];

  // inviteCode: the room code from an invite link, or null to make a new room.
  function openLobby(inviteCode) {
    setPaused(true);
    toggleStats(false); toggleKeys(false); toggleStore(false);
    $('newgame').hidden = true; $('intro').hidden = true; $('end').hidden = true; $('saveMap').hidden = true;
    $('lobby').hidden = false;
    joiningCode = inviteCode || null;
    showRoom(false); lobbyError(''); lobbyStatus('');
    $('lbName').value = savedName();
    $('lbGo').textContent = joiningCode ? 'Join the battle' : 'Make a room';
    $('lbAbout').textContent = joiningCode
      ? 'A friend has invited you to a battle (room ' + joiningCode + '). Type your name and join.'
      : 'Make a room, then send the invite link to a friend. You fight on the map behind this card; you can change it in the room.';
    const canConnect = !!Net.serverAddress();
    $('lbGo').disabled = !canConnect;
    if (!canConnect) lobbyError('Network play is not available yet: there is no game server to connect to. To try it, run the server on your computer (see server/README.md) and open this page with ?server=localhost:8080 at the end of its address.');
    refreshBanner();
    if (canConnect && !matchMedia('(pointer: coarse)').matches) $('lbName').focus();
  }
  function showRoom(inRoom) {
    $('lbNameForm').hidden = inRoom; $('lbRoom').hidden = !inRoom;
    if (!inRoom) { $('lbCountdown').hidden = true; clearInterval(countdownTicker); }
  }
  async function lobbyGo() {
    const name = $('lbName').value.replace(/\s+/g, ' ').trim();
    if (!name) { lobbyError('Type your name first.'); $('lbName').focus(); return; }
    saveName(name); lobbyError(''); lobbyStatus('Connecting to the game server…');
    $('lbGo').disabled = true;
    try {
      leavingOnPurpose = true;
      await Net.connect(Net.serverAddress());
    } catch (problem) {
      $('lbGo').disabled = false; lobbyStatus('');
      lobbyError(problem && problem.code === 'version' ? problem.message : 'Could not reach the game server. Check that it is running, and the address after ?server=.');
      return;
    } finally { leavingOnPurpose = false; }
    lobbyStatus(joiningCode ? 'Joining…' : 'Making the room…');
    if (joiningCode) Net.joinRoom(joiningCode, name); else Net.createRoom(name, { seed: mapSeed, speed: 1 });
  }
  function leaveLobby() {
    leavingOnPurpose = true;
    Net.leave(); Net.close();
    leavingOnPurpose = false;
    lobbyRoom = null; myPlayerId = null; joiningCode = null;
    try { sessionStorage.removeItem(ROOM_KEY); } catch (err) { /* nothing kept */ }
    $('lobby').hidden = true; showRoom(false);
    dropRoomFromAddress();
    if (mySide !== addressSide) { mySeat = addressSide; mySide = addressSide; newGame(mapSeed); }
    openNewGame();
  }
  // Once in a room (or out of it), a reload should not join it again: ?room= leaves the address (?server= stays).
  function dropRoomFromAddress() {
    try { const address = new URL(location.href); if (address.searchParams.has('room')) { address.searchParams.delete('room'); history.replaceState(null, '', address.toString()); } } catch (err) { /* a page opened from a file may refuse */ }
  }

  function showLobby(room) {
    lobbyRoom = room;
    const me = room.players.find(player => player.id === myPlayerId) || null, host = room.host === myPlayerId, inLobby = room.state === 'lobby' || room.state === 'countdown';
    $('lbCode').textContent = room.code;
    $('lbSeats').innerHTML = room.seats.map(seat => {
      const who = seat.kind === 'computer' ? 'The computer' : seat.kind === 'empty' ? '<i>Waiting for a friend to open the link…</i>' : escapeText(seat.name) + (seat.player === myPlayerId ? ' (you)' : '');
      const state = seat.kind === 'person' ? (!seat.connected ? '<span class="off">not connected</span>' : seat.ready ? '<span class="ok">ready</span>' : '<span class="wait">not ready</span>') : seat.kind === 'computer' ? '<span class="ok">ready</span>' : '';
      return '<li class="side' + seat.side + '"><b>' + SIDE_NAME[seat.side] + '</b><span class="who">' + who + '</span>' + state + '</li>';
    }).join('');
    $('lbHost').hidden = !host;
    $('lbSettings').textContent = host ? '' : 'Map ' + room.seed + ' · speed ' + speedLabel(room.speed) + ' · the host picks the map, the speed and the sides';
    $('lbSeed').textContent = room.seed;
    document.querySelectorAll('[data-lbspeed]').forEach(el => el.setAttribute('aria-pressed', Number(el.dataset.lbspeed) === room.speed));
    const friendSeated = room.seats.some(seat => seat.kind === 'person' && seat.player !== myPlayerId);
    $('lbComputer').checked = room.seats.some(seat => seat.kind === 'computer');
    $('lbComputer').disabled = friendSeated;
    $('lbComputerLabel').title = friendSeated ? 'Your friend has joined: they are your opponent.' : '';
    const seated = !!(me && me.seat != null);
    $('lbReady').disabled = !seated || !inLobby;
    $('lbReady').textContent = me && me.ready ? 'Not ready' : 'Ready';
    $('lbReady').setAttribute('aria-pressed', !!(me && me.ready));
    const waiting = room.seats.filter(seat => seat.kind === 'empty').length ? 'Waiting for your friend to open the invite link.'
      : room.seats.some(seat => seat.kind === 'person' && !seat.ready) ? 'The battle starts when everyone is ready.' : '';
    if (room.state === 'lobby') lobbyStatus(seated ? waiting : 'You are watching from the side: the host can seat you.');
    // Both players look at the room's map behind the card, from the side each will fight for.
    const mySeatNow = room.seats.find(seat => seat.kind === 'person' && seat.player === myPlayerId), side = mySeatNow ? mySeatNow.side : addressSide;
    if (room.seed !== mapSeed || side !== mySide) { mySeat = side; mySide = side; newGame(room.seed); setPaused(true); }
  }
  const speedLabel = speed => (speed === 0.5 ? '½' : speed) + '×';

  function swapSides() {
    const seats = lobbyRoom && lobbyRoom.seats; if (!seats || seats.length !== 2) return;
    const [first, second] = seats;
    if (first.kind === 'person' && second.kind === 'person') { Net.setSeat(0, 'person', second.player); Net.setSeat(1, 'person', first.player); return; }
    const personSeat = seats.find(seat => seat.kind === 'person'); if (!personSeat) return;
    const otherSeat = seats.find(seat => seat !== personSeat), otherKind = otherSeat.kind;
    Net.setSeat(otherSeat.seat, 'person', personSeat.player);
    Net.setSeat(personSeat.seat, otherKind);
  }
  function setComputerOpponent(on) {
    const seats = lobbyRoom && lobbyRoom.seats; if (!seats) return;
    if (on) { const free = seats.find(seat => seat.kind === 'empty'); if (free) Net.setSeat(free.seat, 'computer'); }
    else for (const seat of seats) if (seat.kind === 'computer') Net.setSeat(seat.seat, 'empty');
  }
  function showCountdown(seconds) {
    clearInterval(countdownTicker);
    const el = $('lbCountdown');
    if (seconds == null) { el.hidden = true; lobbyStatus('The countdown was called off.'); return; }
    let left = seconds;
    el.hidden = false; el.textContent = left;
    lobbyStatus('The battle is about to begin…');
    countdownTicker = setInterval(() => { left--; if (left <= 0) { clearInterval(countdownTicker); el.textContent = 'Go'; } else el.textContent = left; }, 1000);
  }

  /* a network battle */
  function startNetworkBattle(seed, seat, side, message) {
    clearInterval(countdownTicker);
    if (seat == null || side == null) { lobbyError('The battle has begun without you in a seat (watching a battle comes later).'); return; }
    $('lobby').hidden = true; showRoom(false); $('newgame').hidden = true; $('intro').hidden = true; $('end').hidden = true;
    dropRoomFromAddress();
    networkEnded = false; pausedBy = ''; ordersWaiting.clear(); answeredSince.clear(); attackWanted.clear();
    newGame(seed, { seat, side });
    started = true; introSeen = true;
    const speedAt = SPEEDS.indexOf(message.speed); if (speedAt >= 0) speedIndex = speedAt;
    showPaused(false);
    const opponents = (message.seats || []).filter(other => other.side !== side).map(other => other.kind === 'computer' ? 'the computer' : other.name).filter(Boolean);
    toast('The battle has begun. You command the ' + (side === 0 ? 'west (blue)' : 'east (red)') + (opponents.length ? ' against ' + escapeText(opponents.join(' and ')) : '') + '.', side === 0 ? 'blue' : 'red');
    refreshBar(); refreshBanner(); canvas.focus();
  }
  function takeView(view) {
    if (!networkGame || networkEnded) return;
    Sim.applyView(sim, view);
    answeredSince.clear();
    const now = performance.now();
    for (const [id, wanted] of attackWanted) {
      const army = sim.armies.find(other => other.id === id);
      if (army && army.order && army.order !== wanted.before) { attackOrders.add(army.order); attackWanted.delete(id); }
      else if (!army || now - wanted.at > 3000) attackWanted.delete(id);
    }
    if (!paused) runQueues();
  }
  function endNetworkBattle(message) {
    if (!networkGame || networkEnded) return;
    const reveal = message.reveal && message.reveal[mySide];
    if (reveal) Sim.applyView(sim, reveal);
    if (sim.winner === null) sim.winner = message.winner;
    networkEnded = true; showPaused(true);
    endGame();
  }
  // The battle is gone for this page (the connection dropped, or the server closed the room).
  function lostBattle(why) {
    if (!networkGame || networkEnded) return;
    networkEnded = true; showPaused(true);
    $('endTitle').textContent = 'Connection lost';
    $('endBody').textContent = why + ' The battle may go on on the server, but this page can no longer follow it (taking your seat back comes in a later version).';
    $('endStats').innerHTML = ''; $('endSame').hidden = true;
    $('end').hidden = false; refreshBar(); refreshBanner();
  }
  // Out of the network game, back to a battle against the computer on this page.
  function leaveNetworkGame() {
    leavingOnPurpose = true;
    Net.leave(); Net.close();
    leavingOnPurpose = false;
    networkGame = false; networkEnded = false; pausedBy = '';
    mySeat = addressSide; mySide = addressSide;
    lobbyRoom = null; myPlayerId = null;
    ordersWaiting.clear(); answeredSince.clear(); attackWanted.clear();
    paused = true; $('endSame').hidden = false;
  }
  // Pause and resume: in a network game a request to the server, which tells everyone.
  function togglePause() {
    if (!networkGame) { setPaused(!paused); return; }
    if (networkEnded) return;
    Net.setPaused(!paused);
  }

  /* what the server says */
  Net.on.joined = joined => {
    myPlayerId = joined.player; joiningCode = null;
    try { sessionStorage.setItem(ROOM_KEY, JSON.stringify({ code: joined.code, token: joined.token, player: joined.player })); } catch (err) { /* not kept: rejoining is milestone 4 */ }
    $('lbLink').value = Net.inviteLink(joined.code);
    $('lbAbout').textContent = joined.host ? 'Send the invite link to your friend. When you are both ready, the battle starts.' : 'You are in. Press Ready when you are.';
    dropRoomFromAddress();
    lobbyError(''); showRoom(true);
  };
  Net.on.lobby = room => { if (!$('lobby').hidden) showLobby(room); else lobbyRoom = room; };
  Net.on.countdown = seconds => { if (!$('lobby').hidden) showCountdown(seconds); };
  Net.on.start = (seed, seat, side, message) => startNetworkBattle(seed, seat, side, message);
  Net.on.view = view => takeView(view);
  Net.on.paused = (isPaused, by) => {
    if (!networkGame) return;
    pausedBy = by || '';
    showPaused(isPaused);
    toast((isPaused ? 'Paused by ' : 'Resumed by ') + escapeText(pausedBy || 'a player') + '.', 'blue');
  };
  Net.on.seatLeft = message => { if (networkGame) toast(escapeText(message.name || 'A player') + ' has left the battle. Their units stand where they are.', 'red'); };
  Net.on.end = message => endNetworkBattle(message);
  Net.on.closed = why => {
    if (networkGame) { lostBattle(sentence(why || 'The server closed the room')); return; }
    if (!$('lobby').hidden) { showRoom(false); $('lbGo').disabled = false; myPlayerId = null; lobbyRoom = null; lobbyError(sentence(why || 'The room was closed')); }
  };
  Net.on.close = () => {
    if (leavingOnPurpose) return;
    if (networkGame) { lostBattle('The connection to the game server was lost.'); return; }
    if (!$('lobby').hidden) {
      showRoom(false); $('lbGo').disabled = !Net.serverAddress(); lobbyStatus('');
      if (myPlayerId != null) lobbyError('The connection to the game server was lost.');     // before joining, the refusal already said why
      myPlayerId = null; lobbyRoom = null;
    }
  };
  Net.on.error = message => {
    if (!$('lobby').hidden) {
      lobbyStatus('');
      if (['no-room', 'started', 'room-full', 'full', 'in-room'].includes(message.code)) { showRoom(false); $('lbGo').disabled = false; }
      lobbyError(message.message || 'The server refused that.');
    } else if (networkGame && message.code !== 'rate') toast(escapeText(message.message || 'The server refused that.'));
  };

  /* the lobby's buttons */
  $('ngFriend').addEventListener('click', () => openLobby(null));
  $('lbNameForm').addEventListener('submit', e => { e.preventDefault(); lobbyGo(); });
  $('lbLeave').addEventListener('click', leaveLobby);
  $('lbBack').addEventListener('click', leaveLobby);
  $('lbReady').addEventListener('click', () => { const me = lobbyRoom && lobbyRoom.players.find(player => player.id === myPlayerId); Net.setReady(!(me && me.ready)); });
  $('lbSwap').addEventListener('click', swapSides);
  $('lbComputer').addEventListener('change', e => setComputerOpponent(e.target.checked));
  $('lbNewMap').addEventListener('click', () => Net.setSettings({ seed: null }));
  $('lbSeedForm').addEventListener('submit', e => {
    e.preventDefault();
    const seed = readSeed($('lbSeedInput').value);
    if (seed === null) { lobbyError('A seed is a whole number from 1 to 999,999,999.'); return; }
    lobbyError(''); $('lbSeedInput').value = ''; Net.setSettings({ seed });
  });
  document.querySelectorAll('[data-lbspeed]').forEach(el => el.addEventListener('click', () => Net.setSettings({ speed: Number(el.dataset.lbspeed) })));
  $('lbCopy').addEventListener('click', () => {
    const link = $('lbLink').value;
    const copied = () => toast('Invite link copied. Send it to your friend.', 'blue');
    const fallback = () => { $('lbLink').select(); try { if (document.execCommand('copy')) { copied(); return; } } catch (err) { /* fall through */ } toast('Copy the link from the box.', 'blue'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(link).then(copied, fallback); else fallback();
  });
