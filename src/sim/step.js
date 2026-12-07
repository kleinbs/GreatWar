  // FILE sim/step.js : step(): advances the whole battle by one tick, calling every system in order.
  function step(sim, dt) {
    if (sim.winner !== null) return;
    const live = sim.armies.filter(a => a.alive);
    for (const a of live) { computeBody(a); a.hgt = armyHeight(sim, a); a.wood = armyWood(sim, a); }
    for (const a of live) {
      a.near = null; a.nearDist = Infinity; a.nearPt = null;
      // The nearest enemy battery, too: infantry fights guns it runs into like any other enemy.
      a.gunNear = null; a.gunDist = Infinity;
      for (const g of sim.guns) if (g.alive && g.side !== a.side) { let r = Infinity; for (const p of a.body) { const q = dist(g.x, g.y, p.x, p.y); if (q < r) r = q; } if (r < a.gunDist) { a.gunDist = r; a.gunNear = g; } }
      for (const b of live) if (b.side !== a.side) {
        const r = bodyDist(a, b);
        if (r.d < a.nearDist) { a.nearDist = r.d; a.near = b; a.nearPt = r.pt; }
      }
    }
    for (const a of live) if (a.alive) updateState(sim, a, dt);
    for (const a of live) if (a.alive) updateDots(a, dt);
    interceptReinforcements(sim);
    for (const a of live) { a.flanked = !!a.flankedNow; a.flankedNow = false; a.rear = !!a.rearNow; a.rearNow = false; }
    for (const a of live) if (a.alive) fire(sim, a, dt);
    for (const a of live) { a.flanked = a.flanked || !!a.flankedNow; a.rear = a.rear || !!a.rearNow; if (a.alive) applyLosses(sim, a); }
    for (const a of live) if (a.alive) reface(sim, a, dt);
    updateStamina(sim, live, dt);
    updateSight(sim);
    updatePlans(sim, dt);
    updateGuns(sim, dt);
    updateConvoys(sim, dt);
    updatePlanes(sim, dt);
    for (const a of live) if (a.alive) {
      if (a.supp) { a.supp *= Math.exp(-dt / C.SUPP_DECAY); if (a.supp < 0.01) a.supp = 0; }
      // A wrecked trench is rebuilt slowly, and only once the charges have stopped for a while.
      if (a.entrenched && a.trench < 1 && sim.time - (a.hitAt || -999) > C.TRENCH_REST) a.trench = Math.min(1, a.trench + (1 - C.TRENCH_FLOOR) * dt / C.TRENCH_REPAIR);
      // Short supply grinds an army down: the more of its roads are cut, the faster it wastes away.
      const src = a.parent ? armyById(sim, a.parent) || a : a;
      const roads = src && src.roads;
      a.short = roads ? 1 - roads.length / sim.roads.length : 0;
      if (a.short > 0) {
        a.grindAcc += C.GRIND * a.short * a.dots.length * dt;
        while (a.grindAcc >= 1 && a.dots.length > 1) {
          a.grindAcc -= 1;
          const d = a.dots.splice(Math.floor(sim.rand() * a.dots.length), 1)[0];
          sim.corpses.push({ x: d.x, y: d.y, side: a.side, t: sim.time });
        }
        if (a.dots.length <= Math.max(5, C.BREAK_FRAC * a.n0)) applyLosses(sim, a);
      }
    }
    sim.time += dt;
    updateRoads(sim);
    if (!sim.railAt || sim.time - sim.railAt >= 0.5) { sim.railAt = sim.time; updateRail(sim); }
    // A supply train runs in along the track ahead of each reinforcement, for every side that holds the railway.
    for (const side of [0, 1]) {
      if (!sim.rail.held[side] || sim.nextReinf - sim.time > C.TRAIN_TIME || sim.trains.some(t => t.side === side && t.due === sim.nextReinf)) continue;
      // One train to each depot it holds, from whichever end of the line is nearer.
      for (const d of sim.depots) if (d.owner === side) sim.trains.push({ side, end: d.y < C.H / 2 ? 0 : C.H, y: d.y, t0: sim.time, t1: sim.nextReinf, due: sim.nextReinf });
    }
    for (let i = sim.trains.length - 1; i >= 0; i--) if (sim.time > sim.trains[i].t1 + C.TRAIN_TIME + 6) sim.trains.splice(i, 1);
    if (sim.time >= sim.nextReinf) { sim.nextReinf += C.REINF_EVERY; reinforce(sim, 0); reinforce(sim, 1); }
    const s0 = sim.armies.some(a => a.alive && a.side === 0), s1 = sim.armies.some(a => a.alive && a.side === 1);
    if (!s0 || !s1) sim.winner = s0 ? 0 : s1 ? 1 : -1;
  }

