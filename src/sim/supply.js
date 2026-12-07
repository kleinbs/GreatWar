  // FILE sim/supply.js : supply roads, cutting them, reinforcement convoys and intercepting them.
  /* ---------- supply ---------- */

  // A road runs straight from edge to edge and only bends to go round a hill. It is laid as a row of
  // points: each one that lands on a slope slides downhill, sideways, until the road is back on low ground.
  function layRoad(sim, r) {
    // Cheapest way across, column by column: climbing costs dearly, straying from the straight line a little.
    const N = Math.round(C.W / 40) + 1, M = Math.round(C.H / 20) + 1, j0 = Math.round(r.y0 / 20), j1 = Math.round(r.y1 / 20);
    let cost = new Array(M).fill(Infinity); cost[j0] = 0;
    const from = [];
    for (let i = 1; i < N; i++) {
      const next = new Array(M).fill(Infinity), back = new Array(M).fill(-1);
      for (let j = 3; j < M - 3; j++) {
        const up = Math.max(0, heightAt(sim, i * 40, j * 20) - C.ROAD_HILL);
        let here = 1 + up * 25 + Math.abs(j - (j0 + (j1 - j0) * i / (N - 1))) * 0.03;
        // Two roads may cross, but they do not run side by side as one track.
        for (const o of sim.roads) if (o !== r && o.ys) { const d = Math.abs(j * 20 - o.ys[i]); if (d < C.ROAD_APART) here += 4 * (1 - d / C.ROAD_APART); }
        for (let d = -3; d <= 3; d++) {
          const k = j + d; if (k < 0 || k >= M || cost[k] === Infinity) continue;
          const c = cost[k] + Math.hypot(40, d * 20) / 40 * here;
          if (c < next[j]) { next[j] = c; back[j] = k; }
        }
      }
      from.push(back); cost = next;
    }
    const ys = new Array(N); let j = j1;
    for (let i = N - 1; i >= 0; i--) { ys[i] = j * 20; if (i > 0) j = from[i - 1][j]; }
    for (let pass = 0; pass < 6; pass++) for (let i = 1; i < N - 1; i++) ys[i] = ys[i] * 0.5 + (ys[i - 1] + ys[i + 1]) * 0.25;
    r.ys = ys;
  }
  function roadY(r, x) {
    if (!r.ys) return r.y0;
    const t = clamp(x / 40, 0, r.ys.length - 1), i = Math.min(r.ys.length - 2, Math.floor(t));
    return r.ys[i] + (r.ys[i + 1] - r.ys[i]) * (t - i);
  }

  // Is this road blocked for this army? Yes when an enemy formation sits on the road
  // between the army and its side's map edge, where the off-map supply base is.
  function roadBlocked(sim, r, a) {
    for (const e of sim.armies) if (e.alive && e.side !== a.side && !e.charge) for (const p of e.body) {
      if (Math.abs(p.y - roadY(r, p.x)) < C.ROAD_BLOCK && (a.side === 0 ? p.x < a.x : p.x > a.x)) return true;
    }
    return false;
  }
  // Each army keeps its own list of open roads. A road shows as cut for the side when any army has lost it.
  function updateRoads(sim) {
    for (const r of sim.roads) { r.cut[0] = false; r.cut[1] = false; }
    for (const a of sim.armies) if (a.alive) {
      a.roads = sim.roads.filter(r => { const b = roadBlocked(sim, r, a); if (b) r.cut[a.side] = true; return !b; });
    }
    for (const side of [0, 1]) sim.roadsOpen[side] = sim.roads.filter(r => !r.cut[side]).length;
  }

  // Each convoy brings every army up to REINF_DOTS, scaled down by the share of its roads that are cut.
  function reinforce(sim, side) {
    let total = 0, short = 0;
    for (const a of sim.armies) if (a.alive && a.side === side && !a.parent) {
      const open = a.roads || sim.roads;
      if (open.length < sim.roads.length) short++;
      const per = Math.round(C.REINF_DOTS * railBonus(sim, side) * open.length / sim.roads.length);
      const out = detOf(sim, a);
      const add = Math.min(per, C.MAX_ARMY - a.dots.length - (out ? out.dots.length : 0));
      if (add <= 0) continue;
      let road = open[0];
      for (const r of open) if (Math.abs(roadY(r, a.x) - a.y) < Math.abs(roadY(road, a.x) - a.y)) road = r;
      for (let k = 0; k < add; k++) {
        const x = side === 0 ? 4 - k * 5 : C.W - 4 + k * 5;   // they come up the road in a file
        a.dots.push({ x, y: roadY(road, x), jx: sim.rand() - 0.5, jy: sim.rand() - 0.5, via: road, reinf: true });
      }
      total += add;
    }
    // Towns pay their holder with every convoy.
    const towns = sim.towns.filter(t => t.owner === side).length;
    sim.points[side] += towns * C.TOWN_POINTS;
    if (total || short) sim.events.push({ t: sim.time, side, text: 'reinforcements: +' + (total * C.MEN_PER_DOT) + ' troops' + (railBonus(sim, side) > 1 ? ' (doubled by the railway)' : '') + (short ? ' (' + short + (short === 1 ? ' army has' : ' armies have') + ' roads cut)' : '') });
  }

  function nearOwnLine(a, x, y) {
    const b = a.body;
    for (let i = 0; i < b.length; i++) if (pointSeg(x, y, b[i], b[Math.min(i + 1, b.length - 1)]) < C.OWN_LINE) return true;
    return false;
  }
  // Reinforcements still on their way are helpless: any that run into an enemy formation are destroyed.
  function interceptReinforcements(sim) {
    for (const a of sim.armies) if (a.alive) {
      let lost = 0;
      for (let i = a.dots.length - 1; i >= 0; i--) {
        const d = a.dots[i];
        if (d.reinf && enemyClear(sim, a.side, d.x, d.y, true) < C.INTERCEPT && !nearOwnLine(a, d.x, d.y)) {
          a.dots.splice(i, 1); lost++;
          sim.corpses.push({ x: d.x, y: d.y, side: a.side, t: sim.time });
        }
      }
      if (lost) {
        a.cutOff = (a.cutOff || 0) + lost;
        if (!a.cutOffAt || sim.time - a.cutOffAt > 8) { a.cutOffAt = sim.time; sim.events.push({ t: sim.time, side: a.side, text: 'reinforcements for ' + a.name + ' ran into the enemy and were destroyed' }); }
      }
    }
  }

