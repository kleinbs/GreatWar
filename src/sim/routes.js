  // FILE sim/routes.js : march pace by ground (hill, road, dirt track, wood, marsh) and the quickest-route search.
  /* ---------- pace and routes ---------- */

  // On any road, main or side, that is not broken there (see rebuildRoadGrids in roads.js).
  const onRoad = (sim, x, y) => {
    const mask = sim.roadMask; if (!mask) return sim.roads.some(road => Math.abs(y - roadY(road, x)) < C.ROAD_WIDTH);
    const i = Math.floor(x / sim.roadMaskCell), j = Math.floor(y / sim.roadMaskCell);
    return i >= 0 && j >= 0 && i < sim.roadMaskCols && mask[j * sim.roadMaskCols + i] === 1;
  };
  // How fast the ground lets an army move in direction (ux, uy): quick along a road (columns only),
  // slow up a slope, normal on the flat and downhill.
  function paceAt(sim, x, y, ux, uy, column) {
    if (column && onRoad(sim, x, y)) return C.ROAD_SPEED;
    const trackSpeed = trackPace(sim, x, y);
    const rise = (heightAt(sim, x + ux * 24, y + uy * 24) - heightAt(sim, x, y)) / 24;
    return trackSpeed / (1 + Math.max(0, rise) * C.UPHILL) / (1 + C.FOREST_SLOW * forestAt(sim, x + ux * 12, y + uy * 12)) / (1 + C.MARSH_SLOW * marshAt(sim, x + ux * 12, y + uy * 12)) * (inStream(sim, x + ux * 8, y + uy * 8) ? C.STREAM_SLOW : 1);
  }
  // How much a dirt track worn in by convoys speeds things up here: 1 where there is none.
  function trackWear(sim, x, y) {
    const track = sim.track; if (!track) return 0;
    const i = Math.floor(x / track.st), j = Math.floor(y / track.st);
    return i >= 0 && j >= 0 && i < track.nx && j < track.ny ? track.w[j * track.nx + i] : 0;
  }
  const trackPace = (sim, x, y) => { const wear = trackWear(sim, x, y); return wear < C.TRACK_WEAR ? 1 : 1 + (C.TRACK_SPEED - 1) * Math.min(1, 0.5 + 0.5 * (wear - C.TRACK_WEAR) / (C.TRACK_FULL - C.TRACK_WEAR)); };
  // The map as squares, each with its height and whether a road runs through it.
  function buildNav(sim) {
    const cellSize = C.NAV, cols = Math.ceil(C.W / cellSize), rows = Math.ceil(C.H / cellSize);
    const heights = new Float32Array(cols * rows), roadYs = new Float32Array(cols * rows).fill(-1);
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) heights[j * cols + i] = heightAt(sim, (i + 0.5) * cellSize, (j + 0.5) * cellSize);
    for (const roadLine of sim.roads) for (let i = 0; i < cols; i++) {
      const y = roadY(roadLine, (i + 0.5) * cellSize), j = clamp(Math.floor(y / cellSize), 0, rows - 1);
      roadYs[j * cols + i] = y;                                   // the exact height of the road in this square
    }
    sim.nav = { st: cellSize, nx: cols, ny: rows, H: heights, road: roadYs };
  }
  // Quickest way from (x0, y0) to (x1, y1) over that grid, as a short list of points to march through.
  // roadBound (12-19): a battery in the mountains, which keeps to roads and mule tracks off the valley floor (sim/mountains.js).
  function route(sim, x0, y0, x1, y1, roadBound) {
    roadBound = !!roadBound && !!sim.heightGrid;
    const { st: cellSize, nx: cols, ny: rows, H: heights, road: roadYs } = sim.nav, cellCount = cols * rows;
    const cell = (x, y) => clamp(Math.floor(y / cellSize), 0, rows - 1) * cols + clamp(Math.floor(x / cellSize), 0, cols - 1);
    const start = cell(x0, y0); let goal = cell(x1, y1);
    const water = sim.nav.water, wet = square => (water && navBlocked(sim, square)) || (roadBound && heights[square] > C.MOUNTAIN_GROUND && roadYs[square] < 0);
    // A destination out in a river or on a cliff: go to the bank or the cliff's foot instead.
    if (wet(goal) || (water && waterBlocked(sim, x1, y1))) { const bank = nearestDry(sim, x1, y1); if (bank) { x1 = bank.x; y1 = bank.y; goal = cell(x1, y1); } }
    if (start === goal) return [{ x: x1, y: y1 }];
    // Forest thickness of a route square: the mean of the forest squares inside it.
    const forest = sim.forest, woodCell = (i, j) => {
      if (!forest) return 0;
      const perSide = cellSize / forest.st; let total = 0;
      for (let row = 0; row < perSide; row++) for (let col = 0; col < perSide; col++) { const forestCol = i * perSide + col, forestRow = j * perSide + row; if (forestCol < forest.nx && forestRow < forest.ny) total += forest.d[forestRow * forest.nx + forestCol]; }
      return total / (perSide * perSide);
    };
    const cost = new Float64Array(cellCount).fill(Infinity), prev = new Int32Array(cellCount).fill(-1), heap = [[0, start]];
    cost[start] = 0;
    const push = entry => { let i = heap.length; heap.push(entry); while (i > 0) { const parent = (i - 1) >> 1; if (heap[parent][0] <= heap[i][0]) break; [heap[parent], heap[i]] = [heap[i], heap[parent]]; i = parent; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { let smallest = i; const left = 2 * i + 1, right = left + 1; if (left < heap.length && heap[left][0] < heap[smallest][0]) smallest = left; if (right < heap.length && heap[right][0] < heap[smallest][0]) smallest = right; if (smallest === i) break; [heap[smallest], heap[i]] = [heap[i], heap[smallest]]; i = smallest; } } return top; };
    while (heap.length) {
      const [soFar, square] = pop();
      if (square === goal) break;
      if (soFar > cost[square]) continue;
      const squareCol = square % cols, squareRow = (square / cols) | 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const nextCol = squareCol + di, nextRow = squareRow + dj; if (nextCol < 0 || nextRow < 0 || nextCol >= cols || nextRow >= rows) continue;
        const neighbor = nextRow * cols + nextCol, stepLength = cellSize * (di && dj ? 1.414 : 1);
        // Rivers: no way across but a bridge, and no slipping between two river squares on the diagonal.
        if ((water || roadBound) && (wet(neighbor) || (di && dj && (wet(squareRow * cols + nextCol) || wet(nextRow * cols + squareCol))))) continue;
        const onRoadBoth = roadYs[square] >= 0 && roadYs[neighbor] >= 0;
        const pace = onRoadBoth ? C.ROAD_PLAN : trackPace(sim, (nextCol + 0.5) * cellSize, (nextRow + 0.5) * cellSize) / (1 + Math.max(0, (heights[neighbor] - heights[square]) / stepLength) * C.UPHILL) / (1 + C.FOREST_SLOW * woodCell(nextCol, nextRow)) / (1 + C.MARSH_SLOW * marshAt(sim, (nextCol + 0.5) * cellSize, (nextRow + 0.5) * cellSize)) * (water && water[neighbor] === 1 ? C.STREAM_SLOW : 1);
        const newCost = soFar + stepLength / pace;
        if (newCost < cost[neighbor]) { cost[neighbor] = newCost; prev[neighbor] = square; push([newCost, neighbor]); }
      }
    }
    if (prev[goal] < 0 && ((water && anyBlocked(sim)) || roadBound)) {
      // No way over (every bridge on that river is down): go as near as the river lets us.
      let nearest = -1, nearestDist = Infinity;
      for (let square = 0; square < cellCount; square++) if (cost[square] < Infinity) { const d = Math.hypot((square % cols + 0.5) * cellSize - x1, (((square / cols) | 0) + 0.5) * cellSize - y1); if (d < nearestDist) { nearestDist = d; nearest = square; } }
      if (nearest < 0 || nearest === start) return [{ x: x0, y: y0 }];
      goal = nearest; x1 = (goal % cols + 0.5) * cellSize; y1 = (((goal / cols) | 0) + 0.5) * cellSize;
    }
    if (prev[goal] < 0) return [{ x: x1, y: y1 }];
    const cells = []; for (let square = goal; square >= 0; square = prev[square]) cells.push(square); cells.reverse();
    // Squares on a road become points exactly on it, so the column really marches along the road.
    const onDeck = square => {
      // A square on a bridge: the point is on the deck, so the column really crosses on the bridge.
      const bridge = water && sim.nav.bridgeOf[square] ? bridgeById(sim, sim.nav.bridgeOf[square]) : null; if (!bridge) return null;
      const centerX = (square % cols + 0.5) * cellSize, centerY = (((square / cols) | 0) + 0.5) * cellSize, [from, to] = bridge.ends, dx = to.x - from.x, dy = to.y - from.y;
      const t = clamp(((centerX - from.x) * dx + (centerY - from.y) * dy) / (dx * dx + dy * dy), 0, 1);
      return { x: from.x + dx * t, y: from.y + dy * t, c: cost[square], road: true, bridge };
    };
    const squarePoints = cells.map(square => { const deck = onDeck(square); if (deck) return deck; const i = square % cols, j = (square / cols) | 0; return { x: roadYs[square] >= 0 && sim.nav.roadX ? sim.nav.roadX[square] : (i + 0.5) * cellSize, y: roadYs[square] >= 0 ? roadYs[square] : (j + 0.5) * cellSize, c: cost[square], road: roadYs[square] >= 0 }; });
    squarePoints[0] = { x: x0, y: y0, c: 0, road: false }; squarePoints[squarePoints.length - 1] = { x: x1, y: y1, c: cost[goal], road: false };
    // (12-20) A route square counts as bridged if any of it is under the deck, so stepping from the square before
    // straight to the point on the deck can cut across open water beside the bridge (a column stood at the bank for
    // good, seed 2's Mardeville bridge 2). Go on and off a bridge by its ends instead: they are on dry ground.
    const points = [];
    squarePoints.forEach((point, k) => {
      const before = squarePoints[k - 1], after = squarePoints[k + 1], bridge = point.bridge;
      // The end on this bank: one that can be walked to without wading (the other end may be nearer, on a skew bridge).
      const endNearest = other => bridge.ends.slice().sort((first, second) => (water && waterBetween(sim, other.x, other.y, first.x, first.y)) - (water && waterBetween(sim, other.x, other.y, second.x, second.y)) || dist(first.x, first.y, other.x, other.y) - dist(second.x, second.y, other.x, other.y))[0];
      if (bridge && before && before.bridge !== bridge) { const end = endNearest(before); points.push({ x: end.x, y: end.y, c: point.c, road: true }); }
      points.push(point);
      if (bridge && after && after.bridge !== bridge) { const end = endNearest(after); points.push({ x: end.x, y: end.y, c: point.c, road: true }); }
    });
    // Straighten: skip ahead to the furthest point that can be reached directly at no real loss of time.
    const paceGrid = (x, y, ux, uy) => {
      const square = cell(x, y);
      if (roadYs[square] >= 0 && onRoad(sim, x, y)) return C.ROAD_PLAN;
      return trackPace(sim, x, y) / (1 + Math.max(0, (heights[cell(x + ux * cellSize, y + uy * cellSize)] - heights[square]) / cellSize) * C.UPHILL) / (1 + C.FOREST_SLOW * forestAt(sim, x, y)) / (1 + C.MARSH_SLOW * marshAt(sim, x, y)) * (inStream(sim, x, y) ? C.STREAM_SLOW : 1);
    };
    const direct = (from, to) => {
      const span = dist(from.x, from.y, to.x, to.y), ux = (to.x - from.x) / span, uy = (to.y - from.y) / span; let time = 0;
      if (water && waterBetween(sim, from.x, from.y, to.x, to.y)) return Infinity;
      for (let along = 0; along < span; along += 30) { if (roadBound && !gunGround(sim, from.x + ux * along, from.y + uy * along)) return Infinity; time += Math.min(30, span - along) / paceGrid(from.x + ux * along, from.y + uy * along, ux, uy); }
      return time;
    };
    const path = []; let i = 0;
    while (i < points.length - 1) {
      let j = i + 1;
      for (const hop of [64, 32, 16, 8, 4, 2]) { const ahead = Math.min(points.length - 1, i + hop); if (ahead > j && direct(points[i], points[ahead]) <= (points[ahead].c - points[i].c) * 1.03 + 2) { j = ahead; break; } }
      path.push({ x: points[j].x, y: points[j].y }); i = j;
    }
    // (12-20) The first step is taken whatever lies between; from a spot tucked in by the bank it can cut a corner of
    // the river, and the column would stand there for good. Then go by the middle of a route square nearby that is
    // dry both ways.
    if (water && path.length && waterBetween(sim, x0, y0, path[0].x, path[0].y)) {
      const startCol = start % cols, startRow = (start / cols) | 0; let via = null, shortest = Infinity;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const x = (startCol + di + 0.5) * cellSize, y = (startRow + dj + 0.5) * cellSize;
        if (waterBlocked(sim, x, y) || waterBetween(sim, x0, y0, x, y) || waterBetween(sim, x, y, path[0].x, path[0].y)) continue;
        const length = dist(x0, y0, x, y) + dist(x, y, path[0].x, path[0].y); if (length < shortest) { shortest = length; via = { x, y }; }
      }
      if (via) path.unshift(via);
    }
    return path;
  }

