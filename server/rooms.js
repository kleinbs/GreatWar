// Rooms: one battle each, found by a short code. A room has players (the people connected to it) and seats (who
// commands what: a person, the computer, or nobody yet). It starts in the lobby, where the host picks the map seed,
// the speed and who sits where and everyone says they are ready; then a short countdown; then the battle; then the
// end, after which it closes. This file handles every message a client sends once it has said hello.
const settings = require('./settings');
const { VERSION, loadRules } = require('./game-code');
const { newRoomCode, cleanCode, newToken, newSeed, sameToken } = require('./codes');
const { cleanName, orderProblem, isId, encode } = require('./protocol');
const { createBattle } = require('./battle');
const matchStats = require('./match-stats');   // what PostHog is told (match-stats.js, analytics.js)

const rooms = new Map();          // code -> room
let nextPlayerId = 1;
const log = (room, text) => console.log(new Date().toISOString() + ' room ' + (room ? room.code : '-') + ': ' + text);

// The sides seat n fights for in a new room: two seats, west then east. The host can add seats to either side
// (co-op, 2v2, 3v3, 2v1), up to settings.maxSeats in all, and take them away again (each side keeps one).
const DEFAULT_SEAT_SIDES = [0, 1];
const POINTS_MODES = new Set(['shared', 'separate']);
const sideFrom = value => value === 1 ? 1 : value === 0 ? 0 : null;
const SEAT_KINDS = new Set(['person', 'computer', 'empty']);
// The game's list of nations and which may meet (src/sim/nations.js), loaded once: [west, east] or null if not a real pair.
let rules = null;
const gameRules = () => rules || (rules = loadRules().Sim);
const nationsFrom = (list, front) => gameRules().nationsFrom(list, front);
// (12-19) The front the battle is fought on and the month: put right by the game's own rules (Sim.battleFrom), so the
// nations always stand on their own sides of that front.
const battleFrom = wanted => gameRules().battleFrom(wanted);

/* ---------- sending ---------- */
function sendTo(player, message) {
  if (!player || !player.connection) return 0;
  return player.connection.send(typeof message === 'string' ? message : encode(message));
}
const broadcast = (room, message) => { const text = encode(message); for (const player of room.players.values()) sendTo(player, text); };
const sendError = (connection, code, text) => connection.send(encode({ type: 'error', code, message: text }));

// What everyone in the lobby sees: never tokens or connections.
function lobbyState(room) {
  return {
    type: 'lobby', code: room.code, state: room.state, host: room.hostId, seed: room.seed, speed: room.speed, version: VERSION,
    points: room.points, nations: room.nations, front: room.front, month: room.month, maxSeats: settings.maxSeats, maxSpectators: settings.maxSpectators,
    seats: room.seats.map((seat, index) => {
      const player = seat.playerId != null ? room.players.get(seat.playerId) : null;
      return { seat: index, side: seat.side, kind: seat.kind, player: player ? player.id : null, name: player ? player.name : seat.kind === 'computer' ? 'Computer' : null,
        ready: seat.kind === 'computer' || !!(player && player.ready), connected: seat.kind !== 'person' || !!(player && player.connection) };
    }),
    // A player with no seat (seat null) is a spectator, watching side `watch`.
    players: [...room.players.values()].map(player => ({ id: player.id, name: player.name, seat: player.seat, watch: player.watch, ready: player.ready, connected: !!player.connection })),
  };
}
const sendLobby = room => broadcast(room, lobbyState(room));
const touch = room => { room.lastActivity = Date.now(); };

/* ---------- making, joining and leaving rooms ---------- */
function speedFrom(value, fallback) {
  const speed = +value;
  return settings.speeds.includes(speed) || settings.testSpeeds.includes(speed) ? speed : fallback;
}
const seedFrom = (value, fallback) => Number.isInteger(value) && value >= 1 && value < 2147483647 ? value : fallback;

function createRoom(connection, message) {
  if (rooms.size >= settings.maxRooms) return sendError(connection, 'full', 'The server is full just now. Try again in a few minutes.');
  const wanted = message.settings || {};
  const code = newRoomCode(taken => rooms.has(taken));
  const room = {
    code, state: 'lobby', seed: seedFrom(wanted.seed, newSeed()), speed: speedFrom(wanted.speed, 1),
    seats: seatsFrom(wanted.seats) || DEFAULT_SEAT_SIDES.map(side => ({ side, kind: 'empty', playerId: null })),
    points: POINTS_MODES.has(wanted.points) ? wanted.points : 'shared',
    ...battleFrom({ front: wanted.front, nations: wanted.nations, month: wanted.month }),
    players: new Map(), hostId: null, battle: null, countdownTimer: null, closeTimer: null, endMessage: null,
    createdAt: Date.now(), lastActivity: Date.now(), emptySince: null,
    // The match rules (battle only): the pause running now, pauses each seat has left, the seats whose player has
    // dropped (seat -> { playerId, name, since, computer, claimable, timers }), and an open speed proposal.
    pause: null, pausesLeft: [], missing: new Map(), proposal: null,
  };
  if (wanted.opponent === 'computer' && !Array.isArray(wanted.seats)) room.seats[1].kind = 'computer';
  rooms.set(code, room);
  const player = addPlayer(room, connection, message.name);
  room.hostId = player.id;
  log(room, 'created by player ' + player.id + ' (' + rooms.size + ' rooms)');
  matchStats.roomCreated(room, player, rooms);
  sendLobby(room);
}

