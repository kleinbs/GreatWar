  // FILE sim/metrics.js : the play statistics sent to PostHog at the end of a match (ui/analytics.js for single player,
  // server/analytics.js for network battles). Reads the battle only; it changes no rule and keeps nothing in `sim`,
  // so the fingerprint is unchanged. What it needs to remember between ticks (who held the railway, which armies
  // were dug in) lives in a tracker the caller keeps beside the battle.

  // A tracker for one battle. Call trackMetrics(tracker, sim) now and then (once a second is plenty).
  // The heat map: where the fighting was, on a coarse grid over the map (HEAT_CELL world units a cell, 64 x 40 on the
  // 3,200 x 2,000 map). Three layers: men killed (dots, 10 men each), shell bursts, and charging (a charging party's
  // dots, once a second). ui/heat-map.js draws it; it goes with the match-ended event as text (encodeHeat).
  const HEAT_CELL = 50, HEAT_LAYERS = ['deaths', 'shells', 'charges'];
  // How much each counts towards the one glow drawn: a man killed, a shell burst, a charging man for a second (guesses).
  const HEAT_WEIGHTS = { deaths: 1, shells: 0.6, charges: 0.02 };
  const heatSize = () => ({ columns: Math.ceil(C.W / HEAT_CELL), rows: Math.ceil(C.H / HEAT_CELL) });
  function newHeat() {
    const { columns, rows } = heatSize(), heat = { cell: HEAT_CELL, columns, rows };
    for (const layer of HEAT_LAYERS) heat[layer] = new Array(columns * rows).fill(0);
    return heat;
  }
  function addHeat(heat, layer, x, y, amount) {
    const column = Math.floor(x / heat.cell), row = Math.floor(y / heat.cell);
    if (column < 0 || row < 0 || column >= heat.columns || row >= heat.rows || !(amount > 0)) return;
    heat[layer][row * heat.columns + column] += amount;
  }
  // A layer as short text: "cell.count" pairs in base 36 for the cells that have any, joined by commas
  // ("1k.3,1l.12" is cell 56 with 3 and cell 57 with 38). Counts are rounded to whole numbers.
  function encodeHeat(heat, layer) {
    const parts = [];
    heat[layer].forEach((count, cell) => { const whole = Math.round(count); if (whole > 0) parts.push(cell.toString(36) + '.' + whole.toString(36)); });
    return parts.join(',');
  }
  function decodeHeat(text, columns, rows) {
    const grid = new Array(columns * rows).fill(0);
    for (const part of String(text || '').split(',')) { const [cell, count] = part.split('.'); const index = parseInt(cell, 36); if (index >= 0 && index < grid.length) grid[index] += parseInt(count, 36) || 0; }
    return grid;
  }

  function metricsTracker() { return { lastTime: 0, railSeconds: [0, 0, 0], digIns: [0, 0], dug: new Set(), heat: newHeat(), impactCursor: 0 }; }
  function trackMetrics(tracker, sim) {
    const since = tracker.lastTime, dt = Math.max(0, sim.time - since); tracker.lastTime = sim.time;
    // Men and shells since the last look: corpses and bursts carry the time they fell.
    for (let i = sim.corpses.length - 1; i >= 0 && sim.corpses[i].t > since; i--) addHeat(tracker.heat, 'deaths', sim.corpses[i].x, sim.corpses[i].y, 1);
    for (; tracker.impactCursor < sim.impacts.length; tracker.impactCursor++) { const impact = sim.impacts[tracker.impactCursor]; if (!impact.crash) addHeat(tracker.heat, 'shells', impact.x, impact.y, 1); }   // never trimmed: a cursor
    for (const army of sim.armies) if (army.alive && army.charge && army.charge.phase !== 'retreat') addHeat(tracker.heat, 'charges', army.x, army.y, army.dots.length * Math.min(dt, 2));
    const owner = sim.rail && (sim.rail.owner === 0 || sim.rail.owner === 1) ? sim.rail.owner : 2;   // 2: nobody
    tracker.railSeconds[owner] += dt;
    // An army counts once each time it digs in.
    const dugNow = new Set();
    for (const army of sim.armies) if (army.alive && army.entrenched) {
      dugNow.add(army.id);
      if (!tracker.dug.has(army.id)) tracker.digIns[army.side]++;
    }
    tracker.dug = dugNow;
  }

  // How the match was set up: '1v1', '2v2', '2v1', 'vs computer' (people on one side only), 'co-op vs computer'
  // (two or more people on one side, only the computer on the other), or 'computer only'.
  // seats: [{ side, kind: 'person' | 'computer' }].
  function matchMode(seats) {
    const people = [0, 1].map(side => seats.filter(seat => seat.side === side && seat.kind === 'person').length);
    if (people[0] && people[1]) return people[0] + 'v' + people[1];
    const most = Math.max(people[0], people[1]);
    return most === 0 ? 'computer only' : most === 1 ? 'vs computer' : 'co-op vs computer';
  }

  // The totals of a match, flat, with plain names, for one analytics event. `tracker` may be null.
  function matchSummary(sim, tracker) {
    const totals = {}, lost = sim.stats.lost, side = ['west', 'east'];
    const round = value => Math.round(value);
    [0, 1].forEach(index => {
      const tally = lost[index], name = side[index];
      totals[name + '_men_lost'] = tally.men * C.MEN_PER_DOT;
      totals[name + '_men_standing'] = strength(sim, index) * C.MEN_PER_DOT;
      totals[name + '_charges'] = tally.charges;
      totals[name + '_charges_won'] = tally.chargesWon;
      totals[name + '_offensives'] = tally.offensives;
      totals[name + '_armies_broken'] = tally.armies;
      totals[name + '_guns_bought'] = sim.gunsBought[index];
      totals[name + '_guns_lost'] = tally.guns;
      totals[name + '_planes_bought'] = sim.planesBought[index];
      totals[name + '_planes_lost'] = tally.planes;
      totals[name + '_armies_bought'] = sim.armiesBought[index];
      totals[name + '_points_spent'] = round(tally.spent);
      totals[name + '_points_earned'] = pointsEarned(sim, index);
      if (tracker) totals[name + '_dig_ins'] = tracker.digIns[index];
    });
    // (12-19) The front and month: a seed makes a different map on each front, so the heat-map viewer needs the front.
    if (sim.front) totals.front = sim.front;
    if (sim.month) totals.month = sim.month;
    if (tracker) {
      const held = tracker.railSeconds, all = held[0] + held[1] + held[2];
      totals.railway_west_share = all ? round(held[0] / all * 100) / 100 : 0;
      totals.railway_east_share = all ? round(held[1] / all * 100) / 100 : 0;
    }
    totals.men_lost = totals.west_men_lost + totals.east_men_lost;
    totals.charges = totals.west_charges + totals.east_charges;
    totals.game_minutes = round(sim.time / 6) / 10;
    if (tracker) {
      // The heat map, to be drawn again (or added up over many matches) from the seed: tools/heat-maps.html.
      totals.heat_columns = tracker.heat.columns; totals.heat_rows = tracker.heat.rows; totals.heat_cell = tracker.heat.cell;
      totals.map_width = C.W; totals.map_height = C.H;
      for (const layer of HEAT_LAYERS) totals['heat_' + layer] = encodeHeat(tracker.heat, layer);
    }
    return totals;
  }
  // How a finished battle ended: 'wipe-out' (one side's armies are all destroyed) or 'mutual ruin' (both at once).
  const endReason = sim => sim.winner === 0 || sim.winner === 1 ? 'wipe-out' : sim.winner === -1 ? 'mutual ruin' : 'unfinished';
  const sideName = side => side === 0 ? 'west' : side === 1 ? 'east' : 'none';
