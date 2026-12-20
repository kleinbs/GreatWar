  // FILE sim/trench-shape.js : keeping lines and trenches clear of the enemy, digging previews, bending, reshaping and connecting trenches.
  /* ---------- keeping clear of the enemy ---------- */

  function distToSegment(x, y, start, end) {
    const dx = end.x - start.x, dy = end.y - start.y, lengthSq = dx * dx + dy * dy;
    const along = lengthSq ? clamp(((x - start.x) * dx + (y - start.y) * dy) / lengthSq, 0, 1) : 0;
    return Math.hypot(x - start.x - dx * along, y - start.y - dy * along);
  }
  // Distance from a point to the nearest enemy formation (its centre line, not just its dots).
  // With `ignorePlanned`, a trench the enemy is only on its way to dig does not count: the player cannot see it,
  // so it must not block a trench they shape by hand. (The enemy's trench gives way when it gets there.)
  function enemyClear(sim, side, x, y, ignoreChargers, ignorePlanned) {
    let best = Infinity;
    for (const enemy of sim.armies) if (enemy.alive && enemy.side !== side && !(ignoreChargers && enemy.charge)) {
      const body = enemy.body;
      for (let i = 0; i < body.length; i++) { const gap = distToSegment(x, y, body[i], body[Math.min(i + 1, body.length - 1)]); if (gap < best) best = gap; }
      // A trench the enemy is on its way to dig counts as already there.
      if (enemy.digAt && enemy.laidBody && !ignorePlanned) { const laidLine = enemy.laidBody; for (let i = 0; i + 1 < laidLine.length; i++) { const gap = distToSegment(x, y, laidLine[i], laidLine[i + 1]); if (gap < best) best = gap; } }
    }
    return best;
  }
  // How far a line can run from (ox, oy) along (ux, uy) before it nears the enemy or leaves the map.
  function extent(sim, side, ox, oy, ux, uy, maxLen, army) {
    for (let along = 0; along <= maxLen; along += 15) {
      const x = ox + ux * along, y = oy + uy * along;
      if (x < 6 || y < 6 || x > C.W - 6 || y > C.H - 6 || enemyClear(sim, side, x, y) < C.CLEAR) return Math.max(0, along - 15);
      if (army && along > 45 && friendTrenchDist(sim, army, x, y) < C.TRENCH_GAP) return Math.max(0, along - 15);   // do not run alongside a friendly trench
    }
    return maxLen;
  }
  // Dig where the army stands, shortening or shifting the trench so it never runs through the enemy.
  function layInPlace(sim, army, width) {
    const rightX = -Math.sin(army.facing), rightY = Math.cos(army.facing);
    const leftRoom = extent(sim, army.side, army.x, army.y, -rightX, -rightY, width, army), rightRoom = extent(sim, army.side, army.x, army.y, rightX, rightY, width, army);
    let from, to;
    if (leftRoom + rightRoom <= width) { from = -leftRoom; to = rightRoom; }
    else if (leftRoom < width / 2) { from = -leftRoom; to = from + width; }
    else if (rightRoom < width / 2) { to = rightRoom; from = to - width; }
    else { from = -width / 2; to = width / 2; }
    // Never dig a stub: a trench is at least half the army's proper frontage.
    // Never dig a stub if there is room for more, but never run into the enemy to avoid one either.
    if (to - from < 80) { const middle = (from + to) / 2; from = middle - 40; to = middle + 40; }
    army.x += rightX * (from + to) / 2; army.y += rightY * (from + to) / 2; army.width = to - from;
  }
  // If the open ground is too cramped for a proper trench, look for room a little further back
  // rather than digging a stub.
  function layRoomy(sim, army, width) {
    const startX = army.x, startY = army.y; let best = null;
    for (let k = 0; k < 5; k++) {
      army.x = clamp(startX - Math.cos(army.facing) * k * (C.TRENCH_GAP + 25), 30, C.W - 30); army.y = clamp(startY - Math.sin(army.facing) * k * (C.TRENCH_GAP + 25), 30, C.H - 30);
      layInPlace(sim, army, width);
      if (!best || army.width > best.width + 1) best = { x: army.x, y: army.y, width: army.width };
      if (army.width >= width * 0.5) break;
    }
    army.x = best.x; army.y = best.y; army.width = best.width;
  }
  // Pull any stretch of trench back until it stands clear of the enemy, of friendly trenches and of the map edge.
  function limitBend(sim, army, bend, clear) {
    clear = clear || army.clear || C.CLEAR;
    const frontX = Math.cos(army.facing), frontY = Math.sin(army.facing), pointCount = bend.length;
    // (A trench the player shaped by hand is held back by the enemy and the map edge only.)
    const blocked = (x, y, k) => x < 12 || y < 12 || x > C.W - 12 || y > C.H - 12 || enemyClear(sim, army.side, x, y, false, !!army.clear) < clear ||
      (!army.clear && k > 0 && k < pointCount - 1 && friendTrenchDist(sim, army, x, y) < 45);
    for (let k = 0; k < pointCount; k++) {
      const lateral = (k / (pointCount - 1) - 0.5) * army.width, baseX = army.x - frontY * lateral, baseY = army.y + frontX * lateral;
      if (blocked(baseX, baseY, k)) {
        // The straight line itself is too close here: pull the point in until it stands clear.
        let guard = 60;
        while (Math.abs(bend[k]) > 1 && guard-- > 0 && blocked(baseX + frontX * bend[k], baseY + frontY * bend[k], k))
          bend[k] -= Math.sign(bend[k]) * Math.min(15, Math.abs(bend[k]));
      } else {
        // Walk out from the straight line and stop at the first thing in the way, so a stretch of
        // trench can never be bowed out past an enemy formation to clear ground on its far side.
        const want = bend[k], direction = Math.sign(want); let reached = 0;
        for (let out = 15; out < Math.abs(want) + 15; out += 15) {
          const offset = direction * Math.min(out, Math.abs(want));
          if (blocked(baseX + frontX * offset, baseY + frontY * offset, k)) break;
          reached = offset;
        }
        bend[k] = reached;
      }
    }
    return bend;
  }
  // Where two segments cross: how far along the first one (0 to 1), or null.
  function crossingAt(aStart, aEnd, bStart, bEnd) {
    const denom = (aEnd.x - aStart.x) * (bEnd.y - bStart.y) - (aEnd.y - aStart.y) * (bEnd.x - bStart.x); if (Math.abs(denom) < 1e-9) return null;
    const along = ((bStart.x - aStart.x) * (bEnd.y - bStart.y) - (bStart.y - aStart.y) * (bEnd.x - bStart.x)) / denom, alongOther = ((bStart.x - aStart.x) * (aEnd.y - aStart.y) - (bStart.y - aStart.y) * (aEnd.x - aStart.x)) / denom;
    return along >= 0 && along <= 1 && alongOther >= 0 && alongOther <= 1 ? along : null;
  }
  // (Playtest 16) An enemy line is a wall. A deployed line that wheels, widens or steps this tick so that it would cut
  // through an enemy line it was not already crossing keeps last tick's place, facing and width instead. Chargers and
  // routed men are left alone: they are meant to close with the enemy or run past them.
  function linesCross(lineA, lineB) {
    for (let i = 0; i + 1 < lineA.length; i++) for (let j = 0; j + 1 < lineB.length; j++) if (crossingAt(lineA[i], lineA[i + 1], lineB[j], lineB[j + 1]) !== null) return true;
    return false;
  }
  function holdShortOfEnemy(sim, army, oldX, oldY, oldFacing, oldWidth) {
    if (army.mode !== 'line' || army.entrenched || army.charge || army.rout || !army.near || army.nearDist > C.MIN_GAP + 200) return;
    if (army.x === oldX && army.y === oldY && army.facing === oldFacing && army.width === oldWidth) return;
    const oldBody = army.body.map(point => ({ x: point.x, y: point.y }));
    computeBody(army);
    const newBody = army.body.map(point => ({ x: point.x, y: point.y }));
    army.body.length = 0; for (const point of oldBody) army.body.push(point);         // the rest of this tick still sees last tick's body
    for (const enemy of sim.armies) {
      if (!enemy.alive || enemy.side === army.side || enemy.mode !== 'line' || enemy.charge || enemy.rout || enemy.body.length < 2) continue;
      if (linesCross(newBody, enemy.body) && !linesCross(oldBody, enemy.body)) { army.x = oldX; army.y = oldY; army.facing = oldFacing; army.width = oldWidth; return; }
    }
  }
  // Keep the stretch of trench between two points along it, and give up the rest.
  // (Playtest 15) A line or trench bends forward or back at most a share of its own width, so a short army's trench
  // cannot stretch into a long thin spike (which once reached across a river).
  function capBend(army) {
    if (!army.bend || army.mode !== 'line') return;
    const limit = Math.max(C.TRENCH_BEND_MIN, C.TRENCH_BEND_SHARE * army.width);
    // Only forward bends are capped: pulling a point back never pushes it into the enemy, but flattening a
    // backward bend would (cross.js went from 6 to 57 crossing ticks when both ways were capped).
    if (army.bend.some(forward => forward > limit)) army.bend = army.bend.map(forward => Math.min(forward, limit));
  }
  function cutTrench(army, from, to) {
    if (to - from < 60) { const middle = (from + to) / 2; from = middle - 30; to = middle + 30; }
    const pointCount = Math.max(3, Math.round((to - from) / 80) + 1), newBend = [];
    if (army.bend) for (let k = 0; k < pointCount; k++) newBend.push(bendAt(army, from + k / (pointCount - 1) * (to - from)));
    army.x += -Math.sin(army.facing) * (from + to) / 2; army.y += Math.cos(army.facing) * (from + to) / 2;
    army.width = to - from; if (army.bend) army.bend = newBend; army.pin = null;
  }
  // (Brian 12-10) Two trenches that meet end to end, tip to tip, are joined, not crossing: neither gives anything up.
  function endToEnd(body, friendBody, i, along) {
    const x = body[i].x + (body[i + 1].x - body[i].x) * along, y = body[i].y + (body[i + 1].y - body[i].y) * along;
    const nearTip = line => Math.min(dist(x, y, line[0].x, line[0].y), dist(x, y, line[line.length - 1].x, line[line.length - 1].y)) < C.TRENCH_JOIN_TIP;
    return nearTip(body) && nearTip(friendBody);
  }
  // Two friendly trenches never run through each other: this one gives up the shorter part beyond the crossing.
  function trimFriendly(sim, army) {
    for (let pass = 0; pass < 3; pass++) {
      computeBody(army);
      const body = army.body, pointCount = body.length; let cut = null;
      for (const friend of friendTrenches(sim, army)) {
        const friendBody = friend.digAt && friend.laidBody ? friend.laidBody : friend.body;
        for (let i = 0; i + 1 < pointCount && cut === null; i++) for (let j = 0; j + 1 < friendBody.length; j++) {
          const along = crossingAt(body[i], body[i + 1], friendBody[j], friendBody[j + 1]);
          if (along !== null && !endToEnd(body, friendBody, i, along)) { cut = ((i + along) / (pointCount - 1) - 0.5) * army.width; break; }
        }
        if (cut !== null) break;
      }
      if (cut === null) return;
      if (cut > 0) cutTrench(army, -army.width / 2, cut - 35); else cutTrench(army, cut + 35, army.width / 2);
    }
    computeBody(army);
  }
  // An enemy line's shape as it stands now. A column that turned into a line this very tick still
  // carries its column-shaped body until its next update, so lay its line out afresh without touching it.
  function enemyLineBody(enemy) {
    const fresh = Object.assign({}, enemy, { body: [] });
    computeBody(fresh);
    return fresh.body;
  }
  // Last line of defence for the rule that opposing trenches never cross: if this trench still runs
  // through an enemy one, flatten its curve, and if that is not enough give up the part beyond the crossing.
  function crossesEnemy(sim, army) {
    computeBody(army);
    const body = army.body, pointCount = body.length;
    for (const enemy of sim.armies) {
      // Every enemy line is a hard boundary, dug in or not (a plain deployed line too); only a charging party is let through.
      if (!enemy.alive || enemy.side === army.side || enemy.mode !== 'line' || enemy.charge) continue;
      const enemyBody = enemy.digAt && enemy.laidBody ? enemy.laidBody : enemyLineBody(enemy);
      for (let i = 0; i + 1 < pointCount; i++) for (let j = 0; j + 1 < enemyBody.length; j++) {
        const along = crossingAt(body[i], body[i + 1], enemyBody[j], enemyBody[j + 1]);
        if (along !== null) return ((i + along) / (pointCount - 1) - 0.5) * army.width;
      }
    }
    return null;
  }
  function trimEnemy(sim, army) {
    for (let pass = 0; pass < 5 && army.bend; pass++) { if (crossesEnemy(sim, army) === null) return; army.bend = army.bend.map(offset => offset * 0.55); }
    for (let pass = 0; pass < 3; pass++) {
      const cut = crossesEnemy(sim, army); if (cut === null) return;
      if (cut > 0) cutTrench(army, -army.width / 2, cut - 60); else cutTrench(army, cut + 60, army.width / 2);
    }
    computeBody(army);
  }
  // Where a march-and-dig order to (x, y) would lay this army's trench, for showing before the order is given.
  function previewDig(sim, army, x, y) {
    if (!army.alive || army.entrenched || army.leaving > 0 || army.charge) return null;
    x = clamp(x, 40, C.W - 40); y = clamp(y, 40, C.H - 40);
    const trial = Object.assign({}, army, { x, y, mode: 'line', body: [], order: null, digging: false, bend: null, pin: null, digAt: null, laidBody: null, near: null, nearDist: Infinity, nearPt: null });
    for (const enemy of sim.armies) if (enemy.alive && enemy.side !== army.side) for (const dot of enemy.body) { const distance = dist(dot.x, dot.y, x, y); if (distance < trial.nearDist) { trial.nearDist = distance; trial.near = enemy; trial.nearPt = dot; } }
    // Only a look: an old trench it would move into, and the note saying so, must be left as they are.
    const savedRand = sim.rand, savedWorks = sim.works, eventCount = sim.events.length, savedNextWork = sim.nextWork; sim.rand = () => 0.5; sim.works = savedWorks.slice();
    try { entrench(sim, trial, true); } finally { sim.rand = savedRand; sim.works = savedWorks; sim.events.length = eventCount; sim.nextWork = savedNextWork; }
    if (trial.digAt) { trial.x = trial.digAt.x; trial.y = trial.digAt.y; }
    return { x: trial.x, y: trial.y, facing: trial.facing, width: trial.width, depth: trial.depth, bend: trial.bend };
  }

  // Closest point to (x, y) on the centre line of a deployed army.
  function closestOnLine(army, x, y) {
    const rightX = -Math.sin(army.facing), rightY = Math.cos(army.facing);
    const along = clamp((x - army.x) * rightX + (y - army.y) * rightY, -army.width / 2, army.width / 2);
    const offset = bendAt(army, along);
    return { x: army.x + rightX * along + Math.cos(army.facing) * offset, y: army.y + rightY * along + Math.sin(army.facing) * offset };
  }

  // Shape a trench to the enemy in front of it: each stretch of the line pushes forward
  // (or pulls back) until it stands STANDOFF away, with a little natural waviness.
  function autoBend(sim, army) {
    const pointCount = Math.max(3, Math.round(army.width / 80) + 1);
    const frontX = Math.cos(army.facing), frontY = Math.sin(army.facing), rightX = -frontY, rightY = frontX;
    const bend = new Array(pointCount).fill(null);
    const foes = sim.armies.filter(other => other.alive && other.side !== army.side);
    const reach = army.width / (pointCount - 1) * 0.75 + 60;
    for (let k = 0; k < pointCount; k++) {
      const lateral = (k / (pointCount - 1) - 0.5) * army.width, baseX = army.x + rightX * lateral, baseY = army.y + rightY * lateral;
      let best = Infinity;
      for (const enemy of foes) for (const dot of enemy.body) {
        const ahead = (dot.x - baseX) * frontX + (dot.y - baseY) * frontY, aside = (dot.x - baseX) * rightX + (dot.y - baseY) * rightY;
        if (ahead > 0 && ahead < 750 && Math.abs(aside) < reach && ahead < best) best = ahead;
      }
      if (best < Infinity) bend[k] = clamp(best - C.STANDOFF, -120, C.MAX_BEND);
    }
    // Stretches with no enemy in front ease back towards the straight line.
    for (let k = 1; k < pointCount; k++) if (bend[k] === null && bend[k - 1] !== null) bend[k] = { v: bend[k - 1].v !== undefined ? bend[k - 1].v * 0.6 : bend[k - 1] * 0.6 };
    for (let k = pointCount - 2; k >= 0; k--) {
      const nextOffset = bend[k + 1] === null ? null : (bend[k + 1].v !== undefined ? bend[k + 1].v : bend[k + 1]);
      if (bend[k] === null && nextOffset !== null) bend[k] = { v: nextOffset * 0.6 };
      else if (bend[k] !== null && bend[k].v !== undefined && nextOffset !== null && Math.abs(nextOffset * 0.6) > Math.abs(bend[k].v)) bend[k] = { v: nextOffset * 0.6 };
    }
    for (let k = 0; k < pointCount; k++) bend[k] = (bend[k] === null ? 0 : bend[k].v !== undefined ? bend[k].v : bend[k]) + (sim.rand() - 0.5) * 26;
    // A trench on a height holds the height: no stretch of it bows forward down the slope.
    for (let k = 0; k < pointCount; k++) {
      const lateral = (k / (pointCount - 1) - 0.5) * army.width, baseX = army.x + rightX * lateral, baseY = army.y + rightY * lateral, baseHeight = heightAt(sim, baseX, baseY);
      if (baseHeight > C.HILL_HOLD) while (bend[k] > 15 && heightAt(sim, baseX + frontX * bend[k], baseY + frontY * bend[k]) < baseHeight * 0.8) bend[k] -= 15;
      if (forestAt(sim, baseX, baseY) > 0.4) while (bend[k] > 15 && forestAt(sim, baseX + frontX * bend[k], baseY + frontY * bend[k]) < 0.3) bend[k] -= 15;   // nor out of a wood
    }
    const applyPin = () => { if (army.pin) bend[army.pin.end ? pointCount - 1 : 0] = army.pin.v; };
    const maxStep = army.width / (pointCount - 1) * 0.9;
    applyPin();
    for (let pass = 0; pass < 2; pass++) {
      const startEnd = army.pin && army.pin.end ? 1 : 0;       // sweep away from the pinned end first
      for (let j = 0; j < 2; j++) {
        if ((j === 0) === (startEnd === 0)) { for (let k = 1; k < pointCount; k++) bend[k] = clamp(bend[k], bend[k - 1] - maxStep, bend[k - 1] + maxStep); }
        else { for (let k = pointCount - 2; k >= 0; k--) bend[k] = clamp(bend[k], bend[k + 1] - maxStep, bend[k + 1] + maxStep); }
      }
      applyPin();
    }
    army.bend = limitBend(sim, army, bend);
  }

  // Changing the shape of a trench means digging new stretches: cover drops while that is done.
  function redig(army) {
    army.redug = true; army.wire = 0;          // a line that moves leaves its wire behind
    if (army.entrenched) { army.entrenched = false; army.digging = true; army.dig = 0.4; }
    else army.dig = Math.min(army.dig, 0.4);
  }
  function reshape(sim, army, bend) {
    if (!army.alive || army.leaving > 0 || army.charge || !(army.entrenched || army.digging) || !army.bend) return false;
    const shaped = bend.map(offset => clamp(offset, -C.MAX_BEND, C.MAX_BEND)), pointCount = shaped.length;
    // Keep the trench a smooth line: no stretch may jump further than about its own length.
    const maxStep = army.width / (pointCount - 1) * 1.4;
    for (let pass = 0; pass < 2; pass++) {
      for (let k = 1; k < pointCount; k++) { const middle = (shaped[k] + shaped[k - 1]) / 2, halfStep = clamp((shaped[k] - shaped[k - 1]) / 2, -maxStep / 2, maxStep / 2); shaped[k - 1] = middle - halfStep; shaped[k] = middle + halfStep; }
      for (let k = pointCount - 2; k >= 0; k--) { const middle = (shaped[k] + shaped[k + 1]) / 2, halfStep = clamp((shaped[k] - shaped[k + 1]) / 2, -maxStep / 2, maxStep / 2); shaped[k + 1] = middle - halfStep; shaped[k] = middle + halfStep; }
    }
    army.bend = limitBend(sim, army, shaped); army.pin = null;
    trimFriendly(sim, army); trimEnemy(sim, army);
    redig(army); return true;
  }
  // Reshape a trench by hand so that it runs through the given points, in order from one end to the other.
  // Any shape, length and direction goes: the ends can be dragged to swing, stretch or shift the whole trench.
  // The one thing that stops it is the enemy: no stretch may come within SHAPE_CLEAR of an enemy formation,
  // so it can never touch or cross their line. With `dry` nothing changes and the outcome is only returned.
  function shapeTo(sim, army, points, dry) {
    if (!army.alive || army.leaving > 0 || army.charge || !(army.entrenched || army.digging) || army.digAt || !points || points.length < 2) return null;
    // (Brian 12-10) An end moved close to the open end of another of your trenches snaps onto it, so the two join.
    // An end left where it was stays put, so dragging the middle of a trench never makes an end jump.
    const joins = []; points = points.slice();
    for (const index of [0, points.length - 1]) {
      const point = points[index];
      if ([-1, 1].some(endSign => { const end = endPoint(army, endSign); return dist(end.x, end.y, point.x, point.y) < 3; })) continue;
      const snap = trenchEndSnap(sim, army, point.x, point.y);
      if (snap) { points[index] = { x: snap.x, y: snap.y }; joins.push(Object.assign({ endSign: index === 0 ? -1 : 1 }, snap)); }
    }
    const first = points[0], last = points[points.length - 1], length = dist(first.x, first.y, last.x, last.y);
    if (length < 20) return null;
    const rightX = (last.x - first.x) / length, rightY = (last.y - first.y) / length, frontX = rightY, frontY = -rightX, facing = Math.atan2(frontY, frontX);
    if (Math.cos(facing - army.facing) < 0) return null;                       // that would turn its back to where it faces now
    const natural = army.dots.length * C.DOT_SP * C.DOT_SP / C.TRENCH_DEPTH;
    const newWidth = clamp(length, Math.min(length, Math.max(80, natural * 0.3)), natural * C.SHAPE_MAX), scale = newWidth / length;
    const centerX = (first.x + last.x) / 2, centerY = (first.y + last.y) / 2;
    const marks = points.map(point => ({ lateral: ((point.x - centerX) * rightX + (point.y - centerY) * rightY) * scale, ahead: (point.x - centerX) * frontX + (point.y - centerY) * frontY }));
    const pointCount = Math.max(3, Math.round(newWidth / 80) + 1), bend = [];
    for (let k = 0; k < pointCount; k++) {
      const lateral = (k / (pointCount - 1) - 0.5) * newWidth; let offset = 0;
      for (let i = 0; i + 1 < marks.length; i++) if ((marks[i].lateral - lateral) * (marks[i + 1].lateral - lateral) <= 0 && marks[i].lateral !== marks[i + 1].lateral) { offset = marks[i].ahead + (marks[i + 1].ahead - marks[i].ahead) * (lateral - marks[i].lateral) / (marks[i + 1].lateral - marks[i].lateral); break; }
      bend.push(clamp(offset, -C.MAX_BEND, C.MAX_BEND));
    }
    const candidate = { id: army.id, side: army.side, x: centerX, y: centerY, facing, width: newWidth, depth: army.depth, bend: bend, pin: null, mode: 'line', body: [], alive: true, clear: C.SHAPE_CLEAR, entrenched: army.entrenched, digging: army.digging, leaving: 0, charge: null };
    candidate.bend = limitBend(sim, candidate, bend);
    // A trench too long for the army is dug shorter: keep it on the end that joins another trench.
    if (joins.length) {
      const end = endPoint(candidate, joins[0].endSign);
      candidate.x += joins[0].x - end.x; candidate.y += joins[0].y - end.y;
      for (let k = joins.length - 1; k >= 0; k--) { const reached = endPoint(candidate, joins[k].endSign); if (dist(reached.x, reached.y, joins[k].x, joins[k].y) > C.TRENCH_JOIN_TIP / 2) joins.splice(k, 1); }
    }
    trimFriendly(sim, candidate);
    for (let k = joins.length - 1; k >= 0; k--) { const reached = endPoint(candidate, joins[k].endSign); if (dist(reached.x, reached.y, joins[k].x, joins[k].y) > C.TRENCH_JOIN_TIP / 2) joins.splice(k, 1); }
    const steps = Math.max(8, Math.ceil(candidate.width / 25));
    for (let k = 0; k <= steps; k++) {
      const lateral = (k / steps - 0.5) * candidate.width, bendOffset = bendAt(candidate, lateral), x = candidate.x + rightX * lateral + frontX * bendOffset, y = candidate.y + rightY * lateral + frontY * bendOffset;
      if (x < 6 || y < 6 || x > C.W - 6 || y > C.H - 6 || enemyClear(sim, army.side, x, y, false, true) < C.SHAPE_CLEAR - 8) return null;
    }
    // The men walk from the old trench to the new one: that walk may not pass through an enemy formation,
    // so a trench can never be redrawn on the far side of the enemy's line.
    for (let k = 0; k <= 8; k++) {
      const oldLateral = (k / 8 - 0.5) * army.width, oldOffset = bendAt(army, oldLateral), newLateral = (k / 8 - 0.5) * candidate.width, newOffset = bendAt(candidate, newLateral);
      const x0 = army.x - Math.sin(army.facing) * oldLateral + Math.cos(army.facing) * oldOffset, y0 = army.y + Math.cos(army.facing) * oldLateral + Math.sin(army.facing) * oldOffset;
      const x1 = candidate.x + rightX * newLateral + frontX * newOffset, y1 = candidate.y + rightY * newLateral + frontY * newOffset, walkLength = dist(x0, y0, x1, y1);
      const startClear = enemyClear(sim, army.side, x0, y0, true, true);                    // (already that close: it may still pull away)
      for (let walked = 25; walked < walkLength; walked += 25) if (enemyClear(sim, army.side, x0 + (x1 - x0) * walked / walkLength, y0 + (y1 - y0) * walked / walkLength, true, true) < Math.min(40, startClear - 1)) return null;
    }
    const result = { x: candidate.x, y: candidate.y, facing, width: candidate.width, depth: army.depth, bend: candidate.bend, joins: joins.map(join => ({ x: join.x, y: join.y, name: join.name })) };
    if (dry) return result;
    army.x = candidate.x; army.y = candidate.y; army.facing = facing; army.width = candidate.width; army.bend = candidate.bend; army.pin = null; army.clear = C.SHAPE_CLEAR;
    redig(army); computeBody(army);
    return result;
  }
  function bendToEnemy(sim, army) {
    if (!army.alive || army.leaving > 0 || army.charge || !(army.entrenched || army.digging)) return false;
    army.clear = null; autoBend(sim, army); trimFriendly(sim, army); trimEnemy(sim, army); redig(army); return true;
  }

  // If a friendly trench is nearby, take post on the open end of it, same facing, so the
  // trench grows longer instead of two armies digging in on top of each other.
  // The point at one end (sg = -1 or +1) of a trench.
  function endPoint(army, endSign) {
    const offset = army.bend ? army.bend[endSign > 0 ? army.bend.length - 1 : 0] : 0;
    return { x: army.x - Math.sin(army.facing) * endSign * army.width / 2 + Math.cos(army.facing) * offset, y: army.y + Math.cos(army.facing) * endSign * army.width / 2 + Math.sin(army.facing) * offset };
  }

  // (Brian 12-10) The open end of another of your trenches (a dug-in army, or an empty old or reserve trench) close
  // to (x, y), for a trench end to snap onto: { x, y, name } or null. An end that already meets another trench is
  // not open. Charge parties and the army's own trench are left out.
  function trenchEndSnap(sim, army, x, y) {
    const trenches = friendTrenches(sim, army).filter(friend => !friend.parent).concat(sim.works.filter(work => work.side === army.side || work.side == null));
    let best = null, bestDist = C.TRENCH_END_SNAP;
    for (const other of trenches) for (const endSign of [-1, 1]) {
      const end = endPoint(other, endSign), gap = dist(end.x, end.y, x, y);
      if (gap >= bestDist) continue;
      if (trenches.some(third => third !== other && (() => { const point = closestOnLine(third, end.x, end.y); return dist(point.x, point.y, end.x, end.y) < C.TRENCH_JOIN_TIP; })())) continue;
      bestDist = gap; best = { x: end.x, y: end.y, name: other.name ? other.name : other.reserve ? 'the reserve trench' : 'the old trench' };
    }
    return best;
  }
  // Stretch and bend the nearest end of trench `a` until it meets the nearest end of trench `b`.
  function connect(sim, army, partner) {
    const usable = trench => trench && trench.alive && trench.mode === 'line' && (trench.entrenched || trench.digging) && trench.leaving <= 0 && !trench.charge;
    if (!usable(army) || !usable(partner) || army === partner || army.side !== partner.side) return false;
    // Two trenches lying side by side cannot be joined end to end.
    { const closestOnPartner = closestOnLine(partner, army.x, army.y), closestOnArmy = closestOnLine(army, partner.x, partner.y);
      if (dist(closestOnPartner.x, closestOnPartner.y, army.x, army.y) < C.TRENCH_GAP || dist(closestOnArmy.x, closestOnArmy.y, partner.x, partner.y) < C.TRENCH_GAP) return false; }
    let bestDist = Infinity, armyEnd = 1, meetPoint = null;
    for (const tryEnd of [-1, 1]) for (const partnerEnd of [-1, 1]) {
      const armyPoint = endPoint(army, tryEnd), partnerPoint = endPoint(partner, partnerEnd), gap = dist(armyPoint.x, armyPoint.y, partnerPoint.x, partnerPoint.y);
      if (gap < bestDist) { bestDist = gap; armyEnd = tryEnd; meetPoint = partnerPoint; }
    }
    if (bestDist > 700) return false;
    const frontX = Math.cos(army.facing), frontY = Math.sin(army.facing), rightX = -frontY, rightY = frontX;
    const lateral = (meetPoint.x - army.x) * rightX + (meetPoint.y - army.y) * rightY, forward = (meetPoint.x - army.x) * frontX + (meetPoint.y - army.y) * frontY;
    const fixedEnd = -armyEnd * army.width / 2, newWidth = (lateral - fixedEnd) * armyEnd;
    if (newWidth < army.width * 0.3 || newWidth > army.width * 2.5) return false;
    const pointCount = Math.max(3, Math.round(newWidth / 80) + 1), newBend = new Array(pointCount);
    const start = Math.min(fixedEnd, lateral);
    for (let k = 0; k < pointCount; k++) newBend[k] = bendAt(army, start + k / (pointCount - 1) * newWidth);
    const end = armyEnd > 0 ? pointCount - 1 : 0, step = newWidth / (pointCount - 1) * 1.2;
    newBend[end] = clamp(forward, -C.MAX_BEND, C.MAX_BEND);
    if (armyEnd > 0) for (let k = pointCount - 2; k >= 0; k--) newBend[k] = clamp(newBend[k], newBend[k + 1] - step, newBend[k + 1] + step);
    else for (let k = 1; k < pointCount; k++) newBend[k] = clamp(newBend[k], newBend[k - 1] - step, newBend[k - 1] + step);
    army.x += rightX * (lateral + fixedEnd) / 2; army.y += rightY * (lateral + fixedEnd) / 2; army.width = newWidth; army.pin = null;
    army.bend = limitBend(sim, army, newBend);
    redig(army); return true;
  }