// Seats asked for when making a room: [{ side, kind: 'computer' | 'empty' }], 2 to maxSeats, each side at least one.
function seatsFrom(list) {
  if (!Array.isArray(list) || list.length < 2 || list.length > settings.maxSeats) return null;
  const seats = list.map(seat => ({ side: sideFrom(seat && seat.side), kind: seat && seat.kind === 'computer' ? 'computer' : 'empty', playerId: null }));
  if (seats.some(seat => seat.side === null) || !seats.some(seat => seat.side === 0) || !seats.some(seat => seat.side === 1)) return null;
  return seats;
}

function joinRoom(connection, message) {
  const room = rooms.get(cleanCode(message.code));
  if (!room) return sendError(connection, 'no-room', 'There is no battle with that code. Check the code, or ask for a new invite.');
  if (room.state !== 'lobby') return sendError(connection, 'started', 'That battle has already started.');
  if (room.players.size >= room.seats.length + settings.maxSpectators) return sendError(connection, 'room-full', 'That room is full.');
  const player = addPlayer(room, connection, message.name);
  matchStats.roomJoined(room, player);
  touch(room);
  sendLobby(room);
}

function addPlayer(room, connection, name) {
  // analyticsId: the anonymous ID the player's page sent with hello (null if they turned statistics off).
  const player = { id: nextPlayerId++, name: cleanName(name, 'Player ' + (room.players.size + 1)), connection, token: newToken(), ready: false, seat: null, watch: 0, analyticsId: connection.analyticsId || null };
  room.players.set(player.id, player);
  connection.room = room; connection.player = player;
  // Sit in the first empty seat, if there is one (the host takes the west, a guest the east).
  const free = room.seats.findIndex(seat => seat.kind === 'empty');
  if (free >= 0) seatPlayer(room, player, free);
  // The token lets this player take their seat back after a dropped connection (a `rejoin` message).
  sendTo(player, { type: 'joined', code: room.code, player: player.id, host: room.hostId === null || room.hostId === player.id, token: player.token, seed: room.seed, version: VERSION });
  return player;
}

function seatPlayer(room, player, seatIndex) {
  if (player.seat != null) { const old = room.seats[player.seat]; if (old && old.playerId === player.id) { old.kind = 'empty'; old.playerId = null; } }
  const seat = room.seats[seatIndex];
  if (seat.kind === 'person' && seat.playerId != null) { const sitting = room.players.get(seat.playerId); if (sitting) sitting.seat = null; }
  seat.kind = 'person'; seat.playerId = player.id; player.seat = seatIndex; player.watch = seat.side;
}
// The player leaves their seat (it stands empty) and watches.
function unseat(room, player) {
  const seat = player.seat != null ? room.seats[player.seat] : null;
  if (seat && seat.playerId === player.id) { seat.kind = 'empty'; seat.playerId = null; }
  player.seat = null;
}

// A connection went away (closed, or the player left). In the lobby the player leaves the room; in a battle
// their seat stays theirs and the battle waits for them, paused (seatGone); then the computer takes the seat.
function disconnect(connection, why) {
  const room = connection.room, player = connection.player;
  connection.room = null; connection.player = null;
  if (!room || !player) return;
  player.connection = null;
  if (room.state === 'lobby' || room.state === 'countdown') {
    room.players.delete(player.id);
    matchStats.lobbyLeft(room, player);
    if (player.seat != null && room.seats[player.seat].playerId === player.id) { room.seats[player.seat].kind = 'empty'; room.seats[player.seat].playerId = null; }
    if (room.hostId === player.id) { const next = room.players.values().next().value; room.hostId = next ? next.id : null; }
    cancelCountdown(room);
    if (!room.players.size) return closeRoom(room, 'Everyone left');
    sendLobby(room);
  } else if (room.state === 'battle') {
    log(room, 'player ' + player.id + ' disconnected (' + why + ')');
    seatGone(room, player, why === 'left');
  }
  if (![...room.players.values()].some(other => other.connection)) room.emptySince = Date.now();
}

// endReason: what the statistics call it when a battle under way closes with the room (match-stats.js).
function closeRoom(room, why, endReason) {
  if (!rooms.has(room.code)) return;
  if (room.state === 'battle' && room.battle) matchStats.matchEnded(room, endReason || 'abandoned');
  rooms.delete(room.code);
  if (room.battle) room.battle.stop();
  clearTimeout(room.countdownTimer); clearTimeout(room.closeTimer);
  clearMatchTimers(room);
  broadcast(room, { type: 'closed', why });
  for (const player of room.players.values()) if (player.connection) { player.connection.room = null; player.connection.player = null; }
  log(room, 'closed: ' + why + ' (' + rooms.size + ' rooms left)');
}

/* ---------- the lobby ---------- */
function changeSettings(room, player, message) {
  if (room.hostId !== player.id) return sendTo(player, { type: 'error', code: 'not-host', message: 'Only the host can change the battle settings.' });
  if (message.seed !== undefined) room.seed = message.seed === null ? newSeed() : seedFrom(message.seed, room.seed);
  if (message.speed !== undefined) room.speed = speedFrom(message.speed, room.speed);
  if (POINTS_MODES.has(message.points)) room.points = message.points;
  if (message.front !== undefined || message.nations !== undefined || message.month !== undefined) {
    // A new front brings its usual pair of nations unless the message names a pair that fought there.
    const front = message.front !== undefined ? message.front : room.front;
    const nations = message.nations !== undefined ? message.nations : room.nations;
    if (message.nations === undefined || nationsFrom(message.nations, front)) Object.assign(room, battleFrom({ front, nations, month: gameRules().monthFrom(message.month) || room.month }));
  }
  unreadyAll(room); sendLobby(room);
}

