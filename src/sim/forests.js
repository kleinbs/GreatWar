  // FILE sim/forests.js : forests: where the woods are, the cover they give, and shellfire stripping them.
  /* ---------- forests ---------- */

  // The forest is a grid of squares, each with a thickness from 0 (open or shot to stumps) to 1.
  // f.d0 is how thick it grew, f.d how thick it is now; shellfire only ever takes thickness away.
  function makeForests(sim) {
    const cellSize = C.FOREST_ST, cols = Math.ceil(C.W / cellSize), rows = Math.ceil(C.H / cellSize);
    const thickness = new Float32Array(cols * rows), clumps = [];
    for (let i = 0; i < sim.land.forests; i++) {
      // A few overlapping round clumps make one ragged wood.
      const centerX = 380 + sim.rand() * 1100, centerY = 160 + sim.rand() * (C.H - 320), clumpCount = 3 + Math.floor(sim.rand() * 4), size = (0.7 + sim.rand() * 0.7) * sim.land.forestSize;
      for (let k = 0; k < clumpCount; k++) {
        const clump = { x: centerX + (sim.rand() - 0.5) * 380 * size, y: centerY + (sim.rand() - 0.5) * 260 * size, r: (100 + sim.rand() * 80) * size };
        clumps.push(clump, { x: C.W - clump.x, y: C.H - clump.y, r: clump.r });
      }
    }
    const isCleared = (x, y) => {
      if (waterAt(sim, x, y)) return true;                     // no trees in a river or a stream
      if (marshAt(sim, x, y) > 0.15) return true;              // nor in a marsh
      if (onRock(sim, x, y)) return true;                      // nor on the bare rock of a mountain (sim/mountains.js)
      for (const road of sim.roads) if (Math.abs(y - roadY(road, x)) < C.FOREST_CLEAR) return true;
      for (const lane of sim.lanes || []) for (const point of lane.pts) if (Math.abs(x - point.x) < C.FOREST_CLEAR && Math.abs(y - point.y) < C.FOREST_CLEAR) return true;
      if (hasRail(sim) && Math.abs(x - railX(sim, y)) < C.FOREST_CLEAR) return true;
      for (const place of sim.towns || []) if (dist(x, y, place.x, place.y) < C.FOREST_CLEAR + (place.city ? C.CITY_RADIUS + 40 : 130)) return true;
      for (const place of sim.depots || []) if (dist(x, y, place.x, place.y) < C.FOREST_CLEAR + 40) return true;
      return false;
    };
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const x = (i + 0.5) * cellSize, y = (j + 0.5) * cellSize;
      let value = 0;
      for (const clump of clumps) { const ratio = dist(x, y, clump.x, clump.y) / clump.r; if (ratio < 1.25) value = Math.max(value, 1.25 - ratio); }
      if (value <= 0 || isCleared(x, y)) continue;
      // Ragged edges: a little noise, then the thick of the wood.
      value = clamp(value * 2.2 + (Math.sin(x * 0.031 + y * 0.017) * Math.sin(y * 0.027 - x * 0.011)) * 0.35 - 0.15, 0, 1);
      if (value > 0.12) thickness[j * cols + i] = value;
    }
    sim.forest = { st: cellSize, nx: cols, ny: rows, d: thickness, startDensity: Float32Array.from(thickness), ver: 0 };
  }
  // How thick the forest is at (x, y), 0 to 1.
  function forestAt(sim, x, y) {
    const forest = sim.forest; if (!forest) return 0;
    const i = Math.floor(x / forest.st), j = Math.floor(y / forest.st);
    return i >= 0 && j >= 0 && i < forest.nx && j < forest.ny ? forest.d[j * forest.nx + i] : 0;
  }
  // How deep in the woods an army stands: the average thickness along its line.
  function armyWood(sim, army) {
    if (!army.body.length || !sim.forest) return 0;
    let total = 0; for (const point of army.body) total += forestAt(sim, point.x, point.y);
    return total / army.body.length;
  }
  // Losses an army takes from rifle fire are multiplied by this: trees shelter it, much more when dug in.
  function forestCover(sim, army) {
    const wood = army.wood || 0; if (!wood) return 1;
    if (army.mode === 'column') return 1 - C.FOREST_COLUMN * wood;
    return 1 - (army.entrenched ? C.FOREST_DUG : army.digging && !army.digAt ? C.FOREST_COVER + (C.FOREST_DUG - C.FOREST_COVER) * army.dig * 0.5 : C.FOREST_COVER) * wood;
  }
  // A shell burst splinters the trees round it.
  function shellForest(sim, x, y, radius) {
    const forest = sim.forest; if (!forest) return;
    const i0 = Math.max(0, Math.floor((x - radius) / forest.st)), i1 = Math.min(forest.nx - 1, Math.floor((x + radius) / forest.st));
    const j0 = Math.max(0, Math.floor((y - radius) / forest.st)), j1 = Math.min(forest.ny - 1, Math.floor((y + radius) / forest.st));
    let hit = false;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const cell = j * forest.nx + i; if (forest.d[cell] <= 0) continue;
      const ratio = dist(x, y, (i + 0.5) * forest.st, (j + 0.5) * forest.st) / radius; if (ratio >= 1) continue;
      forest.d[cell] = Math.max(0, forest.d[cell] - C.FOREST_SHELL * (1 - 0.6 * ratio)); hit = true;
    }
    if (hit) forest.ver++;
  }

