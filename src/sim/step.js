  // FILE sim/step.js : step(): advances the whole battle by one tick, calling every system in order.
  function step(sim, dt) {
    if (sim.winner !== null) return;
    const living = sim.armies.filter(army => army.alive);
    for (const army of living) { computeBody(army); army.hillHeight = armyHeight(sim, army); army.wood = armyWood(sim, army); }
    for (const army of living) {
      army.near = null; army.nearDist = Infinity; army.nearPt = null;
      // The nearest enemy battery, too: infantry fights guns it runs into like any other enemy.
      army.gunNear = null; army.gunDist = Infinity;
      for (const gun of sim.guns) if (gun.alive && gun.side !== army.side) { let closest = Infinity; for (const point of army.body) { const distance = dist(gun.x, gun.y, point.x, point.y); if (distance < closest) closest = distance; } if (closest < army.gunDist) { army.gunDist = closest; army.gunNear = gun; } }
      for (const other of living) if (other.side !== army.side) {
        const closest = bodyDist(army, other);
        if (closest.d < army.nearDist) { army.nearDist = closest.d; army.near = other; army.nearPt = closest.pt; }
      }
    }
    for (const army of living) if (army.alive) updateState(sim, army, dt);
    for (const army of living) if (army.alive) updateDots(army, dt);
    interceptReinforcements(sim);
    for (const army of living) { army.flanked = !!army.flankedNow; army.flankedNow = false; army.rear = !!army.rearNow; army.rearNow = false; }
    for (const army of living) if (army.alive) fire(sim, army, dt);
    for (const army of living) { army.flanked = army.flanked || !!army.flankedNow; army.rear = army.rear || !!army.rearNow; if (army.alive) applyLosses(sim, army); }
    for (const army of living) if (army.alive) reface(sim, army, dt);
    updateStamina(sim, living, dt);
    updateSight(sim);
    updatePlans(sim, dt);
    updateGuns(sim, dt);
    updateConvoys(sim, dt);
    updateEngineers(sim, dt);
    updatePlanes(sim, dt);
    for (const army of living) if (army.alive) {
      if (army.suppression) { army.suppression *= Math.exp(-dt / C.SUPP_DECAY); if (army.suppression < 0.01) army.suppression = 0; }
      // A wrecked trench is rebuilt slowly, and only once the charges have stopped for a while.
      if (army.entrenched && army.trench < 1 && sim.time - (army.hitAt || -999) > C.TRENCH_REST) army.trench = Math.min(1, army.trench + (1 - C.TRENCH_FLOOR) * dt / C.TRENCH_REPAIR);
      // Short supply grinds an army down: the more of its roads are cut, the faster it wastes away.
      const supplier = army.parent ? armyById(sim, army.parent) || army : army;
      army.supplyShortfall = supplier && supplier.supplyShare != null ? Math.max(0, 1 - supplier.supplyShare) : 0;
      if (army.supplyShortfall > 0) {
        army.pendingSupplyLoss += C.GRIND * army.supplyShortfall * army.dots.length * dt;
        while (army.pendingSupplyLoss >= 1 && army.dots.length > 1) {
          army.pendingSupplyLoss -= 1;
          const d = army.dots.splice(Math.floor(sim.rand() * army.dots.length), 1)[0];
          sim.corpses.push({ x: d.x, y: d.y, side: army.side, t: sim.time });
        }
        if (army.dots.length <= Math.max(5, C.BREAK_FRAC * army.startDots)) applyLosses(sim, army);
      }
    }
    sim.time += dt;
    updateRoads(sim);
    if (!sim.railAt || sim.time - sim.railAt >= 0.5) { sim.railAt = sim.time; updateRail(sim); }
    // A supply train runs in along the track ahead of each reinforcement, for every side that holds the railway.
    for (const side of [0, 1]) {
      if (!sim.rail.held[side] || sim.nextReinf - sim.time > C.TRAIN_TIME || sim.trains.some(train => train.side === side && train.due === sim.nextReinf)) continue;
      // One train to each depot it holds, from whichever end of the line is nearer.
      for (const d of sim.depots) if (d.owner === side && d.pays) sim.trains.push({ side, end: d.y < C.H / 2 ? 0 : C.H, y: d.y, t0: sim.time, t1: sim.nextReinf, due: sim.nextReinf });
    }
    for (let i = sim.trains.length - 1; i >= 0; i--) if (sim.time > sim.trains[i].t1 + C.TRAIN_TIME + 6) sim.trains.splice(i, 1);
    if (sim.time >= sim.nextReinf) { sim.nextReinf += C.REINF_EVERY; reinforce(sim, 0); reinforce(sim, 1); }
    // A side with nothing left but engineers has lost: the engineers are not an army.
    const side0Alive = sim.armies.some(army => army.alive && army.side === 0 && !army.engineer), side1Alive = sim.armies.some(army => army.alive && army.side === 1 && !army.engineer);
    if (!side0Alive || !side1Alive) sim.winner = side0Alive ? 0 : side1Alive ? 1 : -1;
  }

