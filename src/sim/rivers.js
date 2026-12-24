  // FILE sim/rivers.js : rivers, streams and bridges: laying them out, what they do to marching, trenches and supply, and who holds each bridge.
  /* ---------- rivers, streams and bridges ---------- */
  // (Brian 12-08) Some battles have water. Streams rise on the hillsides and run down to a river (or off the map);
  // rivers wind round the hills and through woods and fields. Men can wade a stream, slowly, but not a river.
  // Every road and the railway crosses a river on a bridge. Engineers can blow a road bridge, repair a blown one
  // (slowly, even under fire) and float a pontoon bridge anywhere along a river. A trench stops at a river bank;
  // one across a stream is weaker there. Supply crosses a river only on a whole bridge.
  //
  // The water is kept as a grid of WATER_CELL squares: 0 dry, 1 stream, 2 river. Bridge decks are marked on the
  // grid too, so a square of river under a whole bridge can be crossed.

  const WATER_DRY = 0, WATER_STREAM = 1, WATER_RIVER = 2, WATER_CLIFF = 3;     // a cliff (sim/mountains.js) blocks like a river with no bridge
  // Is there any ground on this map that men cannot stand on (a river, or a cliff in the mountains)?
  const anyBlocked = sim => !!sim.water && !!(sim.water.rivers || sim.water.cliffs);

  // Lay out the water for a battle. It has its own random numbers, so a battle with no water is laid out
  // exactly as it was before rivers existed.
  function makeWater(sim, seed) {
    const random = seededRandom(((seed || 1) * 2654435761 + 97) >>> 0);
    const cellSize = C.WATER_CELL, cols = Math.ceil(C.W / cellSize), rows = Math.ceil(C.H / cellSize);
    sim.water = { st: cellSize, nx: cols, ny: rows, kind: new Uint8Array(cols * rows), bridge: new Int16Array(cols * rows), rivers: 0, streams: 0 };
    sim.waterways = []; sim.bridges = []; sim.nextBridge = 1;
    // Some maps are dry, some have only streams, some only rivers, some both.
    const roll = random();
    // (12-19) The mountains always have their river down the valley between the ridges: the Isonzo.
    const withRivers = sim.land.mountains || (roll >= C.WATER_DRY_SHARE && roll < 1 - C.WATER_STREAMS_ONLY_SHARE);
    const withStreams = roll >= C.WATER_DRY_SHARE + C.WATER_RIVERS_ONLY_SHARE;
    if (withRivers) layRivers(sim, random);
    for (const waterway of sim.waterways) paintWaterway(sim, waterway);       // rivers first, so streams can find them
    if (withStreams) layStreams(sim, random);
    sim.water.rivers = sim.waterways.filter(waterway => waterway.kind === 'river').length;
    sim.water.streams = sim.waterways.length - sim.water.rivers;
    if (sim.water.rivers) { placeBridges(sim); nameBridges(sim); }
    if (sim.land.mountains) makeCliffs(sim);
    markNavWater(sim);
    if (sim.land.mountains) openCliffPockets(sim);
  }
  const mirrorPoint = point => ({ x: C.W - point.x, y: C.H - point.y });

  // The cheapest way over a coarse grid from a start point to the first square that `isGoal` accepts. A
  // watercourse follows it: the cost of a square makes the water go round hills (and, for streams, downhill).
  // Returns points, smoothed, with gentle bends added so the water meanders.
  function waterCourse(sim, random, startX, startY, isGoal, stepCost, meander) {
    const cellSize = C.WATER_PLAN, cols = Math.ceil(C.W / cellSize) + 2, rows = Math.ceil(C.H / cellSize) + 2;    // one square of margin off the map
    const cellAt = (x, y) => clamp(Math.floor(y / cellSize) + 1, 0, rows - 1) * cols + clamp(Math.floor(x / cellSize) + 1, 0, cols - 1);
    const centre = square => ({ x: (square % cols - 0.5) * cellSize, y: (((square / cols) | 0) - 0.5) * cellSize });
    const cost = new Float64Array(cols * rows).fill(Infinity), prev = new Int32Array(cols * rows).fill(-1), done = new Uint8Array(cols * rows);
    const start = cellAt(startX, startY), heap = [[0, start]]; cost[start] = 0;
    const push = entry => { let i = heap.length; heap.push(entry); while (i > 0) { const parent = (i - 1) >> 1; if (heap[parent][0] <= heap[i][0]) break; [heap[parent], heap[i]] = [heap[i], heap[parent]]; i = parent; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { let smallest = i; const left = 2 * i + 1, right = left + 1; if (left < heap.length && heap[left][0] < heap[smallest][0]) smallest = left; if (right < heap.length && heap[right][0] < heap[smallest][0]) smallest = right; if (smallest === i) break; [heap[smallest], heap[i]] = [heap[i], heap[smallest]]; i = smallest; } } return top; };
    let end = -1;
    while (heap.length) {
      const [soFar, square] = pop();
      if (done[square]) continue; done[square] = 1;
      const here = centre(square);
      if (square !== start && isGoal(here.x, here.y)) { end = square; break; }
      const col = square % cols, row = (square / cols) | 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const nextCol = col + di, nextRow = row + dj; if (nextCol < 0 || nextRow < 0 || nextCol >= cols || nextRow >= rows) continue;
        const next = nextRow * cols + nextCol; if (done[next]) continue;
        const there = centre(next), newCost = soFar + (di && dj ? 1.414 : 1) * stepCost(here, there);
        if (newCost < cost[next]) { cost[next] = newCost; prev[next] = square; push([newCost, next]); }
      }
    }
    if (end < 0) return null;
    const cells = []; for (let square = end; square >= 0; square = prev[square]) cells.push(square);
    let points = cells.reverse().map(centre); points[0] = { x: startX, y: startY };
    points = smoothLine(points, 3);
    if (meander) {
      // Bends: push each point sideways along a slow wave.
      const phase = random() * 6.28, rate = meander.rate * (0.75 + random() * 0.5); let travelled = 0, total = 0;
      for (let i = 1; i < points.length; i++) total += dist(points[i].x, points[i].y, points[i - 1].x, points[i - 1].y);
      points = points.map((point, i) => {
        if (i === 0 || i === points.length - 1) return point;
        const before = points[i - 1], after = points[i + 1], dx = after.x - before.x, dy = after.y - before.y, length = Math.hypot(dx, dy) || 1;
        travelled += dist(point.x, point.y, before.x, before.y);
        let push = Math.sin(phase + travelled * rate) * meander.size * Math.min(1, travelled / 200, (total - travelled) / 200);   // straight at both ends, so mouths meet cleanly
        // (12-19) A bend never carries the water up a hillside: where the push would climb, it bends less.
        const ground = heightAt(sim, point.x, point.y);
        for (let tries = 0; tries < 3 && heightAt(sim, point.x - dy / length * push, point.y + dx / length * push) > ground + 0.04; tries++) push *= 0.4;
        return { x: point.x - dy / length * push, y: point.y + dx / length * push };
      });
      points = smoothLine(points, 1);
    }
    return points;
  }
  function smoothLine(points, passes) {
    let line = points;
    for (let pass = 0; pass < passes; pass++) {
      const next = [line[0]];
      for (let i = 0; i + 1 < line.length; i++) {
        const from = line[i], to = line[i + 1];
        next.push({ x: from.x * 0.75 + to.x * 0.25, y: from.y * 0.75 + to.y * 0.25 }, { x: from.x * 0.25 + to.x * 0.75, y: from.y * 0.25 + to.y * 0.75 });
      }
      next.push(line[line.length - 1]); line = next;
    }
    return line;
  }
  // A smooth random field, so a river's way across the plain is not a straight line.
  function wanderField(random) {
    const waves = []; for (let k = 0; k < 4; k++) waves.push({ fx: (random() - 0.5) * 0.012, fy: (random() - 0.5) * 0.012, phase: random() * 6.28 });
    return (x, y) => waves.reduce((total, wave) => total + Math.sin(x * wave.fx + y * wave.fy + wave.phase), 0) / 4;
  }
  // What a square costs a river: hills are dear, so are rail depots, the railway (crossed, not followed)
  // and the ground each side's armies start on.
  function riverCost(sim, random) {
    const wander = wanderField(random);
    return (from, to) => {
      const height = heightAt(sim, to.x, to.y);
      // (Brian 12-19: "rivers can't cross mountains") Above the foot of a hill the ground is all but closed to a river.
      let cost = 1 + 14 * height + C.RIVER_HILL_COST * Math.max(0, height - C.RIVER_HILL_FOOT) + 0.6 * (1 + wander(to.x, to.y));
      for (const depot of sim.depots || []) { const d = dist(to.x, to.y, depot.x, depot.y); if (d < 150) cost += (150 - d) / 15; }
      if (to.x < C.RIVER_KEEP_OFF || to.x > C.W - C.RIVER_KEEP_OFF) cost += 6;
      // A river crosses a road; it does not run along beside it.
      // (12-19) Dearer now that hills squeeze rivers and roads into the same valleys: a river crossing costs a few squares, running along one costs far more.
      for (const point of [to, mirrorPoint(to)]) for (const road of sim.roads) { const gap = Math.abs(point.y - roadY(road, point.x)); if (gap < 90) cost += (90 - gap) * C.RIVER_ROAD_COST; }
      // (the river's other half is this one turned round, so keep that half off the railway too)
      if (hasRail(sim)) for (const point of [to, mirrorPoint(to)]) { const d = Math.abs(point.x - railX(sim, point.y)); if (d < 160) cost += (160 - d) / 25; }
      for (const depot of sim.depots || []) { const mirrored = mirrorPoint(to), d = dist(mirrored.x, mirrored.y, depot.x, depot.y); if (d < 150) cost += (150 - d) / 15; }
      return cost;
    };
  }
  // Either one river winding from the north edge through the middle of the map to the south edge (both
  // sides meet it), or a river in each side's half, in front of its starting ground. Either way the map
  // stays fair: the second half is the first turned round.
  function layRivers(sim, random) {
    const meander = { size: 38, rate: 0.01 };
    // A river down the middle must pass through the very middle of the map (its two halves meet there); where a
    // hill stands on it, the river runs in each side's half instead.
    if (sim.land.mountains || (random() < C.RIVER_MIDDLE_SHARE && heightAt(sim, C.W / 2, C.H / 2) < C.RIVER_HILL_FOOT)) {
      const startX = C.W * (0.39 + random() * 0.06), middle = { x: C.W / 2, y: C.H / 2 };
      const half = waterCourse(sim, random, startX, -40, (x, y) => dist(x, y, middle.x, middle.y) < C.WATER_PLAN, riverCost(sim, random), meander);
      if (!half) return;
      half[half.length - 1] = middle;
      const rest = half.slice(0, -1).reverse().map(mirrorPoint);
      sim.waterways.push({ kind: 'river', width: C.RIVER_WIDTH, pts: half.concat(rest), middle: true });
    } else {
      const startX = C.W * (0.28 + random() * 0.06), cost = riverCost(sim, random);
      const line = waterCourse(sim, random, startX, -40, (x, y) => y > C.H + 10, (from, to) => cost(from, to) + (to.x > C.W * 0.42 ? 8 : 0), meander);
      if (!line) return;
      sim.waterways.push({ kind: 'river', width: C.RIVER_WIDTH, pts: line }, { kind: 'river', width: C.RIVER_WIDTH, pts: line.map(mirrorPoint) });
    }
  }
  // Streams rise on a hillside and run downhill to a river, another stream or the map edge, whichever is nearest.
  // A stream rises off the map at the north or south edge and runs, downhill where it can, until it meets a river
  // (or a stream already running to one, or off the map) or leaves the map again by the far edge. It never starts or stops in the middle of a field.
  function layStreams(sim, random) {
    const count = C.STREAMS_MIN + Math.floor(random() * (C.STREAMS_MAX - C.STREAMS_MIN + 1));
    for (let n = 0, tries = 0; n < count && tries < count * 4; tries++) {
      const fromNorth = random() < 0.5;
      const springX = C.W * (0.08 + random() * 0.34), springY = fromNorth ? -30 : C.H + 30;
      const offMap = (x, y) => x < 0 || y < 0 || x > C.W || y > C.H;
      const ownEdge = (x, y) => fromNorth ? y < 0 : y > C.H;
      // It leaves the map only by the far edge (north to south or south to north), or ends in a river, or joins a stream
      // that already runs to one, well away from its source.
      const wetNear = (x, y) => waterKindRaw(sim, x, y) > 0 || [[30, 0], [-30, 0], [0, 30], [0, -30]].some(([dx, dy]) => waterKindRaw(sim, x + dx, y + dy) > 0);
      const goal = (x, y) => (!offMap(x, y) && dist(x, y, springX, springY) > 450 && wetNear(x, y))
        || (offMap(x, y) && x > 0 && x < C.W / 2 && !ownEdge(x, y));
      const wander = wanderField(random);
      const stepCost = (from, to) => {
        let cost = 1 + 40 * Math.max(0, heightAt(sim, to.x, to.y) - heightAt(sim, from.x, from.y)) + 0.5 * (1 + wander(to.x, to.y));
        if (to.x > C.W / 2 - 120) cost += 30;                                       // keep to its own half (the other half has its mirror)
        if (!goal(to.x, to.y) && wetNear(to.x + 30, to.y + 30) + wetNear(to.x - 30, to.y - 30) + wetNear(to.x + 30, to.y - 30) + wetNear(to.x - 30, to.y + 30)) cost += 10;   // meets water head on, never runs alongside it
        if (offMap(to.x, to.y) && !goal(to.x, to.y)) cost += 40;                   // no running along outside the map
        else if (dist(to.x, to.y, springX, springY) > 120 && (to.y < 80 || to.y > C.H - 80 || to.x < 80)) cost += 12;   // nor hugging its edge
        return cost;
      };
      const line = waterCourse(sim, random, springX, springY, goal, stepCost, { size: 10, rate: 0.03 });
      if (!line || line.length < 6) continue;
      const end = line[line.length - 1];
      if (!offMap(end.x, end.y)) {
        // Run the last stretch on into the water it met, so the mouth joins up.
        const into = [[30, 0], [-30, 0], [0, 30], [0, -30]].map(([dx, dy]) => ({ x: end.x + dx, y: end.y + dy })).find(point => waterKindRaw(sim, point.x, point.y) > 0);
        if (!waterKindRaw(sim, end.x, end.y)) { if (!into) continue; line.push(into); }
      }
      n++;
      const stream = { kind: 'stream', width: C.STREAM_WIDTH, pts: line }, mirror = { kind: 'stream', width: C.STREAM_WIDTH, pts: line.map(mirrorPoint) };
      sim.waterways.push(stream, mirror);
      // Paint it now, so the next stream can join this one.
      paintWaterway(sim, stream); paintWaterway(sim, mirror);
    }
  }
  const waterCellOf = (sim, x, y) => { const water = sim.water; return clamp(Math.floor(y / water.st), 0, water.ny - 1) * water.nx + clamp(Math.floor(x / water.st), 0, water.nx - 1); };
  const waterKindRaw = (sim, x, y) => {
    const water = sim.water; if (!water) return 0;
    const i = Math.floor(x / water.st), j = Math.floor(y / water.st);
    return i >= 0 && j >= 0 && i < water.nx && j < water.ny ? water.kind[j * water.nx + i] : 0;
  };
  // Mark the squares a watercourse covers. A river wins over a stream.
  function paintWaterway(sim, waterway) {
    const water = sim.water, half = waterway.width / 2, value = waterway.kind === 'river' ? WATER_RIVER : WATER_STREAM;
    for (let k = 1; k < waterway.pts.length; k++) {
      const from = waterway.pts[k - 1], to = waterway.pts[k];
      const i0 = Math.floor((Math.min(from.x, to.x) - half) / water.st), i1 = Math.floor((Math.max(from.x, to.x) + half) / water.st);
      const j0 = Math.floor((Math.min(from.y, to.y) - half) / water.st), j1 = Math.floor((Math.max(from.y, to.y) + half) / water.st);
      for (let j = Math.max(0, j0); j <= Math.min(water.ny - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(water.nx - 1, i1); i++) {
        const point = { x: (i + 0.5) * water.st, y: (j + 0.5) * water.st };
        if (pointSegmentDist(point.x, point.y, from, to) <= half && water.kind[j * water.nx + i] < value) water.kind[j * water.nx + i] = value;
      }
    }
  }
  function pointSegmentDist(x, y, from, to) {
    const dx = to.x - from.x, dy = to.y - from.y, lengthSq = dx * dx + dy * dy;
    const t = lengthSq ? clamp(((x - from.x) * dx + (y - from.y) * dy) / lengthSq, 0, 1) : 0;
    return Math.hypot(x - from.x - dx * t, y - from.y - dy * t);
  }

  /* ---------- bridges ---------- */
  // Walk along a line of points; every stretch of it over a river gets a bridge.
  function bridgesAlong(sim, points, kind, ref) {
    let wetFrom = null;
    for (let k = 1; k < points.length; k++) {
      const from = points[k - 1], to = points[k], span = dist(from.x, from.y, to.x, to.y);
      for (let along = 0; along < span; along += 3) {
        const x = from.x + (to.x - from.x) * along / span, y = from.y + (to.y - from.y) * along / span, wet = waterKindRaw(sim, x, y) === WATER_RIVER;
        if (wet && !wetFrom) wetFrom = { x, y };
        else if (!wet && wetFrom) { addBridge(sim, kind, wetFrom, { x, y }, ref); wetFrom = null; }
      }
    }
  }
  // A bridge's deck runs from bank to bank, a little past each.
  function addBridge(sim, kind, bankA, bankB, ref, side) {
    const angle = Math.atan2(bankB.y - bankA.y, bankB.x - bankA.x), overhang = 10;
    const ends = [{ x: bankA.x - Math.cos(angle) * overhang, y: bankA.y - Math.sin(angle) * overhang }, { x: bankB.x + Math.cos(angle) * overhang, y: bankB.y + Math.sin(angle) * overhang }];
    if (sim.bridges.some(other => dist(other.x, other.y, (bankA.x + bankB.x) / 2, (bankA.y + bankB.y) / 2) < 30)) return null;
    const bridge = { id: sim.nextBridge++, kind, x: (bankA.x + bankB.x) / 2, y: (bankA.y + bankB.y) / 2, angle, ends, length: dist(ends[0].x, ends[0].y, ends[1].x, ends[1].y),
      intact: true, owner: -1, ref: ref || null, side: side == null ? -1 : side, known: [true, true], builtAt: sim.time };
    sim.bridges.push(bridge);
    paintBridge(sim, bridge);
    return bridge;
  }
  function paintBridge(sim, bridge) {
    const water = sim.water, half = C.BRIDGE_DECK / 2;
    for (let j = 0; j < water.ny; j++) {
      const y = (j + 0.5) * water.st; if (y < Math.min(bridge.ends[0].y, bridge.ends[1].y) - 30 || y > Math.max(bridge.ends[0].y, bridge.ends[1].y) + 30) continue;
      for (let i = 0; i < water.nx; i++) {
        const x = (i + 0.5) * water.st; if (x < Math.min(bridge.ends[0].x, bridge.ends[1].x) - 30 || x > Math.max(bridge.ends[0].x, bridge.ends[1].x) + 30) continue;
        const cell = j * water.nx + i; if (water.kind[cell] !== WATER_RIVER) continue;
        if (pointSegmentDist(x, y, bridge.ends[0], bridge.ends[1]) <= half + water.st * 0.5) water.bridge[cell] = bridge.id;
      }
    }
  }
  function placeBridges(sim) {
    sim.roads.forEach((road, r) => { const points = []; for (let x = 0; x <= C.W; x += 8) points.push({ x, y: roadY(road, x) }); bridgesAlong(sim, points, 'road', { road: r }); });
    if (hasRail(sim)) { const points = []; for (let y = 0; y <= C.H; y += 8) points.push({ x: railX(sim, y), y }); bridgesAlong(sim, points, 'rail', { rail: true }); }
  }
  // The side roads are laid after the water, so they get their bridges afterwards; then every bridge gets its name.
  function placeLaneBridges(sim) {
    for (const lane of sim.lanes) bridgesAlong(sim, lane.pts, 'road', { lane: lane.id });
    markNavWater(sim);
    nameBridges(sim);
  }
  // (Brian 12-19) "Towns can span rivers, but if they do add at least one walking bridge over the river (separate from
  // the train bridge)." A town with houses on both banks of a river gets a footbridge across it, as near its middle as
  // there is room for one away from the other bridges; a city gets two. A lane runs up to it on each bank and no house
  // stands in its way. It carries men like any bridge (and engineers can blow it), but no road runs over it.
  // Laid once the towns' houses are (sim/buildings.js), since they say which towns stand on both banks.
  function placeFootBridges(sim) {
    for (const town of sim.towns || []) {
      const plan = sim.townPlans[town.id]; if (!plan || !plan.houses.length) continue;
      const reach = Math.max(...plan.houses.map(house => dist(house.x, house.y, town.x, town.y)));
      for (const waterway of sim.waterways) {
        if (waterway.kind !== 'river') continue;
        // Which bank each house is on: the side of the river's nearest stretch.
        const bankOf = (x, y) => {
          let best = Infinity, side = 0;
          for (let k = 1; k < waterway.pts.length; k++) {
            const from = waterway.pts[k - 1], to = waterway.pts[k], d = pointSegmentDist(x, y, from, to);
            if (d < best) { best = d; side = Math.sign((to.x - from.x) * (y - from.y) - (to.y - from.y) * (x - from.x)); }
          }
          return best < reach * 2 ? side : 0;
        };
        const banks = [0, 0]; for (const house of plan.houses) { const side = bankOf(house.x, house.y); if (side) banks[side > 0 ? 1 : 0]++; }
        if (Math.min(banks[0], banks[1]) < C.FOOTBRIDGE_HOUSES) continue;
        // Spots on the river's middle line among the houses, nearest the town's middle first.
        const spots = [];
        for (let k = 1; k + 1 < waterway.pts.length; k++) { const point = waterway.pts[k], d = dist(point.x, point.y, town.x, town.y); if (d < reach + 60) spots.push({ point, before: waterway.pts[k - 1], after: waterway.pts[k + 1], d }); }
        spots.sort((first, second) => first.d - second.d);
        const wanted = town.city ? 2 : 1, placed = [];
        // Well clear of the other bridges if there is room; closer (but still apart) if not. (A spot just past the last
        // house will do: the river may only clip the town's edge.)
        for (const apart of [C.FOOTBRIDGE_APART, C.FOOTBRIDGE_APART / 2]) for (const spot of spots) {
          if (apart === C.FOOTBRIDGE_APART && spot.d > reach) continue;
          if (placed.length >= wanted || (placed.length && apart < C.FOOTBRIDGE_APART)) break;
          if (placed.some(bridge => dist(bridge.x, bridge.y, spot.point.x, spot.point.y) < C.FOOTBRIDGE_APART * 2.5)) continue;
          if (sim.bridges.some(bridge => dist(bridge.x, bridge.y, spot.point.x, spot.point.y) < apart)) continue;
          const bridge = footBridgeAt(sim, spot, town); if (bridge) placed.push(bridge);
        }
      }
    }
    markNavWater(sim);
    sim.netDirty = true;
  }
  // A footbridge straight across the river at this spot (square to the water, out to dry ground on each bank), and its lanes.
  function footBridgeAt(sim, spot, town) {
    const flowX = spot.after.x - spot.before.x, flowY = spot.after.y - spot.before.y, flow = Math.hypot(flowX, flowY) || 1;
    const acrossX = -flowY / flow, acrossY = flowX / flow;
    const bankAt = sign => { for (let out = 0; out < 120; out += 3) { const x = spot.point.x + acrossX * out * sign, y = spot.point.y + acrossY * out * sign; if (waterKindRaw(sim, x, y) !== WATER_RIVER) return { x, y }; } return null; };
    const bankA = bankAt(-1), bankB = bankAt(1);
    if (!bankA || !bankB) return null;
    const bridge = addBridge(sim, 'foot', bankA, bankB, { town: town.id });
    if (!bridge) return null;
    const count = sim.bridges.filter(other => other.kind === 'foot' && other.town === town.id).length + 1;
    bridge.town = town.id; bridge.name = town.name + ' footbridge' + (count > 1 ? ' ' + count : '');
    const plan = sim.townPlans[town.id], dirX = Math.cos(bridge.angle), dirY = Math.sin(bridge.angle);
    for (const [end, sign] of [[bridge.ends[0], -1], [bridge.ends[1], 1]]) {
      let length = 0; while (length < 60 && !waterKindRaw(sim, end.x + dirX * sign * (length + 4), end.y + dirY * sign * (length + 4))) length += 4;
      const from = { x: end.x, y: end.y }, to = { x: end.x + dirX * sign * length, y: end.y + dirY * sign * length };
      if (length > 8) plan.streets.push([from.x, from.y, to.x, to.y]);
      for (let i = plan.houses.length - 1; i >= 0; i--) { const house = plan.houses[i]; if (pointSegmentDist(house.x, house.y, bridge.ends[0], bridge.ends[1]) < 14 || pointSegmentDist(house.x, house.y, from, to) < 12) plan.houses.splice(i, 1); }
    }
    return bridge;
  }
  // "Altmuhl bridge" for the bridge nearest a town on the river; the rest by where they are: "North bridge", "South railway bridge".
  function nameBridges(sim) {
    // Names already given (this runs again once the side roads have their bridges) are not given twice.
    const used = new Set(sim.bridges.filter(bridge => bridge.name).map(bridge => bridge.name));
    // (12-10) Every bridge in a city is named after it: "Mardeville bridge", "Mardeville rail bridge", then numbered.
    const city = (sim.towns || []).find(place => place.city);
    if (city) for (const bridge of sim.bridges.filter(bridge => !bridge.name && dist(city.x, city.y, bridge.x, bridge.y) < C.CITY_RADIUS * 1.1).sort((first, second) => dist(city.x, city.y, first.x, first.y) - dist(city.x, city.y, second.x, second.y))) {
      const base = city.name + (bridge.kind === 'rail' ? ' rail bridge' : ' bridge');
      let name = base, k = 2; while (used.has(name)) name = base + ' ' + k++;
      used.add(name); bridge.name = name;
    }
    const byTown = sim.bridges.filter(bridge => bridge.kind === 'road').map(bridge => {
      const town = (sim.towns || []).map(place => ({ place, d: dist(place.x, place.y, bridge.x, bridge.y) })).filter(entry => entry.d < 300).sort((first, second) => first.d - second.d)[0];
      return { bridge, town: town ? town.place : null, d: town ? town.d : Infinity };
    }).sort((first, second) => first.d - second.d);
    for (const entry of byTown) if (entry.town && !entry.bridge.name && !used.has(entry.town.name + ' bridge')) { used.add(entry.town.name + ' bridge'); entry.bridge.name = entry.town.name + ' bridge'; }
    for (const bridge of sim.bridges) if (!bridge.name) {
      const where = bridge.y < C.H * 0.3 ? 'North' : bridge.y > C.H * 0.7 ? 'South' : bridge.x < C.W * 0.45 ? 'West' : bridge.x > C.W * 0.55 ? 'East' : 'Centre';
      let name = where + (bridge.kind === 'rail' ? ' railway bridge' : ' bridge'), k = 2;
      while (used.has(name)) name = where + (bridge.kind === 'rail' ? ' railway bridge ' : ' bridge ') + k++;
      used.add(name); bridge.name = name;
    }
  }
  const bridgeById = (sim, id) => (sim.bridges || []).find(bridge => bridge.id === id);
  // Any standing bridge carries men; a railway bridge carries trains too (Brian 12-08: troops can cross a railway bridge).
  const bridgeOpen = bridge => bridge && bridge.intact;
  // Is the railway cut by a blown railway bridge anywhere between two points along it (by y)?
  const railCutBetween = (sim, fromY, toY) => (sim.bridges || []).some(bridge => bridge.kind === 'rail' && !bridge.intact && bridge.y > Math.min(fromY, toY) && bridge.y < Math.max(fromY, toY));

  /* ---------- what water does ---------- */
  // 0 dry, 1 stream, 2 river at a point.
  const waterAt = (sim, x, y) => waterKindRaw(sim, x, y);
  // Can men not stand here? True on a river, except on the deck of a whole bridge.
  function waterBlocked(sim, x, y) {
    const water = sim.water; if (!anyBlocked(sim)) return false;
    const i = Math.floor(x / water.st), j = Math.floor(y / water.st);
    if (i < 0 || j < 0 || i >= water.nx || j >= water.ny) return false;
    const cell = j * water.nx + i; if (water.kind[cell] === WATER_CLIFF) return true;
    if (water.kind[cell] !== WATER_RIVER) return false;
    return !(water.bridge[cell] && bridgeOpen(bridgeById(sim, water.bridge[cell])));
  }
  // Does the straight way between two points cross open river?
  function waterBetween(sim, x0, y0, x1, y1) {
    if (!anyBlocked(sim)) return false;
    const span = dist(x0, y0, x1, y1), steps = Math.ceil(span / 8);
    for (let k = 0; k <= steps; k++) { const t = steps ? k / steps : 0; if (waterBlocked(sim, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t)) return true; }
    return false;
  }
  const inStream = (sim, x, y) => waterKindRaw(sim, x, y) === WATER_STREAM;
  // Share of an army's line standing in a stream (a trench across a stream is weaker there).
  function armyStream(sim, army) {
    if (!sim.water || !sim.water.streams || !army.body.length || army.mode !== 'line') return 0;
    let wet = 0; for (const point of army.body) if (inStream(sim, point.x, point.y)) wet++;
    return wet / army.body.length;
  }
  // The route squares: 2 where a river runs through (blocked unless a whole bridge crosses there), 1 for a stream.
  function markNavWater(sim) {
    const nav = sim.nav, water = sim.water; if (!nav || !water) return;
    nav.water = new Uint8Array(nav.nx * nav.ny); nav.bridgeOf = new Int16Array(nav.nx * nav.ny);
    const perSide = Math.round(nav.st / water.st);
    for (let j = 0; j < nav.ny; j++) for (let i = 0; i < nav.nx; i++) {
      let river = 0, stream = 0, bridge = 0, cliff = 0;
      for (let row = 0; row < perSide; row++) for (let col = 0; col < perSide; col++) {
        const waterCol = i * perSide + col, waterRow = j * perSide + row; if (waterCol >= water.nx || waterRow >= water.ny) continue;
        const cell = waterRow * water.nx + waterCol, kind = water.kind[cell];
        if (kind === WATER_RIVER) { river++; if (water.bridge[cell]) bridge = water.bridge[cell]; } else if (kind === WATER_STREAM) stream++; else if (kind === WATER_CLIFF) cliff++;
      }
      // A square at the end of a bridge with a scrap of bank water in it: the bridge serves it too, so the deck can be reached.
      if (river && !bridge) for (const candidate of sim.bridges || []) {
        let all = true;
        for (let row = 0; row < perSide && all; row++) for (let col = 0; col < perSide && all; col++) {
          const waterCol = i * perSide + col, waterRow = j * perSide + row; if (waterCol >= water.nx || waterRow >= water.ny) continue;
          if (water.kind[waterRow * water.nx + waterCol] === WATER_RIVER && pointSegmentDist((waterCol + 0.5) * water.st, (waterRow + 0.5) * water.st, candidate.ends[0], candidate.ends[1]) > C.BRIDGE_DECK + 16) all = false;
        }
        if (all) { bridge = candidate.id; break; }
      }
      const square = j * nav.nx + i;
      nav.water[square] = river ? WATER_RIVER : cliff ? WATER_CLIFF : stream >= 2 ? WATER_STREAM : 0;
      nav.bridgeOf[square] = bridge;
    }
  }
  // Is a route square shut by a river?
  function navBlocked(sim, square) {
    const nav = sim.nav; if (!nav.water) return false;
    if (nav.water[square] === WATER_CLIFF) return true;
    if (nav.water[square] !== WATER_RIVER) return false;
    return !(nav.bridgeOf[square] && bridgeOpen(bridgeById(sim, nav.bridgeOf[square])));
  }
  // Keep a deployed line or a trench out of a river: it stops at the bank (Brian: trenches cannot span rivers).
  // Along the line, find the dry stretches between the river crossings; the line keeps the one round its middle
  // (or, if the middle is wet, the longest), less a margin at each bank.
  // (Brian 12-17) Not while the army is still walking to where it will dig (digAt): the line it walks in is not the trench,
  // and cutting it every tick it brushed the water shrank the trench to a little square that drifted toward the river.
  // The trench was fitted to the banks where it will be dug (entrench), and is fitted again the tick it gets there.
  // anchor (optional): where the army really stands, when the line was laid off-centre from it (entrench) and its middle may be wet.
  function fitToBanks(sim, army, anchor) {
    if (army.mode !== 'line' || army.digAt || !anyBlocked(sim)) return;
    const sideX = -Math.sin(army.facing), sideY = Math.cos(army.facing), frontX = Math.cos(army.facing), frontY = Math.sin(army.facing), half = army.width / 2;
    const pointAt = lateral => { const forward = bendAt(army, lateral); return { x: army.x + sideX * lateral + frontX * forward, y: army.y + sideY * lateral + frontY * forward }; };
    // Wet if the point is in the river, or the line reaches it from the last point over water (a steep bend can jump a river).
    let last = null;
    const wet = lateral => { const point = pointAt(lateral), before = last; last = point; return waterBlocked(sim, point.x, point.y) || (before && dist(before.x, before.y, point.x, point.y) > 12 && waterBetween(sim, before.x, before.y, point.x, point.y)); };
    const runs = []; let runStart = null, anyWet = false;
    const steps = Math.max(2, Math.ceil(army.width / 6));                       // both ends of the line are always tested
    for (let step = 0; step <= steps; step++) {
      const lateral = -half + step / steps * army.width, isWet = wet(lateral);
      if (isWet) { anyWet = true; if (runStart !== null) { runs.push([runStart, lateral - army.width / steps]); runStart = null; } }
      else if (runStart === null) runStart = lateral;
    }
    if (!anyWet) return;
    if (runStart !== null) runs.push([runStart, half]);
    const margin = 22;
    const trimmed = runs.map(([from, to]) => [from > -half + 1 ? from + margin : from, to < half - 1 ? to - margin : to]).filter(([from, to]) => to - from >= 60);
    if (!trimmed.length) {
      // Caught in a bend of the river with no dry stretch long enough.
      // A trench curved out over the water pulls its bends back toward the bank first.
      if (army.bend && army.bend.some(forward => Math.abs(forward) > 4)) { army.bend = army.bend.map(forward => Math.abs(forward) <= 15 ? 0 : forward - Math.sign(forward) * 15); return; }
      // Otherwise the line edges off the water, in whichever direction leaves the fewest of its points wet.
      const wetCount = (x, y) => { let count = 0; for (let step = 0; step <= 8; step++) { const lateral = -half + step / 8 * army.width; const forward = bendAt(army, lateral); if (waterBlocked(sim, x + sideX * lateral + frontX * forward, y + sideY * lateral + frontY * forward)) count++; } return count; };
      let best = null, bestCount = wetCount(army.x, army.y);
      for (let k = 0; k < 8; k++) { const angle = k / 8 * Math.PI * 2, x = army.x + Math.cos(angle) * 8, y = army.y + Math.sin(angle) * 8; if (waterBlocked(sim, x, y)) continue; const count = wetCount(x, y) + (k === 0 ? 0 : 0.1); if (count < bestCount) { bestCount = count; best = { x, y }; } }
      if (best) { army.x = best.x; army.y = best.y; return; }
      const longest = runs.sort((first, second) => (second[1] - second[0]) - (first[1] - first[0]))[0];
      if (longest) cutTrench(army, longest[0], longest[1]);
      return;
    }
    // (Brian 12-17) Never keep a stretch across the water from where the army stands: cutting to it would carry the
    // army over the river. If none is on its own bank, keep the old choice.
    // (Playtest of PR 32) The bank is judged from where the army stands (anchor) when it is given: a trench laid shifted off
    // a map edge can have its middle in the river, and then any stretch looked like the army's own.
    const bankPoint = anchor && !waterBlocked(sim, anchor.x, anchor.y) ? anchor : !waterBlocked(sim, army.x, army.y) ? { x: army.x, y: army.y } : null;
    // Both the stretch's middle and the point the army walks to for it (its middle with the bend left out) must be on that bank.
    const onOwnBank = ([start, end]) => {
      if (!bankPoint) return true;
      const lateral = (start + end) / 2, middle = pointAt(lateral), walkX = army.x + sideX * lateral, walkY = army.y + sideY * lateral;
      return !waterBetween(sim, bankPoint.x, bankPoint.y, middle.x, middle.y) && !waterBetween(sim, bankPoint.x, bankPoint.y, walkX, walkY);
    };
    const ownBank = trimmed.filter(onOwnBank);
    // (Playtest of PR 32) On a narrow strip of dry land between two river channels the stretch the army stands on can be
    // too short to keep once the bank margins are taken off. Then it keeps that stretch anyway, as a short trench with
    // smaller margins, rather than jumping to a stretch across the water it could never walk to.
    if (!ownBank.length && bankPoint) {
      const own = runs.filter(onOwnBank).sort((first, second) => (second[1] - second[0]) - (first[1] - first[0]))[0];
      if (own) {
        const smallMargin = Math.max(0, Math.min(margin, (own[1] - own[0] - C.STRIP_TRENCH) / 2));
        cutTrench(army, own[0] + smallMargin, own[1] - smallMargin);
        return;
      }
    }
    const choices = ownBank.length ? ownBank : trimmed;
    const keep = choices.find(([from, to]) => from <= 0 && to >= 0) || choices.sort((first, second) => (second[1] - second[0]) - (first[1] - first[0]))[0];
    cutTrench(army, keep[0], keep[1]);
  }
  // Undo a move into a river. A marching column looks for another way round.
  function keepOutOfRivers(sim, army, oldX, oldY) {
    if (!anyBlocked(sim)) return;
    if (!waterBlocked(sim, army.x, army.y)) return;
    if (waterBlocked(sim, oldX, oldY)) {
      // Stranded (a bridge went from under it): step to the nearest dry ground.
      const spot = nearestDry(sim, army.x, army.y); if (spot) { army.x = spot.x; army.y = spot.y; }
      return;
    }
    army.x = oldX; army.y = oldY;
    if (army.mode === 'column' && army.order) {
      // (Playtest of the fronts, 12-19) A column that keeps walking into the same water (its way across went, or the
      // route and the bank disagree) gives up after a few seconds rather than stand at the edge for good: it ends its
      // march where it is, and digs in there if it was told to.
      if (!army.bounce || sim.time - army.bounce.last > 1) army.bounce = { since: sim.time, last: sim.time }; else army.bounce.last = sim.time;
      if (sim.time - army.bounce.since > C.RIVER_GIVE_UP) { const dig = army.order.entrench && !army.rout; army.order = null; army.withdraw = false; army.bounce = null; if (dig) entrench(sim, army, true); return; }
      if (sim.time - (army.rerouteAt || -99) > 2) {
        army.rerouteAt = sim.time;
        army.order.path = route(sim, army.x, army.y, army.order.x, army.order.y); marchEnd(army.order);
      }
    }
  }
  function nearestDry(sim, x, y) {
    for (let reach = 10; reach <= 160; reach += 10) for (let k = 0; k < 16; k++) {
      const angle = k / 16 * Math.PI * 2, px = x + Math.cos(angle) * reach, py = y + Math.sin(angle) * reach;
      if (!waterBlocked(sim, px, py) && px > 10 && py > 10 && px < C.W - 10 && py < C.H - 10) return { x: px, y: py };
    }
    return null;
  }

  /* ---------- holding bridges ---------- */
  // A bridge, like a town, belongs to the side with troops at it when the enemy has none there, and stays theirs
  // until it is taken. Each side also only knows whether a bridge still stands from what it has seen of it.
  function updateBridges(sim) {
    if (!sim.bridges || !sim.bridges.length) return;
    if (sim.bridgesAt != null && sim.time - sim.bridgesAt < 0.5) return;
    const quiet = sim.bridgesAt == null;                 // who stands at each bridge when the battle opens is not news
    sim.bridgesAt = sim.time;
    for (const bridge of sim.bridges) {
      for (const side of [0, 1]) if (!sim.sight || !sim.sight[side] || seen(sim.sight[side], bridge.x, bridge.y)) bridge.known[side] = bridge.intact;
      const near = [false, false];
      for (const army of sim.armies) if (army.alive && !army.rout && !army.charge) {
        for (const point of army.body) if (dist(point.x, point.y, bridge.x, bridge.y) < C.BRIDGE_HOLD) { near[army.side] = true; break; }
      }
      const holder = near[0] && !near[1] ? 0 : near[1] && !near[0] ? 1 : bridge.owner;
      if (holder !== bridge.owner && holder >= 0 && !quiet) {
        // The log puts "Your" or "Enemy" in front: "Your side has taken the Altmuhl bridge".
        const name = bridgeName(sim, bridge).replace(/^The /, 'the ');
        sim.events.push({ t: sim.time, side: holder, text: 'side has taken ' + name, x: bridge.x, y: bridge.y, big: true, bridge: bridge.id });
        if (bridge.owner === 1 - holder) sim.events.push({ t: sim.time, side: 1 - holder, text: 'side has lost ' + name + ' to the enemy', x: bridge.x, y: bridge.y, big: true, bridge: bridge.id });
      }
      bridge.owner = holder;
    }
  }
  // "the bridge at Kesselhof" or "the north road bridge".
  function bridgeName(sim, bridge) {
    if (bridge.kind === 'pontoon') return 'The pontoon bridge';
    return 'The ' + (bridge.name || 'bridge');
  }
  // (Playtest 14) A standing bridge that carries a fight from one point to another across the river: its near end on
  // this side of the water, its far end on that side, both close. Returns { bridge, near, far } (the ends in order) or null.
  function bridgeAssault(sim, from, to) {
    if (!sim.water || !sim.water.rivers || !waterBetween(sim, from.x, from.y, to.x, to.y)) return null;
    let best = null, bestLength = Infinity;
    for (const bridge of sim.bridges || []) if (bridge.intact) for (const [near, far] of [[bridge.ends[0], bridge.ends[1]], [bridge.ends[1], bridge.ends[0]]]) {
      // Step a little off each end onto its bank, so the check is about the banks, not the deck.
      const outX = (near.x - far.x) / (bridge.length || 1), outY = (near.y - far.y) / (bridge.length || 1);
      const nearBank = { x: near.x + outX * 20, y: near.y + outY * 20 }, farBank = { x: far.x - outX * 20, y: far.y - outY * 20 };
      const length = dist(from.x, from.y, nearBank.x, nearBank.y) + dist(farBank.x, farBank.y, to.x, to.y);
      if (dist(from.x, from.y, nearBank.x, nearBank.y) > C.BRIDGE_ASSAULT_REACH || dist(farBank.x, farBank.y, to.x, to.y) > C.BRIDGE_ASSAULT_REACH) continue;
      if (waterBetween(sim, from.x, from.y, nearBank.x, nearBank.y) || waterBetween(sim, farBank.x, farBank.y, to.x, to.y)) continue;
      if (length < bestLength) { bestLength = length; best = { bridge, near: nearBank, far: farBank }; }
    }
    return best;
  }
  // Every bridge men can use or fight over: road, railway and pontoon.
  const crossings = sim => sim.bridges || [];
  // The bridge nearest a point, within reach (rail bridges left out unless asked for).
  function bridgeNear(sim, x, y, reach, withRail) {
    let best = null, bestDist = reach;
    for (const bridge of sim.bridges || []) if (withRail || bridge.kind !== 'rail') { const d = pointSegmentDist(x, y, bridge.ends[0], bridge.ends[1]); if (d < bestDist) { bestDist = d; best = bridge; } }
    return best;
  }
  // Where a pontoon bridge would go if floated across the river at (x, y): the shortest way over, bank to bank.
  function pontoonSpan(sim, x, y) {
    if (waterAt(sim, x, y) !== WATER_RIVER) {
      // Clicked on the bank: look for the river right beside it.
      let found = null; for (let reach = 10; reach <= 50 && !found; reach += 10) for (let k = 0; k < 12 && !found; k++) { const angle = k / 12 * Math.PI * 2, px = x + Math.cos(angle) * reach, py = y + Math.sin(angle) * reach; if (waterAt(sim, px, py) === WATER_RIVER) found = { x: px, y: py }; }
      if (!found) return null; x = found.x; y = found.y;
    }
    let best = null;
    for (let k = 0; k < 24; k++) {
      const angle = k / 24 * Math.PI, ux = Math.cos(angle), uy = Math.sin(angle);
      let back = 0, ahead = 0;
      while (back < 200 && waterAt(sim, x - ux * back, y - uy * back) === WATER_RIVER) back += 3;
      while (ahead < 200 && waterAt(sim, x + ux * ahead, y + uy * ahead) === WATER_RIVER) ahead += 3;
      if (back >= 200 || ahead >= 200) continue;
      const span = back + ahead;
      if (!best || span < best.span) best = { span, a: { x: x - ux * (back + 4), y: y - uy * (back + 4) }, b: { x: x + ux * (ahead + 4), y: y + uy * (ahead + 4) } };
    }
    return best;
  }
  // Float a pontoon bridge, with short tracks from each bank to the nearest road there, so supply can use it.
  function buildPontoon(sim, side, span) {
    const bridge = addBridge(sim, 'pontoon', span.a, span.b, null, side);
    if (!bridge) return null;
    markNavWater(sim);
    for (const end of bridge.ends) {
      const road = roadPointNear(sim, end.x, end.y, C.PONTOON_TRACK);
      if (road && dist(road.x, road.y, end.x, end.y) > 30 && !waterBetween(sim, road.x, road.y, end.x, end.y)) addLane(sim, 'engineer', side, layLane(sim, road.x, road.y, end.x, end.y), false);
    }
    addLane(sim, 'engineer', side, [bridge.ends[0], { x: bridge.x, y: bridge.y }, bridge.ends[1]], true);
    sim.netDirty = true;
    return bridge;
  }
  function setBridge(sim, bridge, intact) {
    bridge.intact = intact; sim.netDirty = true;
    for (const side of [0, 1]) if (!sim.sight || !sim.sight[side] || seen(sim.sight[side], bridge.x, bridge.y)) bridge.known[side] = intact;
  }
