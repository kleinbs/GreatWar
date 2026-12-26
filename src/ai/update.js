  // FILE ai/update.js : update(): the computer's decision loop, once a second.
  function update(ai, dt) {
    ai.clock += dt;
    if (ai.clock < 1) return;
    const elapsed = ai.clock; ai.clock = 0;
    const sim = ai.sim; SIM = sim; SEAT = ai.seat;
    const everyone = sim.armies.filter(army => army.alive && ownedBy(ai, army));
    // Engineering companies have their own jobs (ai/engineers.js); the rest of this works the armies.
    const mine = everyone.filter(army => !army.engineer), engineers = everyone.filter(army => army.engineer);
    if (!mine.length) return;
    const foes = knownFoes(ai);
    // What each of our armies knows to be nearest: the nearest enemy it can see or remembers.
    for (const army of mine) {
      if (army.near && foes.includes(army.near)) { army.intel = { near: army.near, nearDist: army.nearDist, nearPt: army.nearPt }; continue; }
      const k = army.intel = { near: null, nearDist: Infinity, nearPt: null };
      for (const foe of foes) { const gap = Sim.bodyDist(army, foe); if (gap.d < k.nearDist) { k.nearDist = gap.d; k.near = foe; k.nearPt = gap.pt; } }
    }
    handleGuns(ai, mine, foes, elapsed);
    for (const company of engineers) { if (company.near && company.near.alive) company.intel = { near: company.near, nearDist: company.nearDist, nearPt: company.nearPt }; }
    handleEngineers(ai, engineers, mine, foes);
    if (!foes.length) { explore(ai, mine); return; }
    handlePlanes(ai, mine, foes);
    const foeById = id => foes.find(foe => foe.id === id);
    const myTotal = Sim.strength(sim, ai.side), foeTotal = foes.reduce((men, foe) => men + foe.dots.length, 0);
    let anyEngaged = false;
    const dugIn = foe => foe.entrenched || foe.digging;
    const soft = foes.filter(foe => !dugIn(foe));          // enemies caught outside a trench
    // The longer nothing happens, the worse the odds the computer will accept.
    const threshold = Math.max(0.35, 0.9 - ai.idle / 150);

    // Biggest armies choose first so smaller ones can pile on to their targets.
    mine.sort((p, q) => q.dots.length - p.dots.length);

    // Stalemate breaker: if neither side's strength has really moved for two minutes and we are not
    // the weaker side, the strongest dug-in army climbs out to look for a fight.
    if (Math.abs(foeTotal - ai.refFoe) > foeTotal * 0.05 || Math.abs(myTotal - ai.refMine) > myTotal * 0.05) { ai.refFoe = foeTotal; ai.refMine = myTotal; ai.stale = 0; }
    else ai.stale += elapsed;
    // That only applies while there is an enemy in the open to go after. Against a dug-in line the computer holds its own.
    if (ai.stale > 120 && myTotal >= foeTotal * 0.9 && soft.length) {
      const front = frontArmies(mine);
      const d = mine.find(army => army.entrenched && army.leaving <= 0 && !army.charge && !Sim.detOf(sim, army) && !(army.hillHeight > 0.45) && !holdsBridge(ai, army) && !neededInLine(ai, army, front, foes));   // never the one holding a hill, nor one holding the line closed
      if (d) { sendOrder('entrench', d); d.ai.target = null; }
      ai.stale = 60;
    }
    // Trench against trench the computer does not just sit. Every so often it raids the enemy trench it
    // has the best odds against, to wreck it, and it sends one army round an open flank to sit on a supply road.
    const holding = mine.filter(army => !army.parent);
    // An enemy army kept back out of the fighting (a reserve) does not count: the front is still a stalemate.
    const softNear = soft.filter(foe => mine.some(army => !army.parent && Sim.dist(army.x, army.y, foe.x, foe.y) < 600 + army.width / 2 + foe.width / 2));
    const stalemate = !softNear.length && holding.every(army => army.entrenched || army.ai.raid);
    ai.dugFor = stalemate ? (ai.dugFor || 0) + elapsed : 0;
    // Planned offensives: the computer's way of breaking a trench stalemate, under the same rules, countdown
    // and fog as the player's. Its own trenches under concentrated fire get bunkers and counter-battery fire.
    offensive(ai, holding, foes, stalemate);
    defend(ai, mine);
    // (Brian 12-24) A trench hit from the flank or rear swings round to face it, or falls back to a safer spot.
    flankGuard(ai, mine, foes, elapsed);
    // (Brian 12-17) Keep the line closed: reserves go to any gap or open flank with the enemy about, valuable ground or not.
    plugGaps(ai, mine, foes);
    const front = frontArmies(mine);
    flankStrike(ai, mine, foes, front, !softNear.length, elapsed);
    peakStep(ai, mine, foes, front);                 // (12-19) the Isonzo's summits: guard ours, take theirs when open
    bridgeStep(ai, mine, foes, front);               // (Brian 12-24) bridges: hold our end, then get a foothold over the river
    if (stalemate && ai.dugFor > 120 && sim.time > (ai.nextRoadRaid || 0) && holding.length >= 3 && !holding.some(army => army.ai.raid)) {
      ai.nextRoadRaid = sim.time + 60;
      const raider = holding.filter(army => army.entrenched && army.dots.length >= 100 && !Sim.detOf(sim, army) && !neededInLine(ai, army, front, foes)).sort((p, q) => p.dots.length - q.dots.length)[0];
      const route = raider && roadRaidRoute(ai, raider, foes);
      if (route) {
        raider.ai.raid = { phase: 'go', way: route, waypoints: route.slice(), startDots: raider.dots.length, home: { x: raider.x, y: raider.y } };
        raider.ai.target = null; sendOrder('entrench', raider);
        ai.nextRoadRaid = sim.time + 300;
      }
    }
    for (const army of mine) {
      const notes = army.ai;
      const men = army.dots.length;
      if (army.leaving > 0) continue;
      if (Sim.unitPlan(sim, army)) { if (army.firing) anyEngaged = true; continue; }   // in an offensive: the plan gives its orders
      if (army.charge) { anyEngaged = true; continue; }
      if (notes.raid && raidStep(ai, army)) continue;
      if (notes.peakWant != null && peakGo(ai, army)) continue;
      if (notes.bridgeWant != null && bridgeGo(ai, army)) continue;
      if (notes.shift && shiftStep(ai, army)) continue;
      if (notes.plug && plugStep(ai, army)) continue;

      if (army.entrenched) {
        if (army.firing) {
          anyEngaged = true; notes.quiet = 0;
          // Trench against trench is a stalemate: with a clear edge in numbers, go over the top.
          if (goodCharge(army) && sim.time - (notes.charged || -99) > 45) { sendOrder('charge', army); notes.charged = sim.time; continue; }
        }
        // Enemy nearby but out of range: bend the trench forward to reach them.
        else if (army.intel.near && !dugIn(army.intel.near) && army.intel.nearDist < 650 && sim.time - (notes.rebend || -99) > 30) { sendOrder('bendToEnemy', army); notes.rebend = sim.time; }
        else notes.quiet = (notes.quiet || 0) + elapsed;
        // Climb out once the front has been quiet for a while and we are not outmatched.
        // A hill is held on to while the enemy is anywhere near it. One far from the fighting is given up like any other trench.
        const keepBridge = ((holdsBridge(ai, army) || holdsPass(ai, army)) && army.intel.nearDist < C.AI_BRIDGE_KEEP)          // a bridge or a pass is held while the enemy is about
          || holdsPeak(ai, army)                                                          // (12-19) a summit is held for good
          || neededInLine(ai, army, front, foes);                                         // and so is a stretch of line that would leave a gap
        if (!keepBridge && notes.quiet > (army.hillHeight > 0.45 && army.intel.nearDist < 900 ? 240 : 45) && soft.length && !Sim.detOf(sim, army) && ((army.intel.nearDist > 700 && myTotal > foeTotal * 0.85) || myTotal > foeTotal * 1.25)) { sendOrder('entrench', army); notes.target = null; }
        // Dug in out of reach of everyone, with nothing to hold the place for: come out and move up to the fighting.
        if (!keepBridge && !army.firing && army.intel.nearDist > 800 && notes.quiet > 30 && !soft.length && !notes.raid && !Sim.detOf(sim, army)) { sendOrder('entrench', army); notes.target = null; notes.hillTried = notes.hillTried || {}; summits(sim).forEach((place, k) => { notes.hillTried[k] = sim.time + 120; }); }
        continue;
      }
      if (army.digging) { if (army.firing) anyEngaged = true; continue; }

      // (12-08) An enemy battery close by with no enemy troops near it: rush the guns.
      if (!army.engineer && (!army.intel.near || army.intel.nearDist > 500) && sim.time - (notes.charged || -99) > 20) {
        const gun = sim.guns.find(other => other.alive && other.side !== ai.side && Sim.sees(sim, ai.side, other) && Sim.dist(other.x, other.y, army.x, army.y) < C.OPEN_CHARGE_RANGE
          && !foes.some(foe => Sim.dist(foe.x, foe.y, other.x, other.y) < 250));
        if (gun && sendOrder('charge', army, { target: gun.id })) { notes.charged = sim.time; anyEngaged = true; continue; }
      }
      // In contact: fight it out, and dig in if outnumbered here.
      if (army.mode === 'line' && army.intel.near && army.intel.nearDist < C.FIRE + 150 && !army.firing) {
        // Deployed but out of range: walk the line forward, unless they are dug in. Then dig in opposite them,
        // unless this army is going round the end of their trench: then it keeps going until it is beside or behind it.
        const flanking = notes.flank === army.intel.near.id && !army.intel.near.ghost;
        if (flanking && !army.order) { const waypoint = (notes.plan && notes.plan.shift()) || notes.strike || army.intel.near; sendOrder('orderMove', army, { x: waypoint.x, y: waypoint.y }); }
        else if (flanking) {}
        else if (dugIn(army.intel.near)) sendOrder('entrench', army);
        else if (!army.order) sendOrder('orderMove', army, { x: army.intel.near.x, y: army.intel.near.y });
        continue;
      }
      if (army.mode === 'line' && army.firing) {
        anyEngaged = true;
        if (goodCharge(army) && sim.time - (notes.charged || -99) > 45) { sendOrder('charge', army); notes.charged = sim.time; continue; }
        // Never stand in the open shooting at the front of a trench. Beside or behind it is another matter: stay and pour fire in.
        if (dugIn(army.intel.near) && !onFlankOf(army, army.intel.near)) { sendOrder('entrench', army); continue; }
        if (dugIn(army.intel.near)) continue;
        let foeLocal = 0, myLocal = 0;
        for (const foe of foes) if (Sim.dist(foe.x, foe.y, army.x, army.y) < C.FIRE + 250) foeLocal += foe.dots.length;
        for (const friend of mine) if (Sim.dist(friend.x, friend.y, army.x, army.y) < 450) myLocal += friend.dots.length;
        if (myLocal < foeLocal * 0.85 && !army.flanked) sendOrder('entrench', army);
        continue;
      }
      if (army.withdraw || (army.order && army.order.entrench)) continue;

      // (12-19) Summits first, on the Isonzo: an observation post over the valley, held for good.
      if (notes.peak != null) notes.peak = null;
      if (army.mode === 'column' && !notes.flank && (!army.intel.near || army.intel.nearDist > 420)) {
        const peak = pickPeak(ai, army, mine, foes);
        if (peak) {
          notes.peak = peak.id; (notes.peakTried = notes.peakTried || {})[peak.id] = sim.time + 150; notes.target = null; notes.plan = null;
          sendOrder('orderMove', army, { x: peak.x, y: peak.y, digIn: true });
          continue;
        }
      }
      // Bridges first: whoever holds the crossings can supply and attack over the river.
      if (notes.bridge != null) notes.bridge = null;                               // the last attempt is over, one way or another
      if (army.mode === 'column' && !notes.flank && (!army.intel.near || army.intel.nearDist > 420)) {
        const bridge = pickBridge(ai, army, mine, foes);
        if (bridge) {
          const spot = bridgeSpot(ai, army, bridge);
          notes.bridge = bridge.id; (notes.bridgeTried = notes.bridgeTried || {})[bridge.id] = sim.time + 150; notes.target = null; notes.plan = null;
          sendOrder('orderMove', army, { x: spot.x, y: spot.y, digIn: true });
          continue;
        }
      }
      // (12-19) Passes next, in the mountains: the valley mouth of a pass, held like a bridge.
      if (notes.pass != null) notes.pass = null;
      if (army.mode === 'column' && !notes.flank && (!army.intel.near || army.intel.nearDist > 420)) {
        const choice = pickPass(ai, army, mine, foes);
        if (choice) {
          notes.pass = choice.pass; (notes.passTried = notes.passTried || {})[choice.pass] = sim.time + 150; notes.target = null; notes.plan = null;
          sendOrder('orderMove', army, { x: choice.spot.x, y: choice.spot.y, digIn: true });
          continue;
        }
      }
      // Towns next, while no fight is at hand: march in and dig in there. They pay points, and the railway towns hold the track.
      if (notes.town != null) notes.town = null;
      if (army.mode === 'column' && !notes.flank && (!army.intel.near || army.intel.nearDist > 480)) {
        const place = pickTown(ai, army, mine, foes);
        if (place) {
          notes.town = place.id; (notes.townTried = notes.townTried || {})[place.id] = sim.time + 120; notes.target = null; notes.plan = null;
          sendOrder('orderMove', army, { x: place.x + (ai.side === 1 ? 60 : -60), y: place.y, digIn: true });
          continue;
        }
      }
      // High ground next: make for a free hill and dig in on top of it.
      if (notes.hill != null) notes.hill = null;                                  // the last attempt is over, one way or another
      if (army.mode === 'column' && !notes.flank && !(army.hillHeight > 0.45) && (!army.intel.near || army.intel.nearDist > 480)) {
        const k = pickHill(ai, army, mine, foes);
        if (k != null) {
          const place = summits(sim)[k];
          notes.hill = k; (notes.hillTried = notes.hillTried || {})[k] = sim.time + 90; notes.target = null; notes.plan = null;
          sendOrder('orderMove', army, { x: place.x, y: place.y, digIn: true });
          continue;
        }
      }

      // Free to manoeuvre: keep a plan for a while, then think again.
      notes.planAge = (notes.planAge || 0) + elapsed;
      const target = notes.target ? foeById(notes.target) : null;
      const stale = !target || notes.planAge > (notes.flank ? 60 : 12) || (notes.at && Sim.dist(target.x, target.y, notes.at.x, notes.at.y) > 200);
      if (!stale) {
        if (!army.order && notes.plan && notes.plan.length) { const waypoint = notes.plan.shift(); sendOrder('orderMove', army, { x: waypoint.x, y: waypoint.y }); }
        else if (!army.order) notes.target = null;
        continue;
      }

      let best = null, bestScore = Infinity, bestEnd = null;
      for (const foe of foes) {
        let support = 0;
        for (const friend of mine) if (friend !== army && friend.ai.target === foe.id) support += friend.dots.length;
        // A dug-in enemy is only worth attacking with a crushing edge, however long things have been quiet.
        // (Brian 12-17) Unless the end of its line is open: going round it to fire in from beside and behind
        // takes far fewer men, since the trench is no help to its defenders that way.
        const end = dugIn(foe) && men >= 100 ? openEnd(ai, foe, foes, army) : null;
        const need = foe.dots.length * (end ? C.AI_FLANK_ODDS : foe.entrenched ? 3.5 : foe.digging ? 2 : 1);
        const odds = (men + support) / need;
        if (odds < (dugIn(foe) ? 0.9 : threshold)) continue;
        const score = (end ? end.length : Sim.dist(army.x, army.y, foe.x, foe.y)) / 1000 - Math.min(odds, 3) * 0.5;
        if (score < bestScore) { bestScore = score; best = foe; bestEnd = end; }
      }

      if (best) {
        notes.target = best.id; notes.planAge = 0; notes.at = { x: best.x, y: best.y };
        notes.flank = bestEnd ? best.id : null; notes.strike = bestEnd ? bestEnd.strike : null;
        const busy = best.mode === 'line' && (best.entrenched || best.digging || best.firing);
        if (bestEnd) notes.plan = bestEnd.way.slice();
        else if (busy && Sim.dist(army.x, army.y, best.x, best.y) > C.FIRE + 60) {
          // Swing wide and come in on the end of the line rather than its front.
          const faceX = Math.cos(best.facing), faceY = Math.sin(best.facing);
          const sideX = -faceY, sideY = faceX;
          const side = ((army.x - best.x) * sideX + (army.y - best.y) * sideY) >= 0 ? 1 : -1;
          const swingOut = best.width / 2 + C.FIRE + 90;
          const flankPoint = { x: best.x + sideX * side * swingOut + faceX * 60, y: best.y + sideY * side * swingOut + faceY * 60 };
          const rearPoint = { x: best.x - faceX * 110, y: best.y - faceY * 110 };
          const inFront = (army.x - best.x) * faceX + (army.y - best.y) * faceY > 0;
          notes.plan = inFront ? [flankPoint, rearPoint] : [rearPoint];
        } else notes.plan = [{ x: best.x, y: best.y }];
        const waypoint = notes.plan.shift();
        sendOrder('orderMove', army, { x: waypoint.x, y: waypoint.y });
      } else {
        // Nothing worth attacking alone: close up on the strongest friend, or dig in if threatened.
        notes.target = null; notes.plan = null; notes.flank = null; notes.strike = null;
        const biggest = mine[0];
        if (army.intel.near && army.intel.nearDist < 650 && army.intel.near.dots.length > men * 1.1) sendOrder('entrench', army);
        else if (!soft.length && army.intel.near) {
          // Everyone opposite is dug in: take up a line just out of their range and dig in too.
          const p = army.intel.nearPt || army.intel.near, d = army.intel.nearDist, want = C.FIRE + 150;
          if (d < want + 110) sendOrder('entrench', army);
          else {
            // Take up the line on the best ground on offer: a height within reach of them beats the flat.
            const enemyDist = Sim.dist(army.x, army.y, p.x, p.y) || 1, baseAngle = Math.atan2(army.y - p.y, army.x - p.x);
            const ground = (x, y) => Sim.heightAt(sim, x, y) + 0.8 * Sim.forestAt(sim, x, y) - 0.8 * Sim.marshAt(sim, x, y);   // a wood to dig into is worth nearly a hill; a marsh floods a trench
            let bestX = p.x + (army.x - p.x) / enemyDist * (want + 30), bestY = p.y + (army.y - p.y) / enemyDist * (want + 30), bestHeight = ground(bestX, bestY) + 0.15;
            for (const angleOffset of [-0.7, -0.35, 0.35, 0.7]) for (const range of [want - 60, want + 30]) {
              const x = p.x + Math.cos(baseAngle + angleOffset) * range, y = p.y + Math.sin(baseAngle + angleOffset) * range;
              if (x < 80 || y < 80 || x > C.W - 80 || y > C.H - 80 || foeDist(foes, x, y) < want - 110) continue;
              const height = ground(x, y);
              if (height > bestHeight) { bestHeight = height; bestX = x; bestY = y; }
            }
            sendOrder('orderMove', army, { x: bestX, y: bestY, digIn: true });
          }
        }
        else if (biggest !== army && Sim.dist(army.x, army.y, biggest.x, biggest.y) > 420) {
          const angle = Math.atan2(army.y - biggest.y, army.x - biggest.x);
          sendOrder('orderMove', army, { x: biggest.x + Math.cos(angle) * 330, y: biggest.y + Math.sin(angle) * 330 });
          notes.planAge = 6;
        } else sendOrder('halt', army);
      }
    }
    ai.idle = anyEngaged ? 0 : ai.idle + elapsed;
  }

  return { create, update };
})();
