  // FILE ai/support.js : battery positions and targets, shopping, aircraft and batteries.
  // A spot for a battery: behind our army that is closest to the enemy, far enough back to be out of
  // rifle range with room to spare, close enough that the enemy is well inside the guns' reach.
  function gunSpot(ai, gun, mine, foes) {
    const sim = ai.sim, back = ai.side === 1 ? 1 : -1;
    let best = null, bestScore = Infinity;
    for (const army of mine) if (!army.parent && army.intel.near) {
      const enemyPoint = army.intel.nearPt || army.intel.near;
      // Two or three batteries spread along the front rather than all behind one army.
      const crowd = sim.guns.filter(otherGun => otherGun.alive && otherGun !== gun && otherGun.side === ai.side && Sim.dist(otherGun.x, otherGun.y, army.x, army.y) < 500).length;
      const score = army.intel.nearDist + crowd * 400;
      if (score < bestScore) { bestScore = score; best = { army, enemyPoint }; }
    }
    if (!best) return null;
    const { army, enemyPoint } = best;
    let dx = army.x - enemyPoint.x, dy = army.y - enemyPoint.y, enemyDist = Math.hypot(dx, dy) || 1;
    dx /= enemyDist; dy /= enemyDist;
    if (dx * back < 0.2) { dx = back; dy = 0; }                  // never in front of our own line
    const want = Math.min(C.GUN_RANGE * 0.72, enemyDist + 330);
    // (12-08) Several spots at that distance and to either side; take the highest ground that still has the enemy well in reach
    // (a hill reaches further and shelters the guns), or else the first that works, as before.
    let first = null, high = null, highScore = 0.08;
    for (const range of [want, want + 120, want + 240, want + 360]) for (const side of [0, -260, 260, -520, 520]) {
      const x = Math.max(60, Math.min(C.W - 60, enemyPoint.x + dx * range - dy * side)), y = Math.max(60, Math.min(C.H - 60, enemyPoint.y + dy * range + dx * side));
      if (foeDist(foes, x, y) <= C.GUN_DANGER + 40) continue;
      if (!Sim.gunGround(sim, x, y)) continue;                     // (12-19) in the mountains only the valley floor, a road or a mule track
      if (Sim.dist(x, y, enemyPoint.x, enemyPoint.y) > Sim.gunRange(sim, { x, y }, enemyPoint.x, enemyPoint.y) * 0.85) continue;
      // Not on top of another of our batteries: one lucky shell should not catch two.
      if (sim.guns.some(otherGun => otherGun.alive && otherGun !== gun && otherGun.side === ai.side && Sim.dist(otherGun.x, otherGun.y, x, y) < 130)) continue;
      if (!first) first = { x, y };
      const height = Sim.heightAt(sim, x, y) - Sim.heightAt(sim, enemyPoint.x, enemyPoint.y);
      if (height > highScore) { highScore = height; high = { x, y }; }
    }
    // (12-19) In the mountains also look along our roads and mule tracks for a spot in reach, as high as can be found:
    // a ridge track with a view over the valley scores highest.
    if (sim.heightGrid && sim.net) {
      const perRoad = sim.netSupply && sim.netSupply[ai.side];
      for (let i = 0; i < sim.net.xs.length; i += 2) {
        const x = sim.net.xs[i], y = sim.net.ys[i];
        if (perRoad && !perRoad.some(reach => reach.quality[i] > 0)) continue;
        const range = Sim.dist(x, y, enemyPoint.x, enemyPoint.y);
        if (range < want - 150 || range > Sim.gunRange(sim, { x, y }, enemyPoint.x, enemyPoint.y) * 0.85 || foeDist(foes, x, y) <= C.GUN_DANGER + 40) continue;
        if ((x - enemyPoint.x) * back < 0) continue;                 // never in front of our own line
        if (sim.guns.some(otherGun => otherGun.alive && otherGun !== gun && otherGun.side === ai.side && Sim.dist(otherGun.x, otherGun.y, x, y) < 130)) continue;
        if (!first) first = { x, y };
        const height = Sim.heightAt(sim, x, y) - Sim.heightAt(sim, enemyPoint.x, enemyPoint.y);
        if (height > highScore) { highScore = height; high = { x, y }; }
      }
    }
    return high || first;
  }
  // What a deployed battery should shell. Troops in the open in reach: leave it to the guns' own choice.
  // An enemy battery firing from not too far off: knock it out. Otherwise wear down the most battered
  // enemy trench in reach, so the raids that follow find it wrecked.
  function gunAim(ai, gun, foes) {
    const sim = ai.sim, inReach = foe => foe.dots.some((dot, i) => i % 9 === 0 && Sim.gunReach(sim, gun, dot.x, dot.y));
    const aimAt = foe => foe.ghost ? { x: foe.x, y: foe.y } : { army: foe.id };      // a line only remembered is shelled where it was last seen
    if (foes.some(foe => !foe.entrenched && !foe.digging && inReach(foe))) return null;
    const counterTarget = sim.guns.filter(enemyGun => enemyGun.alive && enemyGun.side !== ai.side && Sim.sees(sim, ai.side, enemyGun) && enemyGun.state === 'deployed' && sim.time - (enemyGun.shotAt || -99) < 20 && Sim.gunReach(sim, gun, enemyGun.x, enemyGun.y) && Sim.dist(gun.x, gun.y, enemyGun.x, enemyGun.y) < 900)
      .sort((first, second) => Sim.dist(gun.x, gun.y, first.x, first.y) - Sim.dist(gun.x, gun.y, second.x, second.y))[0];
    if (counterTarget) return { gun: counterTarget.id };
    const trench = foes.filter(foe => foe.entrenched && inReach(foe)).sort((first, second) => first.trench - second.trench || Sim.dist(gun.x, gun.y, first.x, first.y) - Sim.dist(gun.x, gun.y, second.x, second.y))[0];
    return trench ? aimAt(trench) : null;
  }
  // The computer's shopping. A scout first, since it cannot see past its own lines without one. Then guns,
  // because guns are what break a trench line, and an army lost is replaced as soon as it can be afforded.
  // Fighters only to answer enemy aircraft it has seen, only two at a time, and fewer the more it has lost.
  function shop(ai, mine, foes) {
    const sim = ai.sim, side = ai.side, canBuy = item => !Sim.cantBuy(sim, side, item, ai.seat), points = Sim.pointsFor(sim, side, ai.seat);
    const planes = sim.planes.filter(plane => plane.alive && plane.side === side);
    const count = kind => planes.filter(p => p.kind === kind).length;
    // Keep count of aircraft lost, so the computer learns not to feed them in.
    for (const kind of ['scout', 'fighter']) {
      const key = kind + 'Had', owned = count(kind);
      if (owned < (ai[key] || 0)) { ai[kind + 'Lost'] = (ai[kind + 'Lost'] || 0) + (ai[key] - owned); ai[kind + 'Wait'] = sim.time + 120 * ai[kind + 'Lost']; }
      ai[key] = owned;
    }
    const armies = mine.filter(army => !army.parent).length, guns = sim.guns.filter(gun => gun.alive && gun.side === side).length;
    // Machine gun crews for armies dug in facing the enemy, once the line is whole and has a couple of batteries: most threatened first.
    // Only with the line whole, so never out of the points it saves for a replacement army.
    if (armies >= 4 && guns >= 2 && points >= C.COST_MG) {
      const front = mine.filter(army => army.entrenched && !army.parent && !army.machineGuns && army.intel.near && army.intel.nearDist < C.CHARGE_RANGE * 1.5 && !Sim.cantFortify(sim, army, 'mg'))
        .sort((one, other) => one.intel.nearDist - other.intel.nearDist);
      if (front.length) { sendOrder('fortify', front[0], { what: 'mg' }); return; }
    }
    // Works for the trenches in the firing line, once there are a few guns: bunkers where the shells are
    // falling, wire where the enemy is close enough to charge. Never the last points needed for an army.
    if (armies >= 4 && guns >= 3) {
      for (const army of mine) if (army.entrenched && !army.parent) {
        if (!army.bunker && sim.time - (army.shelled || -999) < 20 && !Sim.cantFortify(sim, army, 'bunker')) { sendOrder('fortify', army, { what: 'bunker' }); return; }
        if (!(army.wire > 0.4) && army.intel.near && army.intel.nearDist < C.CHARGE_RANGE && points >= C.COST_WIRE + 100 && !Sim.cantFortify(sim, army, 'wire')) { sendOrder('fortify', army, { what: 'wire' }); return; }
      }
    }
    // A fall-back line for every army in a trench: the nearest old trench behind it, well clear of the enemy.
    for (const army of mine) if (army.entrenched && !army.parent && !army.fallback) {
      const back = side === 1 ? 1 : -1; let best = null, bestDist = 1100;
      for (const work of sim.works) { const dist = Sim.dist(work.x, work.y, army.x, army.y); if ((work.x - army.x) * back > 250 && dist < bestDist && foeDist(foes, work.x, work.y) > 500) { bestDist = dist; best = work; } }
      if (best) sendOrder('setFallback', army, { x: best.x, y: best.y });
    }
    if (armies < 4 && canBuy('army')) { sendOrder('buy', null, { item: 'army' }); return; }
    // An engineering company once it has a couple of batteries, a second one with a big army.
    const companies = sim.armies.filter(army => army.alive && army.side === side && army.engineer).length;
    if (guns >= 2 && companies < (armies >= 6 ? 2 : 1) && canBuy('engineers')) { sendOrder('buy', null, { item: 'engineers' }); return; }
    if (!count('scout') && sim.time > (ai.scoutWait || 0) && (ai.scoutLost || 0) < 4 && canBuy('scout')) { sendOrder('buy', null, { item: 'scout' }); return; }
    // Down an army: two batteries to hold the line with, then save for the replacement.
    if (armies < 4 && guns >= 2) return;
    // Past four armies: once it has three batteries it alternates, another army then another battery, up to the limits.
    if (guns >= 3 && armies < C.ARMY_LIMIT && (guns >= C.GUN_MAX || guns - 3 >= (armies - 4) * 2)) {
      if (canBuy('army')) { sendOrder('buy', null, { item: 'army' }); return; }
      if (guns < C.GUN_MAX && points < C.COST_ARMY) return;                 // saving for the army
    }
    if (canBuy('gun')) { sendOrder('buy', null, { item: 'gun' }); return; }
    if (guns < C.GUN_MAX) return;                                        // saving for the next battery
    const theirs = sim.planes.filter(plane => plane.alive && plane.side !== side && plane.state !== 'landed' && Sim.sees(sim, side, plane));
    if (theirs.length) ai.airSeen = sim.time;
    if (sim.time - (ai.airSeen || -999) < 90 && !count('fighter') && sim.time > (ai.fighterWait || 0) && (ai.fighterLost || 0) < 6 && points >= 2 * C.COST_FIGHTER && planes.length + 2 <= C.PLANE_MAX) {
      sendOrder('buy', null, { item: 'fighter' }); sendOrder('buy', null, { item: 'fighter' }); return;
    }
    // (12-08) One fighter to strafe the enemy's supply columns, once the guns are bought and points are to spare.
    if (!count('fighter') && points >= 2 * C.COST_FIGHTER && planes.length < C.PLANE_MAX && sim.time > (ai.fighterWait || 0) && (ai.fighterLost || 0) < 6) { sendOrder('buy', null, { item: 'fighter' }); return; }
    // Guns at the limit and points to spare: another army for the line.
    if (points >= C.COST_ARMY + 2 * C.COST_FIGHTER && canBuy('army')) sendOrder('buy', null, { item: 'army' });
  }
  // Where the enemy's supply comes up: the road nearest their armies, some way behind their front.
  function strafeSpot(sim, side, theirs) {
    const x = Math.max(250, Math.min(C.W - 250, theirs.x + (side === 1 ? -450 : 450)));
    let road = sim.roads[0]; for (const other of sim.roads) if (Math.abs(Sim.roadY(other, x) - theirs.y) < Math.abs(Sim.roadY(road, x) - theirs.y)) road = other;
    return { x, y: Sim.roadY(road, x) };
  }
  // The computer's aircraft: a scout circles over the enemy's front, fighters over our own front to guard it.
  // Repaired aircraft go back up. (They head home on their own when badly hit.)
  function handlePlanes(ai, mine, foes) {
    const sim = ai.sim, centreOf = list => { let x = 0, y = 0; for (const army of list) { x += army.x; y += army.y; } return list.length ? { x: x / list.length, y: y / list.length } : null; };
    const front = mine.filter(army => army.intel.near && army.intel.nearDist < 900), theirs = centreOf(foes), ours = centreOf(front.length ? front : mine);
    if (!theirs || !ours) return;
    if (sim.planes.some(plane => plane.alive && plane.side !== ai.side && plane.state !== 'landed' && Sim.sees(sim, ai.side, plane))) ai.airSeen = sim.time;
    for (const plane of sim.planes) if (plane.alive && ownedBy(ai, plane)) {
      if (plane.state === 'returning' || Sim.unitPlan(sim, plane)) continue;
      // The scout circles just behind their front, where it can see their guns as well as their line.
      let target = plane.kind === 'scout' ? { x: theirs.x + (ai.side === 1 ? -150 : 150), y: theirs.y } : { x: (ours.x * 2 + theirs.x) / 3, y: ours.y };
      // With the sky clear for a while, the first fighter goes hunting supply columns on the road behind their front.
      const firstFighter = sim.planes.find(other => other.alive && ownedBy(ai, other) && other.kind === 'fighter');
      if (plane === firstFighter && sim.time - (ai.airSeen || -999) > 90) target = strafeSpot(sim, ai.side, theirs);
      if (plane.state === 'landed') {
        // Fighters go up in pairs when it has a pair: one on its own waits for the other to be repaired.
        const mates = sim.planes.filter(mate => mate.alive && ownedBy(ai, mate) && mate.kind === 'fighter' && mate !== plane);
        if (plane.kind === 'fighter' && mates.some(mate => mate.state === 'landed' && mate.hp < C.FIGHTER.hp * 0.95)) continue;
        if (!plane.next) sendOrder('planeTo', plane, { x: target.x, y: target.y }); continue;
      }
      if (!plane.order || Sim.dist(plane.order.x, plane.order.y, target.x, target.y) > 400) sendOrder('planeTo', plane, { x: target.x, y: target.y });
    }
  }
  // The computer's batteries: buy when it can, set up behind the front, get out from under rifle fire,
  // shift when shelled hard or when nothing is in reach.
  function handleGuns(ai, mine, foes, elapsed) {
    const sim = ai.sim;
    shop(ai, mine, foes);
    for (const gun of sim.guns) if (gun.alive && ownedBy(ai, gun)) {
      const notes = gun.ai;
      if (Sim.unitPlan(sim, gun)) { notes.idle = 0; continue; }          // the offensive moves and aims it
      // (12-08) Badly damaged: pull back out of harm's way and wait for the crews (and any engineers) to mend it.
      if (notes.resting && gun.hp >= C.GUN_HP * 0.85) notes.resting = false;
      if (!notes.resting && gun.hp < C.GUN_HP * 0.4 && sim.time - Math.max(gun.shelled || -99, gun.rifled || -99) < 20) {
        notes.resting = true;
        if (gun.state === 'deployed' || gun.state === 'setup') sendOrder('gunPack', gun);
      }
      if (notes.resting) {
        if (gun.state === 'limbered' && !gun.order && !notes.restSpot) {
          const back = ai.side === 1 ? 1 : -1;
          notes.restSpot = { x: Math.max(80, Math.min(C.W - 80, gun.x + back * 350)), y: gun.y };
          sendOrder('gunMove', gun, { x: notes.restSpot.x, y: notes.restSpot.y, deploy: false });
        }
        continue;
      }
      notes.restSpot = null;
      if (gun.state === 'limbered') {
        if (gun.order) continue;
        if (notes.wait > sim.time) continue;
        const spot = gunSpot(ai, gun, mine, foes);
        if (spot && Sim.dist(spot.x, spot.y, gun.x, gun.y) > 40) sendOrder('gunMove', gun, { x: spot.x, y: spot.y, deploy: true });
        else if (spot || foeDist(foes, gun.x, gun.y) > C.GUN_DANGER + 20) sendOrder('gunDeploy', gun);
        notes.wait = sim.time + 10; notes.idle = 0;
      } else if (gun.state === 'deployed' || gun.state === 'setup') {
        // Enemy troops close enough to shoot the crews: pack up and pull back.
        if (gun.underFire || foeDist(foes, gun.x, gun.y) < C.FIRE + 60) { sendOrder('gunPack', gun); notes.wait = 0; continue; }
        if (gun.state === 'deployed' && sim.time - (notes.aimed || -99) > 8) { notes.aimed = sim.time; sendOrder('gunTarget', gun, { aim: notes.counterBatteryUntil > sim.time && notes.counterBatteryGun != null && sim.guns.some(other => other.id === notes.counterBatteryGun && other.alive) ? { gun: notes.counterBatteryGun } : gunAim(ai, gun, foes) }); }
        notes.idle = gun.firing ? 0 : (notes.idle || 0) + elapsed;
        // (12-08) Storm of steel when it counts: enemy coming over the top within reach, or a fat target caught in the open,
        // and only with a good stock of shells (the rest of the time it saves them).
        if (gun.state === 'deployed' && gun.firing && gun.ammo >= C.GUN_AMMO * 0.5 && !Sim.cantStorm(sim, gun)) {
          const inReach = foe => !foe.ghost && Sim.gunReach(sim, gun, foe.x, foe.y);
          const charging = foes.some(foe => inReach(foe) && foe.charge && foe.charge.phase !== 'retreat');
          const exposed = foes.some(foe => inReach(foe) && !foe.entrenched && !foe.digging && foe.dots.length >= 150 && (foe.mode === 'column' || foe.rout));
          if (charging || exposed) sendOrder('gunStorm', gun);
        }
        // Nothing in reach for a while: move up to where it can do some good.
        if (notes.idle > 40) { sendOrder('gunPack', gun); notes.idle = 0; continue; }
        // Shelled and badly hurt: shift a little way so their guns have to find it again.
        if (gun.hp < 45 && sim.time - (gun.shelled || -99) < 4 && !notes.shifted) {
          notes.shifted = true; const back = ai.side === 1 ? 1 : -1;
          sendOrder('gunMove', gun, { x: gun.x + back * 150, y: gun.y + (sim.rand() < 0.5 ? -1 : 1) * 220, deploy: true });
        }
      }
    }
  }

