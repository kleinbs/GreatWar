// One battle on the server: the sim and any computer players for a room, the fixed-rate tick loop, the views each
// player is sent, the orders they give, pause, and the end of the match. The room (rooms.js) owns the players and
// their connections; a battle only reaches them through the `send` function it is given.
const zlib = require('zlib');
const settings = require('./settings');
const { loadRules } = require('./game-code');
const { encode } = require('./protocol');

const TICK = 1 / settings.ticksPerSecond;

// seats: [{ side, kind: 'person' | 'computer' }] in seat order (seat n is sim.seats[n]); any number a side.
// points: 'shared' (one purse a side) or 'separate' (each seat its own; see src/sim/seats.js).
// front, month: the front whose ground the map grows and the time of year (src/sim/nations.js).
// send(seatIndex, text): sends an already-encoded message to the person in that seat, if connected;
//   returns the bytes sent, or 0 when nobody got it.
// onEnd(): called once, after the end message went out.
// wantsView(seatIndex) (optional): false when nobody is there to get that seat's view (a dropped player): it is not
//   built at all, and the player starts again from a full view when they come back (resetView).
// watchers() (optional): the spectators to send views to now, [{ id, side }]: each gets the view of the side it
//   watches (that side's shared sight), with its own memory; sendWatcher(id, text) sends one an encoded message.
function createBattle({ seed, speed, seats, points, front, month, send, onEnd, log, wantsView, watchers, sendWatcher }) {
  const { Sim, AI } = loadRules();
  // The room's seats become the sim's seats: who fights for which side. Each side's starting armies are dealt
  // out between its seats.
  const sim = Sim.create(seed, { seats: seats.map(seat => ({ side: seat.side })), points: points === 'separate' ? 'separate' : 'shared', front, month });
  // The computer players: one for each computer seat, and one for each person's seat it has taken over (takeOver).
  const computers = [];
  seats.forEach((seat, index) => { if (seat.kind === 'computer') computers.push(AI.create(sim, seat.side, index)); });
  // Each seat's view memory (Sim.viewFor): what that player has already been told, so marks and events go once and
  // what they saw of the enemy's works is remembered as seen. A new {} whenever the player connects again (resetView).
  const seatStates = seats.map(() => ({ memory: {} }));
  // Each spectator's view memory, by player id: { side, memory }. Watching another side starts it again.
  const watcherStates = new Map();
  const watcherState = (id, side) => {
    let state = watcherStates.get(id);
    if (!state || state.side !== side) { state = { side, memory: {} }; watcherStates.set(id, state); }
    return state;
  };
  const viewOf = (side, seatState) => Sim.viewFor(sim, side, seatState.memory);
  // The match's statistics and heat map (src/sim/metrics.js), looked at once a second of game time; kept beside the
  // battle, never in it.
  const tracker = Sim.metricsTracker();

  const battle = {
    sim, Sim, speed, paused: false, ended: false, ticks: 0, viewsPerSecond: settings.viewsPerSecondFor(speed),
    claimed: null,       // { side, by, absent }: the battle was won by a claim, the other side having left
    // Measurements, written to the log and to /stats.
    measure: { tickMs: 0, tickCount: 0, worstTickMs: 0, viewMs: 0, viewCount: 0, viewBytes: 0, deflatedBytes: 0, deflatedSamples: 0, droppedTicks: 0, since: Date.now() },
  };
  let timer = null, lastWake = 0, owedTicks = 0, viewClock = 0, logClock = Date.now();

  function runTick() {
    const started = process.hrtime.bigint();
    for (const computer of computers) AI.update(computer, TICK);
    Sim.step(sim, TICK);
    battle.ticks++;
    if (battle.ticks % settings.ticksPerSecond === 0) Sim.trackMetrics(tracker, sim);
    const spent = Number(process.hrtime.bigint() - started) / 1e6;
    battle.measure.tickMs += spent; battle.measure.tickCount++;
    if (spent > battle.measure.worstTickMs) battle.measure.worstTickMs = spent;
  }

  function sendViews() {
    seats.forEach((seat, index) => {
      const forPerson = seat.kind === 'person';
      if (!forPerson && !settings.measureComputerViews) return;
      if (forPerson && wantsView && !wantsView(index)) return;
      const started = process.hrtime.bigint();
      const text = '{"type":"view","tick":' + battle.ticks + ',"view":' + JSON.stringify(viewOf(seat.side, seatStates[index])) + '}';
      battle.measure.viewMs += Number(process.hrtime.bigint() - started) / 1e6;
      battle.measure.viewCount++; battle.measure.viewBytes += text.length;
      // Now and then, how small the view packs (the socket deflates every message).
      if (battle.measure.viewCount % 20 === 1) { battle.measure.deflatedBytes += zlib.deflateRawSync(text).length; battle.measure.deflatedSamples++; }
      if (forPerson) send(index, text);
    });
    // Spectators: the view of the side each one watches, never an order of their own.
    if (watchers && sendWatcher) for (const watcher of watchers()) {
      const text = '{"type":"view","tick":' + battle.ticks + ',"view":' + JSON.stringify(viewOf(watcher.side, watcherState(watcher.id, watcher.side))) + '}';
      sendWatcher(watcher.id, text);
    }
  }

  function wake() {
    try {
      const now = Date.now();
      const elapsed = (now - lastWake) / 1000; lastWake = now;
      if (battle.paused || battle.ended) { owedTicks = 0; }
      else {
        owedTicks += elapsed * settings.ticksPerSecond * battle.speed;
        let done = 0;
        while (owedTicks >= 1 && done < settings.maxTicksPerWake && sim.winner === null) { runTick(); owedTicks -= 1; done++; }
        if (owedTicks >= 1) { battle.measure.droppedTicks += Math.floor(owedTicks); owedTicks = 0; }   // too far behind: let the rest go
      }
      viewClock += elapsed;
      if (viewClock >= 1 / battle.viewsPerSecond || sim.winner !== null) { viewClock = 0; sendViews(); }
      if (sim.winner !== null && !battle.ended) finish();
      if (now - logClock >= settings.logEverySeconds * 1000) { logClock = now; log(summary()); }
    } catch (problem) {
      // A broken tick must not take the server down: the room ends its battle and says why.
      log('battle loop failed: ' + (problem && problem.stack || problem));
      battle.ended = true; stop(); onEnd({ failed: true });
    }
  }

  let endFacts = null;      // what every end message says: the winner, the clock, the stats, the strength left
  function finish() {
    battle.ended = true; stop();
    let stats = null;
    try { stats = JSON.parse(JSON.stringify(Sim.battleStats(sim))); } catch (problem) { log('battleStats failed: ' + problem); }
    Sim.trackMetrics(tracker, sim);
    // The heat map goes to every page as short text (Sim.encodeHeat), for the end card.
    const heat = { cell: tracker.heat.cell, columns: tracker.heat.columns, rows: tracker.heat.rows };
    for (const layer of Sim.HEAT_LAYERS) heat[layer] = Sim.encodeHeat(tracker.heat, layer);
    endFacts = { winner: sim.winner, time: sim.time, stats, strength: [Sim.strength(sim, 0), Sim.strength(sim, 1)], claimed: battle.claimed, heat };
    // The full reveal: every unit on the field, both sides, now that the fog no longer matters. Each person's (and
    // each spectator's) reveal of their own side goes on from what they were already sent; the other side's is whole.
    const whole = [0, 1].map(side => viewOf(side, { memory: {} }));
    const endFor = (side, state) => encode(Object.assign({ type: 'end' }, endFacts, { reveal: whole.map((view, other) => other === side ? viewOf(side, state) : view) }));
    seats.forEach((seat, index) => { if (seat.kind === 'person' && (!wantsView || wantsView(index))) send(index, endFor(seat.side, seatStates[index])); });
    if (watchers && sendWatcher) for (const watcher of watchers()) sendWatcher(watcher.id, endFor(watcher.side, watcherState(watcher.id, watcher.side)));
    log(summary() + ' ended, winner ' + sim.winner + (battle.claimed ? ' (claimed: the other side left)' : ''));
    onEnd({ failed: false });
  }
  // The end again, for a player who comes back after it: their page starts from nothing, so the reveal is whole.
  function endMessageFor() {
    if (!endFacts) return null;
    return encode(Object.assign({ type: 'end' }, endFacts, { reveal: [0, 1].map(side => viewOf(side, { memory: {} })) }));
  }

  function start() {
    lastWake = Date.now();
    timer = setInterval(wake, settings.wakeEveryMs);
  }
  function stop() { if (timer) clearInterval(timer); timer = null; }

  // An order from the person in `seat`. Returns { ok, why }. The seat comes from the connection, never the message.
  function order(seat, givenOrder) {
    if (battle.ended) return { ok: false, why: 'The battle is over' };
    if (battle.paused) return { ok: false, why: 'The battle is paused' };
    const result = Sim.command(sim, seat, givenOrder);
    if (!result) {
      // The store says why it would not sell (the page shows the same reason on its buttons).
      const side = sim.seats[seat] && sim.seats[seat].side;
      const why = givenOrder.type === 'buy' && side != null ? Sim.cantBuy(sim, side, givenOrder.item) : '';
      return { ok: false, why: typeof why === 'string' && why ? why : 'Refused' };
    }
    if (result.ok === false) return { ok: false, why: typeof result.why === 'string' ? result.why : 'Refused' };
    return { ok: true, answer: answerOf(result) };
  }
  // What an order made, for the page that gave it (its own units only): the unit bought, the plan made, the
  // trenches a reshaped one joined. Nothing at all for most orders.
  function answerOf(result) {
    if (!result || typeof result !== 'object') return null;
    if (result.plan && result.plan.id != null) return { plan: result.plan.id };
    if (Array.isArray(result.joins)) return { joins: result.joins.map(join => String(join.name || '')).slice(0, 8) };
    if (Number.isInteger(result.id)) return { unit: result.id };
    return null;
  }
  // The player in a seat starts again from nothing (a new connection): their next view tells everything they may know.
  function resetView(seatIndex) { if (seatStates[seatIndex]) seatStates[seatIndex].memory = {}; }
  // A spectator starts again from nothing (a new connection), or has gone.
  function resetWatcher(id) { watcherStates.delete(id); }

  // The computer takes a person's seat (they have been gone too long), with the game's own computer opponent, which
  // plays under the same fog and gives the same orders a player can. handBack gives the seat back to the person.
  function takeOver(seatIndex) {
    if (!seats[seatIndex] || computers.some(computer => computer.seat === seatIndex)) return;
    computers.push(AI.create(sim, seats[seatIndex].side, seatIndex));
  }
  function handBack(seatIndex) {
    for (let i = computers.length - 1; i >= 0; i--) if (computers[i].seat === seatIndex && seats[seatIndex].kind === 'person') computers.splice(i, 1);
  }
  const computerPlays = seatIndex => computers.some(computer => computer.seat === seatIndex);
  // The other side has left for good: `side` wins now. The end goes out at the next wake.
  // by: who claimed (name), bySeat: their seat; absent: everyone of the other side who left ("Anna and Lee").
  function claimWin(side, by, absent, bySeat) {
    if (battle.ended || sim.winner !== null) return false;
    battle.claimed = { side, by, bySeat, absent };
    sim.winner = side;
    return true;
  }
  function setSpeed(newSpeed) { battle.speed = newSpeed; battle.viewsPerSecond = settings.viewsPerSecondFor(newSpeed); }

  function summary() {
    const measure = battle.measure;
    const seconds = Math.max(0.001, (Date.now() - measure.since) / 1000);
    const people = seats.filter(seat => seat.kind === 'person').length || 1;
    return 'game time ' + sim.time.toFixed(0) + ' s, ' + (measure.tickMs / Math.max(1, measure.tickCount)).toFixed(2) + ' ms a tick (worst ' + measure.worstTickMs.toFixed(1) + '), ' +
      (measure.viewBytes / Math.max(1, measure.viewCount) / 1024).toFixed(1) + ' KB a view (' + (measure.deflatedBytes / Math.max(1, measure.deflatedSamples) / 1024).toFixed(1) + ' KB deflated), ' +
      (measure.viewMs / Math.max(1, measure.viewCount)).toFixed(2) + ' ms to build a view, ' + (measure.viewBytes / seconds / 1024 / (settings.measureComputerViews ? seats.length : people)).toFixed(1) + ' KB/s a player' +
      (measure.droppedTicks ? ', ' + measure.droppedTicks + ' ticks dropped' : '');
  }

  // The match's totals and heat map for the statistics (rooms.js sends them), at any moment: at the end, or when the
  // room closes with the battle unfinished.
  function matchSummary() { try { Sim.trackMetrics(tracker, sim); return Sim.matchSummary(sim, tracker); } catch (problem) { log('matchSummary failed: ' + problem); return {}; } }
  Object.assign(battle, { matchSummary, start, stop, order, summary, resetView, takeOver, handBack, computerPlays, claimWin, resetWatcher, setSpeed, endMessageFor, setPaused: paused => { battle.paused = !!paused; } });
  return battle;
}

module.exports = { createBattle };
