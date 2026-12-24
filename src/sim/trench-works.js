  // FILE sim/trench-works.js : trenches that improve themselves, old trenches left behind, re-occupying them, turning to face rear fire, joining a trench line.
  // (Brian 12-19) Trench works are not bought: the men improve the trench they hold, in four stages, the longer they hold it:
  // 1 the trench itself, 2 barbed wire in front, 3 a reinforced trench (shelters better, wrecks slower), 4 bunkers against shells.
  // Shells and charges slow the work to a quarter. Wire cut by shells and charges is restrung at the same pace.
  // The works stay with the trench (sim.works keeps `trenchAge`), so whoever moves in later keeps them, all but wire strung the other way.
  // (Brian 12-24) Engineers in a trench (their own, or an army's they have joined) do the work ENG_WORKS_PACE times faster.
  function trenchStage(trench) {
    if (trench.trenchAge == null) return trench.bunker ? 4 : trench.reinforced ? 3 : trench.wire > 0.03 ? 2 : 1;   // an enemy trench: only what can be seen of it
    return trench.trenchAge >= C.WORKS_BUNKER_AT ? 4 : trench.trenchAge >= C.WORKS_REINFORCED_AT ? 3 : trench.trenchAge >= C.WORKS_WIRE_AT ? 2 : 1;
  }
  // Seconds of quiet work until the next stage, or 0 when the trench has its bunkers.
  function nextStageIn(trench) {
    const age = trench.trenchAge || 0;
    for (const at of [C.WORKS_WIRE_AT, C.WORKS_REINFORCED_AT, C.WORKS_BUNKER_AT]) if (age < at) return at - age;
    return 0;
  }
  const STAGE_NEWS = { 2: ' has strung barbed wire in front of its trench', 3: ' has reinforced its trench', 4: ' has built bunkers in its trench' };
  function improveTrench(sim, army, dt) {
    if (!army.alive || !army.entrenched || army.parent || army.leaving > 0 || army.rout) return;
    // (Brian 12-24) Engineers in the trench, their own or an army's they have joined, put the works up much faster.
    const engineers = army.engineer || !!(army.sappers && army.sappers.length);
    const before = trenchStage(army), pace = (sim.time - (army.hitAt || -999) > C.TRENCH_REST ? 1 : C.WORKS_UNDER_FIRE) * (engineers ? C.ENG_WORKS_PACE : 1);
    army.trenchAge = (army.trenchAge || 0) + dt * pace;
    const stage = trenchStage(army);
    if (stage >= 2 && (army.wire || 0) < 1) army.wire = Math.min(1, (army.wire || 0) + dt * pace / C.WIRE_STRING);
    army.reinforced = stage >= 3;
    if (stage >= 4) army.bunker = true;
    if (stage > before) sim.events.push({ t: sim.time, side: army.side, text: army.name + STAGE_NEWS[stage], x: army.x, y: army.y });
  }
  // Shells and charges wear a reinforced trench more slowly.
  const trenchWear = (army, amount) => amount * (army.reinforced ? C.REINFORCED_WEAR : 1);

  // Machine gun crews for an army: the one thing still bought for it.
  const FORTIFY_COST = { mg: 'COST_MG' };
  function cantFortify(sim, army, what) {
    const cost = C[FORTIFY_COST[what]];
    if (cost === undefined) return 'Trenches build their own wire and bunkers now';
    // (Brian 12-17) The crew belongs to the army and goes where it goes, but only fires from a trench.
    if (!army.alive || army.parent || army.engineer) return 'Only an army can take on machine gun crews';
    if (army.machineGuns) return 'This army has its machine guns';
    if (army.rout) return 'Not while it is running';
    if (pointsFor(sim, army.side, seatOf(sim, army)) < cost) return 'Needs ' + cost + ' points';
    return '';
  }
  function fortify(sim, army, what) {
    if (cantFortify(sim, army, what)) return false;
    pay(sim, army.side, seatOf(sim, army), C[FORTIFY_COST[what]]);
    army.machineGuns = true;
    sim.events.push({ t: sim.time, side: army.side, text: army.name + (army.entrenched ? ' has its machine gun crews in the trench' : ' has taken on machine gun crews: they open fire once it digs in') });
    return true;
  }
  // Machine guns fire only from a trench the army is in (not while digging, leaving or charging; the half left behind keeps them).
  const gunsInTrench = army => !!army.machineGuns && army.entrenched && !army.charge && !(army.leaving > 0) && !army.rout;
  // For each stretch of a charging line: how far it must hang back to stay CHARGE_REACH short of any enemy.
  // (Playtest of the trench fix, 12-20) A stretch hangs back at most CHARGE_WRAP_BACK of the party's own width (or
  // CHARGE_WRAP_MIN, if more), and stops as soon as stepping back brings it nearer some enemy: a party that came round
  // a trench's tip once pulled one end 324 back, straight through the next enemy trench behind it.
  function wrapBend(sim, army, pointCount) {
    const frontX = Math.cos(army.facing), frontY = Math.sin(army.facing), bend = new Array(pointCount), keepOff = C.CHARGE_REACH - 12;
    const maxBack = Math.max(C.CHARGE_WRAP_MIN, C.CHARGE_WRAP_BACK * army.width);
    for (let k = 0; k < pointCount; k++) {
      // Tested at the point itself and half a step to either side, so a trench met end on cannot slip between two points.
      const half = army.width / (pointCount - 1) / 2;
      let offset = 0, guard = 40;
      for (const shift of [0, -half, half]) {
        const lateral = clamp((k / (pointCount - 1) - 0.5) * army.width + shift, -army.width / 2, army.width / 2), baseX = army.x - frontY * lateral, baseY = army.y + frontX * lateral;
        let clearance = enemyClear(sim, army.side, baseX + frontX * offset, baseY + frontY * offset);
        while (guard-- > 0 && clearance < keepOff && offset - 12 >= -maxBack) {
          const further = enemyClear(sim, army.side, baseX + frontX * (offset - 12), baseY + frontY * (offset - 12));
          if (further < clearance) break;                     // backing into another enemy: no further
          offset -= 12; clearance = further;
        }
      }
      bend[k] = offset;
    }
    return bend;
  }

  // Move into a captured trench: laid straight at the captor's own frontage, fronting the nearest
  // enemy still on the field, trimmed clear of enemy formations like any new trench, then shaped.
  function occupyTrench(sim, army, trench) {
    let enemy = null, bestDist = Infinity, enemyPoint = null;
    for (const other of sim.armies) if (other.alive && other.side !== army.side) { const point = other.mode === 'line' ? closestOnLine(other, trench.x, trench.y) : other; const distance = dist(point.x, point.y, trench.x, trench.y); if (distance < bestDist) { bestDist = distance; enemy = other; enemyPoint = point; } }
    const oldX = army.x, oldY = army.y;
    if (army.entrenched) leaveTrench(sim, army);
    // The works of the trench just taken come with it: its reinforcement and bunkers, not its wire, which faced the other way.
    let oldWork = null;
    for (let i = sim.works.length - 1; i >= 0; i--) if (sim.works[i].from === trench.from || (trench.id != null && sim.works[i].from === trench.id)) { oldWork = sim.works[i]; sim.works.splice(i, 1); break; }
    army.x = trench.x; army.y = trench.y; army.mode = 'line';
    army.depth = C.TRENCH_DEPTH; army.bend = null; army.pin = null; army.charge = null; army.order = null; army.leaving = 0;
    const fullWidth = army.dots.length * C.DOT_SP * C.DOT_SP / C.TRENCH_DEPTH;
    // First choice: front the nearest enemy squarely. If that would lay the trench into another enemy
    // formation (captured trenches usually have enemy neighbours), keep to the line of the old trench
    // instead, turned whichever way is nearer to that enemy.
    // (Brian 12-06) A taken trench is turned round to face the enemy behind it: the old trench's own line,
    // facing back the way its defenders came from, unless the enemy is plainly the other way.
    const reversed = trench.facing + Math.PI;
    const tries = [threatTo(sim, army.side, trench.x, trench.y, trench.facing, 1000) > 1.5 * threatTo(sim, army.side, trench.x, trench.y, reversed, 1000) ? trench.facing : reversed];
    if (enemyPoint) tries.push(Math.atan2(enemyPoint.y - trench.y, enemyPoint.x - trench.x));
    for (const facing of tries) {
      army.x = trench.x; army.y = trench.y; army.facing = facing;
      layInPlace(sim, army, facing === tries[tries.length - 1] ? Math.min(fullWidth, trench.width) : fullWidth);
      let clear = true;
      for (let k = 0; k <= 8 && clear; k++) { const lateral = (k / 8 - 0.5) * army.width; if (enemyClear(sim, army.side, army.x - Math.sin(facing) * lateral, army.y + Math.cos(facing) * lateral) < 60) clear = false; }
      if (clear && army.width >= Math.min(fullWidth, trench.width) * 0.5) break;
    }
    army.how = 'occupy@' + (sim.time | 0);
    // The beaten defenders are often still in the trench as it is laid, so there is no room and it comes out a stub.
    // Note the frontage it should have: once the men are in and the defenders have gone, it is laid out again (widenCaptured).
    army.captureWidth = army.width < Math.min(fullWidth, trench.width) * 0.5 ? Math.min(fullWidth, Math.max(trench.width, fullWidth * C.CAPTURE_MIN_SHARE)) : null;
    army.widenUntil = sim.time + C.CAPTURE_WIDEN_TIME;
    autoBend(sim, army);
    trimFriendly(sim, army); trimEnemy(sim, army);
    // The trench is there already, but it only protects them once the men are in it.
    army.entrenched = false; army.digging = true; army.dig = 0.85; army.redug = true; army.trench = C.TRENCH_FLOOR; army.wire = 0;
    army.trenchAge = oldWork ? oldWork.trenchAge || 0 : 0; army.bunker = !!(oldWork && oldWork.bunker); army.reinforced = !!(oldWork && oldWork.reinforced);
    computeBody(army); army.laidBody = army.body.slice(); army.body = [];
    army.digAt = { x: army.x, y: army.y }; army.x = oldX; army.y = oldY; computeBody(army);
  }

  // A captured trench laid as a stub (see occupyTrench) is laid out to its proper frontage once there is room:
  // same centre and facing, stopping short of the enemy and of friendly trenches like any new trench.
  // Tried when the army has moved in and then every few seconds, until it works or CAPTURE_WIDEN_TIME runs out.
  function widenCaptured(sim, army) {
    if (!army.captureWidth || !army.alive || army.mode !== 'line' || army.charge || army.leaving > 0 || army.digAt) return;
    if (sim.time > army.widenUntil || !(army.entrenched || army.digging)) { army.captureWidth = null; return; }
    if (army.width >= army.captureWidth * 0.8) { army.captureWidth = null; return; }
    const before = { x: army.x, y: army.y, width: army.width, bend: army.bend };
    layInPlace(sim, army, army.captureWidth);
    if (army.width <= before.width + 40) { Object.assign(army, before); return; }       // still no room: try again later
    autoBend(sim, army); trimFriendly(sim, army); trimEnemy(sim, army);
    if (army.width <= before.width + 40) { Object.assign(army, before); computeBody(army); return; }
    if (army.width >= army.captureWidth * 0.8) army.captureWidth = null;    // otherwise it keeps spreading as more room opens up
    computeBody(army);
  }

  // How much enemy strength stands toward one facing from a point: men weighted by how squarely in front and how near.
  // Beaten armies on the run do not count.
  function threatTo(sim, side, x, y, facing, reach) {
    let threat = 0;
    for (const enemy of sim.armies) if (enemy.alive && enemy.side !== side && !enemy.rout && enemy.dots.length) {
      const point = enemy.mode === 'line' ? closestOnLine(enemy, x, y) : enemy, distance = dist(point.x, point.y, x, y);
      if (distance > reach || distance < 1) continue;
      const squareness = Math.cos(Math.atan2(point.y - y, point.x - x) - facing);
      if (squareness > 0) threat += enemy.dots.length * squareness / Math.max(200, distance);
    }
    return threat;
  }
  // An army in a trench being shot from behind, with no enemy worth the name in front, turns the trench round:
  // a short re-dig (REFACE_DIG of the way dug already), facing the enemy behind it. Wire, strung the other way, is lost.
  function reface(sim, army, dt) {
    if (!army.entrenched || army.parent || army.rout || detOf(sim, army) || army.mode !== 'line') { army.rearFor = 0; return; }
    army.rearFor = army.rear ? (army.rearFor || 0) + dt : Math.max(0, (army.rearFor || 0) - dt);
    if (army.rearFor < C.REFACE_AFTER || sim.time - (army.refaced || -999) < 60) return;
    const back = army.facing + Math.PI;
    if (threatTo(sim, army.side, army.x, army.y, back, C.FIRE + 150) <= 1.5 * threatTo(sim, army.side, army.x, army.y, army.facing, C.FIRE + 150)) return;
    army.rearFor = 0; army.refaced = sim.time;
    army.facing = back; if (army.bend) army.bend = army.bend.map(offset => -offset).reverse();
    army.wire = 0; army.entrenched = false; army.digging = true; army.digAt = null; army.dig = C.REFACE_DIG; army.redug = true;
    trimFriendly(sim, army); trimEnemy(sim, army);
    sim.events.push({ t: sim.time, side: army.side, text: army.name + ' is turning its trench round to face the enemy behind it', x: army.x, y: army.y });
  }

  function joinTrench(sim, army, width, facesEnemy, range) {
    const trenches = friendTrenches(sim, army);
    let trench = null, bestDist = range + 200;
    for (const other of trenches) { const closest = closestOnLine(other, army.x, army.y); const distance = dist(closest.x, closest.y, army.x, army.y); if (distance < bestDist) { bestDist = distance; trench = other; } }
    if (!trench) return false;
    const rightX = -Math.sin(trench.facing), rightY = Math.cos(trench.facing);
    const first = ((army.x - trench.x) * rightX + (army.y - trench.y) * rightY) >= 0 ? 1 : -1;
    for (const dir of [first, -first]) {
      let cur = trench, walkX = rightX * dir, walkY = rightY * dir;
      for (let k = 0; k < 8; k++) {
        const endX = cur.x + walkX * (cur.width / 2 + 4), endY = cur.y + walkY * (cur.width / 2 + 4);
        const probeX = endX + walkX * width / 2, probeY = endY + walkY * width / 2;
        const next = trenches.find(other => { if (other === cur) return false; const point = closestOnLine(other, probeX, probeY); return dist(point.x, point.y, probeX, probeY) < width / 2 - 10; });
        if (next) {
          const lineX = -Math.sin(next.facing), lineY = Math.cos(next.facing);
          const flip = lineX * walkX + lineY * walkY >= 0 ? 1 : -1;
          cur = next; walkX = lineX * flip; walkY = lineY * flip; continue;
        }
        // The open end of the neighbour's trench, where the two will meet.
        const curRightX = -Math.sin(cur.facing), curRightY = Math.cos(cur.facing), outward = walkX * curRightX + walkY * curRightY >= 0;
        const endBend = cur.bend ? cur.bend[outward ? cur.bend.length - 1 : 0] : 0;
        const jointX = endX + Math.cos(cur.facing) * endBend, jointY = endY + Math.sin(cur.facing) * endBend;
        // With no enemy near, carry straight on. In contact, hinge at the joint and front the enemy.
        const facing = facesEnemy ? army.facing : cur.facing;
        let lineX = -Math.sin(facing), lineY = Math.cos(facing), runSign = 1;
        if (lineX * walkX + lineY * walkY < 0) { lineX = -lineX; lineY = -lineY; runSign = -1; }
        if (dist(jointX, jointY, army.x, army.y) > range) break;      // the open end is too far: dig where we are
        const length = extent(sim, army.side, jointX, jointY, lineX, lineY, width);
        if (length < width * 0.5) break;
        army.facing = facing; army.width = length;
        army.x = jointX + lineX * length / 2; army.y = jointY + lineY * length / 2;
        army.pin = { end: runSign < 0, v: facesEnemy ? 0 : endBend };
        if (!facesEnemy) { army.x -= Math.cos(facing) * endBend; army.y -= Math.sin(facing) * endBend; }
        return true;
      }
    }
    // Both ends are taken or blocked: dig a support trench just behind the line.
    const nearest = closestOnLine(trench, army.x, army.y);
    if (!facesEnemy && dist(nearest.x, nearest.y, army.x, army.y) < 60) {
      const point = nearest;
      army.facing = trench.facing;
      army.x = clamp(point.x - Math.cos(trench.facing) * 75, 20, C.W - 20); army.y = clamp(point.y - Math.sin(trench.facing) * 75, 20, C.H - 20);
    }
    return false;
  }

