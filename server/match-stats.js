// What the server tells PostHog about rooms and matches (analytics.js sends it): rooms made and joined, matches
// started and ended with their result, totals and heat map (src/sim/metrics.js), and the match's health (drops,
// rejoins, computer takeovers, pauses, speed changes, lag) and the server's load. rooms.js calls these at each
// moment; nothing here changes a room or a battle, and nothing here can throw into it.
//
// Each match sends one "match ended" event with no person (the match itself), and one "player match ended" for
// each person who played it, under the anonymous ID their page sent (none if they turned statistics off).
const analytics = require('./analytics');
const settings = require('./settings');
const { VERSION, loadRules } = require('./game-code');

analytics.setCommon({ game_version: VERSION, server: true });

const safely = work => { try { work(); } catch (problem) { console.error('analytics:', problem && problem.message); } };
const Sim = () => loadRules().Sim;
const playerId = player => player ? player.analyticsId || null : null;
const peopleIn = room => [...room.players.values()];
// The match's health counts, kept on the room while the battle runs.
const health = room => room.matchHealth || (room.matchHealth = { drops: 0, rejoins: 0, takeovers: 0, pauses: 0, speedChanges: 0, startedAt: Date.now(), reported: false, lagReportedAt: 0, lastDroppedTicks: 0 });

// What every event about a room's match says: the map, the mode and the settings.
function matchProperties(room) {
  const seats = room.seats.map(seat => ({ side: seat.side, kind: seat.kind }));
  return {
    seed: room.seed, mode: Sim().matchMode(seats), seats: seats.length,
    west_people: seats.filter(seat => seat.side === 0 && seat.kind === 'person').length, east_people: seats.filter(seat => seat.side === 1 && seat.kind === 'person').length,
    computer_seats: seats.filter(seat => seat.kind === 'computer').length, speed: room.speed, points: room.points, network: true,
    west_nation: room.nations ? room.nations[0] : null, east_nation: room.nations ? room.nations[1] : null,
  };
}
const roomCounts = rooms => ({ concurrent_rooms: rooms.size, concurrent_matches: [...rooms.values()].filter(room => room.state === 'battle').length });

function roomCreated(room, player, rooms) {
  safely(() => analytics.capture('room created', playerId(player), Object.assign({ seed: room.seed, speed: room.speed }, roomCounts(rooms))));
}
function roomJoined(room, player) {
  safely(() => analytics.capture('room joined', playerId(player), { players: room.players.size }));
}
function matchStarted(room, rooms) {
  safely(() => {
    room.matchHealth = null; health(room);
    const properties = Object.assign(matchProperties(room), roomCounts(rooms));
    analytics.capture('match started', null, properties);
    for (const player of peopleIn(room)) if (playerId(player)) {
      const seat = player.seat != null ? room.seats[player.seat] : null;
      analytics.capture('player match started', playerId(player), Object.assign({}, properties, { side: seat ? Sim().sideName(seat.side) : 'watching' }));
    }
  });
}

// endReason: 'wipe-out', 'mutual ruin' or 'claim win' when the battle finished; 'abandoned' (everyone left, or nobody
// did anything), 'server restart' or 'server error' when the room closed first. Sent once a match.
function matchEnded(room, endReason) {
  safely(() => {
    const record = health(room);
    if (!room.battle || record.reported) return;
    record.reported = true;
    const battle = room.battle, sim = battle.sim, finished = sim.winner !== null;
    const winner = finished && (sim.winner === 0 || sim.winner === 1) ? sim.winner : null;
    const properties = Object.assign(matchProperties(room), battle.matchSummary(), {
      end_reason: endReason, winner: Sim().sideName(winner), real_minutes: Math.round((Date.now() - record.startedAt) / 6000) / 10,
      drops: record.drops, rejoins: record.rejoins, computer_takeovers: record.takeovers, pauses: record.pauses, speed_changes: record.speedChanges,
      worst_tick_ms: Math.round(battle.measure.worstTickMs), dropped_ticks: battle.measure.droppedTicks,
      player_ids: peopleIn(room).map(playerId).filter(Boolean),
    });
    analytics.capture('match ended', null, properties);
    // Each person's own result, without the heat map (it is on the match's event).
    const personal = Object.fromEntries(Object.entries(properties).filter(([name]) => !name.startsWith('heat_') && name !== 'player_ids'));
    for (const player of peopleIn(room)) if (playerId(player)) {
      const seat = player.seat != null && room.seats[player.seat] && room.seats[player.seat].playerId === player.id ? room.seats[player.seat] : null;
      const result = !seat ? 'watched' : !finished ? 'abandoned' : winner === null ? 'draw' : winner === seat.side ? 'won' : 'lost';
      analytics.capture('player match ended', playerId(player), Object.assign({}, personal, { side: seat ? Sim().sideName(seat.side) : 'watching', result,
        taken_over_by_computer: !!(seat && room.missing.get(player.seat) && room.missing.get(player.seat).computer) }));
    }
  });
}

