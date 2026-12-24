  // FILE sim/mountains.js : the Italian Front's mountains: two ridges with passes, a stored height grid, and cliffs.
  /* ---------- mountains (the Isonzo) ---------- */
  // (Brian 12-19, from the mountain proposal) The Italian Front is a river valley between two north-south ridges, like
  // the Isonzo. Each side has a ridge on its own bank, crossed by one to three passes; its roads come in through them.
  // The eastern ridge is the western one turned through the map centre, as hills are mirrored, so the ground is fair.
  // The steepest faces are cliffs: nothing crosses them (they block like a river with no bridge, see sim/rivers.js).
  //
  // A ridge is a chain of long mounds along a wavy spine. Height is the highest mound at a point (not their sum), so the
  // crest rises and falls from summit to col. A pass is a notch cut down to a saddle. Spurs run off the ridge.
  // Every height is worked out once onto a stored grid (sim.heightGrid), since summing 40 mounds on every lookup is slow.

  function makeRidges(sim, roadCount) {
    const random = sim.rand, mounds = [], passes = [];
    // Passes: at least one for each road, spread down the ridge, kept apart.
    const passCount = Math.max(roadCount, Math.min(C.PASSES_MAX, 1 + Math.floor(random() * C.PASSES_MAX)));
    for (let tries = 0; passes.length < passCount && tries < 400; tries++) {
      const y = 260 + random() * (C.H - 520);
      if (passes.every(pass => Math.abs(pass.y - y) > C.PASS_APART)) passes.push({ y, width: C.PASS_WIDTH * (0.8 + random() * 0.4), height: C.PASS_HEIGHT * (0.85 + random() * 0.3) });
    }
    passes.sort((first, second) => first.y - second.y);
    // The spine: a slow double wave down the map.
    const baseX = C.W * (C.RIDGE_X + random() * C.RIDGE_X_RAND), waveA = 50 + random() * 50, waveB = 20 + random() * 25;
    const rateA = 6.283 / (1500 + random() * 800), rateB = 6.283 / (500 + random() * 300), phaseA = random() * 6.283, phaseB = random() * 6.283;
    const spine = { baseX, waveA, waveB, rateA, rateB, phaseA, phaseB, crest: C.RIDGE_CREST * (0.9 + random() * 0.2) };
    const spineX = y => spineAt(spine, y);
    const spineAngle = y => Math.atan2(20, spineX(y + 10) - spineX(y - 10));      // direction the spine runs at y (about straight down)
    const count = C.RIDGE_MOUNDS_MIN + Math.floor(random() * (C.RIDGE_MOUNDS_MAX - C.RIDGE_MOUNDS_MIN + 1));
    const spacing = (C.H + 300) / (count - 1);
    for (let k = 0; k < count; k++) {
      const y = -150 + k * spacing + (random() - 0.5) * spacing * 0.3, x = spineX(y) + (random() - 0.5) * 60;
      mounds.push({ x, y, rx: spacing * (0.7 + random() * 0.3), ry: C.RIDGE_WIDTH * (0.85 + random() * 0.3), rot: spineAngle(y), h: C.RIDGE_LOW + random() * (C.RIDGE_HIGH - C.RIDGE_LOW), ridge: true });
    }
    // Spurs: shorter, lower arms off the ridge, toward the valley or back toward the side's own edge.
    const spurCount = C.SPURS_MIN + Math.floor(random() * (C.SPURS_MAX - C.SPURS_MIN + 1));
    for (let k = 0; k < spurCount; k++) {
      let y = 200 + random() * (C.H - 400);
      if (passes.some(pass => Math.abs(pass.y - y) < pass.width * 1.6)) continue;      // not across a pass
      const toValley = random() < 0.6 ? 1 : -1, reach = 140 + random() * 120;
      const angle = toValley > 0 ? (random() - 0.5) * 1.1 : Math.PI + (random() - 0.5) * 1.1;
      mounds.push({ x: spineX(y) + Math.cos(angle) * reach, y: y + Math.sin(angle) * reach, rx: 170 + random() * 90, ry: 90 + random() * 40, rot: angle, h: 0.7 + random() * 0.5, ridge: false });
    }
    for (const mound of mounds) { mound.c = Math.cos(mound.rot); mound.s = Math.sin(mound.rot); }
    for (const pass of passes) pass.x = spineX(pass.y);
    // The other side's ridge is this one turned through the centre.
    const turned = item => Object.assign({}, item, { x: C.W - item.x, y: C.H - item.y });
    sim.hills = mounds.concat(mounds.map(turned));
    sim.spine = spine;
    sim.passes = passes.map(pass => Object.assign(pass, { side: 0 })).concat(passes.map(pass => Object.assign(turned(pass), { side: 1 })));
    bakeHeights(sim);
  }
  const spineAt = (spine, y) => spine.baseX + spine.waveA * Math.sin(y * spine.rateA + spine.phaseA) + spine.waveB * Math.sin(y * spine.rateB + spine.phaseB);
  // The raw height of mountain ground at a point: the unbroken crest of the nearer ridge, or the highest mound there if
  // that is higher, notched down at each pass.
  function mountainHeight(sim, x, y) {
    const spine = sim.spine, westAcross = (x - spineAt(spine, y)) / C.RIDGE_WIDTH, eastAcross = (C.W - x - spineAt(spine, C.H - y)) / C.RIDGE_WIDTH;
    let height = spine.crest * Math.max(Math.exp(-westAcross * westAcross), Math.exp(-eastAcross * eastAcross));
    for (const mound of sim.hills) {
      const dx = x - mound.x, dy = y - mound.y, along = (dx * mound.c + dy * mound.s) / mound.rx, across = (-dx * mound.s + dy * mound.c) / mound.ry, distSq = along * along + across * across;
      if (distSq < 9) height = Math.max(height, mound.h * Math.exp(-distSq));
    }
    for (const pass of sim.passes) {
      const dy = (y - pass.y) / pass.width, dx = (x - pass.x) / (C.RIDGE_WIDTH * 2.2);
      const notch = Math.exp(-dy * dy - dx * dx * dx * dx);
      if (height > pass.height) height -= notch * (height - pass.height);
    }
    return height;
  }
  function bakeHeights(sim) {
    const cellSize = C.HEIGHT_CELL, cols = Math.ceil(C.W / cellSize) + 1, rows = Math.ceil(C.H / cellSize) + 1, heights = new Float32Array(cols * rows);
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) heights[j * cols + i] = mountainHeight(sim, i * cellSize, j * cellSize);
    sim.heightGrid = { st: cellSize, nx: cols, ny: rows, h: heights };
  }
  // The stored height at a point, smoothly between the four grid corners round it.
  function gridHeight(grid, x, y) {
    const fx = clamp(x / grid.st, 0, grid.nx - 1.001), fy = clamp(y / grid.st, 0, grid.ny - 1.001), i = Math.floor(fx), j = Math.floor(fy), tx = fx - i, ty = fy - j, row = j * grid.nx + i;
    const top = grid.h[row] + (grid.h[row + 1] - grid.h[row]) * tx, bottom = grid.h[row + grid.nx] + (grid.h[row + grid.nx + 1] - grid.h[row + grid.nx]) * tx;
    return top + (bottom - top) * ty;
  }
  // How steep the ground is at a point (rise per unit of ground).
  function steepness(sim, x, y) {
    const step = C.HEIGHT_CELL;
    return Math.hypot(heightAt(sim, x + step, y) - heightAt(sim, x - step, y), heightAt(sim, x, y + step) - heightAt(sim, x, y - step)) / (2 * step);
  }
  // Is this point rock (above the rock line)?
  const onRock = (sim, x, y) => !!sim.heightGrid && heightAt(sim, x, y) > C.ROCK_LINE;

  // Cliffs: the steepest CLIFF_SHARE of the mountain ground, kept clear of roads, the railway, passes, towns and
  // depots, in bands (lone scraps are dropped). They go on the water grid as WATER_CLIFF, so everything that keeps
  // men out of a river keeps them off a cliff. Then every patch of open ground is checked to be reachable on foot
  // from the roads; a patch that is not gets a way cut through the thinnest cliff in its way (a climbable spur).
  function makeCliffs(sim) {
    const water = sim.water, cellSize = water.st, cols = water.nx, rows = water.ny;
    const candidates = [];
    const clearOf = (x, y) => {
      for (const road of sim.roads) if (Math.abs(y - roadY(road, x)) < C.CLIFF_CLEAR) return false;
      if (hasRail(sim) && Math.abs(x - railX(sim, y)) < C.CLIFF_CLEAR) return false;
      for (const pass of sim.passes) if (Math.abs(y - pass.y) < pass.width * 0.9 && Math.abs(x - pass.x) < C.RIDGE_WIDTH * 2) return false;
      for (const place of (sim.towns || []).concat(sim.depots || [])) if (dist(x, y, place.x, place.y) < (place.city ? C.CITY_RADIUS + 60 : 160)) return false;
      return true;
    };
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const cell = j * cols + i, x = (i + 0.5) * cellSize, y = (j + 0.5) * cellSize;
      if (water.kind[cell] || heightAt(sim, x, y) < C.MOUNTAIN_GROUND) continue;
      candidates.push({ cell, x, y, steep: steepness(sim, x, y) });
    }
    if (!candidates.length) return;
    const sorted = candidates.map(candidate => candidate.steep).sort((first, second) => first - second);
    const threshold = sorted[Math.floor(sorted.length * (1 - C.CLIFF_SHARE))];
    const cliff = new Uint8Array(cols * rows);
    for (const candidate of candidates) if (candidate.steep >= threshold && clearOf(candidate.x, candidate.y)) cliff[candidate.cell] = 1;
    // Drop lone scraps: a cliff is a band, not a speck.
    const seen = new Uint8Array(cols * rows);
    for (let start = 0; start < cliff.length; start++) if (cliff[start] && !seen[start]) {
      const group = [start]; seen[start] = 1;
      for (let k = 0; k < group.length; k++) { const cell = group[k], i = cell % cols, j = (cell / cols) | 0; for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) { const ni = i + di, nj = j + dj, next = nj * cols + ni; if (ni >= 0 && nj >= 0 && ni < cols && nj < rows && cliff[next] && !seen[next]) { seen[next] = 1; group.push(next); } } }
      if (group.length < C.CLIFF_MIN_CELLS) for (const cell of group) cliff[cell] = 0;
    }
    let total = 0;
    for (let cell = 0; cell < cliff.length; cell++) if (cliff[cell]) { water.kind[cell] = WATER_CLIFF; total++; }
    water.cliffs = total;
  }
  // After the route squares know the water (markNavWater): make sure no open ground is walled in by cliffs.
  // Squares are joined only side to side here (a march may not slip diagonally between two blocked squares).
  function openCliffPockets(sim) {
    const nav = sim.nav, water = sim.water; if (!water || !water.cliffs) return;
    const cols = nav.nx, rows = nav.ny, count = cols * rows, perSide = Math.round(nav.st / water.st);
    const cliffSquare = square => nav.water[square] === WATER_CLIFF;
    const open = square => !navBlocked(sim, square);
    const neighbours = square => { const i = square % cols, j = (square / cols) | 0, list = []; if (i > 0) list.push(square - 1); if (i < cols - 1) list.push(square + 1); if (j > 0) list.push(square - cols); if (j < rows - 1) list.push(square + cols); return list; };
    const clearSquare = square => {
      nav.water[square] = 0;
      const i = square % cols, j = (square / cols) | 0;
      for (let row = 0; row < perSide; row++) for (let col = 0; col < perSide; col++) { const waterCol = i * perSide + col, waterRow = j * perSide + row; if (waterCol < water.nx && waterRow < water.ny && water.kind[waterRow * water.nx + waterCol] === WATER_CLIFF) { water.kind[waterRow * water.nx + waterCol] = 0; water.cliffs--; } }
    };
    for (let round = 0; round < 60; round++) {
      // Everything reachable from the roads' heads at both edges.
      const reached = new Uint8Array(count), queue = [];
      for (const road of sim.roads) for (const x of [10, C.W - 10]) { const square = clamp(Math.floor(roadY(road, x) / nav.st), 0, rows - 1) * cols + clamp(Math.floor(x / nav.st), 0, cols - 1); if (!reached[square] && open(square)) { reached[square] = 1; queue.push(square); } }
      for (let k = 0; k < queue.length; k++) for (const next of neighbours(queue[k])) if (!reached[next] && open(next)) { reached[next] = 1; queue.push(next); }
      let pocket = -1; for (let square = 0; square < count && pocket < 0; square++) if (!reached[square] && open(square)) pocket = square;
      if (pocket < 0) return;
      // The pocket's squares.
      const inPocket = new Uint8Array(count), squares = [pocket]; inPocket[pocket] = 1;
      for (let k = 0; k < squares.length; k++) for (const next of neighbours(squares[k])) if (!inPocket[next] && open(next) && !reached[next]) { inPocket[next] = 1; squares.push(next); }
      if (squares.length <= 2) { for (const square of squares) { nav.water[square] = WATER_CLIFF; } continue; }   // a speck of ledge: part of the cliff
      // The shortest way out through cliff squares only, to reached ground.
      const prev = new Int32Array(count).fill(-1), visited = new Uint8Array(count), front = squares.slice(); for (const square of squares) visited[square] = 1;
      let exit = -1;
      for (let k = 0; k < front.length && exit < 0; k++) for (const next of neighbours(front[k])) {
        if (visited[next]) continue;
        if (reached[next]) { prev[next] = front[k]; exit = next; break; }
        if (!cliffSquare(next)) continue;
        visited[next] = 1; prev[next] = front[k]; front.push(next);
      }
      if (exit < 0) return;
      for (let square = prev[exit]; square >= 0 && !inPocket[square]; square = prev[square]) clearSquare(square);
    }
  }

  /* ---------- what mountains do (round one of the proposal) ---------- */
  // Share of an army's line standing on rock: it digs slowly there, its trench shrugs off shells, and out of a trench
  // the splinters make shellfire worse.
  function armyRock(sim, army) {
    if (!army.body.length) return 0;
    let rock = 0; for (const point of army.body) if (heightAt(sim, point.x, point.y) > C.ROCK_LINE) rock++;
    return rock / army.body.length;
  }
  // The valley end of a pass, where an army digs in to hold it: on the road through it if there is one.
  function passMouth(sim, pass) {
    const x = pass.x + (pass.x < C.W / 2 ? 1 : -1) * C.PASS_MOUTH;
    let best = { x, y: pass.y }, bestGap = 160;
    for (const road of sim.roads) { const y = roadY(road, x), gap = Math.abs(y - pass.y); if (gap < bestGap) { bestGap = gap; best = { x, y }; } }
    return best;
  }
  // Can a battery stand here? Anywhere on the valley floor; up the mountain only on a road or a mule track.
  const gunGround = (sim, x, y) => !sim.heightGrid || heightAt(sim, x, y) <= C.MOUNTAIN_GROUND + C.GUN_FOOT || onRoad(sim, x, y);
  // How far from a road an army can still be supplied: as far as anywhere on the valley floor, less up a slope, least on rock.
  const supplyReachAt = (sim, x, y) => { if (!sim.heightGrid) return Infinity; const height = heightAt(sim, x, y); return height > C.ROCK_LINE ? C.SUPPLY_REACH_ROCK : height > C.MOUNTAIN_GROUND ? C.SUPPLY_REACH_SLOPE : Infinity; };
  // Ridges and hills block sight: a unit on the ground sees out to `radius`, but not past a crest that stands higher than
  // both it and the ground beyond (aircraft see over them). The ground never changes, so what can be seen from a spot is worked out
  // once and kept: the spot is taken to the nearest SIGHT_SNAP, rays are cast out from there over coarse squares, and
  // each coarse square is in sight while nothing on the way to it rises above both ends. Returns the sight squares
  // (cellSize, cols, rows) in sight, each as square * 2 + 1 when close enough to see into woods too.
  const viewsheds = new WeakMap();
  // The heights sight is judged on: the mountains' own grid, or (12-22) on other maps the hills baked onto a grid once
  // per battle, kept beside the battle (keyed on its hill list) so the battle itself is unchanged.
  const hillGrids = new WeakMap();
  function sightHeights(sim) {
    if (sim.heightGrid) return sim.heightGrid;
    let grid = hillGrids.get(sim.hills); if (grid) return grid;
    const cellSize = C.HEIGHT_CELL, cols = Math.ceil(C.W / cellSize) + 1, rows = Math.ceil(C.H / cellSize) + 1, heights = new Float32Array(cols * rows);
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) heights[j * cols + i] = heightAt(sim, i * cellSize, j * cellSize);
    grid = { st: cellSize, nx: cols, ny: rows, h: heights };
    hillGrids.set(sim.hills, grid);
    return grid;
  }
  function viewshed(sim, x, y, radius, cellSize, cols, rows) {
    const snap = C.SIGHT_SNAP, sx = Math.round(x / snap) * snap, sy = Math.round(y / snap) * snap, key = sx + ',' + sy + ',' + radius + ',' + cellSize;
    const grid = sightHeights(sim);
    let cache = viewsheds.get(grid); if (!cache) viewsheds.set(grid, cache = new Map());   // kept beside the battle, not in it
    let list = cache.get(key); if (list) return list;
    const coarse = cellSize * 2, coarseCols = Math.ceil(C.W / coarse), coarseRows = Math.ceil(C.H / coarse), open = new Uint8Array(coarseCols * coarseRows);
    const eye = gridHeight(grid, sx, sy) + C.EYE_HEIGHT, rays = Math.ceil(2 * Math.PI * radius / (coarse * 0.7)), step = coarse * 0.6;
    for (let ray = 0; ray < rays; ray++) {
      const angle = ray / rays * 2 * Math.PI, ux = Math.cos(angle), uy = Math.sin(angle);
      let crest = -Infinity;
      for (let along = 0; along <= radius + coarse; along += step) {
        const px = sx + ux * along, py = sy + uy * along; if (px < 0 || py < 0 || px >= C.W || py >= C.H) break;
        const ground = gridHeight(grid, px, py);
        if (!(crest > Math.max(eye, ground) + C.CREST_MARGIN)) open[Math.floor(py / coarse) * coarseCols + Math.floor(px / coarse)] = 1;
        if (along > coarse && ground > crest) crest = ground;
      }
    }
    const found = [], i0 = Math.max(0, Math.floor((sx - radius) / cellSize)), i1 = Math.min(cols - 1, Math.floor((sx + radius) / cellSize));
    const j0 = Math.max(0, Math.floor((sy - radius) / cellSize)), j1 = Math.min(rows - 1, Math.floor((sy + radius) / cellSize));
    for (let j = j0; j <= j1; j++) { const cy = (j + 0.5) * cellSize - sy; for (let i = i0; i <= i1; i++) {
      const cx = (i + 0.5) * cellSize - sx, distSq = cx * cx + cy * cy; if (distSq > radius * radius) continue;
      if (!open[Math.floor((j + 0.5) * cellSize / coarse) * coarseCols + Math.floor((i + 0.5) * cellSize / coarse)]) continue;
      found.push((j * cols + i) * 2 + (distSq <= C.VIS_WOOD_ARMY * C.VIS_WOOD_ARMY ? 1 : 0));
    } }
    list = Int32Array.from(found);
    if (cache.size > C.SIGHT_CACHE) cache.clear();
    cache.set(key, list);
    return list;
  }
