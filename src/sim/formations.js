  // FILE sim/formations.js : where each dot stands in a column or line, trench length and strength, deploying and forming column.
  /* ---------- formations ---------- */

  // Position of every rank of a column, walking back along the trail the head has travelled.
  function computeRanks(army) {
    const nRanks = Math.ceil(army.dots.length / C.COL_ABREAST);
    const ranks = army.ranks; ranks.length = 0;
    let px = army.x, py = army.y, walked = 0, nextAt = 0;
    let dx = Math.cos(army.heading), dy = Math.sin(army.heading);
    ranks.push({ x: px, y: py, dx, dy });
    nextAt = C.COL_RANK;
    for (let i = army.trail.length - 1; i >= 0 && ranks.length < nRanks; i--) {
      const trailPoint = army.trail[i];
      const segLength = Math.hypot(px - trailPoint.x, py - trailPoint.y);
      if (segLength < 1e-6) continue;
      const ux = (px - trailPoint.x) / segLength, uy = (py - trailPoint.y) / segLength;
      while (walked + segLength >= nextAt && ranks.length < nRanks) {
        const back = nextAt - walked;
        ranks.push({ x: px - ux * back, y: py - uy * back, dx: ux, dy: uy });
        nextAt += C.COL_RANK;
      }
      walked += segLength; px = trailPoint.x; py = trailPoint.y;
    }
  }

  function columnSlot(army, i) {
    const rank = army.ranks[Math.floor(i / C.COL_ABREAST)];
    if (!rank) return null;                       // column has not marched far enough yet: wait
    const dot = army.dots[i];
    const lateral = ((i % C.COL_ABREAST) - (C.COL_ABREAST - 1) / 2) * C.COL_LAT + dot.jitterX * 2;
    return { x: rank.x - rank.dy * lateral + rank.dx * dot.jitterY * 2, y: rank.y + rank.dx * lateral + rank.dy * dot.jitterY * 2 };
  }

  // A battle line is a box `width` wide and LINE_DEPTH deep. The same box with fewer
  // dots gives wider gaps, so a stretched army looks visibly thinner.
  function lineGeometry(army) {
    const count = Math.max(1, army.dots.length);
    const spacing = Math.sqrt(army.width * army.depth / count);
    const ranks = Math.max(1, Math.round(army.depth / spacing));
    const files = Math.ceil(count / ranks);
    return { R: ranks, F: files, lat: army.width / files, dep: army.depth / ranks, fx: Math.cos(army.facing), fy: Math.sin(army.facing) };
  }
  function lineSlot(army, i, geom) {
    const dot = army.dots[i];
    const file = Math.floor(i / geom.R), rank = i % geom.R;
    const lateral = (file + 0.5) * geom.lat - army.width / 2 + dot.jitterX * geom.lat * 0.5;
    const depthOffset = (rank + 0.5) * geom.dep - army.depth / 2 + dot.jitterY * geom.dep * 0.5;
    const forward = walkingBend(army, lateral) - depthOffset;
    return { x: army.x - geom.fy * lateral + geom.fx * forward, y: army.y + geom.fx * lateral + geom.fy * forward };
  }

  function unTrench(army) { army.depth = C.LINE_DEPTH; army.bend = null; army.pin = null; army.digAt = null; army.redug = false; army.trench = 1; army.clear = null; army.captureWidth = null; }

  // Earthworks outlast the men: a trench an army leaves stays on the map, with its wear, wire and bunkers,
  // and either side can move into it later.
  function leaveTrench(sim, army) {
    if (!(army.width > 20)) return;
    sim.works.push({ id: sim.nextWork++, x: army.x, y: army.y, facing: army.facing, width: army.width, bend: army.bend ? army.bend.slice() : null,
      depth: C.TRENCH_DEPTH, trench: army.trench, wire: army.wire || 0, bunker: !!army.bunker,
      reinforced: !!army.reinforced, trenchAge: army.trenchAge || 0, side: army.side, t: sim.time, from: army.id });
    if (sim.works.length > C.WORKS_MAX) sim.works.shift();
    army.wire = 0; army.bunker = false; army.reinforced = false; army.trenchAge = 0;
  }
  // The old trench nearest a point, if one is close enough to move into.
  function workAt(sim, x, y, reach) {
    let best = null, bestDist = reach === undefined ? C.REOCCUPY : reach;
    for (const work of sim.works) { const closest = closestOnLine(work, x, y), distance = dist(closest.x, closest.y, x, y); if (distance < bestDist) { bestDist = distance; best = work; } }
    return best;
  }
  // Move into an old trench: its line, shape and works become the army's. If it is too long the army
  // takes the stretch nearest it and the rest stays empty. Wire only guards the side it was strung on.
  function takeWork(sim, army, work, width, wantFacing) {
    const sideX = -Math.sin(work.facing), sideY = Math.cos(work.facing), lateral = (army.x - work.x) * sideX + (army.y - work.y) * sideY;
    sim.works.splice(sim.works.indexOf(work), 1);
    const piece = (from, to) => { const part = { x: work.x, y: work.y, facing: work.facing, width: work.width, bend: work.bend ? work.bend.slice() : null }; cutTrench(part, from, to); return part; };
    let taken = work; const maxWidth = width * 1.5, halfWidth = work.width / 2;
    if (work.width > maxWidth) {
      const from = clamp(lateral - maxWidth / 2, -halfWidth, halfWidth - maxWidth), to = from + maxWidth;
      taken = piece(from, to);
      if (from + halfWidth > 80) sim.works.push(Object.assign({}, work, piece(-halfWidth, from), { id: sim.nextWork++ }));
      if (halfWidth - to > 80) sim.works.push(Object.assign({}, work, piece(to, halfWidth), { id: sim.nextWork++ }));
    }
    army.x = taken.x; army.y = taken.y; army.facing = taken.facing; army.width = taken.width; army.bend = taken.bend ? taken.bend.slice() : null; army.pin = null;
    army.trench = work.trench; army.wire = work.wire; army.bunker = work.bunker; army.reinforced = !!work.reinforced; army.trenchAge = work.trenchAge || 0;
    if (Math.cos(wantFacing - army.facing) < 0) { army.facing += Math.PI; if (army.bend) army.bend = army.bend.map(offset => -offset).reverse(); army.wire = 0; }
  }

  // How long a trench really is, following its bends.
  function trenchLength(trench) {
    let length = 0, px = 0, py = 0;
    for (let k = 0; k <= 14; k++) { const lateral = (k / 14 - 0.5) * trench.width, forward = bendAt(trench, lateral); if (k) length += Math.hypot(lateral - px, forward - py); px = lateral; py = forward; }
    return length;
  }
  // How well a trench is manned: 1 at its proper length for the men in it (with a little slack), falling
  // as it is stretched. Twice the length, about half the strength. `n` = men, for a trench not yet occupied.
  function trenchHold(trench, men) {
    if (men === undefined) { if (!(trench.entrenched || trench.digging) || !trench.dots) return 1; men = trench.dots.length; }
    const properLength = men * C.DOT_SP * C.DOT_SP / C.TRENCH_DEPTH, length = trenchLength(trench);
    return length > 1 ? clamp(C.THIN_SLACK * properLength / length, C.THIN_FLOOR, 1) : 1;
  }

  // (Playtest of PR 21) An army still walking to where it will dig (digAt) carries the shape of that trench with it,
  // and that shape was bent forward to meet the enemy at the far spot: carried along, the bend pushed the walking
  // line up to 400 ahead of the men's real place and through an enemy line on the way. It walks as a straight line
  // and takes the trench's shape when it gets there (the planned line is kept in laidBody).
  const walkingBend = (army, lateral) => army.digAt ? 0 : bendAt(army, lateral);
  // A trench is not straight: `bend` holds how far forward each control point along the
  // line sits, and the line curves smoothly through them.
  function bendAt(line, lat) {
    const bend = line.bend; if (!bend) return 0;
    const along = clamp(lat / line.width + 0.5, 0, 1) * (bend.length - 1);
    const i = Math.min(bend.length - 2, Math.floor(along)), frac = along - i;
    const p0 = bend[Math.max(0, i - 1)], p1 = bend[i], p2 = bend[i + 1], p3 = bend[Math.min(bend.length - 1, i + 2)];
    return 0.5 * (2 * p1 + (p2 - p0) * frac + (2 * p0 - 5 * p1 + 4 * p2 - p3) * frac * frac + (3 * p1 - p0 - 3 * p2 + p3) * frac * frac * frac);
  }

  function computeBody(army) {
    const body = army.body; body.length = 0;
    if (army.mode === 'line') {
      const sideX = -Math.sin(army.facing), sideY = Math.cos(army.facing);
      const pointCount = army.bend ? Math.max(7, army.bend.length) : 7, fx = Math.cos(army.facing), fy = Math.sin(army.facing);
      for (let k = 0; k < pointCount; k++) {
        const lateral = (k / (pointCount - 1) - 0.5) * army.width, forward = walkingBend(army, lateral);
        body.push({ x: army.x + sideX * lateral + fx * forward, y: army.y + sideY * lateral + fy * forward });
      }
    } else {
      computeRanks(army);
      for (let k = 0; k < army.ranks.length; k += 6) body.push(army.ranks[k]);
      if (army.ranks.length) body.push(army.ranks[army.ranks.length - 1]);
    }
  }

  function bodyDist(army, other) {
    let bestSq = Infinity, closest = null;
    for (const ownPoint of army.body) for (const otherPoint of other.body) {
      const distSq = (ownPoint.x - otherPoint.x) * (ownPoint.x - otherPoint.x) + (ownPoint.y - otherPoint.y) * (ownPoint.y - otherPoint.y);
      if (distSq < bestSq) { bestSq = distSq; closest = otherPoint; }
    }
    return { d: Math.sqrt(bestSq), pt: closest };
  }

  const aimPoint = (army, enemy) => enemy.mode === 'line' ? enemy : (army.nearPt || enemy);

  function desiredWidth(army, enemy) {
    const natural = naturalWidth(army.dots.length);
    return clamp(Math.max(natural, enemy && enemy.dots ? naturalWidth(enemy.dots.length) : 0), natural, natural * C.MAX_STRETCH);
  }

  /* ---------- changing formation ---------- */

  function deploy(sim, army, enemy) {
    // Head of the column becomes the centre of the line; the tail fans out to both flanks.
    const left = [], right = [];
    const rankCount = Math.ceil(army.dots.length / C.COL_ABREAST);
    for (let rank = 0; rank < rankCount; rank++) {
      const chunk = army.dots.slice(rank * C.COL_ABREAST, (rank + 1) * C.COL_ABREAST);
      (rank % 2 ? right : left).push(chunk);
    }
    army.dots = [].concat(...left.reverse(), ...right);
    // An order to occupy an old trench survives contact: the line keeps edging towards it.
    const occupy = army.order && army.order.occupy != null && sim.works.some(work => work.id === army.order.occupy) ? army.order : null;
    if (army.order && army.order.entrench && !occupy) sim.events.push({ t: sim.time, side: army.side, text: army.name + ' met the enemy and dropped its order to entrench' });
    army.mode = 'line';
    if (enemy) { const point = aimPoint(army, enemy); army.facing = Math.atan2(point.y - army.y, point.x - army.x); }
    else army.facing = army.heading;
    army.width = desiredWidth(army, enemy && army.nearDist < C.RELEASE ? enemy : null);
    deployClear(sim, army);
    const rally = army.routed != null && sim.time - army.routed < 90 && army.order && army.order.entrench;
    army.order = null; army.withdraw = false; army.trail.length = 0; army.entering = false;
    if (occupy) {
      army.order = occupy; occupy.path = null;
      if (enemy) { const point = aimPoint(army, enemy); army.withdraw = dist(occupy.x, occupy.y, point.x, point.y) > dist(army.x, army.y, point.x, point.y); }
      if (army.withdraw) occupy.path = route(sim, army.x, army.y, occupy.x, occupy.y);       // backwards: it marches there in column
    }
    if (rally) entrench(sim, army);               // a beaten army caught on its way back digs in where it stands
  }

  // (Playtest 16) A column that meets the enemy right against the curve of a trench must not fan out into a line
  // that cuts through it: the line deploys narrower, and if even a narrow line would cut it, a little further back.
  function deployClear(sim, army) {
    const enemyLines = sim.armies.filter(enemy => enemy.alive && enemy.side !== army.side && enemy.mode === 'line' && !enemy.charge && !enemy.rout && enemy.body.length > 1 && dist(enemy.x, enemy.y, army.x, army.y) < enemy.width / 2 + army.width / 2 + 600);
    if (!enemyLines.length) return;
    const oldBody = army.body.slice(), restore = () => { army.body.length = 0; for (const point of oldBody) army.body.push(point); };   // the rest of this tick still sees last tick's body
    const cuts = () => { computeBody(army); return enemyLines.some(enemy => linesCross(army.body, enemy.body)); };
    const minWidth = Math.min(army.width, naturalWidth(army.dots.length) * 0.4), backX = -Math.cos(army.facing), backY = -Math.sin(army.facing);
    for (let back = 0; back <= 120; back += 30) {
      if (back) { army.x += backX * 30; army.y += backY * 30; }
      for (let width = army.width; width >= minWidth; width *= 0.85) { army.width = width; if (!cuts()) { restore(); return; } }
      army.width = Math.max(minWidth, army.width);
    }
    restore();                                           // nothing clear within reach: deploy as narrow as it can, where it ended
  }
  function toColumn(army) {
    const centerX = army.x, centerY = army.y;
    army.dots.sort((first, second) => ((first.x - centerX) ** 2 + (first.y - centerY) ** 2) - ((second.x - centerX) ** 2 + (second.y - centerY) ** 2));
    army.mode = 'column'; army.trail.length = 0;
    army.digging = false; army.dig = 0; unTrench(army);
    if (army.order) { const waypoint = army.order.path && army.order.path[0] || army.order; army.heading = Math.atan2(waypoint.y - army.y, waypoint.x - army.x); }
  }

