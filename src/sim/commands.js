  // FILE sim/commands.js : orders shared by the player and the computer: move, halt, entrench.
  /* ---------- commands (used by both the player and the computer) ---------- */

  // digIn: entrench on arrival. Meeting the enemy on the way cancels it.
  // (Playtest of the fronts, 12-19) Where a march really ends: the last point of its route. A spot on a cliff or out in a
  // river can never be reached, and a column sent there stood at the edge for good; the route stops at the bank or the
  // cliff's foot (or where the army stands, if there is no way at all), so the march ends there and digs in if told to.
  function marchEnd(order) {
    const end = order.path && order.path.length ? order.path[order.path.length - 1] : null;
    if (end) { order.x = end.x; order.y = end.y; }
  }
  function orderMove(sim, army, x, y, digIn) {
    if (army.rout) return false;                                     // running: it takes no orders
    if (army.alive && army.charge) { fallBack(sim, army); return true; }   // any move order calls the charge off
    if (!army.alive || army.entrenched || army.leaving > 0) return false;
    x = clamp(x, 40, C.W - 40); y = clamp(y, 40, C.H - 40);
    army.order = { x, y, entrench: !!digIn, path: route(sim, army.x, army.y, x, y) }; army.noAutoDig = false;
    marchEnd(army.order); army.chase = null; army.occupyShare = null; army.joinHost = null;
    if (army.digging) { army.digging = false; army.dig = 0; unTrench(army); }
    const enemy = army.near;
    if (enemy && army.nearDist < C.RELEASE) {
      // Marching away from an enemy in contact = withdrawing in column. Towards = advancing.
      const point = aimPoint(army, enemy);
      army.withdraw = dist(x, y, point.x, point.y) > dist(army.x, army.y, point.x, point.y);
    } else army.withdraw = false;
    return true;
  }

  // March to an old trench and move into it. Unlike a plain march-and-dig, meeting the enemy on the way
  // does not drop the order: the army deploys and keeps edging forward in line until it reaches the trench.
  // share: the length of trench this army is to take when several armies split one between them.
  function orderOccupy(sim, army, work, x, y, share) {
    if (!orderMove(sim, army, x, y, true) || !army.order) return false;
    army.order.occupy = work.id; army.occupyShare = share || null;
    return true;
  }

  function halt(sim, army) { if (army.rout) return; army.order = null; army.withdraw = false; }
  // Keep marching but do not dig in on arrival (a further stop was added after this one).
  function dropDigIn(sim, army) { if (!army.order) return false; army.order.entrench = false; return true; }

  // (Brian 12-23) The point a new trench fronts. It used to be the nearest point of whichever enemy formation came closest
  // to any part of the line, so an enemy column passing beside or behind it (often out of sight: the one cutting its road)
  // turned the trench side-on to the enemy line in front. Now only enemies this side can see count, a column counts as
  // TRENCH_COLUMN_FAR times as far off as it is, and beaten armies on the run do not count. Null if none is within
  // TRENCH_FRONT_REACH of the line.
  // (Brian 12-24, "this trench at the bottom doesn't make much sense") An army that was a column a moment ago still
  // has its column's shape, strung out back along the road it marched; its trench is dug at the head, so distances are
  // taken from there. Measured from the tail, an enemy far behind the head could win, and the new trench faced it,
  // side-on to the enemy line in front.
  function nearestOfBody(enemy, x, y) {
    let bestSq = Infinity, closest = enemy;
    for (const point of enemy.body) { const distSq = (point.x - x) * (point.x - x) + (point.y - y) * (point.y - y); if (distSq < bestSq) { bestSq = distSq; closest = point; } }
    return { d: Math.sqrt(bestSq), pt: closest };
  }
  function trenchFront(sim, army, fromHead) {
    let best = null, bestScore = Infinity;
    for (const enemy of sim.armies) {
      if (!enemy.alive || enemy.side === army.side || enemy.rout || !enemy.dots.length || !enemy.body.length || !sees(sim, army.side, enemy)) continue;
      const closest = army.body.length && !fromHead ? bodyDist(army, enemy) : nearestOfBody(enemy, army.x, army.y);
      if (closest.d >= C.TRENCH_FRONT_REACH) continue;
      const isLine = enemy.mode === 'line', score = closest.d * (isLine ? 1 : C.TRENCH_COLUMN_FAR);
      if (score < bestScore) { bestScore = score; best = isLine ? closestOnLine(enemy, army.x, army.y) : closest.pt; }
    }
    return best;
  }

  // Toggles: dig in, or climb out of the trenches.
  function entrench(sim, army, exact) {
    if (!army.alive || army.leaving > 0 || army.charge || army.rout) return false;
    if (army.entrenched) { army.leaving = C.UNDIG_TIME; army.noAutoDig = true; return true; }
    if (army.digging) { army.digging = false; army.dig = 0; unTrench(army); army.noAutoDig = true; return true; }
    army.order = null;
    let enemy = army.near;
    if (!enemy) enemy = nearestEnemyAnywhere(sim, army);
    const wasColumn = army.mode === 'column';
    if (wasColumn) deploy(sim, army, enemy);
    // A trench fronts the enemy the army is in touch with, taken from the nearest point of the enemy's
    // formation. With no enemy near it fronts the enemy's side of the map.
    const front = trenchFront(sim, army, wasColumn), facesEnemy = !!front;
    if (facesEnemy) army.facing = Math.atan2(front.y - army.y, front.x - army.x);
    else army.facing = army.side === 0 ? 0 : Math.PI;
    army.order = null; army.withdraw = false; army.digging = true; army.dig = 0; army.trench = 1;
    army.trenchAge = 0; army.wire = 0; army.reinforced = false; army.bunker = false;   // a new trench starts bare (an old one taken below keeps its works)
    army.depth = C.TRENCH_DEPTH; army.bend = null; army.pin = null;
    const width = army.dots.length * C.DOT_SP * C.DOT_SP / C.TRENCH_DEPTH;
    const startX = army.x, startY = army.y;
    // In contact the army digs where it stands. Out of contact it extends a friendly trench whose open
    // end is close (very close for a march-and-dig order, so it digs where the player clicked).
    // Either way it never digs on top of a friendly trench: then it takes the nearest free end.
    const inTouch = army.near && army.nearDist < 450;
    let onTop = friendTrenchDist(sim, army, army.x, army.y) < C.TRENCH_GAP;
    // An old trench close by: move into it. Most of the digging is done already.
    const oldWork = onTop ? null : workAt(sim, army.x, army.y);
    const share = army.occupyShare; army.occupyShare = null;
    if (oldWork) {
      takeWork(sim, army, oldWork, share ? Math.min(width, share / 1.5) : width, army.facing);
      army.dig = C.REOCCUPY_DIG; army.how = 'old@' + (sim.time | 0); army.reoccupied = sim.time;
      trimFriendly(sim, army); trimEnemy(sim, army); computeBody(army);
      if (dist(startX, startY, army.x, army.y) > 30) { army.laidBody = army.body.slice(); army.body = []; army.digAt = { x: army.x, y: army.y }; army.x = startX; army.y = startY; computeBody(army); }
      sim.events.push({ t: sim.time, side: army.side, text: army.name + ' is moving into an old trench' });
      return true;
    }
    // A march-and-dig order digs where the player clicked. If a friendly trench already holds that
    // stretch, the new one goes in as a second line just behind it, not somewhere far along the front.
    const stepBehind = () => {
      for (let k = 0; k < 4; k++) {
        let trench = null, bestDist = C.TRENCH_GAP + 10, bestPoint = null;
        for (const other of friendTrenches(sim, army)) { const point = closestOnLine(other, army.x, army.y), distance = dist(point.x, point.y, army.x, army.y); if (distance < bestDist) { bestDist = distance; trench = other; bestPoint = point; } }
        if (!trench) break;
        army.x = clamp(bestPoint.x - Math.cos(trench.facing) * (C.TRENCH_GAP + 25), 30, C.W - 30); army.y = clamp(bestPoint.y - Math.sin(trench.facing) * (C.TRENCH_GAP + 25), 30, C.H - 30);
        if (!facesEnemy) army.facing = trench.facing;
      }
    };
    if (exact && onTop && !inTouch) { stepBehind(); onTop = false; }
    // Standing on a friendly trench: extend it only from an end close by. Never walk the length of the
    // line to its far end, leaving this stretch open; if the near end has no room, dig a second line here.
    const range = exact ? 110 : onTop ? Math.max(C.JOIN_RANGE, width * 0.6) : C.JOIN_RANGE;
    army.how = 'join';
    if ((inTouch && !onTop) || !joinTrench(sim, army, width, facesEnemy, range)) {
      if (onTop && !inTouch && friendTrenchDist(sim, army, army.x, army.y) < C.TRENCH_GAP) stepBehind();
      layRoomy(sim, army, width); army.how = 'place';
    }
    army.how += (onTop ? '+onTop' : '') + (inTouch ? '+touch' : '') + '@' + (sim.time | 0);
    autoBend(sim, army);
    fitToBanks(sim, army, { x: startX, y: startY });  // the trench stops at a river bank where it will be dug, on the army's own bank
    // A spot across a river from the army cannot be walked to in a straight line: dig where it stands instead.
    if (waterBetween(sim, startX, startY, army.x, army.y)) {
      army.x = startX; army.y = startY; army.bend = null; army.pin = null; army.how = 'place+river';
      layInPlace(sim, army, width); autoBend(sim, army); fitToBanks(sim, army, { x: startX, y: startY });
      // (Playtest of PR 32) Still over the water (a line grazing a river that runs alongside it): dig right where it
      // stands, straight, so it never sets off on a walk it cannot finish. The banks are fitted once it is there.
      if (waterBetween(sim, startX, startY, army.x, army.y)) { army.x = startX; army.y = startY; army.bend = null; army.pin = null; layInPlace(sim, army, width); army.x = startX; army.y = startY; }
    }
    if (army.width < width * C.DIG_ROOM_SHARE) roomierDig(sim, army, width, startX, startY);
    trimFriendly(sim, army); trimEnemy(sim, army);
    computeBody(army);      // so anyone else laying a trench this same moment sees this one
    // If the trench is to be dug somewhere else, the army walks there first.
    if (dist(startX, startY, army.x, army.y) > 30) { computeBody(army); army.laidBody = army.body.slice(); army.body = []; army.digAt = { x: army.x, y: army.y }; army.x = startX; army.y = startY; computeBody(army); }
    return true;
  }

  // (Playtest of the trench fix, 12-20) About 1 in 6 dig-ins near the enemy came out a stub: a river bank cut the trench
  // down to the stretch round the army, or an army standing on a friendly trench had no room beside it. Before settling
  // for a stub, try the trench slid along its line (never so far that it stops covering where the army stands) and a
  // step or two back, each laid, bent, fitted to the banks and trimmed like any trench; keep the widest that the army
  // can walk to without crossing water. If none is wider, the stub stays.
  function roomierDig(sim, army, width, startX, startY) {
    const keys = ['x', 'y', 'width', 'bend', 'pin'], save = () => { const state = {}; for (const key of keys) state[key] = army[key]; return state; };
    const facing = army.facing, rightX = -Math.sin(facing), rightY = Math.cos(facing), frontX = Math.cos(facing), frontY = Math.sin(facing);
    let best = save();
    for (let back = 0; back <= 2; back++) for (const slide of [0, -0.25, 0.25, -0.5, 0.5]) {
      if (back === 0 && slide === 0) continue;
      const lateral = slide * width, behind = back * (C.TRENCH_GAP + 25);
      const x = clamp(startX + rightX * lateral - frontX * behind, 30, C.W - 30), y = clamp(startY + rightY * lateral - frontY * behind, 30, C.H - 30);
      if (waterBlocked(sim, x, y) || waterBetween(sim, startX, startY, x, y)) continue;
      army.x = x; army.y = y; army.facing = facing; army.bend = null; army.pin = null;
      layInPlace(sim, army, width); autoBend(sim, army); fitToBanks(sim, army, { x, y });
      if (waterBetween(sim, startX, startY, army.x, army.y)) continue;
      trimFriendly(sim, army); trimEnemy(sim, army);
      if (army.width > best.width + 40) best = save();
    }
    Object.assign(army, best); army.facing = facing;
    computeBody(army);
  }

  // A trench as it will be once dug: an army still walking to its dig site counts at the site.
  const asDug = army => army.digAt ? Object.assign({}, army, { x: army.digAt.x, y: army.digAt.y }) : army;
  const friendTrenches = (sim, army) => sim.armies.filter(friend => friend.alive && friend.id !== army.id && friend.side === army.side && friend.mode === 'line' && (friend.entrenched || friend.digging) && friend.leaving <= 0 && !friend.charge).map(asDug);
  // Distance from a point to the nearest friendly trench.
  function friendTrenchDist(sim, army, x, y) {
    let best = Infinity;
    for (const friend of friendTrenches(sim, army)) { const closest = closestOnLine(friend, x, y); best = Math.min(best, dist(closest.x, closest.y, x, y)); }
    return best;
  }