// The host says who sits in a seat: a person (a player already in the room), the computer, or nobody.
function changeSeat(room, player, message) {
  if (room.hostId !== player.id) return sendTo(player, { type: 'error', code: 'not-host', message: 'Only the host can move players between seats.' });
  const index = message.seat, seat = Number.isInteger(index) ? room.seats[index] : null;
  if (!seat || !SEAT_KINDS.has(message.kind)) return sendTo(player, { type: 'error', code: 'bad-message', message: 'No such seat or kind.' });
  if (message.kind === 'person') {
    const sitter = isId(message.player) ? room.players.get(message.player) : null;
    if (!sitter) return sendTo(player, { type: 'error', code: 'bad-message', message: 'No such player in this room.' });
    seatPlayer(room, sitter, index);
  } else {
    if (seat.playerId != null) { const sitting = room.players.get(seat.playerId); if (sitting) sitting.seat = null; }
    seat.kind = message.kind; seat.playerId = null;
  }
  unreadyAll(room); sendLobby(room);
}

// The host adds an empty seat to a side, up to maxSeats in all.
function addSeat(room, player, message) {
  if (room.hostId !== player.id) return sendTo(player, { type: 'error', code: 'not-host', message: 'Only the host can add seats.' });
  const side = sideFrom(message.side);
  if (side === null) return sendTo(player, { type: 'error', code: 'bad-message', message: 'No such side.' });
  if (room.seats.length >= settings.maxSeats) return sendTo(player, { type: 'error', code: 'seats-full', message: 'A battle has at most ' + settings.maxSeats + ' commanders.' });
  room.seats.push({ side, kind: 'empty', playerId: null });
  unreadyAll(room); sendLobby(room);
}
// The host takes a seat away; its side must keep one. Whoever sat there watches instead. Later seats move up one.
function removeSeat(room, player, message) {
  if (room.hostId !== player.id) return sendTo(player, { type: 'error', code: 'not-host', message: 'Only the host can take seats away.' });
  const index = message.seat, seat = Number.isInteger(index) ? room.seats[index] : null;
  if (!seat) return sendTo(player, { type: 'error', code: 'bad-message', message: 'No such seat.' });
  if (room.seats.filter(other => other.side === seat.side).length <= 1) return sendTo(player, { type: 'error', code: 'last-seat', message: 'Each side needs at least one commander.' });
  if (seat.playerId != null) { const sitting = room.players.get(seat.playerId); if (sitting) sitting.seat = null; }
  room.seats.splice(index, 1);
  for (const other of room.players.values()) if (other.seat != null && other.seat > index) other.seat--;
  unreadyAll(room); sendLobby(room);
}
// A player takes an empty seat themselves.
function sit(room, player, message) {
  const index = message.seat, seat = Number.isInteger(index) ? room.seats[index] : null;
  if (!seat) return sendTo(player, { type: 'error', code: 'bad-message', message: 'No such seat.' });
  if (seat.kind !== 'empty' && seat.playerId !== player.id) return sendTo(player, { type: 'error', code: 'seat-taken', message: 'That seat is taken.' });
  seatPlayer(room, player, index);
  unreadyAll(room); sendLobby(room);
}
// A player gives up their seat to watch a side (lobby), or a spectator switches the side they watch (any time).
// Switching sides mid-battle lets a spectator see both sides' secrets: a spectator commands nothing, so it is allowed.
function watch(room, player, message) {
  const side = sideFrom(message.side);
  if (side === null) return sendTo(player, { type: 'error', code: 'bad-message', message: 'No such side.' });
  if (room.state === 'lobby' || room.state === 'countdown') {
    unseat(room, player); player.watch = side;
    unreadyAll(room); return sendLobby(room);
  }
  if (commanding(room, player)) return sendTo(player, { type: 'error', code: 'wrong-state', message: 'A commander cannot leave their seat to watch during the battle.' });
  player.watch = side;
  if (room.battle) room.battle.resetWatcher(player.id);
  sendTo(player, { type: 'watching', side });
}

function unreadyAll(room) { for (const player of room.players.values()) player.ready = false; cancelCountdown(room); }

function setReady(room, player, ready) {
  player.ready = !!ready;
  if (!player.ready) cancelCountdown(room);
  sendLobby(room);
  if (everyoneReady(room)) beginCountdown(room);
}

// Every seat filled, every person in a seat connected and ready. With nobody seated (two computers), the host's ready starts it.
function everyoneReady(room) {
  if (room.seats.some(seat => seat.kind === 'empty')) return false;
  const people = room.seats.filter(seat => seat.kind === 'person').map(seat => room.players.get(seat.playerId));
  if (!people.length) { const host = room.players.get(room.hostId); return !!(host && host.ready); }
  return people.every(person => person && person.connection && person.ready);
}

function beginCountdown(room) {
  if (room.state !== 'lobby') return;
  room.state = 'countdown';
  broadcast(room, { type: 'countdown', seconds: settings.countdownSeconds });
  sendLobby(room);
  room.countdownTimer = setTimeout(() => startBattle(room), settings.countdownSeconds * 1000);
}
function cancelCountdown(room) {
  if (room.state !== 'countdown') return;
  clearTimeout(room.countdownTimer); room.countdownTimer = null;
  room.state = 'lobby';
  broadcast(room, { type: 'countdown', seconds: null });
}

