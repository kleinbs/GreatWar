  // FILE sim/step.js : step(): advances the whole battle by one tick, calling every system in order.
  function step(sim, dt) {
    if (sim.winner !== null) return;
    const living = sim.armies.filter(army => army.alive);
    for (const army of living) { capBend(army); fitToBanks(sim, army); }   // no spikes; lines and trenches stop at a river bank
    for (const army of living) if (army.charge) keepPartyClear(sim, army);   // chargers never cut an enemy line they are not fighting in
    for (const army of living) { computeBody(army); army.hillHeight = armyHeight(sim, army); army.wood = armyWood(sim, army); army.rubble = armyRuins(sim, army); army.stream = armyStream(sim, army); if (sim.marsh) army.marsh = armyMarsh(sim, army); if (sim.snow) army.snow = armySnow(sim, army); if (sim.heightGrid) army.rock = armyRock(sim, army); }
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
    for (const army of living) if (army.alive) {
      const oldX = army.x, oldY = army.y, oldFacing = army.facing, oldWidth = army.width, oldMode = army.mode;
      updateState(sim, army, dt);
      keepOutOfRivers(sim, army, oldX, oldY);          // no army walks into a river, and no line stands in one
      if (oldMode === 'line') holdShortOfEnemy(sim, army, oldX, oldY, oldFacing, oldWidth);
    }
    for (const army of living) if (army.alive) updateDots(army, dt);
    interceptReinforcements(sim);
    for (const army of living) { army.flanked = !!army.flankedNow; army.flankedNow = false; army.rear = !!army.rearNow; army.rearNow = false; }
    for (const army of living) if (army.alive) fire(sim, army, dt);
    for (const army of living) { army.flanked = army.flanked || !!army.flankedNow; army.rear = army.rear || !!army.rearNow; if (army.alive) applyLosses(sim, army); }
    for (const army of living) if (army.alive) reface(sim, army, dt);
    for (const army of living) if (army.alive) { fitToBanks(sim, army); capBend(army); }   // after any wheel: lines and trenches stop at a river bank, no spikes
    updateStamina(sim, living, dt);
    updateSight(sim);
    updatePlans(sim, dt);
    updateGuns(sim, dt);
    updateConvoys(sim, dt);
    updateEngineers(sim, dt);
    updateGarrisons(sim);
    updatePlanes(sim, dt);
    for (const army of living) if (army.alive) {
      if (army.suppression) { army.suppression *= Math.exp(-dt / C.SUPP_DECAY); if (army.suppression < 0.01) army.suppression = 0; }
      // A wrecked trench is rebuilt slowly, and only once the charges have stopped for a while.
      if (army.entrenched && army.trench < 1 && sim.time - (army.hitAt || -999) > C.TRENCH_REST) army.trench = Math.min(1, army.trench + (1 - C.TRENCH_FLOOR) * dt / C.TRENCH_REPAIR);
      improveTrench(sim, army, dt);
      // Short supply grinds an army down: the more of its roads are cut, the faster it wastes away.
      const supplier = army.parent ? armyById(sim, army.parent) || army : army;
      army.supplyShortfall = supplier && supplier.supplyShare != null ? Math.max(0, 1 - supplier.supplyShare) : 0;
      if (army.supplyShortfall > 0) {
        army.pendingSupplyLoss += C.GRIND * army.supplyShortfall * army.dots.length * dt;
        while (army.pendingSupplyLoss >= 1 && army.dots.length > 1) {
          army.pendingSupplyLoss -= 1;
          const d = army.dots.splice(Math.floor(sim.rand() * army.dots.length), 1)[0]; tallyDeath(sim, army, 'supply');
          sim.corpses.push({ x: d.x, y: d.y, side: army.side, t: sim.time });
        }
        if (army.dots.length <= Math.max(5, C.BREAK_FRAC * army.startDots)) applyLosses(sim, army);
      }
    }
    sim.time += dt;
    updateRoads(sim);
    updateBridges(sim);
    if (!sim.railAt || sim.time - sim.railAt >= 0.5) { sim.railAt = sim.time; updateRail(sim); }
    updateTrains(sim, dt);
    if (sim.time >= sim.nextReinf) { sim.nextReinf += C.REINF_EVERY; reinforce(sim, 0); reinforce(sim, 1); sim.trainsLost = [0, 0]; }
    // A side with nothing left but engineers has lost: the engineers are not an army.
    const side0Alive = sim.armies.some(army => army.alive && army.side === 0 && !army.engineer), side1Alive = sim.armies.some(army => army.alive && army.side === 1 && !army.engineer);
    if (!side0Alive || !side1Alive) sim.winner = side0Alive ? 0 : side1Alive ? 1 : -1;
    shareSeatPoints(sim);           // separate points only: what the side earned this tick, split between its commanders
  }

