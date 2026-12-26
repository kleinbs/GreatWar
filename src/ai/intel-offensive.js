  // FILE ai/intel-offensive.js : what the computer knows under fog, scouting forward, planned offensives and defending a trench.
  // The computer plays under the same fog as the player. It knows of an enemy army only while one of its
  // own units, roads or aircraft can see it. One that slips out of sight is remembered where it was last
  // seen, until that spot is seen empty or the memory is four minutes old.
  function knownFoes(ai) {
    const sim = ai.sim, memory = ai.mem = ai.mem || new Map(), sight = sim.sight && sim.sight[ai.side], known = [];
    for (const foe of sim.armies) if (foe.side !== ai.side && foe.alive && foe.body.length && Sim.sees(sim, ai.side, foe)) { memory.set(foe.id, { live: foe, t: sim.time }); known.push(foe); }
    for (const [id, record] of memory) {
      if (record.t === sim.time) continue;
      if (record.live) {
        // Just lost sight of it: keep a picture of it as it was.
        const foe = record.live;
        record.ghost = Object.assign({}, foe, { ghost: true, body: foe.body.map(point => ({ x: point.x, y: point.y })), dots: foe.dots.map(dot => ({ x: dot.x, y: dot.y })), firing: false, charge: null, near: null, suppression: 0, ai: {} });
        record.live = null;
      }
      const ghost = record.ghost;
      if (sim.time - record.t > 240 || (sight && Sim.seen(sight, ghost.x, ghost.y))) { memory.delete(id); continue; }
      known.push(ghost);
    }
    return known;
  }
  // No enemy seen or remembered: feel forward along the roads until something turns up.
  function explore(ai, mine) {
    const sim = ai.sim, forward = ai.side === 1 ? -1 : 1;
    // A scout looks ahead of the armies for them.
    for (const plane of sim.planes) if (plane.alive && ownedBy(ai, plane) && plane.kind === 'scout' && plane.state !== 'returning' && !(plane.state === 'landed' && plane.next)) {
      let x = 0, y = 0, count = 0; for (const army of mine) { x += army.x; y += army.y; count++; }
      const targetX = Math.max(300, Math.min(C.W - 300, x / count + forward * 900));
      if (!plane.order || Sim.dist(plane.order.x, plane.order.y, targetX, y / count) > 400) sendOrder('planeTo', plane, { x: targetX, y: y / count });
    }
    for (const army of mine) {
      if (army.parent || army.charge || army.leaving > 0 || army.order || army.digging) continue;
      // An army dug in at a town stays to hold it. Any other comes out and moves on.
      if (army.entrenched) { if (![...sim.towns, ...sim.depots, ...(sim.peaks || [])].some(place => Sim.dist(place.x, place.y, army.x, army.y) < Sim.holdRadius(place))) sendOrder('entrench', army); continue; }
      const town = pickTown(ai, army, mine, []);
      if (town) { army.ai.town = town.id; (army.ai.townTried = army.ai.townTried || {})[town.id] = sim.time + 120; sendOrder('orderMove', army, { x: town.x - forward * 60, y: town.y, digIn: true }); continue; }
      const x = Math.max(260, Math.min(C.W - 260, army.x + forward * 500));
      if (Math.abs(x - army.x) < 60) continue;                                 // at the far edge: nothing more to do
      let nearestRoad = sim.roads[0];
      for (const candidate of sim.roads) if (Math.abs(Sim.roadY(candidate, x) - army.y) < Math.abs(Sim.roadY(nearestRoad, x) - army.y)) nearestRoad = candidate;
      // Keep the armies spread out as they started, drifting toward the nearest road only a little.
      sendOrder('orderMove', army, { x, y: army.y + (Sim.roadY(nearestRoad, x) - army.y) * 0.15 });
    }
  }

  // Lay a planned offensive against the weakest enemy trench it can see, or watch over the one under way.
  function offensive(ai, holding, foes, stalemate) {
    const sim = ai.sim, side = ai.side, livePlans = Sim.plansOf(sim, side).filter(plan => plan.seat == null || plan.seat === ai.seat);   // its own plans, not a teammate's
    // Before zero hour it calls an attack off if the target has been reinforced or its guns are being knocked out.
    if (livePlans.length && sim.time - (ai.planCheck || 0) > 3) {
      ai.planCheck = sim.time;
      for (const plan of livePlans) {
        if (plan.phase !== 'moving' && plan.phase !== 'barrage') continue;
        const target = foes.find(foe => foe.id === plan.target && !foe.ghost);
        if (target && plan.startDefenders && target.dots.length > plan.startDefenders * 1.4 + 20) sendOrder('planCancel', null, { why: 'the enemy reinforced the trench', plan: plan.id });
        else if (plan.guns.filter(gunId => { const gun = sim.guns.find(candidate => candidate.id === gunId); return gun && gun.hp < 50 && sim.time - (gun.shelled || -99) < 6; }).length >= 2) sendOrder('planCancel', null, { why: 'our guns are being shelled', plan: plan.id });
      }
    }
    if (!stalemate || ai.dugFor < 40 || Sim.planBlock(sim, side) || sim.time < (ai.planLook || 0)) return;
    ai.planLook = sim.time + 5;
    const fitToAttack = army => army.entrenched && !army.ai.raid && !Sim.detOf(sim, army) && army.dots.length >= 150;
    let best = null;
    for (const foe of foes) {
      if (foe.ghost || !foe.entrenched || livePlans.some(q => q.target === foe.id)) continue;
      const assault = holding.filter(army => fitToAttack(army) && !Sim.planWhy(sim, side, foe, army, 'assault') && Sim.canChargeAt(sim, army, foe))   // (12-25) none that a river keeps from charging
        .sort((p, q) => Sim.bodyDist(p, foe).d - Sim.bodyDist(q, foe).d).slice(0, 2);
      if (!assault.length) continue;
      let x = 0, y = 0; for (const army of assault) { x += army.x; y += army.y; } x /= assault.length; y /= assault.length;
      const stretch = Sim.makeStretch(foe, x, y);
      // No attack across open river: the men cannot cross it. Over a standing bridge, yes (playtest 14): a bridgehead is worth taking.
      if (Sim.waterBetween(sim, x, y, stretch.x, stretch.y) && !Sim.bridgeAssault(sim, { x, y }, stretch)) continue;
      const spec = assaultSpec(ai, foe, assault, stretch);
      const forecast = Sim.planForecast(sim, side, spec);
      if (!forecast || forecast.word === 'poor') continue;
      // The weakest stretch: thinly held, worn, no bunkers.
      // A trench holding a bridge is worth more than any other: taking it opens the crossing.
      const onBridge = Sim.crossings(sim).some(bridge => bridge.owner === foe.side && Sim.dist(bridge.x, bridge.y, foe.x, foe.y) < C.BRIDGE_HOLD + 120);
      // (12-19) So is one holding a summit: taking it takes the observation post.
      const onPeak = (sim.peaks || []).some(peak => Sim.dist(peak.x, peak.y, foe.x, foe.y) < C.SUMMIT_HOLD + 120);
      const score = forecast.score * (foe.bunker ? 0.8 : 1) * (foe.reinforced ? 0.85 : 1) * (2 - Sim.trenchHold(foe)) * (onBridge ? 1.6 : 1) * (onPeak ? 1.6 : 1);
      if (!best || score > best.score) best = { score: score, spec, foe };
    }
    if (!best) return;
    // A follow-up army, if one is out of the fighting: it makes for the nearest depot or town the computer does not hold, if one is near.
    const foe = best.foe, assault = best.spec.assault;
    const reserve = holding.filter(army => !assault.includes(army.id) && !army.ai.raid && (!army.intel.near || army.intel.nearDist > 700) && !Sim.planWhy(sim, side, foe, army, 'follow'))[0];
    if (reserve) {
      best.spec.follow = reserve.id;
      const sites = sim.towns.map(target => ({ x: target.x, y: target.y, owner: placeAsSeen(ai, target, 't' + target.id).owner })).concat(sim.depots.map(depot => ({ x: depot.x, y: depot.y, owner: placeAsSeen(ai, depot, 'd' + depot.id).owner })), Sim.crossings(sim).filter(bridge => bridge.known[side]).map(bridge => ({ x: bridge.x, y: bridge.y, owner: bridge.owner })), (sim.peaks || []).map(peak => ({ x: peak.x, y: peak.y, owner: placeAsSeen(ai, peak, 'p' + peak.id).owner })));
      const goal = sites.filter(target => target.owner !== side && Sim.dist(target.x, target.y, foe.x, foe.y) < 700).sort((p, q) => Sim.dist(p.x, p.y, foe.x, foe.y) - Sim.dist(q.x, q.y, foe.x, foe.y))[0];
      if (goal) best.spec.followTo = { x: goal.x, y: goal.y };
    }
    const result = sendOrder('planOffensive', null, { spec: best.spec });
    if (result.ok) result.plan.startDefenders = foe.dots.length;
  }
  // The plan for an assault on a stretch of an enemy trench: the guns in reach, a scout if one is up, and the barrage.
  function assaultSpec(ai, foe, assault, stretch) {
    const sim = ai.sim;
    const guns = sim.guns.filter(gun => gun.alive && ownedBy(ai, gun) && gun.ammo >= 6 && !Sim.unitPlan(sim, gun) && Sim.dist(gun.x, gun.y, stretch.x, stretch.y) < Sim.gunRange(sim, gun, stretch.x, stretch.y) + 600).map(gun => gun.id);
    const scout = sim.planes.find(plane => plane.alive && ownedBy(ai, plane) && plane.kind === 'scout' && plane.state !== 'returning' && !Sim.unitPlan(sim, plane));
    // Hurricane on a worn, unwired trench; Long only against wire it has seen; Standard otherwise.
    const barrage = (foe.wire || 0) > 0.3 ? 'long' : foe.trench < 0.7 && (foe.wire || 0) < 0.1 ? 'hurricane' : 'standard';
    return { target: foe.id, stretch, assault: assault.map(army => army.id), guns, scout: scout ? scout.id : null, barrage, ai: true };
  }
  // (Brian 12-25) Storm the enemy trench at the far end of a bridge, from our end of it: a planned offensive over the
  // bridge with the armies dug in at our end (up to two), aimed at the stretch facing the bridge. Called by bridgeStep
  // once there are enough men at our end. Not while another plan of ours is in the way or one already targets that trench.
  function bridgeStorm(ai, near, far, mine, foes) {
    const sim = ai.sim, side = ai.side;
    if (Sim.planBlock(sim, side) || sim.time < (ai.nextBridgeStorm || 0)) return false;
    ai.nextBridgeStorm = sim.time + 30;
    const target = foes.filter(foe => !foe.ghost && foe.entrenched).sort((first, second) => foeDist([first], far.x, far.y) - foeDist([second], far.x, far.y))[0];
    if (!target || foeDist([target], far.x, far.y) > C.AI_BRIDGEHEAD_CLEAR || Sim.plansOf(sim, side).some(plan => plan.target === target.id)) return false;
    const assault = mine.filter(army => army.entrenched && !army.engineer && !army.ai.raid && !Sim.detOf(sim, army) && !Sim.unitPlan(sim, army) && army.dots.length >= 150
      && army.body.some(point => Sim.dist(point.x, point.y, near.x, near.y) < C.AI_BRIDGE_MASS) && !Sim.planWhy(sim, side, target, army, 'assault') && Sim.canChargeAt(sim, army, target))
      .sort((first, second) => second.dots.length - first.dots.length).slice(0, 2);
    if (!assault.length) return false;
    const stretch = Sim.makeStretch(target, near.x, near.y);
    if (Sim.waterBetween(sim, near.x, near.y, stretch.x, stretch.y) && !Sim.bridgeAssault(sim, near, stretch)) return false;
    const spec = assaultSpec(ai, target, assault, stretch), forecast = Sim.planForecast(sim, side, spec);
    if (!forecast || forecast.word === 'poor') return false;
    const result = sendOrder('planOffensive', null, { spec });
    if (result.ok) result.plan.startDefenders = target.dots.length;
    return !!result.ok;
  }
  // One of its trenches is under concentrated fire: bunkers if it can pay, and two batteries turned on the enemy guns it can see.
  function defend(ai, mine) {
    const sim = ai.sim, side = ai.side;
    for (const army of mine) {
      if (!army.concWarn || sim.time - army.concWarn > 5 || army.ai.concDone === army.concWarn) continue;
      army.ai.concDone = army.concWarn;
      const theirs = sim.guns.filter(gun => gun.alive && gun.side !== side && gun.state === 'deployed' && Sim.sees(sim, side, gun));
      let assigned = 0;
      for (const gun of sim.guns) if (gun.alive && ownedBy(ai, gun) && gun.state === 'deployed' && !Sim.unitPlan(sim, gun) && assigned < 2) {
        const enemyGun = theirs.filter(enemyGun => Sim.gunReach(sim, gun, enemyGun.x, enemyGun.y)).sort((first, second) => Sim.dist(gun.x, gun.y, first.x, first.y) - Sim.dist(gun.x, gun.y, second.x, second.y))[0];
        if (enemyGun) { gun.ai.counterBatteryUntil = sim.time + 60; gun.ai.counterBatteryGun = enemyGun.id; gun.ai.aimed = -99; assigned++; }
      }
    }
  }