/* ---------- the battle ---------- */
const MATCH = settings.match;
const secondsLeft = at => Math.max(0, Math.ceil((at - Date.now()) / 1000));
// A player commands a seat when they sit in it (the computer may be playing it for them while they are gone).
const commanding = (room, player) => !!player && player.seat != null && !!room.seats[player.seat] && room.seats[player.seat].playerId === player.id;
const seatedPlayer = (room, seatIndex) => { const seat = room.seats[seatIndex]; return seat && seat.kind === 'person' && seat.playerId != null ? room.players.get(seat.playerId) || null : null; };
// The people at their screens now, each in their own seat: they vote on speed changes and may pause or claim.
const connectedCommanders = room => [...room.players.values()].filter(player => player.connection && commanding(room, player) && !room.missing.has(player.seat));
// The match rules, for the page to show (it keeps no numbers of its own).
const matchRules = () => ({ pauses: MATCH.pausesPerPlayer, pauseSeconds: MATCH.pauseSeconds, pauseEndableAfter: MATCH.pauseEndableAfterSeconds,
  speedProposalSeconds: MATCH.speedProposalSeconds, dropWaitSeconds: MATCH.dropWaitSeconds, claimWinAfter: MATCH.claimWinAfterSeconds });
// The battle stands still while a player's pause runs or while it waits for a dropped player.
const battlePaused = room => !!room.pause || [...room.missing.values()].some(gone => !gone.computer);
const applyPause = room => { if (room.battle) room.battle.setPaused(battlePaused(room)); };

// Everything about the match a page shows: the speed, the pause, pauses left, who is missing, a speed proposal.
// Every match message carries it, so a page that missed one is right again at the next.
function matchState(room) {
  const pause = room.pause, proposal = room.proposal;
  return {
    speed: room.speed, viewsPerSecond: room.battle ? room.battle.viewsPerSecond : settings.viewsPerSecondFor(room.speed),
    paused: battlePaused(room),
    pause: pause ? { by: pause.name, seat: pause.seat, endsIn: secondsLeft(pause.endsAt), endableIn: secondsLeft(pause.endableAt) } : null,
    pausesLeft: room.pausesLeft.slice(),
    missing: [...room.missing].map(([seat, gone]) => ({ seat, side: room.seats[seat].side, name: gone.name, computer: gone.computer,
      takeOverIn: gone.computer ? null : secondsLeft(gone.since + MATCH.dropWaitSeconds * 1000), claimable: claimableSeat(room, seat), claimIn: secondsLeft(gone.since + MATCH.claimWinAfterSeconds * 1000) })),
    proposal: proposal ? { speed: proposal.speed, by: proposal.name, seat: proposal.seat, endsIn: secondsLeft(proposal.endsAt),
      accepted: [...proposal.accepted].map(id => { const voter = room.players.get(id); return voter ? voter.seat : null; }).filter(seat => seat != null) } : null,
  };
}
const sendMatch = (room, message) => broadcast(room, Object.assign(message, { match: matchState(room) }));

function startBattle(room) {
  room.countdownTimer = null;
  if (room.state !== 'countdown' || !rooms.has(room.code)) return;
  room.state = 'battle'; touch(room); room.battleStartedAt = Date.now(); room.loadMark = null; room.share = null;
  room.pausesLeft = room.seats.map(() => MATCH.pausesPerPlayer);
  room.pause = null; room.missing = new Map(); room.proposal = null;
  const seats = room.seats.map(seat => ({ side: seat.side, kind: seat.kind, playerId: seat.playerId }));
  try {
    room.battle = createBattle({
      seed: room.seed, speed: room.speed, seats, points: room.points, front: room.front, month: room.month,
      send: (seatIndex, text) => sendTo(room.players.get(seats[seatIndex].playerId), text),
      // A dropped player's view is not built while they are gone: they get a whole one when they come back.
      wantsView: seatIndex => { const player = seatedPlayer(room, seatIndex); return !!(player && player.connection); },
      // Spectators: every connected player without a seat, each with the side they watch.
      watchers: () => [...room.players.values()].filter(player => player.connection && !commanding(room, player)).map(player => ({ id: player.id, side: player.watch === 1 ? 1 : 0 })),
      sendWatcher: (id, text) => sendTo(room.players.get(id), text),
      onEnd: result => endBattle(room, result),
      log: text => log(room, text),
    });
  } catch (problem) {
    log(room, 'could not start the battle: ' + (problem && problem.stack || problem));
    return closeRoom(room, 'The server could not start the battle');
  }
  for (const player of room.players.values()) sendTo(player, startMessage(room, player, false));
  log(room, 'battle started, seed ' + room.seed + ', speed ' + room.speed + ', seats ' + room.seats.map(seat => seat.kind).join('/'));
  matchStats.matchStarted(room, rooms);
  room.battle.start();
}
// What a page needs to start (or, rejoined, to start again from) a network battle: the seed makes its map.
function startMessage(room, player, rejoined) {
  const seat = commanding(room, player) ? player.seat : null;
  return { type: 'start', seed: room.seed, seat, side: seat != null ? room.seats[seat].side : null, watch: seat != null ? null : player.watch === 1 ? 1 : 0,
    points: room.points, nations: room.nations, front: room.front, month: room.month, speed: room.speed,
    seats: lobbyState(room).seats, ticksPerSecond: settings.ticksPerSecond, viewsPerSecond: room.battle.viewsPerSecond, version: VERSION,
    rules: matchRules(), match: matchState(room), rejoined: !!rejoined, over: room.state === 'ended' };
}

