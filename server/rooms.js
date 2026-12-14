// Rooms: one battle each, found by a short code. A room has players (the people connected to it) and seats (who
// commands what: a person, the computer, or nobody yet). It starts in the lobby, where the host picks the map seed,
// the speed and who sits where and everyone says they are ready; then a short countdown; then the battle; then the
// end, after which it closes. This file handles every message a client sends once it has said hello.
const settings = require('./settings');
const { VERSION } = require('./game-code');
const { newRoomCode, cleanCode, newToken, newSeed } = require('./codes');
const { cleanName, orderProblem, isId, encode } = require('./protocol');
const { createBattle } = require('./battle');

const rooms = new Map();          // code -> room
let nextPlayerId = 1;
const log = (room, text) => console.log(new Date().toISOString() + ' room ' + (room ? room.code : '-') + ': ' + text);

// The sides seat n fights for: today two seats, west then east. Later a side may have several seats.
const DEFAULT_SEAT_SIDES = [0, 1];
const SEAT_KINDS = new Set(['person', 'computer', 'empty']);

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
    seats: room.seats.map((seat, index) => {
      const player = seat.playerId != null ? room.players.get(seat.playerId) : null;
      return { seat: index, side: seat.side, kind: seat.kind, player: player ? player.id : null, name: player ? player.name : seat.kind === 'computer' ? 'Computer' : null,
        ready: seat.kind === 'computer' || !!(player && player.ready), connected: seat.kind !== 'person' || !!(player && player.connection) };
    }),
    players: [...room.players.values()].map(player => ({ id: player.id, name: player.name, seat: player.seat, ready: player.ready, connected: !!player.connection })),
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
    seats: DEFAULT_SEAT_SIDES.map(side => ({ side, kind: 'empty', playerId: null })),
    players: new Map(), hostId: null, battle: null, countdownTimer: null, closeTimer: null, endMessage: null,
    createdAt: Date.now(), lastActivity: Date.now(), emptySince: null,
  };
  if (wanted.opponent === 'computer') room.seats[1].kind = 'computer';
  rooms.set(code, room);
  const player = addPlayer(room, connection, message.name);
  room.hostId = player.id;
  log(room, 'created by player ' + player.id + ' (' + rooms.size + ' rooms)');
  sendLobby(room);
}

function joinRoom(connection, message) {
  const room = rooms.get(cleanCode(message.code));
  if (!room) return sendError(connection, 'no-room', 'There is no battle with that code. Check the code, or ask for a new invite.');
  if (room.state !== 'lobby') return sendError(connection, 'started', 'That battle has already started.');
  if (room.players.size >= room.seats.length + 2) return sendError(connection, 'room-full', 'That room is full.');
  addPlayer(room, connection, message.name);
  touch(room);
  sendLobby(room);
}

function addPlayer(room, connection, name) {
  const player = { id: nextPlayerId++, name: cleanName(name, 'Player ' + (room.players.size + 1)), connection, token: newToken(), ready: false, seat: null };
  room.players.set(player.id, player);
  connection.room = room; connection.player = player;
  // Sit in the first empty seat, if there is one (the host takes the west, a guest the east).
  const free = room.seats.findIndex(seat => seat.kind === 'empty');
  if (free >= 0) seatPlayer(room, player, free);
  // The token lets this player take their seat back after a dropped connection (milestone 4).
  sendTo(player, { type: 'joined', code: room.code, player: player.id, host: room.hostId === null || room.hostId === player.id, token: player.token, seed: room.seed, version: VERSION });
  return player;
}

function seatPlayer(room, player, seatIndex) {
  if (player.seat != null) { const old = room.seats[player.seat]; if (old && old.playerId === player.id) { old.kind = 'empty'; old.playerId = null; } }
  const seat = room.seats[seatIndex];
  if (seat.kind === 'person' && seat.playerId != null) { const sitting = room.players.get(seat.playerId); if (sitting) sitting.seat = null; }
  seat.kind = 'person'; seat.playerId = player.id; player.seat = seatIndex;
}

// A connection went away (closed, or the player left). In the lobby the player leaves the room; in a battle
// their seat stays theirs, marked disconnected, and the battle goes on (milestone 4: the computer takes over).
function disconnect(connection, why) {
  const room = connection.room, player = connection.player;
  connection.room = null; connection.player = null;
  if (!room || !player) return;
  player.connection = null;
  if (room.state === 'lobby' || room.state === 'countdown') {
    room.players.delete(player.id);
    if (player.seat != null && room.seats[player.seat].playerId === player.id) { room.seats[player.seat].kind = 'empty'; room.seats[player.seat].playerId = null; }
    if (room.hostId === player.id) { const next = room.players.values().next().value; room.hostId = next ? next.id : null; }
    cancelCountdown(room);
    if (!room.players.size) return closeRoom(room, 'Everyone left');
    sendLobby(room);
  } else if (room.state === 'battle') {
    log(room, 'player ' + player.id + ' disconnected (' + why + '); the battle goes on');
    broadcast(room, { type: 'seatLeft', seat: player.seat, player: player.id, name: player.name });
  }
  if (![...room.players.values()].some(other => other.connection)) room.emptySince = Date.now();
}

function closeRoom(room, why) {
  if (!rooms.has(room.code)) return;
  rooms.delete(room.code);
  if (room.battle) room.battle.stop();
  clearTimeout(room.countdownTimer); clearTimeout(room.closeTimer);
  broadcast(room, { type: 'closed', why });
  for (const player of room.players.values()) if (player.connection) { player.connection.room = null; player.connection.player = null; }
  log(room, 'closed: ' + why + ' (' + rooms.size + ' rooms left)');
}

