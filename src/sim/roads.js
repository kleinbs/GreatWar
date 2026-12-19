  // FILE sim/roads.js : the road network: side roads and depot roads, engineer roads, broken stretches, and supply along any open route.
  /* ---------- the road network ---------- */
  // Main roads (sim.roads) run from edge to edge and bring supply from each side's base. Side roads (sim.lanes)
  // branch off them: lanes joining two main roads, a road to every rail depot, and the roads engineers build.
  // Supply runs along any of them. A unit is supplied by a main road when, starting at that road's head on its own
  // edge, a route along open roads reaches it: either along a main road to the point level with it (as before), or
  // to a side road that passes within LANE_REACH of it. An enemy formation sitting on a road closes it there.
  // A broken stretch (sim.breaks) can still be crossed, but supply over it arrives at BREAK_SUPPLY.

  // The cheapest way across the route squares from one point to another, for laying a new road: climbing is dear.
  function cheapestCells(sim, startCell, goalCell) {
    const { nx: cols, ny: rows, H: heights } = sim.nav, cellCount = cols * rows;
    const cost = new Float64Array(cellCount).fill(Infinity), prev = new Int32Array(cellCount).fill(-1), heap = [[0, startCell]];
    cost[startCell] = 0;
    const push = entry => { let i = heap.length; heap.push(entry); while (i > 0) { const parent = (i - 1) >> 1; if (heap[parent][0] <= heap[i][0]) break; [heap[parent], heap[i]] = [heap[i], heap[parent]]; i = parent; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { let smallest = i; const left = 2 * i + 1, right = left + 1; if (left < heap.length && heap[left][0] < heap[smallest][0]) smallest = left; if (right < heap.length && heap[right][0] < heap[smallest][0]) smallest = right; if (smallest === i) break; [heap[smallest], heap[i]] = [heap[i], heap[smallest]]; i = smallest; } } return top; };
    while (heap.length) {
      const [soFar, square] = pop();
      if (square === goalCell) break;
      if (soFar > cost[square]) continue;
      const col = square % cols, row = (square / cols) | 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const nextCol = col + di, nextRow = row + dj; if (nextCol < 0 || nextRow < 0 || nextCol >= cols || nextRow >= rows) continue;
        const neighbor = nextRow * cols + nextCol, climb = Math.max(0, heights[neighbor] - C.ROAD_HILL);
        // A new road crosses a river only on a bridge that is standing.
        // While the map is being made the side roads may cross a river (it gets a bridge), but as briefly as they can.
        let wade = 0;
        if (sim.nav.water && sim.makingMap) { if (sim.nav.water[neighbor] === WATER_CLIFF) continue; wade = sim.nav.water[neighbor] === 2 ? 30 : 0; }
        else if (sim.nav.water && (navBlocked(sim, neighbor) || (di && dj && (navBlocked(sim, row * cols + nextCol) || navBlocked(sim, nextRow * cols + col))))) continue;
        const newCost = soFar + (di && dj ? 1.414 : 1) * (1 + climb * 25 + wade);
        if (newCost < cost[neighbor]) { cost[neighbor] = newCost; prev[neighbor] = square; push([newCost, neighbor]); }
      }
    }
    // A goal across a river with no bridge (or in the river) can't be reached: the road goes as near as it can.
    let end = goalCell;
    if (cost[goalCell] === Infinity) {
      const goalCol = goalCell % cols, goalRow = (goalCell / cols) | 0; let bestGap = Infinity;
      for (let square = 0; square < cellCount; square++) if (cost[square] < Infinity) {
        const gap = Math.hypot(square % cols - goalCol, ((square / cols) | 0) - goalRow);
        if (gap < bestGap) { bestGap = gap; end = square; }
      }
    }
    const cells = []; for (let square = end; square >= 0; square = prev[square]) cells.push(square);
    cells.reached = end === goalCell;
    return cells.reverse();
  }
  // A new road from (x0, y0) to (x1, y1) that winds round the hills, as points LANE_STEP apart.
  function layLane(sim, x0, y0, x1, y1) {
    const { st: cellSize, nx: cols, ny: rows } = sim.nav;
    const cellOf = (x, y) => clamp(Math.floor(y / cellSize), 0, rows - 1) * cols + clamp(Math.floor(x / cellSize), 0, cols - 1);
    const cells = cheapestCells(sim, cellOf(x0, y0), cellOf(x1, y1));
    const reached = cells.reached !== false;
    let points = cells.map(square => ({ x: (square % cols + 0.5) * cellSize, y: (((square / cols) | 0) + 0.5) * cellSize }));
    points[0] = { x: x0, y: y0 };
    if (reached) { if (points.length > 1) points[points.length - 1] = { x: x1, y: y1 }; else points.push({ x: x1, y: y1 }); }
    else {
      // The goal's square has a scrap of river in it (a bridge end on the bank): go on to the goal if dry ground leads there.
      const last = points[points.length - 1];
      let dry = dist(last.x, last.y, x1, y1) < cellSize * 1.6;
      for (let t = 0; dry && t <= 1; t += 0.1) if (waterBlocked(sim, last.x + (x1 - last.x) * t, last.y + (y1 - last.y) * t)) dry = false;
      if (dry) points.push({ x: x1, y: y1 });
    }
    for (let pass = 0; pass < 5; pass++) points = points.map((point, i) => i === 0 || i === points.length - 1 ? point : { x: point.x * 0.5 + (points[i - 1].x + points[i + 1].x) * 0.25, y: point.y * 0.5 + (points[i - 1].y + points[i + 1].y) * 0.25 });
    // Even spacing along the way.
    const even = [points[0]]; let carry = 0;
    for (let i = 1; i < points.length; i++) {
      const from = points[i - 1], to = points[i], span = dist(from.x, from.y, to.x, to.y);
      let along = C.LANE_STEP - carry;
      while (along <= span) { even.push({ x: from.x + (to.x - from.x) * along / span, y: from.y + (to.y - from.y) * along / span }); along += C.LANE_STEP; }
      carry = span - (along - C.LANE_STEP);
    }
    const last = points[points.length - 1], lastEven = even[even.length - 1];
    if (dist(last.x, last.y, lastEven.x, lastEven.y) > 4) even.push({ x: last.x, y: last.y });
    return even;
  }
  const laneLength = lane => { let total = 0; for (let i = 1; i < lane.pts.length; i++) total += dist(lane.pts[i - 1].x, lane.pts[i - 1].y, lane.pts[i].x, lane.pts[i].y); return total; };
  function addLane(sim, kind, side, points, joinEnd, built) {
    const lane = { id: sim.nextLane++, kind, side, pts: points, built: built == null ? points.length : built, joinEnd: !!joinEnd };
    sim.lanes.push(lane); sim.netDirty = true;
    return lane;
  }

  // The side roads a new battle starts with: lanes joining neighbouring main roads, one in each half of the map,
  // a lane off a lone main road in each half, and a road to every rail depot that has none.
  function makeLanes(sim) {
    sim.lanes = sim.lanes || []; sim.breaks = sim.breaks || [];
    const roadPoint = (road, x) => ({ x, y: roadY(road, x) });
    for (const half of [0, 1]) {
      const pickX = () => half === 0 ? C.W * (0.16 + sim.rand() * 0.14) : C.W * (0.70 + sim.rand() * 0.14);
      if (sim.roads.length >= 2) {
        const x = pickX(), byHeight = sim.roads.slice().sort((first, second) => roadY(first, x) - roadY(second, x));
        for (let k = 0; k + 1 < byHeight.length; k++) {
          const from = roadPoint(byHeight[k], x), x2 = clamp(x + (sim.rand() - 0.5) * 300, 120, C.W - 120), to = roadPoint(byHeight[k + 1], x2);
          if (Math.abs(to.y - from.y) > 200) addLane(sim, 'lane', -1, layLane(sim, from.x, from.y, to.x, to.y), true);
        }
      } else {
        const x = pickX(), from = roadPoint(sim.roads[0], x), north = from.y > C.H / 2;
        const toY = clamp(from.y + (north ? -1 : 1) * (500 + sim.rand() * 250), 150, C.H - 150), toX = clamp(x + (sim.rand() - 0.5) * 400, 150, C.W - 150);
        addLane(sim, 'lane', -1, layLane(sim, from.x, from.y, toX, toY), false);
      }
    }
    // (Brian 12-07) Every rail depot has a road to it.
    for (const depot of sim.depots) {
      let best = null, bestDist = Infinity;
      for (const road of sim.roads) for (let x = 0; x <= C.W; x += 20) { const y = roadY(road, x), distance = dist(x, y, depot.x, depot.y); if (distance < bestDist) { bestDist = distance; best = { x, y }; } }
      for (const lane of sim.lanes) for (const point of lane.pts) { const distance = dist(point.x, point.y, depot.x, depot.y); if (distance < bestDist) { bestDist = distance; best = point; } }
      if (bestDist > C.DEPOT_LINK * 0.6) addLane(sim, 'depot', -1, layLane(sim, best.x, best.y, depot.x, depot.y), false);
    }
    buildNet(sim);
  }

  // The network as points joined to their neighbours. Rebuilt whenever a road is laid, broken or repaired.
  function buildNet(sim) {
    const xs = [], ys = [], keys = [], links = [];
    const addNode = (x, y, key) => { xs.push(x); ys.push(y); keys.push(key); links.push([]); return xs.length - 1; };
    const link = (a, b) => { if (a !== b && !links[a].includes(b)) { links[a].push(b); links[b].push(a); } };
    const mainNodes = [], laneNodes = new Map();
    sim.roads.forEach((road, r) => {
      const ids = [];
      for (let x = 0; x <= C.W; x += C.NET_STEP) ids.push(addNode(x, roadY(road, x), 'm' + r));
      for (let k = 1; k < ids.length; k++) link(ids[k - 1], ids[k]);
      mainNodes.push(ids);
    });
    // Main roads that cross meet where they cross.
    for (let r1 = 0; r1 < mainNodes.length; r1++) for (let r2 = r1 + 1; r2 < mainNodes.length; r2++)
      for (let k = 0; k < mainNodes[r1].length; k++) if (Math.abs(ys[mainNodes[r1][k]] - ys[mainNodes[r2][k]]) < 30) link(mainNodes[r1][k], mainNodes[r2][k]);
    for (const lane of sim.lanes) {
      const count = Math.min(lane.pts.length, Math.floor(lane.built + 1e-6)); if (count < 1) continue;
      const ids = [];
      for (let k = 0; k < count; k++) ids.push(addNode(lane.pts[k].x, lane.pts[k].y, 'l' + lane.id));
      for (let k = 1; k < ids.length; k++) link(ids[k - 1], ids[k]);
      laneNodes.set(lane.id, ids);
    }
    // A spatial index, for finding the points near a spot quickly.
    const bucketSize = 80, bucketCols = Math.ceil(C.W / bucketSize) + 1, bucketRows = Math.ceil(C.H / bucketSize) + 1, buckets = new Map();
    const bucketOf = (x, y) => clamp(Math.floor(y / bucketSize), 0, bucketRows - 1) * bucketCols + clamp(Math.floor(x / bucketSize), 0, bucketCols - 1);
    for (let i = 0; i < xs.length; i++) { const b = bucketOf(xs[i], ys[i]); if (!buckets.has(b)) buckets.set(b, []); buckets.get(b).push(i); }
    const net = { xs, ys, keys, links, mainNodes, laneNodes, buckets, bucketSize, bucketCols, bucketRows, bucketOf };
    const nearestOther = (x, y, key, reach) => { let best = -1, bestDist = reach; for (const i of nodesNear(net, x, y, reach)) if (keys[i] !== key) { const d = dist(xs[i], ys[i], x, y); if (d < bestDist) { bestDist = d; best = i; } } return best; };
    // Side roads join the road they start from, and the one they end on.
    for (const lane of sim.lanes) {
      const ids = laneNodes.get(lane.id); if (!ids) continue;
      const startJoin = nearestOther(xs[ids[0]], ys[ids[0]], keys[ids[0]], C.LANE_JOIN); if (startJoin >= 0) link(ids[0], startJoin);
      if (lane.joinEnd && ids.length === lane.pts.length) { const last = ids[ids.length - 1], endJoin = nearestOther(xs[last], ys[last], keys[last], C.LANE_JOIN); if (endJoin >= 0) link(last, endJoin); }
    }
    // (Brian 12-10) A side road that crosses another road meets it where they cross.
    for (const lane of sim.lanes) {
      const ids = laneNodes.get(lane.id); if (!ids) continue;
      for (let k = 1; k < ids.length; k++) {
        const from = ids[k - 1], to = ids[k], fromPoint = { x: xs[from], y: ys[from] }, toPoint = { x: xs[to], y: ys[to] };
        for (const other of nodesNear(net, xs[to], ys[to], C.LANE_STEP + C.NET_STEP + 10)) {
          if (keys[other] === keys[to]) continue;
          for (const next of links[other]) {
            if (keys[next] !== keys[other] || crossingAt(fromPoint, toPoint, { x: xs[other], y: ys[other] }, { x: xs[next], y: ys[next] }) === null) continue;
            let pair = null, pairDist = Infinity;
            for (const mine of [from, to]) for (const theirs of [other, next]) { const gap = dist(xs[mine], ys[mine], xs[theirs], ys[theirs]); if (gap < pairDist) { pairDist = gap; pair = [mine, theirs]; } }
            link(pair[0], pair[1]);
          }
        }
      }
    }
    // Rivers: a link over a river is a bridge, and carries supply only while the bridge stands. A link over a
    // river with no bridge (a side road ending on the far bank) is no link at all.
    net.bridgeLinks = new Map();
    if (sim.water && sim.water.rivers) for (let a = 0; a < xs.length; a++) for (const b of links[a].slice()) {
      if (b < a || !waterBetweenRaw(sim, xs[a], ys[a], xs[b], ys[b])) continue;
      const bridge = bridgeNear(sim, (xs[a] + xs[b]) / 2, (ys[a] + ys[b]) / 2, 40);
      if (bridge) { net.bridgeLinks.set(a * 100000 + b, bridge.id); net.bridgeLinks.set(b * 100000 + a, bridge.id); }
      else { links[a].splice(links[a].indexOf(b), 1); links[b].splice(links[b].indexOf(a), 1); }
    }
    // Broken stretches.
    net.broken = new Uint8Array(xs.length);
    for (const roadBreak of sim.breaks) if (roadBreak.done) for (const i of nodesNear(net, roadBreak.x, roadBreak.y, C.BREAK_LEN / 2)) if (keys[i] === roadBreak.key) net.broken[i] = 1;
    sim.net = net;
    rebuildRoadGrids(sim);
    sim.supplyAt = -1;                       // work the supply out afresh
  }
  function nodesNear(net, x, y, reach) {
    const found = [], span = Math.ceil(reach / net.bucketSize);
    const col = Math.floor(x / net.bucketSize), row = Math.floor(y / net.bucketSize);
    for (let j = row - span; j <= row + span; j++) for (let i = col - span; i <= col + span; i++) {
      if (i < 0 || j < 0 || i >= net.bucketCols || j >= net.bucketRows) continue;
      const list = net.buckets.get(j * net.bucketCols + i); if (!list) continue;
      for (const node of list) if (dist(net.xs[node], net.ys[node], x, y) <= reach) found.push(node);
    }
    return found;
  }
  // The nearest point on any road (not broken) to a spot, within reach: { node, x, y } or null.
  function roadPointNear(sim, x, y, reach) {
    const net = sim.net; let best = null, bestDist = reach;
    for (const i of nodesNear(net, x, y, reach)) if (!net.broken[i]) { const d = dist(net.xs[i], net.ys[i], x, y); if (d < bestDist) { bestDist = d; best = { node: i, x: net.xs[i], y: net.ys[i], key: net.keys[i] }; } }
    return best;
  }
  // Where the roads are, for marching on them (onRoad) and for route planning (sim.nav). A broken stretch is open ground.
  function rebuildRoadGrids(sim) {
    const net = sim.net, cell = 10, cols = Math.ceil(C.W / cell), rows = Math.ceil(C.H / cell);
    const mask = sim.roadMask && sim.roadMask.length === cols * rows ? sim.roadMask.fill(0) : new Uint8Array(cols * rows);
    const reach = Math.ceil(C.ROAD_WIDTH / cell);
    const stamp = (x, y) => {
      const col = Math.floor(x / cell), row = Math.floor(y / cell);
      for (let j = row - reach; j <= row + reach; j++) for (let i = col - reach; i <= col + reach; i++) {
        if (i < 0 || j < 0 || i >= cols || j >= rows) continue;
        const dx = (i + 0.5) * cell - x, dy = (j + 0.5) * cell - y; if (dx * dx + dy * dy < C.ROAD_WIDTH * C.ROAD_WIDTH) mask[j * cols + i] = 1;
      }
    };
    for (let a = 0; a < net.xs.length; a++) for (const b of net.links[a]) {
      if (b < a || net.broken[a] || net.broken[b] || net.keys[a] !== net.keys[b] || !linkOpen(sim, net, a, b)) continue;
      const span = dist(net.xs[a], net.ys[a], net.xs[b], net.ys[b]);
      for (let along = 0; along <= span; along += 6) stamp(net.xs[a] + (net.xs[b] - net.xs[a]) * along / span, net.ys[a] + (net.ys[b] - net.ys[a]) * along / span);
    }
    sim.roadMask = mask; sim.roadMaskCols = cols; sim.roadMaskCell = cell;
    // Route squares on a road: where the road runs through each one.
    const nav = sim.nav; if (!nav) return;
    const roadXs = nav.roadX && nav.roadX.length === nav.nx * nav.ny ? nav.roadX.fill(-1) : new Float32Array(nav.nx * nav.ny).fill(-1);
    const roadYs = nav.road.fill(-1);
    for (let i = 0; i < net.xs.length; i++) {
      if (net.broken[i] || waterBlocked(sim, net.xs[i], net.ys[i])) continue;
      const col = clamp(Math.floor(net.xs[i] / nav.st), 0, nav.nx - 1), row = clamp(Math.floor(net.ys[i] / nav.st), 0, nav.ny - 1), square = row * nav.nx + col;
      if (net.keys[i][0] === 'm') {
        // Main roads: exactly where the road crosses the middle of the square's column, as before.
        const road = sim.roads[Number(net.keys[i].slice(1))], centerX = (col + 0.5) * nav.st, y = roadY(road, centerX), centerRow = clamp(Math.floor(y / nav.st), 0, nav.ny - 1);
        roadYs[centerRow * nav.nx + col] = y; roadXs[centerRow * nav.nx + col] = centerX;
        if (centerRow !== row && roadYs[square] < 0) { roadYs[square] = net.ys[i]; roadXs[square] = net.xs[i]; }
      } else if (roadYs[square] < 0) { roadYs[square] = net.ys[i]; roadXs[square] = net.xs[i]; }
    }
    nav.roadX = roadXs;
  }

  // Which road points each side's supply can reach from each of its main roads, and how well (1, or BREAK_SUPPLY
  // past a broken stretch). Worked out twice a second.
  function updateNetSupply(sim) {
    if (sim.netDirty || !sim.net) { buildNet(sim); sim.netDirty = false; }
    if (sim.netSupply && sim.supplyAt >= 0 && sim.time - sim.supplyAt < 0.5) return;
    sim.supplyAt = sim.time;
    const net = sim.net, count = net.xs.length;
    sim.netSupply = [0, 1].map(side => {
      // Points an enemy formation sits on are closed to this side.
      const blocked = new Uint8Array(count);
      // (Brian 12-17) Along the whole formation, not only at its corner points: a line is drawn through 7 points, so on a
      // wide line or trench those were 150 apart or more, and a road crossing it between two of them stayed open.
      for (const enemy of sim.armies) if (enemy.alive && enemy.side !== side && !enemy.charge) {
        const body = enemy.body;
        for (let k = 0; k < body.length; k++) {
          const from = body[k], to = body[Math.min(k + 1, body.length - 1)], span = dist(from.x, from.y, to.x, to.y), steps = Math.max(1, Math.ceil(span / (C.ROAD_BLOCK / 2)));
          for (let step = 0; step <= steps; step++) { const x = from.x + (to.x - from.x) * step / steps, y = from.y + (to.y - from.y) * step / steps; for (const i of nodesNear(net, x, y, C.ROAD_BLOCK)) blocked[i] = 1; }
        }
      }
      return net.mainNodes.map(ids => {
        const quality = new Float32Array(count), prev = new Int32Array(count).fill(-1), source = ids[side === 0 ? 0 : ids.length - 1];
        if (blocked[source]) return { quality, prev, blocked };
        // First everything reachable without crossing a break, then what can only be reached over one.
        for (const [level, allowBroken] of [[1, false], [C.BREAK_SUPPLY, true]]) {
          if (level <= 0) continue;                                   // a broken stretch lets no supply over at all
          const queue = [];
          if (level === 1) { if (!net.broken[source]) { quality[source] = 1; queue.push(source); } }
          else { for (let i = 0; i < count; i++) if (quality[i] > 0) queue.push(i); if (!queue.length) { quality[source] = level; queue.push(source); } }
          for (let head = 0; head < queue.length; head++) {
            const node = queue[head];
            for (const next of net.links[node]) {
              if (quality[next] > 0 || blocked[next] || (!allowBroken && net.broken[next]) || !linkOpen(sim, net, node, next)) continue;
              quality[next] = level; prev[next] = node; queue.push(next);
            }
          }
        }
        return { quality, prev, blocked };
      });
    });
  }
  // How well a unit standing at (x, y) is supplied, and by which roads: { share 0..1, open: [main road indexes], best: {road, node} }.
  function supplyAt(sim, side, x, y) {
    const net = sim.net, perRoad = sim.netSupply && sim.netSupply[side];
    if (!perRoad) return { share: 1, open: sim.roads.map((road, r) => r), best: null };
    const candidates = [];
    const backX = clamp(x + (side === 0 ? -C.LANE_BACK : C.LANE_BACK), 0, C.W), k = Math.round(backX / C.NET_STEP);
    for (const ids of net.mainNodes) candidates.push(ids[clamp(k, 0, ids.length - 1)]);
    // (12-08, playtest 14) On a river map the point level with the army can be across a bend of the river: any main road
    // point near the army on its own bank serves as well (the leg check below keeps the ones across the water out).
    const anyKind = sim.water && sim.water.rivers;
    for (const i of nodesNear(net, x, y, anyKind ? Math.max(C.LANE_REACH, C.RIVER_SUPPLY_REACH) : C.LANE_REACH)) if (anyKind || net.keys[i][0] === 'l') candidates.push(i);
    let share = 0, best = null, bestScore = -Infinity; const open = [];
    // (12-08, playtest 11) The men leave the road at that node and cross country to the army: a road only counts if that
    // last stretch is clear of the enemy too. Before, a main road far off "level with" the army counted as open while
    // every group sent along it walked into the enemy on the way across.
    const legClear = new Map(), mountainReach = supplyReachAt(sim, x, y);
    const clearLeg = node => {
      if (legClear.has(node)) return legClear.get(node);
      const fromX = net.xs[node], fromY = net.ys[node], length = dist(fromX, fromY, x, y), steps = Math.ceil(length / 40);
      // (12-19) Up a mountain the men carry everything up from the road on their backs: only a road close by will do (sim/mountains.js).
      let clear = length <= mountainReach && !waterBetween(sim, fromX, fromY, x, y);        // and supply does not wade a river
      for (let i = 0; i <= steps && clear; i++) {
        const t = steps ? i / steps : 0, px = fromX + (x - fromX) * t, py = fromY + (y - fromY) * t;
        if (dist(px, py, x, y) < C.OWN_LINE) continue;                       // close to the army its own line covers them
        if (enemyClear(sim, side, px, py, true) < C.INTERCEPT + 15) clear = false;
      }
      legClear.set(node, clear); return clear;
    };
    perRoad.forEach((reach, r) => {
      let top = 0;
      for (const node of candidates) {
        const quality = reach.quality[node]; if (!quality) continue;
        if (!clearLeg(node)) continue;
        if (quality > top) top = quality;
        const score = quality * 10000 - dist(net.xs[node], net.ys[node], x, y);
        if (score > bestScore) { bestScore = score; best = { road: r, node }; }
      }
      if (top > 0) { share += top; open.push(r); }
    });
    return { share: sim.roads.length ? share / sim.roads.length : 1, open, best };
  }
  // (Brian 12-10) Which road points are cut off for a side: no supply from any of its main roads gets there, and the
  // point lies on its side of the fighting (nearer one of its own armies than any enemy army), so the roads behind
  // the enemy's lines are not counted. Returns a Uint8Array over sim.net's points (1 = cut off), worked out afresh
  // whenever the supply is. The enemy's engineer roads are left out (you may not have seen them).
  function cutRoads(sim, side) {
    const net = sim.net, perRoad = sim.netSupply && sim.netSupply[side]; if (!net || !perRoad) return null;
    sim.cutRoadsFor = sim.cutRoadsFor || [null, null];
    const cached = sim.cutRoadsFor[side]; if (cached && cached.at === sim.supplyAt && cached.net === net) return cached.cut;
    const cut = workOutCutRoads(sim, side);
    sim.cutRoadsFor[side] = { at: sim.supplyAt, net, cut };
    return cut;
  }
  // The same, worked out afresh and changing nothing in the battle (the fogged view keeps its own cache).
  function workOutCutRoads(sim, side) {
    const net = sim.net, perRoad = sim.netSupply[side];
    const count = net.xs.length, cut = new Uint8Array(count);
    const theirs = new Set(sim.lanes.filter(lane => lane.kind === 'engineer' && lane.side === 1 - side).map(lane => 'l' + lane.id));
    const lines = sim.armies.filter(army => army.alive && !army.charge && army.body.length);
    for (let i = 0; i < count; i++) {
      if (theirs.has(net.keys[i]) || perRoad.some(reach => reach.quality[i] > 0)) continue;
      let own = Infinity, enemy = Infinity;
      for (const army of lines) for (const point of army.body) {
        const gap = (point.x - net.xs[i]) ** 2 + (point.y - net.ys[i]) ** 2;
        if (army.side === side) { if (gap < own) own = gap; } else if (gap < enemy) enemy = gap;
      }
      if (own < enemy) cut[i] = 1;
    }
    return cut;
  }
  // The way along the roads from a main road's head on this side's edge to a road point, as a list of points.
  function supplyPath(sim, side, best) {
    const net = sim.net, reach = sim.netSupply[side][best.road], points = [];
    for (let node = best.node, guard = 0; node >= 0 && guard < 5000; node = reach.prev[node], guard++) points.push({ x: net.xs[node], y: net.ys[node] });
    return points.reverse();
  }

  // Break a stretch of road at a point (engineers), or repair one.
  function breakRoad(sim, side, node) {
    const net = sim.net;
    const roadBreak = { id: sim.nextBreak++, x: net.xs[node], y: net.ys[node], key: net.keys[node], side, t: sim.time, done: true };
    sim.breaks.push(roadBreak);
    sim.netDirty = true;
    if (!C.BREAK_SUPPLY) turnBackAtBreak(sim, roadBreak);
  }
  // With BREAK_SUPPLY at 0 a broken road is cut: reinforcements already on their way that still have the break ahead of
  // them do not walk over it. (Brian 12-17 kept BREAK_SUPPLY at half, so this does not run in play.)
  function turnBackAtBreak(sim, roadBreak) {
    const reach = C.BREAK_LEN / 2;
    for (const army of sim.armies) if (army.alive) {
      let turned = 0;
      for (let i = army.dots.length - 1; i >= 0; i--) {
        const dot = army.dots[i]; if (!dot.reinf || !dot.path) continue;
        let ahead = false;
        for (let leg = dot.leg || 0; leg < dot.path.length && !ahead; leg++) if (dist(dot.path[leg].x, dot.path[leg].y, roadBreak.x, roadBreak.y) <= reach) ahead = true;
        if (ahead) { army.dots.splice(i, 1); turned++; }
      }
      if (turned) {
        sim.stats.lost[army.side].reinforced -= turned;
        sim.events.push({ t: sim.time, side: army.side, text: (turned * C.MEN_PER_DOT) + ' reinforcements for ' + army.name + ' turned back at a broken road', x: roadBreak.x, y: roadBreak.y });
      }
    }
  }
  const breakNear = (sim, x, y, reach) => { let best = null, bestDist = reach; for (const roadBreak of sim.breaks) { const d = dist(roadBreak.x, roadBreak.y, x, y); if (d < bestDist) { bestDist = d; best = roadBreak; } } return best; };
  function repairRoad(sim, roadBreak) { const i = sim.breaks.indexOf(roadBreak); if (i >= 0) sim.breaks.splice(i, 1); sim.netDirty = true; }

  // Is the road from node a to node b open? Shut where it crosses a river on a bridge that is down.
  function linkOpen(sim, net, a, b) {
    if (!net.bridgeLinks || !net.bridgeLinks.size) return true;
    const id = net.bridgeLinks.get(a * 100000 + b);
    return id == null || bridgeOpen(bridgeById(sim, id));
  }
  // Does the straight way between two points cross river water at all (bridged or not)?
  function waterBetweenRaw(sim, x0, y0, x1, y1) {
    const span = dist(x0, y0, x1, y1), steps = Math.ceil(span / 6);
    for (let k = 0; k <= steps; k++) { const t = steps ? k / steps : 0; if (waterAt(sim, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t) === 2) return true; }
    return false;
  }