function endBattle(room, result) {
  if (result.failed) { clearMatchTimers(room); room.pause = null; room.proposal = null; return closeRoom(room, 'The battle stopped because of a server error', 'server error'); }
  matchStats.matchEnded(room, room.battle && room.battle.claimed ? 'claim win' : room.battle ? room.battle.Sim.endReason(room.battle.sim) : 'unknown');
  room.state = 'ended';
  clearMatchTimers(room);
  room.pause = null; room.proposal = null;
  room.closeTimer = setTimeout(() => closeRoom(room, 'The battle is over'), settings.roomEndLingerSeconds * 1000);
}
function clearMatchTimers(room) {
  if (room.pause) clearTimeout(room.pause.timer);
  if (room.proposal) clearTimeout(room.proposal.timer);
  for (const gone of room.missing.values()) { clearTimeout(gone.takeOverTimer); clearTimeout(gone.claimTimer); }
}

function giveOrder(room, player, connection, message) {
  const id = isId(message.id) ? message.id : null;
  const ack = (ok, why) => sendTo(player, why ? { type: 'ack', id, ok, why } : { type: 'ack', id, ok });
  if (room.state !== 'battle' || !room.battle) return ack(false, 'The battle has not started');
  if (!commanding(room, player)) return ack(false, 'You are not commanding anyone');
  if (!connection.orderLimiter.take()) return ack(false, 'Too many orders at once');
  const problem = orderProblem(message.order, room.battle.Sim);
  if (problem) return ack(false, problem);
  touch(room);
  let result;
  try { result = room.battle.order(player.seat, message.order); }
  catch (error) { log(room, 'order ' + message.order.type + ' threw: ' + (error && error.message)); result = { ok: false, why: 'That order could not be carried out' }; }
  if (result.ok && result.answer) sendTo(player, { type: 'ack', id, ok: true, answer: result.answer }); else ack(result.ok, result.why);
}

// Only a commander in a running battle may pause, ask for a speed or claim the win. Says why not, else returns true.
function mayAct(room, player, what) {
  if (room.state !== 'battle' || !room.battle) { sendTo(player, { type: 'error', code: 'wrong-state', message: 'There is no battle to ' + what + '.' }); return false; }
  if (!commanding(room, player)) { sendTo(player, { type: 'error', code: 'not-seated', message: 'Only a commander can ' + what + '.' }); return false; }
  return true;
}

/* pauses: a number each, each at most so long; anyone may end another's pause once it is old enough */
function requestPause(room, player, wanted) {
  if (!mayAct(room, player, wanted ? 'pause' : 'resume')) return;
  touch(room);
  const refuse = (code, text) => sendTo(player, { type: 'error', code, message: text, match: matchState(room) });
  if (wanted) {
    if (battlePaused(room)) return refuse('paused', 'The battle is already paused.');
    if (room.pausesLeft[player.seat] <= 0) return refuse('no-pauses', 'You have used all ' + MATCH.pausesPerPlayer + ' of your pauses.');
    room.pausesLeft[player.seat]--;
    const now = Date.now();
    room.pause = { playerId: player.id, name: player.name, seat: player.seat, endsAt: now + MATCH.pauseSeconds * 1000, endableAt: now + MATCH.pauseEndableAfterSeconds * 1000,
      timer: setTimeout(() => endPause(room, null, 'time'), MATCH.pauseSeconds * 1000) };
    applyPause(room);
    log(room, 'paused by player ' + player.id + ' (' + room.pausesLeft[player.seat] + ' pauses left)');
    matchStats.matchPaused(room, player);
    return sendMatch(room, { type: 'paused', paused: true, by: player.name, reason: 'player', time: room.battle.sim.time });
  }
  if (!room.pause) {
    const waiting = [...room.missing.values()].find(gone => !gone.computer);
    if (waiting) return refuse('waiting', 'The battle waits for ' + waiting.name + ' to come back.');
    return;                                    // not paused: nothing to do
  }
  // The player who paused may carry on at once; anyone else once the pause is old enough.
  if (room.pause.playerId !== player.id && Date.now() < room.pause.endableAt) return refuse('too-soon', 'You can end ' + room.pause.name + '\'s pause in ' + secondsLeft(room.pause.endableAt) + ' s.');
  endPause(room, player.name, 'player');
}
// why: 'player' (someone resumed) or 'time' (the pause ran out).
function endPause(room, byName, why) {
  if (!room.pause) return;
  clearTimeout(room.pause.timer); room.pause = null;
  applyPause(room);
  if (room.battle) sendMatch(room, { type: 'paused', paused: battlePaused(room), by: byName, reason: why, time: room.battle.sim.time });
}

