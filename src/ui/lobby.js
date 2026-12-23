  // FILE ui/lobby.js : playing a friend over the game server (server/PROTOCOL.md): the lobby card (name, invite link,
  // sides, map, speed, ready, countdown), and a network game's views, orders, pause and end. ui/net.js is the wire.
  /* ---------- playing a friend ---------- */

  // What sendOrder returns in a network game: the order has gone to the server and its answer comes later. Callers that
  // count refusals take it as done; the page says so if the server refuses (refusedOrder).
  const NETWORK_ORDER = Object.freeze({ network: true });
  const PLAYER_NAME_KEY = 'empireOfTheInfantry.playerName';     // localStorage: the name typed last time
  const ROOM_KEY = 'empireOfTheInfantry.room';                  // sessionStorage: { code, token, player } of this tab's room, to take the seat back after a reload
  const SEATS_KEY = 'empireOfTheInfantry.seats';                // localStorage: { CODE: [{ token, at }] }: seats this browser held, to take back from the invite link
  const KEEP_SEATS_HOURS = 12, KEEP_SEAT_ROOMS = 6;                // how long, and for how many rooms, this browser keeps its seat tokens
  // Coming back after a lost connection: this many tries, this far apart (the server waits a minute before the computer takes the seat).
  const RECONNECT_TRIES = 20, RECONNECT_EVERY_MS = 3000;
  let lobbyRoom = null;          // the newest lobby message from the server
  let networkSetup = null;       // { seats, points } of the network battle under way: its map copy is made with them
  let myPlayerId = null;         // this page's player number in the room
  let joiningCode = null;        // the room code from an invite link, until joined
  let countdownTicker = null;
  let networkHeat = null;        // the heat map in the server's end message (ui/heat-map.js)
  let networkEnded = false;      // the server has sent the end of the battle
  let matchState = null;         // the server's match state (speed, pause, pauses left, missing players, speed request): see server/PROTOCOL.md
  let matchStateAt = 0;          // when it came (performance.now()): its countdowns count from then
  let matchRules = null;         // the match rules from the start message (pauses each, longest pause, ...)
  let reconnecting = null;       // { attempt } while the page tries to get its seat back after a lost connection
  let rejoining = null;          // { code, fromInvite } while the lobby card asks the server for a seat back
  let claimLater = false;        // the player chose to keep playing against the computer: the claim button stays small
  let matchTicker = null;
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
    fortify: () => 'Those machine gun crews cannot be taken on now.',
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
  const SIDE_NAME = ['West', 'East'];
  // The room's nations, [west, east]: the host's pick, or the usual pair from a server that does not know nations yet.
  const roomNations = message => Sim.nationsFrom(message && message.nations, message && message.front) || Sim.frontNations(Sim.frontFrom(message && message.front)) || Sim.DEFAULT_NATIONS.slice();
  const roomFront = room => Sim.frontFrom(room && room.front) || Sim.frontOf(networkNations[0], networkNations[1]) || Sim.DEFAULT_FRONT;

  // inviteCode: the room code from an invite link, or null to make a new room.
  // noRejoin: do not try to take back a seat this browser had in that room (it was just tried).
  function openLobby(inviteCode, noRejoin) {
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
    if (canConnect && joiningCode && !noRejoin && seatTokens(joiningCode).length) { rejoinFromLobby(joiningCode, seatTokens(joiningCode), true); return; }
    if (canConnect && !matchMedia('(pointer: coarse)').matches) $('lbName').focus();
  }
  function showRoom(inRoom) {
    $('lbNameForm').hidden = inRoom; $('lbRoom').hidden = !inRoom;
    if (!inRoom) { $('lbCountdown').hidden = true; clearInterval(countdownTicker); }
  }
  async function lobbyGo() {
    const name = $('lbName').value.replace(/\s+/g, ' ').trim();
    if (!name) { lobbyError('Type your name first.'); $('lbName').focus(); return; }
    saveName(name); lobbyError('');
    $('lbGo').disabled = true;
    if (!await connectFromLobby()) { $('lbGo').disabled = false; return; }
    lobbyStatus(joiningCode ? 'Joining…' : 'Making the room…');
    if (joiningCode) Net.joinRoom(joiningCode, name); else Net.createRoom(name, { seed: mapSeed, speed: 1, front: pickedNations.front, month: pickedNations.month, nations: pickedSide() ? [pickedNations.foe, pickedNations.mine] : [pickedNations.mine, pickedNations.foe] });
  }
  // Connects for the lobby card, waking a sleeping server on the way. Says what went wrong and returns false if it could not.
  async function connectFromLobby() {
    lobbyStatus('Connecting to the game server…');
    try {
      leavingOnPurpose = true;
      await Net.connectWaking(Net.serverAddress(), attempt => lobbyStatus('Waking the game server… it sleeps when nobody is playing and takes a few seconds to start' + (attempt > 1 ? ' (try ' + attempt + ')' : '') + '.'));
      return true;
    } catch (problem) {
      Analytics.capture('game server unreachable', { why: problem && problem.code === 'version' ? 'version' : 'no answer' });
      lobbyStatus('');
      lobbyError(problem && problem.code === 'version' ? Net.versionAdvice(problem) : 'Could not reach the game server. Try again in a minute' + (new URLSearchParams(location.search).get('server') ? ', and check the address after ?server=' : '') + '.');
      return false;
    } finally { leavingOnPurpose = false; }
  }

  /* the seats this browser holds: to take one back after a reload (this tab) or from the invite link (any tab) */
  function savedRoom() { try { const saved = JSON.parse(sessionStorage.getItem(ROOM_KEY) || 'null'); return saved && saved.code && saved.token ? saved : null; } catch (err) { return null; } }
  function savedSeats() {
    try { const seats = JSON.parse(localStorage.getItem(SEATS_KEY) || '{}'); return seats && typeof seats === 'object' && !Array.isArray(seats) ? seats : {}; } catch (err) { return {}; }
  }
  function rememberSeat(code, token) {
    const seats = savedSeats(), now = Date.now(), fresh = {};
    seats[code] = [{ token, at: now }].concat((seats[code] || []).filter(entry => entry && entry.token !== token)).slice(0, 4);
    // Only recent rooms, newest first: a token is no use once its room has closed.
    Object.keys(seats).map(key => [key, (seats[key] || []).filter(entry => entry && now - entry.at < KEEP_SEATS_HOURS * 3600 * 1000)]).filter(([, list]) => list.length)
      .sort((first, second) => second[1][0].at - first[1][0].at).slice(0, KEEP_SEAT_ROOMS).forEach(([key, list]) => { fresh[key] = list; });
    try { localStorage.setItem(SEATS_KEY, JSON.stringify(fresh)); } catch (err) { /* not kept: the invite link then joins afresh */ }
  }
  const seatTokens = code => (savedSeats()[code] || []).map(entry => entry.token).filter(token => typeof token === 'string');
  function forgetRoom(code) {
    const seats = savedSeats(); delete seats[code];
    try { localStorage.setItem(SEATS_KEY, JSON.stringify(seats)); const saved = savedRoom(); if (saved && saved.code === code) sessionStorage.removeItem(ROOM_KEY); } catch (err) { /* nothing kept */ }
  }

  // Asks for a seat back: after a reload (this tab's own seat, which may still look connected: takeOver) or from an
  // invite link this browser had a seat in. The server answers with joined and start (or the lobby), or an error.
  async function rejoinFromLobby(code, tokens, fromInvite) {
    rejoining = { code, fromInvite };
    $('lbGo').disabled = true; lobbyError('');
    $('lbAbout').textContent = 'Taking your seat back in battle ' + code + '…';
    if (!await connectFromLobby()) { rejoining = null; $('lbGo').disabled = false; return; }
    lobbyStatus('Taking your seat back…');
    Net.rejoin(code, tokens, savedName() || null, !fromInvite);
  }
  // The server would not give the seat back: an invite link joins as usual instead; a reload goes back to a new game.
  function rejoinRefused(message) {
    const attempt = rejoining; rejoining = null;
    lobbyStatus(''); $('lbGo').disabled = false;
    if (message.code === 'no-room' || message.code === 'bad-token') forgetRoom(attempt.code);
    if (attempt.fromInvite && message.code !== 'no-room') { openLobby(attempt.code, true); if (message.code === 'in-use') lobbyError(message.message); return; }
    try { sessionStorage.removeItem(ROOM_KEY); } catch (err) { /* nothing kept */ }
    if (attempt.fromInvite) { openLobby(null, true); lobbyError(message.message || 'That battle is over.'); return; }
    $('lobby').hidden = true; openNewGame();
    toast(escapeText(message.code === 'no-room' ? 'Your last battle is no longer on the server: it has ended, or the server restarted.' : message.message || 'Could not take your seat back.'), 'red');
  }
  // At start-up: an invite link (?room=CODE) opens the lobby card, taking back a seat this browser had in it;
  // a reload in the middle of a network battle takes this tab's seat back.
  function startFromAddress() {
    const code = Net.roomFromAddress(), saved = savedRoom();
    if (code) { Analytics.capture('invite opened'); openLobby(code); return; }
    if (saved && Net.serverAddress()) { openLobby(null, true); rejoinFromLobby(saved.code, [saved.token], false); }
  }

  function leaveLobby() {
    // Left before the battle: where the funnel from Play a friend stops.
    Analytics.capture('lobby abandoned', { in_room: !!lobbyRoom, players: lobbyRoom ? lobbyRoom.players.length : 0, invited: !!joiningCode, host: !!(lobbyRoom && lobbyRoom.host === myPlayerId) });
    leavingOnPurpose = true;
    Net.leave(); Net.close();
    leavingOnPurpose = false;
    if (lobbyRoom) forgetRoom(lobbyRoom.code);
    lobbyRoom = null; myPlayerId = null; joiningCode = null; rejoining = null;
    try { sessionStorage.removeItem(ROOM_KEY); } catch (err) { /* nothing kept */ }
    $('lobby').hidden = true; showRoom(false);
    dropRoomFromAddress();
    if (mySide !== pickedSide() || sim.front !== pickedNations.front) { mySeat = pickedSide(); mySide = mySeat; newGame(mapSeed); }
    openNewGame();
  }
  // Once in a room (or out of it), a reload should not join it again: ?room= leaves the address (?server= stays).
  function dropRoomFromAddress() {
    try { const address = new URL(location.href); if (address.searchParams.has('room')) { address.searchParams.delete('room'); history.replaceState(null, '', address.toString()); } } catch (err) { /* a page opened from a file may refuse */ }
  }

  function showLobby(room) {
    lobbyRoom = room;
    networkNations = roomNations(room);
    const me = room.players.find(player => player.id === myPlayerId) || null, host = room.host === myPlayerId, inLobby = room.state === 'lobby' || room.state === 'countdown';
    $('lbCode').textContent = room.code;
    // The seats grouped by side: who sits where, ready or not, connected or not. The host can add and take away seats,
    // and put the computer in an empty one; anyone can sit in an empty seat or watch instead.
    const button = (data, text, tip) => '<button type="button" class="mini" ' + data + (tip ? ' data-tip="' + tip + '"' : '') + '>' + text + '</button>';
    const maxSeats = room.maxSeats || 2, editable = inLobby && room.state === 'lobby';
    let html = '';
    for (const side of [0, 1]) {
      const seats = room.seats.filter(seat => seat.side === side);
      html += '<li class="head side' + side + '"><b>' + flagTag(networkNations[side]) + ' ' + SIDE_NAME[side] + '</b><span class="small">' + nationName(networkNations[side]) + '</span><span class="who">' + (seats.length > 1 ? seats.length + ' commanders' : '') + '</span>' +
        (host && editable && room.seats.length < maxSeats ? button('data-lbadd="' + side + '"', '+ seat', 'Add a commander to this side: a friend or the computer.') : '') + '</li>';
      for (const seat of seats) {
        const who = seat.kind === 'computer' ? 'The computer' : seat.kind === 'empty' ? '<i>Empty seat</i>' : escapeText(seat.name) + (seat.player === myPlayerId ? ' (you)' : '');
        const state = seat.kind === 'person' ? (!seat.connected ? '<span class="off">not connected</span>' : seat.ready ? '<span class="ok">ready</span>' : '<span class="wait">not ready</span>') : seat.kind === 'computer' ? '<span class="ok">ready</span>' : '';
        let controls = '';
        if (editable && seat.kind === 'empty' && (!me || me.seat !== seat.seat)) controls += button('data-lbsit="' + seat.seat + '"', 'Sit here');
        if (host && editable && seat.kind === 'empty') controls += button('data-lbkind="computer" data-seat="' + seat.seat + '"', 'Computer', 'The computer commands this seat.');
        if (host && editable && seat.kind === 'computer') controls += button('data-lbkind="empty" data-seat="' + seat.seat + '"', 'Free', 'Free this seat for a friend.');
        if (host && editable && seats.length > 1) controls += button('data-lbremove="' + seat.seat + '"', '×', 'Take this seat away.');
        html += '<li class="side' + side + ' seat"><span class="who">' + who + '</span>' + state + controls + '</li>';
      }
    }
    // Everyone not in a seat watches a side.
    const watchers = room.players.filter(player => player.seat == null);
    if (watchers.length) html += '<li class="watchers"><span class="who">Watching: ' + watchers.map(player => escapeText(player.name) + (player.id === myPlayerId ? ' (you)' : '') + ' (' + (player.watch === 1 ? 'east' : 'west') + ')').join(', ') + '</span></li>';
    $('lbSeats').innerHTML = html;
    $('lbWatch').hidden = !editable;
    $('lbWatch0').setAttribute('aria-pressed', !!(me && me.seat == null && me.watch !== 1));
    $('lbWatch1').setAttribute('aria-pressed', !!(me && me.seat == null && me.watch === 1));
    document.querySelectorAll('[data-lbpoints]').forEach(el => el.setAttribute('aria-pressed', el.dataset.lbpoints === (room.points || 'shared')));
    $('lbPointsNote').textContent = room.seats.length > 2 ? (room.points === 'separate' ? 'Each commander earns an even share of the side\'s points and spends only their own.' : 'Teammates share one purse of points.') : 'Points matter when a side has more than one commander.';
    $('lbTwoSeats').hidden = room.seats.length !== 2;
    $('lbHost').hidden = !host;
    const front = roomFront(room), when = Sim.monthFrom(room.month) ? ', ' + monthName(Sim.monthFrom(room.month)) : '';
    $('lbSettings').textContent = host ? '' : 'Map ' + room.seed + ' · speed ' + speedLabel(room.speed) + ' · ' + frontName(front) + when + ' · ' + nationName(networkNations[0]) + ' against ' + nationName(networkNations[1]) + ' · the host picks the front, the month, the map, the speed, the nations and the sides';
    $('lbFronts').innerHTML = frontButtons(front, 'lbfront');
    if (document.activeElement !== $('lbMonth')) $('lbMonth').innerHTML = monthOptions(Sim.monthFrom(room.month) || Sim.DEFAULT_MONTH);
    $('lbWest').innerHTML = nationButtons(Sim.FRONTS[front].west, networkNations[0], 'lbwest');
    $('lbEast').innerHTML = nationButtons(Sim.foesOf(networkNations[0], front), networkNations[1], 'lbeast');
    $('lbFront').textContent = frontName(front) + when + ': ' + nationName(networkNations[0]) + ' (west) against ' + nationName(networkNations[1]) + ' (east). ' + Sim.FRONTS[front].about;
    refreshNations();
    $('lbSeed').textContent = room.seed;
    document.querySelectorAll('[data-lbspeed]').forEach(el => el.setAttribute('aria-pressed', Number(el.dataset.lbspeed) === room.speed));
    const friendSeated = room.seats.some(seat => seat.kind === 'person' && seat.player !== myPlayerId);
    $('lbComputer').checked = room.seats.some(seat => seat.kind === 'computer');
    $('lbComputer').disabled = friendSeated;
    $('lbComputerLabel').title = friendSeated ? 'Your friend has joined: they are your opponent.' : '';
    const seated = !!(me && me.seat != null);
    // A spectator need not be ready (the battle starts when the commanders are), so they get no Ready button.
    $('lbReady').hidden = !!me && !seated;
    $('lbReady').disabled = !seated || !inLobby;
    $('lbReady').textContent = me && me.ready ? 'Not ready' : 'Ready';
    $('lbReady').setAttribute('aria-pressed', !!(me && me.ready));
    const waiting = room.seats.filter(seat => seat.kind === 'empty').length ? 'Waiting for ' + (room.seats.filter(seat => seat.kind === 'empty').length > 1 ? 'friends' : 'your friend') + ' to open the invite link (or the host can give an empty seat to the computer).'
      : room.seats.some(seat => seat.kind === 'person' && !seat.ready) ? 'The battle starts when everyone is ready.' : '';
    if (room.state === 'lobby') lobbyStatus(seated ? waiting : 'You will watch the ' + (me && me.watch === 1 ? 'east' : 'west') + ' side. Sit in an empty seat to fight instead.');
    // Everyone looks at the room's map behind the card, from the side each will fight for (or watch).
    const mySeatNow = room.seats.find(seat => seat.kind === 'person' && seat.player === myPlayerId), side = mySeatNow ? mySeatNow.side : me && me.watch === 1 ? 1 : me ? 0 : pickedSide();
    if (room.seed !== mapSeed || side !== mySide || (sim && sim.front) !== Sim.frontFrom(room.front)) { mySeat = side; mySide = side; newGame(room.seed); setPaused(true); }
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
  // message.rejoined: this page is taking its seat back (after a reload or a lost connection) and starts its copy of
  // the map again from the seed; the server's next view tells it everything. message.over: the end follows at once.
  function startNetworkBattle(seed, seat, side, message) {
    clearInterval(countdownTicker);
    const watchSide = seat == null ? (message.watch === 1 ? 1 : 0) : null;
    if (seat == null) side = watchSide;
    $('lobby').hidden = true; showRoom(false); $('newgame').hidden = true; $('intro').hidden = true; $('end').hidden = true;
    dropRoomFromAddress();
    const wasReconnecting = !!reconnecting;
    networkEnded = false; reconnecting = null; rejoining = null; claimLater = false;
    ordersWaiting.clear(); answeredSince.clear(); attackWanted.clear();
    networkSetup = { seats: (message.seats || []).map(entry => ({ side: entry.side })), points: message.points, front: Sim.frontFrom(message.front), month: Sim.monthFrom(message.month) };
    networkNations = roomNations(message);
    newGame(seed, { seat, side, seats: networkSetup.seats, points: networkSetup.points, front: networkSetup.front, month: networkSetup.month });
    easeReset();
    started = true; introSeen = true;
    matchRules = message.rules || null;
    takeMatch(message.match || { speed: message.speed, paused: false, pausesLeft: [], missing: [] });
    clearInterval(matchTicker); matchTicker = setInterval(tickMatch, 500);
    if (watching) toast('You are watching the ' + (side === 0 ? 'west' : 'east') + ' side: you see what its commanders see. After the battle you see everything.', side === 0 ? 'blue' : 'red');
    else if (message.rejoined) toast(wasReconnecting ? 'Connected again: you have your army back.' : 'You are back in the battle.', side === 0 ? 'blue' : 'red');
    else {
      const opponents = (message.seats || []).filter(other => other.side !== side).map(other => other.kind === 'computer' ? 'the computer' : other.name).filter(Boolean);
      const teammates = (message.seats || []).filter(other => other.side === side && other.seat !== seat).map(other => other.kind === 'computer' ? 'the computer' : other.name).filter(Boolean);
      toast('The battle has begun. You command the ' + (side === 0 ? 'west' : 'east') + (teammates.length ? ' with ' + escapeText(teammates.join(' and ')) : '') + (opponents.length ? ' against ' + escapeText(opponents.join(' and ')) : '') + '.' +
        (teammates.length ? ' You order only your own units; your allies\' are shown a shade lighter, with their names.' : ''), side === 0 ? 'blue' : 'red');
    }
    refreshBar(); refreshBanner(); canvas.focus();
  }
  function takeView(view) {
    if (!networkGame || networkEnded) return;
    // The men ease from where they are drawn now to where this view puts them (ui/smooth.js).
    const shownBefore = easeCapture();
    Sim.applyView(sim, view);
    easeBegin(shownBefore);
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
    easeCapture(); easeReset();
    const reveal = message.reveal && message.reveal[mySide];
    if (reveal) Sim.applyView(sim, reveal);
    if (sim.winner === null) sim.winner = message.winner;
    networkHeat = message.heat || null;       // the server's heat map of the battle, drawn on the end card
    networkEnded = true; reconnecting = null; clearInterval(matchTicker); hidePrompt();
    try { sessionStorage.removeItem(ROOM_KEY); } catch (err) { /* nothing kept */ }     // a reload now starts afresh
    showPaused(true);
    endGame();
    if (watching) {
      $('endTitle').textContent = sim.winner === 0 || sim.winner === 1 ? nationName(nationOf(sim.winner)) + ' wins (the ' + sideWord(sim.winner) + ')' : 'Mutual ruin';
      $('endBody').textContent = 'The battle is over after ' + Math.floor(sim.time / 60) + ' min. The fog is lifted: you see both sides now.';
    }
    const claim = message.claimed;
    if (claim) {
      // Battle time (a wait for a dropped player is paused, so a claim can come early in it): "3 min 20 s", "40 s".
      const seconds = Math.floor(sim.time), when = (seconds >= 60 ? Math.floor(seconds / 60) + ' min ' : '') + (seconds % 60) + ' s';
      // claim.absent names everyone of the losing side who left ("Anna and Lee"); bySeat says who claimed.
      const by = claim.bySeat === mySeat && !watching ? 'you' : claim.by || 'a commander';
      const left = (claim.absent || 'The other side') + ' left the battle and did not come back';
      $('endBody').textContent = watching ? left + ', so ' + by + ' claimed the win for the ' + sideWord(claim.side) + ' ' + when + ' into the battle.'
        : claim.side === mySide ? left + ', so ' + by + ' claimed the win ' + when + ' into the battle.'
        : (sharedSide() ? 'Your side was' : 'You were') + ' gone too long: ' + by + ' claimed the win ' + when + ' into the battle.';
    }
  }
  // The battle is gone for this page: the server closed the room or restarted, or could not be reached again.
  function lostBattle(title, why) {
    if (!networkGame || networkEnded) return;
    networkEnded = true; reconnecting = null; clearInterval(matchTicker); hidePrompt();
    showPaused(true);
    try { sessionStorage.removeItem(ROOM_KEY); } catch (err) { /* nothing kept */ }
    $('endTitle').textContent = title; showEndFlag(null);
    $('endBody').textContent = why;
    $('endStats').innerHTML = ''; $('endSame').hidden = true;
    $('end').hidden = false; refreshBar(); refreshBanner();
  }
  // The connection dropped in the middle of the battle: the server keeps the seat (paused for everyone, then played by
  // the computer), so the page connects again and takes it back with its token. Nothing replays: it starts from the seed.
  async function reconnectBattle() {
    const saved = savedRoom();
    if (!saved || !Net.serverAddress()) { lostBattle('Connection lost', 'The connection to the game server was lost.'); return; }
    reconnecting = { attempt: 0 };
    for (let attempt = 1; attempt <= RECONNECT_TRIES && reconnecting && networkGame && !networkEnded; attempt++) {
      reconnecting.attempt = attempt; refreshBanner();
      try {
        leavingOnPurpose = true;
        await Net.connect(Net.serverAddress());
        leavingOnPurpose = false;
        if (!reconnecting) return;
        Net.rejoin(saved.code, [saved.token], savedName() || null, true);
        return;                     // joined and start follow (or an error: rejoinLost)
      } catch (problem) {
        leavingOnPurpose = false;
        if (problem && problem.code === 'version') { lostBattle('The game was updated', Net.versionAdvice(problem) + ' The battle could not go on across the update.'); return; }
      }
      await new Promise(resolve => setTimeout(resolve, RECONNECT_EVERY_MS));
    }
    if (reconnecting) lostBattle('Connection lost', 'Could not reach the game server again. Your army stays in the battle for a while, played by the computer.');
  }
  function rejoinLost(message) {
    if (message.code === 'no-room') lostBattle('The battle was lost', 'The game server restarted, and the battle was lost with it. Sorry: battles are not kept through a restart yet.');
    else lostBattle('Connection lost', message.message || 'The server would not give your seat back.');
  }
  // Out of the network game, back to a battle against the computer on this page.
  function leaveNetworkGame() {
    leavingOnPurpose = true;
    Net.leave(); Net.close();
    leavingOnPurpose = false;
    if (lobbyRoom) forgetRoom(lobbyRoom.code);
    try { sessionStorage.removeItem(ROOM_KEY); } catch (err) { /* nothing kept */ }
    networkGame = false; networkEnded = false; reconnecting = null; matchState = null; clearInterval(matchTicker); hidePrompt();
    mySeat = pickedSide(); mySide = mySeat; watching = false; networkSetup = null; networkNations = null;
    lobbyRoom = null; myPlayerId = null;
    ordersWaiting.clear(); answeredSince.clear(); attackWanted.clear(); easeReset();
    paused = true; $('endSame').hidden = false;
  }

  /* the match rules: pauses, speed, missing players (the server decides; the page shows and asks) */
  const secondsLeft = value => value == null ? null : Math.max(0, Math.ceil(value - (performance.now() - matchStateAt) / 1000));
  const seatName = seat => { const entry = lobbyRoom && lobbyRoom.seats.find(other => other.seat === seat); return entry && entry.name ? entry.name : seat === mySeat ? 'you' : 'your opponent'; };
  function takeMatch(state) {
    if (!state) return;
    matchState = state; matchStateAt = performance.now();
    const speedAt = SPEEDS.indexOf(state.speed); if (speedAt >= 0) speedIndex = speedAt;
    if (state.viewsPerSecond) easeExpect(1000 / state.viewsPerSecond);
    showPaused(!!state.paused);
    refreshPrompt();
  }
  function tickMatch() {
    if (!networkGame || networkEnded || !matchState) return;
    if (matchState.pause || matchState.proposal || matchState.missing.length || reconnecting) { refreshBanner(); refreshBar(); refreshPrompt(); }
  }
  const myPausesLeft = () => matchState && matchState.pausesLeft[mySeat] != null ? matchState.pausesLeft[mySeat] : 0;
  const waitingFor = () => matchState ? matchState.missing.filter(gone => !gone.computer) : [];
  // The banner over the map in a network game: { html, cls, first } (first: shown even over a mode's own hint).
  function networkBanner() {
    if (reconnecting) return { html: '<b>CONNECTION LOST</b>Connecting to the game server again' + (reconnecting.attempt > 1 ? ' (try ' + reconnecting.attempt + ')' : '') + '… the battle waits for you', cls: 'warn', first: true };
    if (!matchState || !started) return null;
    const waiting = waitingFor();
    if (watching && !waiting.length && !matchState.pause) return { html: '<b>WATCHING — ' + (mySide === 0 ? 'WEST' : 'EAST') + ' SIDE</b>You see what its commanders see · you cannot give orders', cls: 'paused' };
    if (waiting.length) {
      const gone = waiting[0], left = secondsLeft(gone.takeOverIn);
      return { html: '<b>WAITING FOR ' + escapeText(gone.name).toUpperCase() + '</b>Their connection dropped · the battle is paused' + (left ? ' · the computer takes their army in ' + left + ' s' : ''), cls: 'warn', first: true };
    }
    const pause = matchState.pause;
    if (pause) {
      const mine = pause.seat === mySeat, endable = secondsLeft(pause.endableIn), ends = secondsLeft(pause.endsIn);
      const others = (lobbyRoom ? lobbyRoom.seats : []).filter(seat => seat.kind === 'person' && seat.seat !== mySeat);
      const left = 'pauses left: you ' + myPausesLeft() + others.map(seat => ', ' + escapeText(seat.name) + ' ' + (matchState.pausesLeft[seat.seat] != null ? matchState.pausesLeft[seat.seat] : 0)).join('');
      return { html: '<b>PAUSED</b>by ' + (mine ? 'you' : escapeText(pause.by)) + ' · goes on by itself in ' + ends + ' s · ' + (mine || !endable ? (matchMedia('(pointer: coarse)').matches ? 'Resume ends it' : 'Space or Resume ends it') : 'you can end it in ' + endable + ' s') + ' · ' + left, cls: 'paused' };
    }
    return null;
  }
  // The Pause button's words in a network game.
  function networkPauseLabel() {
    if (networkEnded || !matchState) return 'Pause';
    if (watching) return 'Watching';
    if (waitingFor().length) return 'Waiting…';
    if (matchState.pause) { const endable = secondsLeft(matchState.pause.endableIn); return matchState.pause.seat !== mySeat && endable ? 'Resume in ' + endable + ' s' : 'Resume'; }
    return myPausesLeft() ? 'Pause (' + myPausesLeft() + ')' : 'No pauses left';
  }
  // Pause and resume: in a network game a request to the server, which says yes (to everyone) or why not.
  function togglePause() {
    if (!networkGame) { setPaused(!paused); return; }
    if (networkEnded || reconnecting || !matchState) return;
    if (watching) { toast('Only the commanders can pause the battle.'); return; }
    if (waitingFor().length) { toast('The battle waits for ' + escapeText(waitingFor()[0].name) + ' to come back.'); return; }
    if (matchState.pause) {
      const endable = secondsLeft(matchState.pause.endableIn);
      if (matchState.pause.seat !== mySeat && endable) { toast('You can end ' + escapeText(matchState.pause.by) + '\'s pause in ' + endable + ' s.'); return; }
      Net.setPaused(false); return;
    }
    if (!myPausesLeft()) { toast('You have used all ' + (matchRules ? matchRules.pauses : '') + ' of your pauses.'); return; }
    Net.setPaused(true);
  }
  // A speed button or + / - in a network game: ask everyone (with nobody else at a screen it changes at once).
  function proposeNetworkSpeed(speed) {
    if (networkEnded || !matchState || speed === matchState.speed) return;
    if (watching) { toast('Only the commanders can change the speed.'); return; }
    if (matchState.proposal) { toast('A speed change is already waiting for an answer.'); return; }
    Net.proposeSpeed(speed);
  }

  // The small card under the banner: answer a speed request, or claim the win when the other side has left.
  function refreshPrompt() {
    const el = $('netPrompt');
    if (!networkGame) { refreshWatchPrompt(); return; }     // computer vs computer on this page (ui/watch.js)
    if (networkEnded || !matchState) { hidePrompt(); return; }
    // The win can be claimed only when every person on the other side has been gone long enough.
    const theirPeople = (lobbyRoom && lobbyRoom.seats || []).filter(seat => seat.side !== mySide && seat.kind === 'person');
    // By the clock as well as the server's word, so a missed claimable message cannot hide the button (playtest, 12-14).
    const claimable = gone => gone.claimable || secondsLeft(gone.claimIn) === 0;
    const allGone = theirPeople.length && theirPeople.every(seat => matchState.missing.some(gone => gone.seat === seat.seat && claimable(gone)));
    const proposal = matchState.proposal, absent = !watching && allGone ? matchState.missing.find(gone => claimable(gone) && gone.side !== mySide) : null;
    // Everyone of the other side who left ("Anna and Lee"), and how long the wait is (playtest of 0.11.2).
    const goneNames = absent ? matchState.missing.filter(gone => gone.side !== mySide).map(gone => gone.name) : [];
    const absentNames = goneNames.length > 1 ? goneNames.slice(0, -1).join(', ') + ' and ' + goneNames[goneNames.length - 1] : goneNames[0] || '';
    const claimSeconds = matchRules ? matchRules.claimWinAfter : 300;
    const claimWait = claimSeconds >= 60 ? Math.round(claimSeconds / 60) + (Math.round(claimSeconds / 60) === 1 ? ' minute' : ' minutes') : claimSeconds + ' seconds';
    let html = '', kind = '';
    if (!watching && proposal && proposal.seat !== mySeat && !proposal.accepted.includes(mySeat)) {
      kind = 'speed';
      html = '<span>' + escapeText(proposal.by) + ' asks to change the speed to <b>' + speedLabel(proposal.speed) + '</b> · ' + secondsLeft(proposal.endsIn) + ' s</span>' +
        '<button type="button" class="primary" data-np="yes">Accept</button><button type="button" data-np="no">Decline</button>';
    } else if (watching) {
      kind = 'watch';
      html = '<span>Watching the ' + (mySide === 0 ? 'west' : 'east') + '</span><button type="button" data-np="switch" data-tip="See the battle as the other side sees it.">Watch the ' + (mySide === 0 ? 'east' : 'west') + '</button>';
    } else if (absent && !claimLater) {
      kind = 'claim';
      html = '<span>' + escapeText(absentNames) + (goneNames.length > 1 ? ' have' : ' has') + ' been gone for ' + claimWait + '. Claim the win, or keep playing against the computer.</span>' +
        '<button type="button" class="primary" data-np="claim">Claim the win</button><button type="button" data-np="later">Keep playing</button>';
    } else if (absent) {
      kind = 'claimSmall';
      html = '<button type="button" data-np="claim" data-tip="' + escapeText(absentNames) + (goneNames.length > 1 ? ' have' : ' has') + ' left: end the battle as your win.">Claim the win</button>';
    }
    if (!html) { hidePrompt(); return; }
    if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; }
    el.className = kind; el.hidden = false;
  }
  function hidePrompt() { const el = $('netPrompt'); if (el) { el.hidden = true; el.dataset.html = ''; } }
  $('netPrompt').addEventListener('click', e => {
    const choice = e.target.closest('[data-np]'); if (!choice) return;
    const what = choice.dataset.np;
    if (!networkGame) { watchChoice(what); canvas.focus(); return; }
    if (what === 'yes' || what === 'no') { Net.answerSpeed(what === 'yes'); if (matchState && matchState.proposal && what === 'yes') matchState.proposal.accepted.push(mySeat); }
    else if (what === 'claim') Net.claimWin();
    else if (what === 'later') claimLater = true;
    else if (what === 'switch') Net.watch(1 - mySide);
    refreshPrompt(); canvas.focus();
  });

  // What each match message says to this player (the state itself comes in message.match).
  function matchNews(message) {
    const mine = message.seat === mySeat, name = escapeText(message.name || message.by || 'A player');
    switch (message.type) {
      case 'paused':
        if (message.reason === 'player' && message.paused) return toast(message.match.pause && message.match.pause.seat === mySeat ? 'You paused the battle (' + myPausesLeft() + ' pauses left).' : 'Paused by ' + escapeText(message.by) + '.', 'blue');
        if (message.reason === 'time') return toast('The pause ran out: the battle goes on.', 'blue');
        if (!message.paused) return toast('Resumed by ' + escapeText(message.by || 'a player') + '.', 'blue');
        return;
      case 'seatLeft': return mine ? null : toast(message.onPurpose ? name + ' has left the battle.' : name + '\'s connection dropped. The battle waits for them' + (matchRules ? ' for up to ' + matchRules.dropWaitSeconds + ' s' : '') + '.', 'red');
      case 'takenOver': return mine ? null : toast(name + ' has not come back: the computer commands their army now, and the battle goes on.', 'red');
      case 'seatBack': return mine ? null : toast(name + ' is back' + (message.fromComputer ? ' and has their army back from the computer.' : '.'), 'blue');
      case 'claimable': return mine ? null : toast(name + ' has been gone a long time: you may claim the win, or keep playing against the computer.', 'blue');
      case 'speedProposal': return message.seat === mySeat && message.match.proposal && message.match.proposal.accepted.length <= 1 ? toast('Asked to change the speed to ' + speedLabel(message.speed) + '. It changes when everyone accepts.', 'blue') : null;
      case 'speedProposalEnded':
        return toast(message.outcome === 'declined' ? (message.by ? escapeText(message.by) : 'Someone') + ' declined the change to ' + speedLabel(message.speed) + '.'
          : message.outcome === 'lapsed' ? 'Nobody answered the change to ' + speedLabel(message.speed) + ' in time: the speed stays.' : 'The speed change was called off.', 'blue');
      case 'speedChanged': return toast((message.reason === 'server' ? 'The game server could not keep up, so the battle runs at ' : 'The battle runs at ') + speedLabel(message.speed) + ' now.', 'blue');
    }
  }

  /* what the server says */
  Net.on.joined = joined => {
    myPlayerId = joined.player; joiningCode = null;
    try { sessionStorage.setItem(ROOM_KEY, JSON.stringify({ code: joined.code, token: joined.token, player: joined.player })); } catch (err) { /* not kept: a reload cannot take the seat back */ }
    rememberSeat(joined.code, joined.token);
    $('lbLink').value = Net.inviteLink(joined.code);
    $('lbAbout').textContent = joined.host ? 'Send the invite link to your friend. When you are both ready, the battle starts.' : 'You are in. Press Ready when you are.';
    dropRoomFromAddress();
    lobbyError(''); lobbyStatus(''); rejoining = null; showRoom(true);
  };
  Net.on.lobby = room => { if (!$('lobby').hidden) showLobby(room); else lobbyRoom = room; };
  Net.on.countdown = seconds => { if (!$('lobby').hidden) showCountdown(seconds); };
  Net.on.start = (seed, seat, side, message) => {
    // A page that took its seat back has no lobby of its own: the start's seat list names everyone.
    if (message.seats) lobbyRoom = Object.assign({}, lobbyRoom || {}, { seats: message.seats, code: (lobbyRoom && lobbyRoom.code) || (savedRoom() || {}).code });
    startNetworkBattle(seed, seat, side, message); };
  Net.on.view = view => takeView(view);
  // A spectator switched the side they watch: the copy starts again, and the next view is whole.
  Net.on.watching = side => {
    if (!networkGame || !watching || networkEnded || !networkSetup) return;
    mySide = side;
    newGame(mapSeed, { seat: null, side, seats: networkSetup.seats, points: networkSetup.points, front: networkSetup.front, month: networkSetup.month });
    easeReset(); hidePrompt(); refreshPrompt(); refreshBar(); refreshBanner();
    toast('Now watching the ' + (side === 0 ? 'west' : 'east') + ' side.', side === 0 ? 'blue' : 'red');
  };
  Net.on.match = message => {
    if (!networkGame || networkEnded) return;
    takeMatch(message.match);
    matchNews(message);
    refreshBar(); refreshBanner();
  };
  Net.on.end = message => endNetworkBattle(message);
  Net.on.closed = why => {
    if (networkGame) { lostBattle(/restart/i.test(why || '') ? 'The battle was lost' : 'The battle is over', sentence(why || 'The server closed the room')); return; }
    if (!$('lobby').hidden) { showRoom(false); $('lbGo').disabled = false; myPlayerId = null; lobbyRoom = null; lobbyError(sentence(why || 'The room was closed')); }
  };
  Net.on.close = () => {
    if (leavingOnPurpose) return;
    if (networkGame && !networkEnded) { if (!reconnecting) reconnectBattle(); return; }
    if (!$('lobby').hidden) {
      showRoom(false); $('lbGo').disabled = !Net.serverAddress(); lobbyStatus('');
      if (myPlayerId != null) lobbyError('The connection to the game server was lost.');     // before joining, the refusal already said why
      myPlayerId = null; lobbyRoom = null; rejoining = null;
    }
  };
  Net.on.error = message => {
    if (networkGame && reconnecting && ['no-room', 'bad-token', 'in-use'].includes(message.code)) { rejoinLost(message); return; }
    if (rejoining && ['no-room', 'bad-token', 'in-use', 'started', 'room-full'].includes(message.code)) { rejoinRefused(message); return; }
    if (message.match && networkGame) takeMatch(message.match);
    if (!$('lobby').hidden) {
      lobbyStatus('');
      if (['no-room', 'started', 'room-full', 'full', 'in-room'].includes(message.code)) { showRoom(false); $('lbGo').disabled = false; }
      lobbyError(message.message || 'The server refused that.');
    } else if (networkGame && message.code !== 'rate') toast(escapeText(message.message || 'The server refused that.'));
  };

  /* the lobby's buttons */
  // Closing the page with the lobby card open also ends the funnel there.
  window.addEventListener('pagehide', () => { if (!$('lobby').hidden && !networkGame) Analytics.capture('lobby abandoned', { in_room: !!lobbyRoom, players: lobbyRoom ? lobbyRoom.players.length : 0, invited: !!joiningCode, closed_page: true }); });
  $('ngFriend').addEventListener('click', () => { Analytics.capture('play a friend opened'); openLobby(null); });
  $('lbNameForm').addEventListener('submit', e => { e.preventDefault(); lobbyGo(); });
  $('lbLeave').addEventListener('click', leaveLobby);
  // Host: the west's nation, then the east's from the nations the west fought (the server checks the pair again).
  $('lbWest').addEventListener('click', e => {
    const button = e.target.closest('[data-lbwest]'); if (!button || !lobbyRoom) return;
    const front = roomFront(lobbyRoom), west = button.dataset.lbwest, east = Sim.foesOf(west, front).includes(networkNations[1]) ? networkNations[1] : Sim.foesOf(west, front)[0];
    Net.setSettings({ nations: [west, east] });
  });
  // Host: the front first (its usual pair of nations comes with it), and the time of year.
  $('lbFronts').addEventListener('click', e => { const button = e.target.closest('[data-lbfront]'); if (button && lobbyRoom) Net.setSettings({ front: button.dataset.lbfront, nations: Sim.frontNations(button.dataset.lbfront) }); });
  $('lbMonth').addEventListener('change', e => { if (lobbyRoom) Net.setSettings({ month: Number(e.target.value) }); });
  $('lbEast').addEventListener('click', e => { const button = e.target.closest('[data-lbeast]'); if (button && lobbyRoom) Net.setSettings({ nations: [networkNations[0], button.dataset.lbeast] }); });
  $('lbBack').addEventListener('click', leaveLobby);
  $('lbReady').addEventListener('click', () => { const me = lobbyRoom && lobbyRoom.players.find(player => player.id === myPlayerId); Net.setReady(!(me && me.ready)); });
  $('lbSwap').addEventListener('click', swapSides);
  $('lbSeats').addEventListener('click', e => {
    const el = e.target.closest('button'); if (!el) return;
    if (el.dataset.lbadd != null) Net.addSeat(Number(el.dataset.lbadd));
    else if (el.dataset.lbremove != null) Net.removeSeat(Number(el.dataset.lbremove));
    else if (el.dataset.lbsit != null) Net.sit(Number(el.dataset.lbsit));
    else if (el.dataset.lbkind) Net.setSeat(Number(el.dataset.seat), el.dataset.lbkind);
  });
  $('lbWatch0').addEventListener('click', () => Net.watch(0));
  $('lbWatch1').addEventListener('click', () => Net.watch(1));
  document.querySelectorAll('[data-lbpoints]').forEach(el => el.addEventListener('click', () => Net.setSettings({ points: el.dataset.lbpoints })));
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
    const copied = () => { toast('Invite link copied. Send it to your friend.', 'blue'); Analytics.capture('invite link copied'); };
    const fallback = () => { $('lbLink').select(); try { if (document.execCommand('copy')) { copied(); return; } } catch (err) { /* fall through */ } toast('Copy the link from the box.', 'blue'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(link).then(copied, fallback); else fallback();
  });
