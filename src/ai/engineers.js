  // FILE ai/engineers.js : the computer's engineering companies: what job each takes on next, under the same fog and rules as the player.
  // Each free company takes the most useful job it can reach without walking into known enemies, in this order:
  // wreck a depot about to be lost, repair a wrecked depot it holds, road to an army that is cut off, road to a battery that has stood off the roads a while, repair a break on its side of the line, wire or bunkers for a trench in
  // the firing line, a reserve trench behind the line, and last, break an enemy side road it can see.
  function handleEngineers(ai, engineers, mine, foes) {
    const sim = ai.sim, side = ai.side, back = side === 0 ? -1 : 1;
    const sight = sim.sight && sim.sight[side];
    const known = (x, y) => !sight || Sim.seen(sight, x, y);
    const safe = (x, y, margin) => foeDist(foes, x, y) > (margin || 380);
    const taken = new Set(engineers.filter(company => company.job).map(company => company.job.kind + ':' + Math.round(company.job.x / 50) + ':' + Math.round(company.job.y / 50)));
    const give = (company, kind, x, y, x2, y2) => {
      if (Sim.cantJob(sim, company, kind, x, y, x2, y2)) return false;
      const key = kind + ':' + Math.round(x / 50) + ':' + Math.round(y / 50);
      if (taken.has(key)) return false;
      if (!sendOrder('engineerJob', company, { kind, x, y, x2, y2 })) return false;
      taken.add(key); company.ai.jobAt = sim.time; return true;
    };
    // Is the straight way from a company to a spot clear of known enemies?
    // The way up to the back of an army's trench: clear of known enemies until the last stretch (the trench itself is in the firing line).
    const wayBehind = (company, army) => { const x = army.x + back * 60, y = army.y; for (let k = 1; k <= 8; k++) { const px = company.x + (x - company.x) * k / 8, py = company.y + (y - company.y) * k / 8; if (Sim.dist(px, py, x, y) > 260 && !safe(px, py, 300)) return false; } return true; };
    const clearWay = (company, x, y) => { for (let k = 1; k <= 8; k++) { const px = company.x + (x - company.x) * k / 8, py = company.y + (y - company.y) * k / 8; if (!safe(px, py, 300)) return false; } return true; };
    // A road from the nearest point of our open network to a spot: the drag start and end, or null.
    const roadTo = (x, y, standOff) => {
      const net = sim.net, perRoad = sim.netSupply && sim.netSupply[side]; if (!perRoad) return null;
      let best = null, bestScore = Infinity;
      for (let i = 0; i < net.xs.length; i += 1) {
        if (net.broken[i] || !perRoad.some(reach => reach.quality[i] >= 1)) continue;
        const d = Sim.dist(net.xs[i], net.ys[i], x, y);
        if (d < 150 || d > C.ENG_ROAD_MAX * 0.8 || !safe(net.xs[i], net.ys[i], 350)) continue;
        if (d < bestScore) { bestScore = d; best = { x: net.xs[i], y: net.ys[i] }; }
      }
      if (!best) return null;
      // Stop short of the spot, on our own side of it.
      const d = Sim.dist(best.x, best.y, x, y), endX = x + (best.x - x) / d * (standOff || 0), endY = y + (best.y - y) / d * (standOff || 0);
      const path = Sim.layLane(sim, best.x, best.y, endX, endY);
      if (path.some(point => !safe(point.x, point.y, 260))) return null;
      return { x: best.x, y: best.y, x2: endX, y2: endY };
    };
    // How far a spot is from the nearest point of our open road network.
    const nearestOpenRoad = (x, y) => {
      const net = sim.net, perRoad = sim.netSupply && sim.netSupply[side]; if (!perRoad) return 0;
      let best = Infinity;
      for (let i = 0; i < net.xs.length; i += 1) if (!net.broken[i] && perRoad.some(reach => reach.quality[i] >= 1)) best = Math.min(best, Sim.dist(net.xs[i], net.ys[i], x, y));
      return best;
    };
    const strengthNear = (list, x, y, reach) => list.reduce((men, unit) => men + (Sim.dist(unit.x, unit.y, x, y) < reach ? unit.dots.length : 0), 0);
    // (Brian 12-24) Companies in an army's trench come out once its works are finished (bunkers), to take on other work.
    for (const army of mine) if (Sim.hasSappers(army) && army.entrenched && Sim.trenchStage(army) >= 4) sendOrder('releaseEngineers', army);
    for (const company of engineers) {
      // Caught in a fight at its work: give the job up and pull back out of rifle range, unless it is wrecking a depot.
      if (!company.rout && company.joinHost == null && !(company.job && (company.job.kind === 'wreck' || company.job.kind === 'fixBridge')) && (company.firing || company.nearDist < C.FIRE + 20) && sim.time - (company.ai.pulledAt || -99) > 6) {
        company.ai.pulledAt = sim.time;
        if (company.entrenched) continue;                  // dug in: it holds its trench like any army
        sendOrder('cancelJob', company);
        const foe = company.near; company.ai.jobAt = sim.time + 20;
        if (foe) { const away = Math.atan2(company.y - foe.y, company.x - foe.x); sendOrder('orderMove', company, { x: company.x + Math.cos(away) * 450, y: company.y + Math.sin(away) * 450 }); }
        continue;
      }
      if (company.rout || company.job) continue;
      if (sim.time - (company.ai.jobAt || -99) < 3) continue;
      const notes = company.ai;
      let done = false;
      // 0. (12-19) In the mountains: an army up on a slope or on rock and short of supply gets a mule track up to it before
      // anything else, ending within the reach a road supplies from up there.
      for (const army of mine) if (!done && sim.heightGrid && !army.parent && !army.engineer && !army.rout && army.supplyShare != null && army.supplyShare < 0.5
        && Sim.heightAt(sim, army.x, army.y) > C.MOUNTAIN_GROUND && sim.time - (army.ai.roadAsked || -999) > 150) {
        const way = roadTo(army.x, army.y, Math.max(40, Math.min(140, Sim.supplyReachAt(sim, army.x, army.y) - 60)));
        if (way) { done = give(company, 'road', way.x, way.y, way.x2, way.y2); if (done) army.ai.roadAsked = sim.time; }
      }
      // 1. A depot we hold with the enemy closing in and nobody of ours left to hold it: wreck it before it goes.
      for (const depot of sim.depots) if (!done && depot.owner === side && !depot.wrecked) {
        const threat = foeDist(foes, depot.x, depot.y), held = mine.some(army => !army.rout && Sim.dist(army.x, army.y, depot.x, depot.y) < C.DEPOT_HOLD + 60);
        const outnumbered = strengthNear(foes, depot.x, depot.y, 700) > 1.5 * strengthNear(mine, depot.x, depot.y, 700);
        if (threat < 450 && !held && outnumbered && Sim.dist(company.x, company.y, depot.x, depot.y) < 900 && threat > 200) done = give(company, 'depot', depot.x, depot.y);
      }
      // 2. A wrecked depot that is ours (or that nobody holds, behind our line): repair it.
      for (const depot of sim.depots) if (!done && depot.wrecked && known(depot.x, depot.y) && (depot.owner === side || (depot.owner < 0 && safe(depot.x, depot.y, 500))) && safe(depot.x, depot.y, 330) && clearWay(company, depot.x, depot.y)) done = give(company, 'depot', depot.x, depot.y);
      // 2b. (12-08) Bridges. One we hold or nobody holds, with the enemy closing in, nobody of ours there and the
      // enemy stronger round it: blow it before they cross. One we know is down on our side of things: repair it
      // (it can be repaired under fire, slowly, so only a bridge we hold is worth that).
      // A railway bridge only when we have no paying depot: otherwise it carries our own trains.
      // (Playtest 14) It remembers what it did to each bridge, so it does not blow and repair the same one in a loop.
      const bridgeLog = ai.bridgeLog || (ai.bridgeLog = {}), lately = (bridge, what) => sim.time - ((bridgeLog[bridge.id] || {})[what] || -1e9) < C.AI_BRIDGE_MEMORY;
      for (const bridge of Sim.crossings(sim)) if (!done && bridge.known[side] && bridge.owner !== 1 - side && (bridge.kind !== 'rail' || !sim.rail.held[side]) && !lately(bridge, 'fixed')) {
        const threat = foeDist(foes, bridge.x, bridge.y), held = mine.some(army => !army.rout && Sim.dist(army.x, army.y, bridge.x, bridge.y) < C.BRIDGE_HOLD + 80);
        const outnumbered = strengthNear(foes, bridge.x, bridge.y, 700) > 1.3 * strengthNear(mine, bridge.x, bridge.y, 700);
        if (threat < 550 && threat > 160 && !held && outnumbered && Sim.dist(company.x, company.y, bridge.x, bridge.y) < 900 && (done = give(company, 'roadwork', bridge.x, bridge.y))) bridgeLog[bridge.id] = { blown: sim.time };
      }
      // Repair: not one we blew lately, nor while the enemy that made us blow it is still within reach of it.
      for (const bridge of Sim.crossings(sim)) if (!done && !bridge.known[side] && !(bridgeLog[bridge.id] && bridgeLog[bridge.id].blown != null && (lately(bridge, 'blown') || !safe(bridge.x, bridge.y, 900)))
        && (bridge.owner === side ? foeDist(foes, bridge.x, bridge.y) > C.FIRE * 0.6 : safe(bridge.x, bridge.y, 450)) && Sim.dist(company.x, company.y, bridge.x, bridge.y) < 1600 && (done = give(company, 'roadwork', bridge.x, bridge.y))) bridgeLog[bridge.id] = { fixed: sim.time };
      // 2c. An army of ours cut off behind a river: float a pontoon bridge on the way back to our side.
      for (const army of mine) if (!done && !army.parent && !army.rout && army.supplyShare != null && army.supplyShare < 0.5 && sim.time - (army.ai.pontoonAsked || -999) > 200) {
        let spot = null;
        for (let back = 40; back < 900 && !spot; back += 20) { const x = army.x + (side === 0 ? -back : back), y = army.y; if (Sim.waterAt(sim, x, y) === 2) spot = { x, y }; }
        if (spot && !Sim.bridgeNear(sim, spot.x, spot.y, C.PONTOON_GAP, true) && safe(spot.x, spot.y, 350)) { done = give(company, 'roadwork', spot.x, spot.y); if (done) army.ai.pontoonAsked = sim.time; }
      }
      // 3. (Dropped 12-07: a captured depot no longer needs a road back to its holder.)
      // 4. An army of ours that is cut off (a wide flank, a raid): a road out to it.
      for (const army of mine) if (!done && !army.parent && !army.engineer && !army.rout && army.supplyShare != null && army.supplyShare < 0.5 && sim.time - (army.ai.roadAsked || -999) > 150) {
        const way = roadTo(army.x, army.y, 140);
        if (way) { done = give(company, 'road', way.x, way.y, way.x2, way.y2); if (done) army.ai.roadAsked = sim.time; }
      }
      // 4b. (Brian 12-24) A battery of ours that has stood deployed for a while well off the roads: a road up to it, so its shells
      // stop crawling over open ground. Only from a road we can reach, ending just short of the battery, and not twice in a while.
      for (const gun of sim.guns) if (!done && gun.alive && gun.side === side && gun.state === 'deployed' && !gun.order && gun.laid > C.AI_GUN_ROAD_AFTER
        && sim.time - (gun.ai.roadAsked || -999) > 240 && nearestOpenRoad(gun.x, gun.y) > C.AI_GUN_ROAD_FAR) {
        const way = roadTo(gun.x, gun.y, 40);
        gun.ai.roadAsked = sim.time;
        if (way) done = give(company, 'road', way.x, way.y, way.x2, way.y2);
      }
      // 5. A break on our side of the line: repair it. (Playtest 12) Only one the enemy made: a break we made ourselves
      // was meant to stay broken, and repairing it sent the company back and forth between breaking and repairing it.
      for (const roadBreak of sim.breaks) if (!done && roadBreak.side !== side && known(roadBreak.x, roadBreak.y) && safe(roadBreak.x, roadBreak.y, 420) && clearWay(company, roadBreak.x, roadBreak.y)) done = give(company, 'roadwork', roadBreak.x, roadBreak.y);
      // (Wire and bunkers are no longer an engineers' job: trenches build their own, 12-19.)
      // 6. A reserve trench behind the line, for the armies in front to fall back into (at most 3 at a time).
      const reserves = sim.works.filter(work => work.side === side && work.reserve).length;
      if (!done && reserves < 3) {
        const front = mine.filter(army => army.entrenched && !army.parent && !army.engineer && army.intel && army.intel.nearDist < 900)
          .filter(army => !sim.works.some(work => work.side === side && Sim.dist(work.x, work.y, army.x + back * 380, army.y) < 260));
        const army = front.sort((p, q) => Sim.dist(company.x, company.y, p.x, p.y) - Sim.dist(company.x, company.y, q.x, q.y))[0];
        if (army) {
          const x = army.x + back * 380, y = army.y, half = Math.min(C.ENG_TRENCH_MAX, army.width * 0.8) / 2;
          if (x > 80 && x < C.W - 80 && safe(x, y, 450)) done = give(company, 'trench', x, y - half, x, y + half);
        }
      }
      // 7. An enemy side road we can see, away from their troops: break it.
      // (Playtest 12) Only a stretch of the side road itself: on a stub one point long, the nearest road point was the
      // main road it starts from, so the company broke the main road instead.
      if (!done) for (const lane of sim.lanes) if (!done && lane.kind === 'engineer' && lane.side !== side && Math.floor(lane.built) >= 2
        && !sim.breaks.some(roadBreak => roadBreak.side === side && roadBreak.key === 'l' + lane.id)) {          // one break cuts it: no need for more
        for (let k = 1; k < Math.floor(lane.built); k += 4) {
          const point = lane.pts[k], onRoad = Sim.roadPointNear(sim, point.x, point.y, 70);
          if (!onRoad || onRoad.key !== 'l' + lane.id) continue;
          if (known(point.x, point.y) && safe(point.x, point.y, 420) && clearWay(company, point.x, point.y) && !Sim.breakNear(sim, point.x, point.y, C.BREAK_LEN)) { done = give(company, 'roadwork', point.x, point.y); if (done) break; }
        }
      }
      // 8. (Brian 12-24) A trench of ours in the firing line whose works are not finished: go into it, so they go up
      // ENG_WORKS_PACE times faster. The nearest such trench that has no engineers in it yet, reached without walking into known enemies.
      if (!done && !company.entrenched) {
        const unfinished = mine.filter(army => army.entrenched && !army.parent && !army.engineer && !army.rout && !Sim.hasSappers(army) && Sim.trenchStage(army) < 4
          && army.intel && army.intel.nearDist < 900 && !engineers.some(other => other !== company && other.joinHost === army.id))
          .sort((p, q) => Sim.dist(company.x, company.y, p.x, p.y) - Sim.dist(company.x, company.y, q.x, q.y));
        const host = unfinished.find(army => Sim.dist(company.x, company.y, army.x, army.y) < 1800 && wayBehind(company, army));
        if (host && company.joinHost !== host.id && !Sim.cantJoin(sim, company, host) && sendOrder('joinTrench', company, { host: host.id })) { notes.jobAt = sim.time; done = true; }
        else if (host && company.joinHost === host.id) done = true;
      }
      // Nothing to do: stand by a damaged battery that has pulled back to mend (engineers speed repairs up),
      // otherwise wait behind the middle of our line, out of harm's way.
      const mending = !done && sim.guns.find(gun => gun.alive && gun.side === side && gun.ai && gun.ai.resting && !gun.order && safe(gun.x, gun.y, 450) && Sim.dist(gun.x, gun.y, company.x, company.y) < 1500);
      if (mending && !company.order && Sim.dist(company.x, company.y, mending.x, mending.y) > C.GUN_REPAIR_ENG_RANGE * 0.6) { sendOrder('orderMove', company, { x: mending.x - back * 60, y: mending.y + 50 }); done = true; }
      if (mending) done = true;
      if (!done && !company.order && sim.time - (notes.parkAt || -99) > 20) {
        notes.parkAt = sim.time;
        const line = mine.filter(army => !army.parent && !army.engineer);
        if (line.length) {
          let x = 0, y = 0; line.forEach(army => { x += army.x; y += army.y; }); x /= line.length; y /= line.length;
          x = Math.max(120, Math.min(C.W - 120, x + back * 450));
          if (Sim.dist(company.x, company.y, x, y) > 200 && safe(x, y, 450)) sendOrder('orderMove', company, { x, y });
        }
      }
    }
  }