/* drops: the battle waits for the player, then the computer takes their seat; they can come back and take it again */
// onPurpose: the player left the battle themselves (not a dropped connection): the computer takes the seat at once.
function seatGone(room, player, onPurpose) {
  if (!commanding(room, player) || room.missing.has(player.seat)) return;      // a spectator going changes nothing
  if (room.proposal) endProposal(room, 'cancelled', null);
  const seat = player.seat, now = Date.now();
  // A pause running now gives way to the wait (the pause it used stays used).
  if (room.pause) { clearTimeout(room.pause.timer); room.pause = null; }
  matchStats.playerDropped(room, player, onPurpose);
  room.missing.set(seat, { playerId: player.id, name: player.name, analyticsId: player.analyticsId, since: now, computer: false, claimable: false, overdue: false,
    takeOverTimer: setTimeout(() => takeOverSeat(room, seat), MATCH.dropWaitSeconds * 1000),
    claimTimer: setTimeout(() => claimableNow(room, seat), MATCH.claimWinAfterSeconds * 1000) });
  applyPause(room);
  sendMatch(room, { type: 'seatLeft', seat, player: player.id, name: player.name, onPurpose: !!onPurpose, time: room.battle.sim.time });
  if (onPurpose) { clearTimeout(room.missing.get(seat).takeOverTimer); takeOverSeat(room, seat); }
}
function takeOverSeat(room, seat) {
  const gone = room.missing.get(seat);
  if (!gone || gone.computer || room.state !== 'battle' || !room.battle) return;
  gone.takeOverTimer = null;
  // With nobody left at a screen the computer would only play itself: the battle waits instead, until someone is back.
  if (!connectedCommanders(room).length) { gone.overdue = true; return; }
  gone.computer = true; gone.overdue = false;
  room.battle.takeOver(seat);
  log(room, 'the computer takes over seat ' + seat + ' from player ' + gone.playerId);
  matchStats.computerTookOver(room, gone);
  applyPause(room);
  sendMatch(room, { type: 'takenOver', seat, name: gone.name });
}
// Gone long enough to claim against: by the clock, so a claim does not hang on the claimable timer having fired.
function claimableSeat(room, seat) {
  const gone = room.missing.get(seat);
  if (!gone) return false;
  if (!gone.claimable && Date.now() - gone.since >= MATCH.claimWinAfterSeconds * 1000) gone.claimable = true;
  return gone.claimable;
}
function claimableNow(room, seat) {
  const gone = room.missing.get(seat);
  if (!gone || room.state !== 'battle') return;
  gone.claimTimer = null; gone.claimable = true;
  sendMatch(room, { type: 'claimable', seat, name: gone.name });
}
// A player who had dropped is back in their seat: the computer hands it back and their next view tells everything.
function seatBack(room, player) {
  room.battle.resetView(player.seat);
  const gone = room.missing.get(player.seat);
  if (!gone) return;
  clearTimeout(gone.takeOverTimer); clearTimeout(gone.claimTimer);
  room.missing.delete(player.seat);
  if (gone.computer) room.battle.handBack(player.seat);
  log(room, 'player ' + player.id + ' is back in seat ' + player.seat + (gone.computer ? ', taken back from the computer' : ''));
  matchStats.playerRejoined(room, player, gone.computer);
  // Seats whose wait ran out while nobody was here go to the computer now.
  for (const [seat, other] of room.missing) if (other.overdue) takeOverSeat(room, seat);
  applyPause(room);
  sendMatch(room, { type: 'seatBack', seat: player.seat, name: player.name, fromComputer: gone.computer });
}
// The other side's player has been gone long enough: a commander may end the battle as their side's win.
function claimWin(room, player) {
  if (!mayAct(room, player, 'claim the win')) return;
  const side = room.seats[player.seat].side;
  // Every person of the other side must have been gone long enough (one of two teammates leaving is not a win).
  const theirPeople = room.seats.map((seat, index) => index).filter(index => room.seats[index].side !== side && room.seats[index].kind === 'person');
  const absentAll = theirPeople.length && theirPeople.every(index => room.missing.has(index) && claimableSeat(room, index));
  const absent = absentAll ? [theirPeople[0], room.missing.get(theirPeople[0])] : null;
  if (!absent) return sendTo(player, { type: 'error', code: 'cannot-claim', message: 'You can claim the win only when your opponent has been gone for ' + Math.round(MATCH.claimWinAfterSeconds / 60) + ' minutes.' });
  touch(room);
  log(room, 'player ' + player.id + ' claims the win: player ' + absent[1].playerId + ' has left');
  const names = theirPeople.map(index => room.missing.get(index).name);
  const everyone = names.length > 1 ? names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1] : names[0];
  room.battle.claimWin(side, player.name, everyone, player.seat);
}

