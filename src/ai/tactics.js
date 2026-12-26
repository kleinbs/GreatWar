  // FILE ai/tactics.js : when to charge, road raids round a flank, and picking hills and towns to march to.
  // Is this the moment to go over the top? A dug-in enemy needs a clear edge in numbers;
  // an enemy caught in column or still deploying, or one far weaker, is an opening.
  function goodCharge(army) {
    const enemy = army.intel.near, ourMen = army.dots.length;
    if (!enemy || army.flanked || army.intel.nearDist > C.FIRE) return false;
    if (Sim.stamina(SIM, army) < 0.5) return false;        // tired men are rested before they are sent over the top
    const enemyMen = enemy.dots.length;
    if (enemy.charge) return false;
    if (army.mode === 'line' && army.formed < 0.9) return false;      // never from a half-formed line
    // A held trench is not to be stormed without overwhelming numbers, unless it has just been wrecked.
    // (Trench raids, which only mean to wreck the trench, are decided separately.)
    // Attacks behind a barrage now go through a planned offensive (see offensive()), with its countdown and
    // the warning it gives. Outside one, only a wrecked trench or crushing numbers tempt it.
    // (12-17) From beside or behind a trench, its cover is no help: even numbers will do.
    // (12-19) A charge uphill, into the mountains, needs much better odds than one on the flat.
    const uphill = SIM.heightGrid ? 1 + C.AI_UPHILL_CHARGE * Math.max(0, Math.min(1, (enemy.hillHeight || 0) - (army.hillHeight || 0))) : 1;
    if (enemy.entrenched && onFlankOf(army, enemy)) return ourMen >= enemyMen * C.AI_FLANK_CHARGE * uphill;
    if (enemy.entrenched) return ourMen >= enemyMen * (enemy.trench < 0.6 ? 2 : 4) * uphill;
    // (12-08) Out of the trenches the whole army charges, so a smaller edge will do.
    const open = !army.entrenched && !army.digging;
    if (enemy.mode === 'column' || enemy.formed < 0.5) return ourMen >= enemyMen * (open ? 1.2 : 1.5) * uphill;   // an opening, but only with a clear edge
    return ourMen >= enemyMen * (open ? 1.4 : 2) * uphill;
  }

  // How close a point is to any enemy formation.
  function foeDist(foes, x, y) {
    let nearest = Infinity;
    for (const foe of foes) for (const point of foe.body) { const dist = Sim.dist(point.x, point.y, x, y); if (dist < nearest) nearest = dist; }
    return nearest;
  }
  // A way round the end of the enemy's line to one of their supply roads, or null if both flanks are shut.
  function roadRaidRoute(ai, army, foes) {
    const sim = ai.sim, back = ai.side === 1 ? 1 : -1;
    let flankX = ai.side === 1 ? Infinity : -Infinity;
    for (const foe of foes) for (const point of foe.body) flankX = ai.side === 1 ? Math.min(flankX, point.x) : Math.max(flankX, point.x);
    flankX -= back * 480;
    if (flankX < 160 || flankX > C.W - 160) return null;
    let best = null;
    for (const edgeY of [70, C.H - 70]) {
      let nearestRoad = sim.roads[0];
      for (const candidate of sim.roads) if (Math.abs(Sim.roadY(candidate, flankX) - edgeY) < Math.abs(Sim.roadY(nearestRoad, flankX) - edgeY)) nearestRoad = candidate;
      const waypoints = [{ x: army.x, y: army.y }, { x: army.x + back * 260, y: army.y }, { x: army.x + back * 260, y: edgeY }, { x: flankX, y: edgeY }, { x: flankX, y: Sim.roadY(nearestRoad, flankX) }];
      let clear = true, routeLength = 0;
      for (let i = 1; i + 1 < waypoints.length && clear; i++) {
        const point = waypoints[i], nextPoint = waypoints[i + 1], legLength = Sim.dist(point.x, point.y, nextPoint.x, nextPoint.y); routeLength += legLength;
        for (let along = 0; along <= legLength && clear; along += 60) if (foeDist(foes, point.x + (nextPoint.x - point.x) * along / legLength, point.y + (nextPoint.y - point.y) * along / legLength) < 350) clear = false;
      }
      if (clear && (!best || routeLength < best.routeLength)) best = { routeLength, waypoints: waypoints.slice(1) };
    }
    return best && best.waypoints;
  }
  // One army on a road raid: march round, sit on the road, come home when worn down. True while the raid goes on.
  function raidStep(ai, army) {
    const sim = ai.sim, raid = army.ai.raid;
    if (army.entrenched) {
      if (raid.phase === 'back') { army.ai.raid = null; ai.nextRoadRaid = sim.time + 180; return false; }
      raid.phase = 'sit';
      if (army.dots.length < Math.max(40, raid.startDots * 0.5) && !Sim.detOf(sim, army)) { sendOrder('entrench', army); raid.phase = 'back'; raid.moving = false; raid.waypoints = raid.way.slice().reverse().slice(1).concat([raid.home]); }
      return true;
    }
    if (army.digging) return true;
    if (army.mode === 'line') {
      // Just out of the trench: step back in column. Deployed again later means it ran into someone, so fight it out as usual.
      if (!raid.moving) { raid.moving = true; const waypoint = raid.waypoints.shift(); sendOrder('orderMove', army, { x: waypoint.x, y: waypoint.y, digIn: raid.waypoints.length === 0 }); return true; }
      if (army.order) return true;
      army.ai.raid = null; ai.nextRoadRaid = sim.time + 180; return false;
    }
    raid.moving = true;
    if (!army.order) {
      if (raid.waypoints.length) { const waypoint = raid.waypoints.shift(); sendOrder('orderMove', army, { x: waypoint.x, y: waypoint.y, digIn: raid.waypoints.length === 0 }); }
      else sendOrder('entrench', army);
    }
    return true;
  }

  // The summits on the map, one per hill (two mounds that run together count once, at the higher one).
  function summits(sim) {
    if (sim.tops) return sim.tops;
    const tops = [];
    for (const hill of sim.hills.slice().sort((hillA, hillB) => Sim.heightAt(sim, hillB.x, hillB.y) - Sim.heightAt(sim, hillA.x, hillA.y)))
      if (Sim.heightAt(sim, hill.x, hill.y) > 0.5 && !tops.some(top => Sim.dist(top.x, top.y, hill.x, hill.y) < 260)) tops.push({ x: hill.x, y: hill.y });
    return (sim.tops = tops);
  }
  // A hill worth marching to: free, not spoken for by a friend, one this army can reach before the enemy,
  // and close enough to the enemy to fight from. A hilltop away from the fighting is of no use to anyone.
  function pickHill(ai, army, mine, foes) {
    const sim = ai.sim; let best = null, bestScore = Infinity;
    summits(sim).forEach((top, hillNo) => {
      if (mine.some(friend => friend !== army && (friend.ai.hill === hillNo || (Sim.dist(friend.x, friend.y, top.x, top.y) < 230 && (friend.entrenched || friend.digging))))) return;
      if (army.ai.hillTried && army.ai.hillTried[hillNo] > sim.time) return;
      const myDist = Sim.dist(army.x, army.y, top.x, top.y); if (myDist > 1100) return;
      let enemyDist = Infinity, held = false;
      for (const enemy of foes) { const dist = Sim.dist(enemy.x, enemy.y, top.x, top.y); if (dist < enemyDist) enemyDist = dist; if (dist < 260 && (enemy.entrenched || enemy.digging)) held = true; }
      if (held || enemyDist < 330 || myDist > enemyDist * 1.15) return;                 // theirs already, or they would be there first
      if (enemyDist > 850) return;                                            // too far from any enemy to matter
      // Not behind our own line either: some friend must not already stand between this hill and the enemy.
      const fwd = ai.side === 1 ? -1 : 1;
      if (mine.some(friend => friend !== army && (friend.entrenched || friend.digging) && (friend.x - top.x) * fwd > 150 && Math.abs(friend.y - top.y) < 500)) return;
      const score = myDist + enemyDist;                                           // the nearest hill that is nearest the enemy
      if (score < bestScore) { bestScore = score; best = hillNo; }
    });
    return best;
  }

  // (Playtest 17) Who holds a town or depot, as the computer last saw it: like the player, it always knows its own
  // places (and that it has lost one), and others only while it can see them. Key: 't' + town id or 'd' + depot id.
  function placeAsSeen(ai, place, key) {
    const sim = ai.sim, sight = sim.sight && sim.sight[ai.side];
    ai.placeSeen = ai.placeSeen || new Map();
    const before = ai.placeSeen.get(key);
    if (place.owner === ai.side || (before && before.owner === ai.side) || !sight || Sim.seen(sight, place.x, place.y)) ai.placeSeen.set(key, { owner: place.owner, contested: !!place.contested });
    return ai.placeSeen.get(key) || { owner: -1, contested: false };
  }
  // A town worth marching to: not ours, within reach, no known enemy sitting on it, and not already
  // the errand of another of our armies. Towns pay points, and the ones on the railway sit on the track.
  // (Playtest 17) A contested place it last held is worth a march too, enemy there or not: that is how it is won back.
  function pickTown(ai, army, mine, foes) {
    const sim = ai.sim; let best = null, bestScore = Infinity;
    const sites = sim.towns.map(site => ({ id: site.id, x: site.x, y: site.y, seen: placeAsSeen(ai, site, 't' + site.id), junction: site.junction, city: site.city, depot: sim.depots.some(depot => depot.town === site.id) }))
      .concat(sim.depots.filter(depot => depot.town == null).map(depot => ({ id: 100 + depot.id, x: depot.x, y: depot.y, seen: placeAsSeen(ai, depot, 'd' + depot.id), depot: true })));
    for (const site of sites) {
      const winBack = site.seen.owner === ai.side && site.seen.contested;
      if (site.seen.owner === ai.side && !winBack) continue;
      if (army.ai.townTried && army.ai.townTried[site.id] > sim.time) continue;
      if (mine.some(friend => friend !== army && friend.ai.town === site.id)) continue;
      const myDist = Sim.dist(army.x, army.y, site.x, site.y); if (myDist > 1300) continue;
      if (!winBack && foeDist(foes, site.x, site.y) < 420) continue;
      const score = myDist - (site.depot ? 600 : site.city ? 400 : site.junction ? 250 : 0);     // depots decide who runs the railway; the city pays most
      if (score < bestScore) { bestScore = score; best = site; }
    }
    return best;
  }


  // (Brian 12-08) Bridges decide river battles: the side that holds the crossings can supply its armies over the
  // river and attack across it; the other cannot. So the computer goes for every crossing it does not hold, as long
  // as the enemy is not already sitting on it in strength, and digs in at the end of the bridge it reaches first.
  // It knows a bridge only as it last saw it: one it believes blown is not worth a march (its engineers see to that).
  function pickBridge(ai, army, mine, foes) {
    const sim = ai.sim; let best = null, bestScore = Infinity;
    const crossings = Sim.crossings(sim); if (!crossings.length) return null;
    // Keep at least half the armies for the rest of the fight.
    const onBridges = mine.filter(friend => friend !== army && (friend.ai.bridge != null || holdsBridge(ai, friend))).length;
    if (onBridges >= Math.ceil(mine.length / 2)) return null;
    for (const bridge of crossings) {
      if (!bridge.known[ai.side] || bridge.owner === ai.side) continue;
      if (army.ai.bridgeTried && army.ai.bridgeTried[bridge.id] > sim.time) continue;
      if (mine.some(friend => friend !== army && friend.ai.bridge === bridge.id)) continue;
      const myDist = Sim.dist(army.x, army.y, bridge.x, bridge.y); if (myDist > 1600) continue;
      // Held by the enemy in strength (as far as we know): still go and dig in at our end of it, facing them, so a
      // planned assault can go over the bridge from there (playtest 14), but after the bridges nobody holds.
      const defenders = foes.reduce((men, foe) => men + (foeDist([foe], bridge.x, bridge.y) < C.BRIDGE_HOLD + 120 ? foe.dots.length : 0), 0);
      const strong = defenders > army.dots.length * 0.8;
      const score = myDist - (bridge.ref && bridge.ref.road != null ? 500 : 250) - (bridge.owner === 1 - ai.side ? 150 : 0) + (strong ? 600 : 0);
      if (score < bestScore) { bestScore = score; best = bridge; }
    }
    return best;
  }
  // (12-19) The mountains: a pass is a choke point like a bridge. The computer goes for any pass whose valley mouth
  // none of its armies holds and no enemy it knows of is sitting on, and digs in across the mouth. Together with the
  // bridges, at most half its armies are tied down at choke points. Returns { pass, spot } or null.
  function pickPass(ai, army, mine, foes) {
    const sim = ai.sim; if (!sim.passes || !sim.passes.length) return null;
    const tied = mine.filter(friend => friend !== army && (friend.ai.bridge != null || friend.ai.pass != null || holdsBridge(ai, friend) || holdsPass(ai, friend))).length;
    if (tied >= Math.ceil(mine.length / 2)) return null;
    let best = null, bestScore = Infinity;
    sim.passes.forEach((pass, passNo) => {
      const spot = Sim.passMouth(sim, pass);
      if (army.ai.passTried && army.ai.passTried[passNo] > sim.time) return;
      if (mine.some(friend => friend !== army && (friend.ai.pass === passNo || ((friend.entrenched || friend.digging) && Sim.dist(friend.x, friend.y, spot.x, spot.y) < 260)))) return;
      const myDist = Sim.dist(army.x, army.y, spot.x, spot.y); if (myDist > 1400) return;
      const enemyDist = foeDist(foes, spot.x, spot.y);
      if (enemyDist < 380 || myDist > enemyDist * 1.2) return;                    // theirs already, or they would be there first
      const score = myDist;
      if (score < bestScore) { bestScore = score; best = { pass: passNo, spot }; }
    });
    return best;
  }
  // Is this army holding the mouth of a pass (dug in at it)?
  function holdsPass(ai, army) {
    const sim = ai.sim;
    return (army.entrenched || army.digging) && !!sim.passes && sim.passes.some(pass => { const spot = Sim.passMouth(sim, pass); return Sim.dist(army.x, army.y, spot.x, spot.y) < 260; });
  }
  // (Brian 12-19) The Isonzo's named summits (sim/peaks.js): whoever holds one has an observation post for its guns, a
  // long view and points. The computer keeps an army dug in on each of its own, and goes up to take any other it can
  // reach first. An enemy already sitting on one is left to the planned offensives, which favour it as a target.
  // At most half its armies are tied down at summits, passes and bridges together. Returns a summit or null.
  function pickPeak(ai, army, mine, foes) {
    const sim = ai.sim; if (!sim.peaks || !sim.peaks.length) return null;
    const tied = mine.filter(friend => friend !== army && (friend.ai.peak != null || friend.ai.bridge != null || friend.ai.pass != null || holdsPeak(ai, friend) || holdsBridge(ai, friend) || holdsPass(ai, friend))).length;
    if (tied >= Math.ceil(mine.length / 2)) return null;
    let best = null, bestScore = Infinity;
    for (const peak of sim.peaks) {
      if (army.ai.peakTried && army.ai.peakTried[peak.id] > sim.time) continue;
      if (mine.some(friend => friend !== army && (friend.ai.peak === peak.id || ((friend.entrenched || friend.digging) && Sim.dist(friend.x, friend.y, peak.x, peak.y) < C.SUMMIT_HOLD + 60)))) continue;
      const myDist = Sim.dist(army.x, army.y, peak.x, peak.y); if (myDist > 2000) continue;
      const seen = placeAsSeen(ai, peak, 'p' + peak.id), ours = seen.owner === ai.side && !seen.contested;
      const enemyDist = foeDist(foes, peak.x, peak.y);
      if (ours && enemyDist > 1200) continue;                                    // ours and nobody coming: no need to sit on it yet
      if (!ours && enemyDist < 300) continue;                                    // an enemy sitting on it: that is for an offensive
      const score = myDist - (ours ? 300 : 600);
      if (score < bestScore) { bestScore = score; best = peak; }
    }
    return best;
  }
  // (12-19) Most of the time every army is dug in along the river, so a summit is not left to whichever army happens
  // to be marching by: every 15 s each summit is looked at. One of ours with the enemy within SUMMIT_GUARD and no army
  // of ours on it gets one; one of theirs (or nobody's) with no enemy known to be sitting on it gets an army sent to
  // take it. The army is the nearest one free to go: not fighting, not in a plan, not holding a bridge, pass or summit,
  // and not needed to keep the line closed. A dug-in army climbs out first.
  function peakStep(ai, mine, foes, front) {
    const sim = ai.sim; if (!sim.peaks || !sim.peaks.length || sim.time < (ai.nextPeakStep || 0)) return;
    ai.nextPeakStep = sim.time + 15;
    for (const peak of sim.peaks) {
      if (mine.some(friend => friend.ai.peakWant === peak.id || ((friend.entrenched || friend.digging) && Sim.dist(friend.x, friend.y, peak.x, peak.y) < C.SUMMIT_HOLD + 60))) continue;
      const seen = placeAsSeen(ai, peak, 'p' + peak.id), ours = seen.owner === ai.side && !seen.contested, enemyDist = foeDist(foes, peak.x, peak.y);
      if (ours && enemyDist > C.AI_SUMMIT_GUARD) continue;
      if (!ours && enemyDist < 350) continue;                                     // an enemy sitting on it: that is for an offensive
      const free = mine.filter(army => !army.engineer && !army.parent && !army.charge && !army.rout && !army.firing && !army.digging && army.leaving <= 0 && army.dots.length >= 100
        && army.ai.peakWant == null && !army.ai.raid && !army.ai.plug && !army.ai.flank && !Sim.unitPlan(sim, army) && !Sim.detOf(sim, army)
        && !holdsBridge(ai, army) && !holdsPass(ai, army) && !holdsPeak(ai, army) && !(army.entrenched && neededInLine(ai, army, front, foes))
        && Sim.dist(army.x, army.y, peak.x, peak.y) < C.AI_SUMMIT_REACH)
        .sort((first, second) => Sim.dist(first.x, first.y, peak.x, peak.y) - Sim.dist(second.x, second.y, peak.x, peak.y));
      const army = free[0]; if (!army) continue;
      army.ai.peakWant = peak.id; army.ai.peakUntil = sim.time + 300; army.ai.target = null; army.ai.plan = null;
      if (army.entrenched) sendOrder('entrench', army);                          // climb out first
    }
  }
  // An army sent up to a summit: march there and dig in on top. Done once it is dug in there, it meets the enemy on
  // the way, or it has taken too long. Returns true while it is busy with that.
  function peakGo(ai, army) {
    const sim = ai.sim, notes = army.ai, peak = (sim.peaks || []).find(other => other.id === notes.peakWant);
    if (!peak || sim.time > notes.peakUntil || army.charge || army.rout || (army.mode === 'line' && army.firing && !army.entrenched)) { notes.peakWant = null; return false; }
    if (army.entrenched || army.digging) { if (Sim.dist(army.x, army.y, peak.x, peak.y) < C.SUMMIT_HOLD + 60) { notes.peakWant = null; return false; } return true; }   // still climbing out, or there
    if (army.leaving > 0) return true;
    if (!army.order || Sim.dist(army.order.x, army.order.y, peak.x, peak.y) > 120) sendOrder('orderMove', army, { x: peak.x, y: peak.y, digIn: true });
    return true;
  }
  // (Brian 12-24, watching the computers on the Isonzo: "no one is even contesting the crossing... the computer should at
  // least be trying to get a foothold on the other side of the river") pickBridge only looks at bridges for an army
  // marching in column, and by the time the armies are dug in along the valley none is, so a crossing nobody stood on
  // was left alone for the rest of the battle. Like the summits, every 15 s each standing bridge it knows of is looked at:
  //  - neither end held by us, and no enemy known to be sitting at our end: the nearest free army goes and digs in there;
  //  - our end held and no enemy known within AI_BRIDGEHEAD_CLEAR of the far end, nor more of them about it than
  //    AI_BRIDGEHEAD_ODDS x the army's men: a second army goes over and digs in on the far bank, a bridgehead.
  // (Brian 12-25, after the playtest of 0.29.0: on the Isonzo the far end is always held, so it never crossed) A far end
  // the enemy is dug in at is stormed once there are enough men at our end: AI_BRIDGE_STORM_ODDS x the enemy known about
  // the far end, counting every army of ours with its line within AI_BRIDGE_MASS of our end. Short of that, one more army
  // comes up and digs in just behind our end to make up the numbers. The storm itself is a planned offensive over the
  // bridge (bridgeStorm, ai/intel-offensive.js), with the same barrage, countdown and warning as any other.
  // Only a bridge with an enemy known within AI_BRIDGE_ENEMY of it is looked at: the trench rule in ai/update.js lets a
  // bridge holder climb out once no enemy is within AI_BRIDGE_KEEP, and sending it back each time made a loop (playtest).
  // Our end of a bridge is part of the front, so holding it ties no army down; across the river, at most a quarter of
  // the armies are out in bridgeheads (or on their way over) at once, and one at a time is massing behind our end of a
  // defended bridge. Fog as ever: it goes by what it knows.
  function bridgeStep(ai, mine, foes, front) {
    const sim = ai.sim, crossings = Sim.crossings(sim); if (!crossings.length || sim.time < (ai.nextBridgeStep || 0)) return;
    ai.nextBridgeStep = sim.time + 15;
    const middle = mine.reduce((sum, army) => ({ x: sum.x + army.x / mine.length, y: sum.y + army.y / mine.length }), { x: 0, y: 0 });
    const menNear = (list, x, y, reach) => list.reduce((men, unit) => men + (Sim.dist(unit.x, unit.y, x, y) < reach ? unit.dots.length : 0), 0);
    const atSpot = (army, spot) => (army.entrenched || army.digging || army.ai.bridgeWant != null) && army.body.some(point => Sim.dist(point.x, point.y, spot.x, spot.y) < C.AI_BRIDGE_AT);
    for (const bridge of crossings) {
      if (!bridge.known[ai.side]) continue;                                       // one it believes blown is for its engineers
      if (mine.some(friend => friend.ai.bridgeWant && friend.ai.bridgeWant.id === bridge.id)) continue;   // one already on its way
      if (foeDist(foes, bridge.x, bridge.y) > C.AI_BRIDGE_ENEMY) continue;        // no enemy about: nothing to hold it against yet
      // The two ends, ours (the one nearer the middle of our armies) first.
      const spots = bridgeEnds(bridge).sort((first, second) => Sim.dist(first.x, first.y, middle.x, middle.y) - Sim.dist(second.x, second.y, middle.x, middle.y));
      const [near, far] = spots;
      const heldNear = mine.some(friend => atSpot(friend, near)), heldFar = mine.some(friend => atSpot(friend, far));
      let spot = null;
      if (!heldNear && !heldFar) { if (foeDist(foes, near.x, near.y) > C.AI_BRIDGEHEAD_CLEAR / 2) spot = near; }
      else if (heldNear && !heldFar && foeDist(foes, far.x, far.y) > C.AI_BRIDGEHEAD_CLEAR && bridgeheads(ai, mine, middle) < Math.ceil(mine.length / 4)) spot = far;
      else if (heldNear && !heldFar && foes.some(foe => (foe.entrenched || foe.digging) && foeDist([foe], far.x, far.y) < C.AI_BRIDGEHEAD_CLEAR)) {
        // The far end is held against us. Enough men at our end: storm it. Not enough: bring one more army up behind our end.
        const ours = mine.filter(army => !army.engineer && army.body.some(point => Sim.dist(point.x, point.y, near.x, near.y) < C.AI_BRIDGE_MASS)).reduce((men, army) => men + army.dots.length, 0);
        if (ours >= menNear(foes, far.x, far.y, C.AI_BRIDGEHEAD_LOOK) * C.AI_BRIDGE_STORM_ODDS) { bridgeStorm(ai, near, far, mine, foes); continue; }
        if (mine.some(army => army.ai.bridgeWant && army.ai.bridgeWant.mass)) continue;
        const back = Math.hypot(near.x - far.x, near.y - far.y) || 1;
        spot = { x: near.x + (near.x - far.x) / back * C.AI_BRIDGE_MASS_BACK, y: near.y + (near.y - far.y) / back * C.AI_BRIDGE_MASS_BACK, mass: true };
        if (Sim.waterBetween(sim, near.x, near.y, spot.x, spot.y)) continue;
      }
      if (!spot) continue;
      const free = mine.filter(army => !army.engineer && !army.parent && !army.charge && !army.rout && !army.firing && !army.digging && army.leaving <= 0 && army.dots.length >= 100
        && army.ai.peakWant == null && army.ai.bridgeWant == null && !army.ai.raid && !army.ai.plug && !army.ai.shift && !army.ai.flank && !Sim.unitPlan(sim, army) && !Sim.detOf(sim, army)
        && !holdsBridge(ai, army) && !holdsPass(ai, army) && !holdsPeak(ai, army) && !atSpot(army, near) && !(army.entrenched && neededInLine(ai, army, front, foes))
        && Sim.dist(army.x, army.y, spot.x, spot.y) < C.AI_BRIDGE_REACH)
        .filter(army => spot !== far || menNear(foes, far.x, far.y, C.AI_BRIDGEHEAD_LOOK) < army.dots.length * C.AI_BRIDGEHEAD_ODDS)
        .sort((first, second) => Sim.dist(first.x, first.y, spot.x, spot.y) - Sim.dist(second.x, second.y, spot.x, spot.y));
      const army = free[0]; if (!army) continue;
      army.ai.bridgeWant = { id: bridge.id, x: spot.x, y: spot.y, over: spot === far, mass: !!spot.mass }; army.ai.bridgeUntil = sim.time + C.AI_BRIDGE_TIME; army.ai.target = null; army.ai.plan = null;
      if (army.entrenched) sendOrder('entrench', army);                          // climb out first
    }
  }
  // How many of our armies are over a river in a bridgehead, or on their way over to one.
  function bridgeheads(ai, mine, middle) {
    return mine.filter(army => (army.ai.bridgeWant && army.ai.bridgeWant.over) || ((army.entrenched || army.digging) && Sim.crossings(ai.sim).some(bridge => {
      const far = bridgeEnds(bridge).sort((first, second) => Sim.dist(second.x, second.y, middle.x, middle.y) - Sim.dist(first.x, first.y, middle.x, middle.y))[0];
      return army.body.some(point => Sim.dist(point.x, point.y, far.x, far.y) < C.AI_BRIDGE_AT);
    }))).length;
  }
  // The two places to dig in to hold a bridge: just off each end of it.
  function bridgeEnds(bridge) {
    return bridge.ends.map((end, k) => { const sign = k === 0 ? -1 : 1; return { x: end.x + Math.cos(bridge.angle) * sign * 70, y: end.y + Math.sin(bridge.angle) * sign * 70 }; });
  }
  // An army sent to a bridge: march there (over it, for a bridgehead) and dig in. Done once it is dug in there, it meets
  // the enemy on the way, the bridge goes, or it has taken too long. Returns true while it is busy with that.
  function bridgeGo(ai, army) {
    const sim = ai.sim, notes = army.ai, want = notes.bridgeWant, bridge = Sim.crossings(sim).find(other => other.id === want.id);
    if (!bridge || !bridge.known[ai.side] || sim.time > notes.bridgeUntil || army.charge || army.rout || (army.mode === 'line' && army.firing && !army.entrenched)) { notes.bridgeWant = null; return false; }
    if (army.entrenched || army.digging) { if (army.body.some(point => Sim.dist(point.x, point.y, want.x, want.y) < C.AI_BRIDGE_AT)) { notes.bridgeWant = null; return false; } return true; }
    if (army.leaving > 0) return true;
    if (!army.order || Sim.dist(army.order.x, army.order.y, want.x, want.y) > 60) sendOrder('orderMove', army, { x: want.x, y: want.y, digIn: true });
    return true;
  }
  // Is this army holding a summit (dug in on it)?
  function holdsPeak(ai, army) {
    const sim = ai.sim;
    return (army.entrenched || army.digging) && (sim.peaks || []).some(peak => Sim.dist(army.x, army.y, peak.x, peak.y) < C.SUMMIT_HOLD + 60);
  }
  // Where to dig in to hold a bridge: off the end of it on the bank the army is on.
  function bridgeSpot(ai, army, bridge) {
    const sim = ai.sim, ends = bridgeEnds(bridge);
    ends.sort((first, second) => (Sim.waterBetween(sim, army.x, army.y, first.x, first.y) - Sim.waterBetween(sim, army.x, army.y, second.x, second.y)) || (Sim.dist(army.x, army.y, first.x, first.y) - Sim.dist(army.x, army.y, second.x, second.y)));
    return ends[0];
  }
  // Is this army holding one of our bridges (dug in beside it)?
  function holdsBridge(ai, army) {
    const sim = ai.sim;
    // (12-24) Or dug in at either end of one, ours or not: a bridgehead, or our end of a bridge the enemy holds, is held too.
    return (army.entrenched || army.digging) && Sim.crossings(sim).some(bridge => (bridge.owner === ai.side && Sim.dist(army.x, army.y, bridge.x, bridge.y) < C.BRIDGE_HOLD + 60)
      || (bridge.known[ai.side] && bridgeEnds(bridge).some(spot => army.body.some(point => Sim.dist(point.x, point.y, spot.x, spot.y) < C.AI_BRIDGE_AT))));
  }