/* ---------- the lobby ---------- */
function changeSettings(room, player, message) {
  if (room.hostId !== player.id) return sendTo(player, { type: 'error', code: 'not-host', message: 'Only the host can change the battle settings.' });
  if (message.seed !== undefined) room.seed = message.seed === null ? newSeed() : seedFrom(message.seed, room.seed);
  if (message.speed !== undefined) room.speed = speedFrom(message.speed, room.speed);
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
function startBattle(room) {
  room.countdownTimer = null;
  if (room.state !== 'countdown' || !rooms.has(room.code)) return;
  room.state = 'battle'; touch(room);
  const seats = room.seats.map(seat => ({ side: seat.side, kind: seat.kind, playerId: seat.playerId }));
  try {
    room.battle = createBattle({
      seed: room.seed, speed: room.speed, seats,
      send: (seatIndex, text) => sendTo(room.players.get(seats[seatIndex].playerId), text),
      onEnd: result => endBattle(room, result),
      log: text => log(room, text),
    });
  } catch (problem) {
    log(room, 'could not start the battle: ' + (problem && problem.stack || problem));
    return closeRoom(room, 'The server could not start the battle');
  }
  const seatList = lobbyState(room).seats;
  for (const player of room.players.values()) {
    const seat = player.seat != null && room.seats[player.seat].playerId === player.id ? player.seat : null;
    sendTo(player, { type: 'start', seed: room.seed, seat, side: seat != null ? room.seats[seat].side : null, speed: room.speed,
      seats: seatList, ticksPerSecond: settings.ticksPerSecond, viewsPerSecond: settings.viewsPerSecond, version: VERSION });
  }
  log(room, 'battle started, seed ' + room.seed + ', speed ' + room.speed + ', seats ' + room.seats.map(seat => seat.kind).join('/'));
  room.battle.start();
}

function endBattle(room, result) {
  room.state = 'ended';
  if (result.failed) return closeRoom(room, 'The battle stopped because of a server error');
  room.closeTimer = setTimeout(() => closeRoom(room, 'The battle is over'), settings.roomEndLingerSeconds * 1000);
}

function giveOrder(room, player, connection, message) {
  const id = isId(message.id) ? message.id : null;
  const ack = (ok, why) => sendTo(player, why ? { type: 'ack', id, ok, why } : { type: 'ack', id, ok });
  if (room.state !== 'battle' || !room.battle) return ack(false, 'The battle has not started');
  if (player.seat == null || room.seats[player.seat].playerId !== player.id) return ack(false, 'You are not commanding anyone');
  if (!connection.orderLimiter.take()) return ack(false, 'Too many orders at once');
  const problem = orderProblem(message.order, room.battle.Sim);
  if (problem) return ack(false, problem);
  touch(room);
  let result;
  try { result = room.battle.order(player.seat, message.order); }
  catch (error) { log(room, 'order ' + message.order.type + ' threw: ' + (error && error.message)); result = { ok: false, why: 'That order could not be carried out' }; }
  if (result.ok && result.answer) sendTo(player, { type: 'ack', id, ok: true, answer: result.answer }); else ack(result.ok, result.why);
}

// For now any seated player may pause or resume (milestone 4 brings limits).
function setPause(room, player, paused) {
  if (room.state !== 'battle' || !room.battle) return sendTo(player, { type: 'error', code: 'wrong-state', message: 'There is no battle to pause.' });
  if (player.seat == null) return sendTo(player, { type: 'error', code: 'not-seated', message: 'Only a commander can pause.' });
  touch(room);
  room.battle.setPaused(paused);
  broadcast(room, { type: 'paused', paused: !!paused, by: player.name, time: room.battle.sim.time });
}

/* ---------- the front door for room messages ---------- */
// Every message after hello comes here. Anything a client can trigger is inside try/catch, in index.js.
function handle(connection, message) {
  if (message.type === 'create' || message.type === 'join') {
    if (connection.room) return sendError(connection, 'in-room', 'You are already in a room. Leave it first.');
    return message.type === 'create' ? createRoom(connection, message) : joinRoom(connection, message);
  }
  if (message.type === 'ping') return connection.send(encode({ type: 'pong', at: message.at }));
  const room = connection.room, player = connection.player;
  if (!room || !player) return sendError(connection, 'not-in-room', 'Create or join a room first.');
  switch (message.type) {
    case 'leave': return disconnect(connection, 'left');
    case 'order': return giveOrder(room, player, connection, message);
    case 'pause': return setPause(room, player, message.paused);
  }
  if (room.state !== 'lobby' && room.state !== 'countdown') return sendError(connection, 'wrong-state', 'The battle has already started.');
  touch(room);
  if (message.type === 'settings') return changeSettings(room, player, message);
  if (message.type === 'seat') return changeSeat(room, player, message);
  if (message.type === 'ready') return setReady(room, player, message.ready !== false);
}

/* ---------- housekeeping ---------- */
// Closes rooms nobody has used for a while, and battles everyone has left.
function sweep() {
  const now = Date.now();
  for (const room of [...rooms.values()]) {
    if (now - room.lastActivity > settings.roomIdleSeconds * 1000) closeRoom(room, 'Nobody did anything for ' + Math.round(settings.roomIdleSeconds / 60) + ' minutes');
    else if (room.state === 'battle' && room.emptySince && ![...room.players.values()].some(player => player.connection) && room.seats.some(seat => seat.kind === 'person')
      && now - room.emptySince > settings.roomIdleSeconds * 1000 / 5) closeRoom(room, 'Everyone left');
  }
}
setInterval(sweep, 15 * 1000).unref();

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

module.exports = { handle, disconnect, stats, roomCount: () => rooms.size, sendError };