/* speed: fixed from the lobby; a change mid-match needs everyone at their screens to accept it */
function proposeSpeed(room, player, value) {
  if (!mayAct(room, player, 'change the speed')) return;
  const speed = speedFrom(value, null);
  const refuse = (code, text) => sendTo(player, { type: 'error', code, message: text, match: matchState(room) });
  if (speed === null) return refuse('bad-message', 'No such speed.');
  if (speed === room.speed) return refuse('same-speed', 'The battle already runs at that speed.');
  if (room.proposal) return refuse('proposal-open', 'A speed change is already waiting for an answer.');
  if (tooBusyFor(room, speed)) return refuse('server-busy', 'The game server is too busy for ' + speed + 'x just now. Try again later.');
  touch(room);
  if (connectedCommanders(room).length <= 1) return changeSpeed(room, speed, player.name);
  room.proposal = { speed, playerId: player.id, name: player.name, seat: player.seat, accepted: new Set([player.id]), endsAt: Date.now() + MATCH.speedProposalSeconds * 1000,
    timer: setTimeout(() => endProposal(room, 'lapsed', null), MATCH.speedProposalSeconds * 1000) };
  sendMatch(room, { type: 'speedProposal', speed, by: player.name, seat: player.seat });
}
function answerSpeed(room, player, accept) {
  const proposal = room.proposal;
  if (!proposal || room.state !== 'battle' || !connectedCommanders(room).includes(player)) return;
  touch(room);
  if (!accept) return endProposal(room, 'declined', player.name);
  proposal.accepted.add(player.id);
  if (connectedCommanders(room).every(voter => proposal.accepted.has(voter.id))) {
    clearTimeout(proposal.timer); room.proposal = null;
    changeSpeed(room, proposal.speed, proposal.name);
  } else sendMatch(room, { type: 'speedProposal', speed: proposal.speed, by: proposal.name, seat: proposal.seat });
}
// outcome: 'declined' (by someone), 'lapsed' (no answer in time) or 'cancelled' (a player dropped).
function endProposal(room, outcome, byName) {
  const proposal = room.proposal; if (!proposal) return;
  clearTimeout(proposal.timer); room.proposal = null;
  sendMatch(room, { type: 'speedProposalEnded', outcome, speed: proposal.speed, by: byName, askedBy: proposal.name });
}
// reason 'server': the server slowed the battle down because it could not keep up (checkLoad).
function changeSpeed(room, speed, byName, reason) {
  const before = room.speed;
  room.speed = speed; room.battle.setSpeed(speed);
  if (room.share != null) room.share *= speed / before;
  matchStats.speedChanged(room, speed);
  log(room, 'speed now ' + speed + ' (' + room.battle.viewsPerSecond + ' views a second)');
  sendMatch(room, Object.assign({ type: 'speedChanged', speed, by: byName, viewsPerSecond: room.battle.viewsPerSecond }, reason ? { reason } : {}));
}

/* coming back: a player who dropped (or reloaded the page) takes their seat again with their token */
function rejoinRoom(connection, message) {
  const room = rooms.get(cleanCode(message.code));
  if (!room) return sendError(connection, 'no-room', 'That battle is no longer on the server: it has ended, or the server restarted.');
  const tokens = (Array.isArray(message.tokens) ? message.tokens : [message.token]).filter(token => typeof token === 'string').slice(0, 8);
  const owners = [...room.players.values()].filter(player => tokens.some(token => sameToken(token, player.token)));
  // A player whose seat is free to take back; or, with takeOver (the same tab after a reload), one still connected.
  const player = owners.find(owner => !owner.connection) || (message.takeOver === true ? owners[0] : null);
  if (!player) {
    if (room.state === 'lobby' && !owners.length) return joinRoom(connection, message);     // nobody keeps a lobby seat: join afresh
    return sendError(connection, owners.length ? 'in-use' : 'bad-token', owners.length ? 'You are already in this battle in another window or tab.' : 'That seat is not yours to take back.');
  }
  if (player.connection) {
    // The same player on a new connection (a reload, a new network) before the server saw the old one go: it is let go.
    const old = player.connection;
    old.room = null; old.player = null;
    old.send(encode({ type: 'closed', why: 'This battle was opened in another window' }));
    if (old.close) old.close();
  }
  player.connection = connection; connection.room = room; connection.player = player;
  if (connection.analyticsId) player.analyticsId = connection.analyticsId;
  room.emptySince = null; touch(room);
  log(room, 'player ' + player.id + ' rejoined (' + room.state + ')');
  sendTo(player, { type: 'joined', code: room.code, player: player.id, host: room.hostId === player.id, token: player.token, seed: room.seed, version: VERSION, rejoined: true });
  if (room.state === 'battle' && room.battle) {
    sendTo(player, startMessage(room, player, true));
    if (commanding(room, player)) seatBack(room, player); else room.battle.resetWatcher(player.id);
  } else if (room.state === 'ended' && room.battle) {
    sendTo(player, startMessage(room, player, true));
    const end = room.battle.endMessageFor();
    if (end) sendTo(player, end);
  } else sendLobby(room);
}

/* ---------- the front door for room messages ---------- */
// Every message after hello comes here. Anything a client can trigger is inside try/catch, in index.js.
function handle(connection, message) {
  if (message.type === 'create' || message.type === 'join' || message.type === 'rejoin') {
    if (connection.room) return sendError(connection, 'in-room', 'You are already in a room. Leave it first.');
    return message.type === 'create' ? createRoom(connection, message) : message.type === 'join' ? joinRoom(connection, message) : rejoinRoom(connection, message);
  }
  if (message.type === 'ping') return connection.send(encode({ type: 'pong', at: message.at }));
  const room = connection.room, player = connection.player;
  if (!room || !player) return sendError(connection, 'not-in-room', 'Create or join a room first.');
  switch (message.type) {
    case 'leave': return disconnect(connection, 'left');
    case 'order': return giveOrder(room, player, connection, message);
    case 'pause': return requestPause(room, player, message.paused !== false);
    case 'speed': return proposeSpeed(room, player, message.speed);
    case 'speedAnswer': return answerSpeed(room, player, message.accept === true);
    case 'claimWin': return claimWin(room, player);
    case 'watch': return watch(room, player, message);
  }
  if (room.state !== 'lobby' && room.state !== 'countdown') return sendError(connection, 'wrong-state', 'The battle has already started.');
  touch(room);
  if (message.type === 'settings') return changeSettings(room, player, message);
  if (message.type === 'seat') return changeSeat(room, player, message);
  if (message.type === 'addSeat') return addSeat(room, player, message);
  if (message.type === 'removeSeat') return removeSeat(room, player, message);
  if (message.type === 'sit') return sit(room, player, message);
  if (message.type === 'ready') return setReady(room, player, message.ready !== false);
}