// The match's health, as it happens.
function playerDropped(room, player, onPurpose) {
  safely(() => { health(room).drops++; analytics.capture('player dropped', playerId(player), { on_purpose: !!onPurpose, game_minutes: Math.round(room.battle.sim.time / 6) / 10, mode: matchProperties(room).mode }); });
}
function playerRejoined(room, player, fromComputer) {
  safely(() => { health(room).rejoins++; analytics.capture('player rejoined', playerId(player), { from_computer: !!fromComputer, state: room.state }); });
}
function computerTookOver(room, gone) {
  safely(() => { health(room).takeovers++; analytics.capture('computer took over', gone.analyticsId || null, { game_minutes: Math.round(room.battle.sim.time / 6) / 10 }); });
}
function matchPaused(room, player) {
  safely(() => { health(room).pauses++; analytics.capture('match paused', playerId(player), { game_minutes: Math.round(room.battle.sim.time / 6) / 10 }); });
}
function speedChanged(room, speed) {
  safely(() => { health(room).speedChanges++; analytics.capture('match speed changed', null, { speed, seed: room.seed }); });
}
function lobbyLeft(room, player) {
  safely(() => analytics.capture('lobby left', playerId(player), { players_left: room.players.size, state: room.state }));
}

// Looked at every sweep (rooms.js): a battle whose ticks run slow or were dropped reports lag, at most once every
// LAG_EVERY_MS a room; and the server's load, at most once every LOAD_EVERY_MS while any room is open.
const LAG_EVERY_MS = 5 * 60 * 1000, LOAD_EVERY_MS = 5 * 60 * 1000, SLOW_TICK_MS = 25;
let loadReportedAt = 0;
function checkHealth(rooms) {
  safely(() => {
    const now = Date.now();
    for (const room of rooms.values()) {
      if (room.state !== 'battle' || !room.battle) continue;
      const record = health(room), measure = room.battle.measure, averageMs = measure.tickMs / Math.max(1, measure.tickCount);
      const newlyDropped = measure.droppedTicks - record.lastDroppedTicks;
      if ((newlyDropped > 0 || averageMs > SLOW_TICK_MS) && now - record.lagReportedAt > LAG_EVERY_MS) {
        record.lagReportedAt = now; record.lastDroppedTicks = measure.droppedTicks;
        analytics.capture('server lag', null, Object.assign({ average_tick_ms: Math.round(averageMs * 10) / 10, worst_tick_ms: Math.round(measure.worstTickMs), dropped_ticks: newlyDropped, speed: room.speed }, roomCounts(rooms)));
      }
    }
    if (rooms.size && now - loadReportedAt > LOAD_EVERY_MS) {
      loadReportedAt = now;
      const players = [...rooms.values()].reduce((total, room) => total + [...room.players.values()].filter(player => player.connection).length, 0);
      analytics.capture('server load', null, Object.assign({ players, memory_mb: Math.round(process.memoryUsage().rss / 1048576), max_rooms: settings.maxRooms }, roomCounts(rooms)));
    }
  });
}

module.exports = { roomCreated, roomJoined, matchStarted, matchEnded, playerDropped, playerRejoined, computerTookOver, matchPaused, speedChanged, lobbyLeft, checkHealth };
