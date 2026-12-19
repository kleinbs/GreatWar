  // FILE sim/army-update.js : each army's per-tick state: contact, deploying, digging, marching, linking up with friends, moving its dots.
  function nearestEnemyAnywhere(sim, army) {
    let best = null, bestDist = Infinity;
    for (const enemy of sim.armies) if (enemy.alive && enemy.side !== army.side) {
      const distance = dist(army.x, army.y, enemy.x, enemy.y); if (distance < bestDist) { bestDist = distance; best = enemy; }
    }
    return best;
  }

  /* ---------- one tick ---------- */

  function turnToward(current, want, max) {
    let turn = want - current;
    while (turn > Math.PI) turn -= 2 * Math.PI;
    while (turn < -Math.PI) turn += 2 * Math.PI;
    return current + clamp(turn, -max, max);
  }

  // A deployed line with no orders shuffles sideways until its end meets the end of the
  // nearest friendly line: gaps close, and lines standing on top of each other move apart.
  function linkUp(sim, army, dt, speed) {
    const ownRightX = -Math.sin(army.facing), ownRightY = Math.cos(army.facing);
    let bestFriend = null, bestGap = C.LINK_RANGE, bestDelta = 0, bestRightX = 0, bestRightY = 0;
    for (const friend of sim.armies) {
      if (!friend.alive || friend === army || friend.side !== army.side || friend.mode !== 'line' || friend.charge) continue;
      if (Math.cos(army.facing - friend.facing) < 0.3) continue;      // facing different ways: not one front
      const frontX = Math.cos(friend.facing), frontY = Math.sin(friend.facing), rightX = -frontY, rightY = frontX;
      const sideOffset = (army.x - friend.x) * rightX + (army.y - friend.y) * rightY, forwardOffset = (army.x - friend.x) * frontX + (army.y - friend.y) * frontY;
      if (Math.abs(forwardOffset) > 320) continue;
      const side = sideOffset > 0 ? 1 : sideOffset < 0 ? -1 : (army.id > friend.id ? 1 : -1);
      const spacing = friend.width / 2 + army.width / 2 * Math.abs(ownRightX * rightX + ownRightY * rightY) + 6;
      const gap = Math.abs(sideOffset) - spacing;                          // negative means overlapping
      if (gap < bestGap) { bestGap = gap; bestFriend = friend; bestDelta = side * spacing - sideOffset; bestRightX = rightX; bestRightY = rightY; }
    }
    if (!bestFriend || Math.abs(bestDelta) < 4) return;
    const step = Math.min(Math.abs(bestDelta), speed * C.LINE_ADV * dt) * Math.sign(bestDelta);
    const newX = clamp(army.x + bestRightX * step, 20, C.W - 20), newY = clamp(army.y + bestRightY * step, 20, C.H - 20);
    // Never shuffle into the enemy.
    for (const along of [-0.5, 0, 0.5]) {
      const offsetX = ownRightX * army.width * along, offsetY = ownRightY * army.width * along;
      const clearance = enemyClear(sim, army.side, newX + offsetX, newY + offsetY);
      if (clearance < C.MIN_GAP && clearance < enemyClear(sim, army.side, army.x + offsetX, army.y + offsetY)) return;
    }
    army.x = newX; army.y = newY;
  }

  // Slide a line back inside the map if either end hangs over the edge.
  function keepOnMap(army) {
    if (army.entering) { if (army.x > 40 && army.x < C.W - 40) army.entering = false; else return; }    // still marching on from off the map
    const rightX = -Math.sin(army.facing), rightY = Math.cos(army.facing), margin = 12;
    army.width = Math.min(army.width, Math.abs(rightX) > 0.02 ? (C.W - 2 * margin) / Math.abs(rightX) : Infinity, Math.abs(rightY) > 0.02 ? (C.H - 2 * margin) / Math.abs(rightY) : Infinity);
    const halfX = Math.abs(rightX) * army.width / 2, halfY = Math.abs(rightY) * army.width / 2;
    army.x = clamp(army.x, margin + halfX, C.W - margin - halfX); army.y = clamp(army.y, margin + halfY, C.H - margin - halfY);
  }

  function updateState(sim, army, dt) {
    const enemy = army.near, enemyDist = army.nearDist;
    // The ground sets the pace: taken from the way the army moved last tick.
    { const moveX = army.x - (army.px === undefined ? army.x : army.px), moveY = army.y - (army.py === undefined ? army.y : army.py), moved = Math.hypot(moveX, moveY);
      if (moved > 0.01) army.pace = paceAt(sim, army.x, army.y, moveX / moved, moveY / moved, army.mode === 'column' && !!army.order);
      else if (army.mode === 'column' && army.order) { const waypoint = army.order.path && army.order.path[0] || army.order, length = Math.hypot(waypoint.x - army.x, waypoint.y - army.y) || 1; army.pace = paceAt(sim, army.x, army.y, (waypoint.x - army.x) / length, (waypoint.y - army.y) / length, true); }
      else army.pace = 1;
      army.px = army.x; army.py = army.y; }
    const speed = speedOf(army.dots.length) * (army.pace || 1);
    if (army.rout) {
      // Cohesion comes back with time, or on getting near where it was running to.
      const rout = army.rout;
      if (sim.time >= rout.until || !army.order || army.mode !== 'column' || dist(army.x, army.y, rout.x, rout.y) < C.ROUT_NEAR) {
        army.rout = null;
        if (!rout.line) { army.order = null; army.withdraw = false; }       // at a fall-back line it carries on and digs in
        sim.events.push({ t: sim.time, side: army.side, text: army.name + ' has rallied and takes orders again', x: army.x, y: army.y });
      }
    }
    if (army.mode === 'column') {
      if (army.rout) army.withdraw = true;
      else if (army.withdraw && (!enemy || enemyDist > C.CONTACT + 80)) army.withdraw = false;
      // Deploy on contact, or as soon as a deployed enemy line has us in range.
      if (enemy && !army.withdraw && (enemyDist < C.CONTACT || (enemyDist < rangeOf(enemy, army) - 25 && enemy.mode === 'line'))) { deploy(sim, army, enemy); return; }
      // An enemy battery close by, moving or not: form line and shoot it. (Not while pulling back from a fight.)
      if (army.gunNear && !army.withdraw && !army.rout && !army.entering && army.gunDist < C.FIRE - 10) {
        const gun = army.gunNear, chase = army.order && army.order.gun === gun.id ? gun.id : army.chase;
        deploy(sim, army, { mode: 'line', x: gun.x, y: gun.y }); army.chase = chase; return;
      }
      // Ordered to attack a battery: keep after it wherever it goes, for as long as it can be seen.
      if (army.order && army.order.gun != null) {
        const gun = gunById(sim, army.order.gun);
        if (!gun || !sees(sim, army.side, gun)) { army.order.gun = null; }
        else if (dist(gun.x, gun.y, army.order.x, army.order.y) > 50) { army.order.x = gun.x; army.order.y = gun.y; army.order.path = route(sim, army.x, army.y, gun.x, gun.y); }
      }
      if (army.order) {
        // March by the planned route, one point after another; the last point is the destination itself.
        const path = army.order.path, final = !path || path.length <= 1, waypoint = final ? army.order : path[0];
        const dx = waypoint.x - army.x, dy = waypoint.y - army.y, length = Math.hypot(dx, dy);
        if (length <= speed * dt + 1 && !final) { army.x = waypoint.x; army.y = waypoint.y; path.shift(); }
        else if (length <= speed * dt + 1) { army.x = army.order.x; army.y = army.order.y; const dig = army.order.entrench; army.order = null; if (dig) { army.rout = null; entrench(sim, army, true); return; } }
        else {
          army.heading = Math.atan2(dy, dx);
          const newX = army.x + dx / length * speed * dt, newY = army.y + dy / length * speed * dt;
          // An enemy formation is a wall: a column cannot march through it.
          const clearance = enemyClear(sim, army.side, newX, newY);
          if (clearance < 60 && clearance < enemyClear(sim, army.side, army.x, army.y)) {
            if (!army.rout) { army.order = null; army.withdraw = false; return; }
            // Running men do not stop at an enemy in the way: they shy away from him and look for another way round.
            const nearPoint = army.nearPt || army.near, awayX = nearPoint ? army.x - nearPoint.x : 0, awayY = nearPoint ? army.y - nearPoint.y : 0, awayLength = Math.hypot(awayX, awayY);
            if (awayLength > 1) { const fleeX = army.x + awayX / awayLength * speed * dt, fleeY = army.y + awayY / awayLength * speed * dt; if (fleeX > 40 && fleeY > 40 && fleeX < C.W - 40 && fleeY < C.H - 40 && enemyClear(sim, army.side, fleeX, fleeY) >= enemyClear(sim, army.side, army.x, army.y)) { army.x = fleeX; army.y = fleeY; } }
            army.order.path = null;                                   // the planned way is shut: straight for home from here
            return;
          }
          army.x = newX; army.y = newY;
        }
        const last = army.trail[army.trail.length - 1];
        if (!last || dist(last.x, last.y, army.x, army.y) >= 5) {
          army.trail.push({ x: army.x, y: army.y });
          const maxPoints = Math.ceil(army.dots.length / C.COL_ABREAST) * C.COL_RANK / 5 + 12;
          if (army.trail.length > maxPoints) army.trail.splice(0, army.trail.length - maxPoints);
        }
      }
      return;
    }
    // --- deployed in line ---
    if (army.charge) { updateCharge(sim, army, dt, speed); return; }
    if (army.leaving > 0) {
      army.leaving -= dt;
      if (army.leaving <= 0) { army.leaving = 0; leaveTrench(sim, army); army.entrenched = false; army.dig = 0; unTrench(army); }
      return;
    }
    if (army.captureWidth && !army.digAt && (sim.time - (army.widenTried || 0)) > 3) { army.widenTried = sim.time; widenCaptured(sim, army); }   // a captured stub spreads out once there is room
    if (army.entrenched) return;                  // immobile, facing fixed
    // (Brian 12-08) A battery in rifle range and no enemy troops at hand: the infantry rushes the guns and overruns them,
    // rather than standing and trading fire with them while their shells tear into it. Both sides do this.
    if (C.GUN_RUSH && !army.digging && !army.withdraw && !army.engineer && !army.parent && army.gunNear && army.gunDist < C.FIRE && (!army.near || army.nearDist > C.CONTACT + 120)
      && (!army.order || army.order.gun === army.gunNear.id || army.chase === army.gunNear.id) && sees(sim, army.side, army.gunNear) && openCharge(sim, army, army.gunNear)) return;
    if (army.digging) {
      if (army.digAt) {                                   // still walking to where the trench will be
        const dx = army.digAt.x - army.x, dy = army.digAt.y - army.y, length = Math.hypot(dx, dy), step = speed * dt;
        const arrive = () => { army.digAt = null; army.laidBody = null; if (army.bend) army.bend = limitBend(sim, army, army.bend); trimFriendly(sim, army); trimEnemy(sim, army); if (army.captureWidth) { army.widenTried = sim.time; widenCaptured(sim, army); } };   // the enemy may have moved up meanwhile
        if (length <= step + 1) { army.x = army.digAt.x; army.y = army.digAt.y; arrive(); }
        else {
          // The enemy is a wall on the way there too: a line that would walk into them stops and digs where it stands.
          const moveX = dx / length * step, moveY = dy / length * step; let blocked = false;
          for (const point of army.body) { const clearance = enemyClear(sim, army.side, point.x + moveX, point.y + moveY, true); if (clearance < 60 && clearance < enemyClear(sim, army.side, point.x, point.y, true)) { blocked = true; break; } }
          if (blocked) arrive(); else { army.x += moveX; army.y += moveY; }
        }
        return;
      }
      if (army.formed > 0.8) army.dig += dt / (C.DIG_TIME * (1 + (C.ROCK_DIG - 1) * (army.rock || 0)));   // digging starts once the men are in place; rock is slow (sim/mountains.js)
      if (army.dig >= 1) {
        army.dig = 1; army.digging = false; army.entrenched = true;
        if (army.bend) army.bend = limitBend(sim, army, army.bend);
        trimFriendly(sim, army); trimEnemy(sim, army);
        if (!army.redug) sim.events.push({ t: sim.time, side: army.side, text: army.name + ' is entrenched' });   // say it once, not on every reshape
        army.redug = false;
      }
      return;
    }
    // A line left with no orders does not stand in the open trading fire with a trench: it digs in opposite.
    if (!army.order && army.firing && enemy && enemy.entrenched && !army.parent && !army.noAutoDig && army.formed > 0.8) {
      army.vsTrench = (army.vsTrench || 0) + dt;
      if (army.vsTrench > C.AUTO_DIG) { army.vsTrench = 0; sim.events.push({ t: sim.time, side: army.side, text: army.name + ' is digging in opposite the enemy trench' }); entrench(sim, army); return; }
    } else army.vsTrench = 0;
    const inContact = enemy && enemyDist < Math.max(C.RELEASE, rangeOf(enemy, army), rangeOf(army, enemy));   // in touch as long as either side can shoot
    if (inContact) {
      const point = aimPoint(army, enemy);
      army.facing = turnToward(army.facing, Math.atan2(point.y - army.y, point.x - army.x), C.LINE_TURN * dt);
    }
    // No enemy troops at hand but a battery in reach: front it. One it was sent to attack that has got
    // out of range is followed.
    if (!inContact && army.gunNear && army.gunDist < C.FIRE + 60) army.facing = turnToward(army.facing, Math.atan2(army.gunNear.y - army.y, army.gunNear.x - army.x), C.LINE_TURN * 2 * dt);
    if (army.chase != null && !army.order) {
      const gun = gunById(sim, army.chase);
      if (!gun || !sees(sim, army.side, gun)) army.chase = null;
      else if (!inContact && army.gunNear === gun && army.gunDist > C.FIRE - 30) { if (orderMove(sim, army, gun.x, gun.y) && army.order) army.order.gun = gun.id; }
    }
    const wantWidth = desiredWidth(army, inContact ? enemy : null);
    // If an end of the line is running into an enemy formation, pull that end in.
    let squeezed = false;
    {
      const rx = -Math.sin(army.facing), ry = Math.cos(army.facing);
      for (const endSign of [-1, 1]) {
        if (enemyClear(sim, army.side, army.x + rx * endSign * army.width / 2, army.y + ry * endSign * army.width / 2, true) < 70 && army.width > naturalWidth(army.dots.length) * 0.7) {
          squeezed = true; army.width -= 80 * dt; army.x -= rx * endSign * 40 * dt; army.y -= ry * endSign * 40 * dt;
        }
      }
    }
    if (!squeezed) army.width += clamp(wantWidth - army.width, -C.WIDTH_RATE * dt, C.WIDTH_RATE * dt);
    // An idle line does not stand and watch a neighbour being shot up just out of its range.
    if (!army.order && !army.firing && enemy && enemyDist > rangeOf(army, enemy) - 10 && enemyDist < C.SUPPORT_RANGE + 100 && enemy.firing) {
      const point = aimPoint(army, enemy), dx = point.x - army.x, dy = point.y - army.y, length = Math.hypot(dx, dy), step = speed * C.LINE_ADV * dt;
      if (length > 1) { army.x += dx / length * step; army.y += dy / length * step; }
    } else if (!army.order && !squeezed) linkUp(sim, army, dt, speed);
    keepOnMap(army);
    if (army.order) {
      if (!inContact || army.withdraw) { toColumn(army); return; }
      const dx = army.order.x - army.x, dy = army.order.y - army.y, length = Math.hypot(dx, dy);
      const step = speed * C.LINE_ADV * dt;
      if (length <= step + 1 || enemyDist < C.MIN_GAP) { const dig = army.order.entrench && length <= step + 1; army.order = null; if (dig) entrench(sim, army, true); }
      else { army.x += dx / length * step; army.y += dy / length * step; }
    }
  }

  function updateDots(army, dt) {
    const count = army.dots.length;
    const step = (speedOf(count) * 1.6 + 25) * dt;
    let formed = 0;
    const geometry = army.mode === 'line' ? lineGeometry(army) : null;
    if (!geometry) computeRanks(army);
    // (Brian 12-17) In a hand-to-hand fight the men leave their lines (see closeQuarters).
    const melee = army.charge && army.charge.phase === 'melee' && army.charge.melee, mash = army.mashedBy;
    for (let i = 0; i < count; i++) {
      const dot = army.dots[i];
      let slot = geometry ? lineSlot(army, i, geometry) : columnSlot(army, i);
      if (slot && !dot.path) {
        if (melee) slot = scrumSlot(melee, slot, dot);
        else if (mash && geometry && mash.body.some(point => dist(point.x, point.y, slot.x, slot.y) < C.CHARGE_REACH + C.MASH_REACH)) slot = scrumSlot(mash.ground, slot, dot);
      }
      if (dot.path) {
        // Reinforcements hurry up the supply roads, then turn off them to join their army.
        const targetX = slot ? slot.x : army.x, targetY = slot ? slot.y : army.y, roadStep = step * 2.6;
        if (dot.leg >= dot.path.length || dist(dot.x, dot.y, targetX, targetY) < 60) dot.path = null;
        else {
          let left = roadStep;
          while (left > 0 && dot.leg < dot.path.length) {
            const waypoint = dot.path[dot.leg], dx = waypoint.x - dot.x, dy = waypoint.y - dot.y, length = Math.hypot(dx, dy);
            if (length <= left) { dot.x = waypoint.x; dot.y = waypoint.y; left -= length; dot.leg++; }
            else { dot.x += dx / length * left; dot.y += dy / length * left; left = 0; }
          }
          continue;
        }
      }
      if (!slot) continue;
      const dx = slot.x - dot.x, dy = slot.y - dot.y, length = Math.hypot(dx, dy);
      if (length <= step) { dot.x = slot.x; dot.y = slot.y; formed++; if (dot.reinf) dot.reinf = false; }
      else { dot.x += dx / length * step; dot.y += dy / length * step; if (length < 14) formed++; }
    }
    army.formed = count ? formed / count : 0;
    if (army.charge) army.charge.melee = null; army.mashedBy = null;   // set again each tick while the fight lasts
  }

  // Which way a line fronts at the point of it nearest to p: a bent trench faces different ways along its length.
  function frontAt(line, point) {
    const rightX = -Math.sin(line.facing), rightY = Math.cos(line.facing), frontX = Math.cos(line.facing), frontY = Math.sin(line.facing);
    const lateral = clamp((point.x - line.x) * rightX + (point.y - line.y) * rightY, -line.width / 2, line.width / 2);
    const slope = line.bend ? (bendAt(line, Math.min(line.width / 2, lateral + 15)) - bendAt(line, Math.max(-line.width / 2, lateral - 15))) / 30 : 0;
    const normalX = frontX - rightX * slope, normalY = frontY - rightY * slope, length = Math.hypot(normalX, normalY) || 1;
    return { x: normalX / length, y: normalY / length };
  }
  // The two points, one on each formation, that are nearest each other.
  function closest(army, other) {
    let bestDistSq = Infinity, fromPoint = null, toPoint = null;
    for (const point of army.body) for (const otherPoint of other.body) {
      const distSq = (point.x - otherPoint.x) * (point.x - otherPoint.x) + (point.y - otherPoint.y) * (point.y - otherPoint.y);
      if (distSq < bestDistSq) { bestDistSq = distSq; fromPoint = point; toPoint = otherPoint; }
    }
    return { d: Math.sqrt(bestDistSq), s: fromPoint, t: toPoint };
  }