/* ---------- housekeeping ---------- */
// Closes rooms nobody has used for a while, and battles everyone has left.
// A battle with anyone still connected, playing or watching, is in use however quiet it is (multiplayer playtest
// 12-14: a co-op battle was closed mid-fight after 10 minutes without an order); it counts as used up to now, so
// the idle time starts when the last person leaves.
function sweep() {
  const now = Date.now();
  for (const room of [...rooms.values()]) {
    if (room.state === 'battle' && room.battleStartedAt && now - room.battleStartedAt > settings.maxBattleSeconds * 1000) {
      closeRoom(room, 'The battle reached the time limit of ' + Math.round(settings.maxBattleSeconds / 3600) + ' hours', 'time limit'); continue;
    }
    if (room.state === 'battle' && [...room.players.values()].some(player => player.connection)) { touch(room); continue; }
    if (now - room.lastActivity > settings.roomIdleSeconds * 1000) closeRoom(room, 'Nobody did anything for ' + Math.round(settings.roomIdleSeconds / 60) + ' minutes');
    else if (room.state === 'battle' && room.emptySince && ![...room.players.values()].some(player => player.connection) && room.seats.some(seat => seat.kind === 'person')
      && now - room.emptySince > settings.roomIdleSeconds * 1000 / 5) closeRoom(room, 'Everyone left');
  }
}

/* ---------- keeping up: a server too busy for a battle's speed slows it down ---------- */
// The share of the server's thread each battle used since the last look (ticks and views), and all of them together.
let serverShare = 0;
function checkLoad() {
  const now = Date.now(), running = [];
  let total = 0;
  for (const room of rooms.values()) {
    if (room.state !== 'battle' || !room.battle) continue;
    const measure = room.battle.measure, mark = { at: now, busyMs: measure.tickMs + measure.viewMs, dropped: measure.droppedTicks, ticks: measure.tickCount };
    const last = room.loadMark; room.loadMark = mark;
    if (!last || now - last.at < Math.min(5, settings.sweepSeconds / 2) * 1000) continue;
    const seconds = (now - last.at) / 1000;
    room.share = (mark.busyMs - last.busyMs) / 1000 / seconds;
    total += room.share;
    const handled = mark.ticks - last.ticks + mark.dropped - last.dropped;
    running.push({ room, behind: handled > 0 ? (mark.dropped - last.dropped) / handled : 0 });
  }
  serverShare = total;
  const slowed = new Set();
  for (const entry of running) if (entry.behind > settings.load.droppedTickShare && slowDown(entry.room)) slowed.add(entry.room);
  if (total > settings.load.cpuBudget) {
    const fastest = running.map(entry => entry.room).filter(room => !slowed.has(room) && room.speed > 1).sort((first, second) => second.speed - first.speed || second.share - first.share)[0];
    if (fastest) slowDown(fastest);
  }
}
// One speed down, not below 1x. Returns true if it changed.
function slowDown(room) {
  const slower = settings.speeds.filter(speed => speed >= 1 && speed < room.speed).pop();
  if (!slower || room.state !== 'battle' || !room.battle) return false;
  if (room.proposal) endProposal(room, 'cancelled', null);
  log(room, 'the server cannot keep up at ' + room.speed + 'x (' + Math.round(serverShare * 100) + '% busy)');
  changeSpeed(room, slower, null, 'server');
  return true;
}
// Would running this battle at `speed` take the server past its budget? Judged from what it used at its own speed.
function tooBusyFor(room, speed) {
  if (speed <= room.speed || room.share == null) return false;
  return serverShare - room.share + room.share * speed / room.speed > settings.load.cpuBudget;
}

setInterval(() => { sweep(); checkLoad(); matchStats.checkHealth(rooms); }, settings.sweepSeconds * 1000).unref();

// Numbers for /stats and the load test: no codes, names or anything a stranger could use.
function stats() {
  const list = [...rooms.values()];
  return {
    rooms: list.length,
    battles: list.filter(room => room.state === 'battle').length,
    players: list.reduce((total, room) => total + [...room.players.values()].filter(player => player.connection).length, 0),
    battleNumbers: list.filter(room => room.battle).map(room => {
      const measure = room.battle.measure, seconds = Math.max(0.001, (Date.now() - measure.since) / 1000);
      const viewers = settings.measureComputerViews ? room.seats.length : Math.max(1, room.seats.filter(seat => seat.kind === 'person').length);
      return { gameTime: room.battle.sim.time, ticks: measure.tickCount, msPerTick: measure.tickMs / Math.max(1, measure.tickCount), worstTickMs: measure.worstTickMs,
        viewBytes: measure.viewBytes / Math.max(1, measure.viewCount), deflatedViewBytes: measure.deflatedBytes / Math.max(1, measure.deflatedSamples),
        msPerView: measure.viewMs / Math.max(1, measure.viewCount), bytesPerSecondPerPlayer: measure.viewBytes / seconds / viewers, droppedTicks: measure.droppedTicks };
    }),
  };
}

// The server is stopping (a new version is being deployed, or the machine is going to sleep): every room is closed
// with a message saying so, so no page waits for a battle that is gone. Battles are not kept through a restart.
function closeAll(why) { for (const room of [...rooms.values()]) closeRoom(room, why, 'server restart'); }

module.exports = { handle, disconnect, stats, closeAll, roomCount: () => rooms.size, sendError };
