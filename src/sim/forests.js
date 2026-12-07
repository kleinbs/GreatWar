  // FILE sim/forests.js : forests: where the woods are, the cover they give, and shellfire stripping them.
  /* ---------- forests ---------- */

  // The forest is a grid of squares, each with a thickness from 0 (open or shot to stumps) to 1.
  // f.d0 is how thick it grew, f.d how thick it is now; shellfire only ever takes thickness away.
  function makeForests(sim) {
    const st = C.FOREST_ST, nx = Math.ceil(C.W / st), ny = Math.ceil(C.H / st);
    const d = new Float32Array(nx * ny), blobs = [];
    for (let i = 0; i < C.FORESTS; i++) {
      // A few overlapping round clumps make one ragged wood.
      const cx = 380 + sim.rand() * 1100, cy = 160 + sim.rand() * (C.H - 320), n = 3 + Math.floor(sim.rand() * 4), size = 0.7 + sim.rand() * 0.7;
      for (let k = 0; k < n; k++) {
        const b = { x: cx + (sim.rand() - 0.5) * 380 * size, y: cy + (sim.rand() - 0.5) * 260 * size, r: (100 + sim.rand() * 80) * size };
        blobs.push(b, { x: C.W - b.x, y: C.H - b.y, r: b.r });
      }
    }
    const clear = (x, y) => {
      for (const r of sim.roads) if (Math.abs(y - roadY(r, x)) < C.FOREST_CLEAR) return true;
      if (sim.rail && Math.abs(x - railX(sim, y)) < C.FOREST_CLEAR) return true;
      for (const t of sim.towns || []) if (dist(x, y, t.x, t.y) < C.FOREST_CLEAR + 130) return true;
      for (const t of sim.depots || []) if (dist(x, y, t.x, t.y) < C.FOREST_CLEAR + 40) return true;
      return false;
    };
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const x = (i + 0.5) * st, y = (j + 0.5) * st;
      let v = 0;
      for (const b of blobs) { const q = dist(x, y, b.x, b.y) / b.r; if (q < 1.25) v = Math.max(v, 1.25 - q); }
      if (v <= 0 || clear(x, y)) continue;
      // Ragged edges: a little noise, then the thick of the wood.
      v = clamp(v * 2.2 + (Math.sin(x * 0.031 + y * 0.017) * Math.sin(y * 0.027 - x * 0.011)) * 0.35 - 0.15, 0, 1);
      if (v > 0.12) d[j * nx + i] = v;
    }
    sim.forest = { st, nx, ny, d, d0: Float32Array.from(d), ver: 0 };
  }
  // How thick the forest is at (x, y), 0 to 1.
  function forestAt(sim, x, y) {
    const f = sim.forest; if (!f) return 0;
    const i = Math.floor(x / f.st), j = Math.floor(y / f.st);
    return i >= 0 && j >= 0 && i < f.nx && j < f.ny ? f.d[j * f.nx + i] : 0;
  }
  // How deep in the woods an army stands: the average thickness along its line.
  function armyWood(sim, a) {
    if (!a.body.length || !sim.forest) return 0;
    let v = 0; for (const p of a.body) v += forestAt(sim, p.x, p.y);
    return v / a.body.length;
  }
  // Losses an army takes from rifle fire are multiplied by this: trees shelter it, much more when dug in.
  function forestCover(sim, e) {
    const w = e.wood || 0; if (!w) return 1;
    if (e.mode === 'column') return 1 - C.FOREST_COLUMN * w;
    return 1 - (e.entrenched ? C.FOREST_DUG : e.digging && !e.digAt ? C.FOREST_COVER + (C.FOREST_DUG - C.FOREST_COVER) * e.dig * 0.5 : C.FOREST_COVER) * w;
  }
  // A shell burst splinters the trees round it.
  function shellForest(sim, x, y, r) {
    const f = sim.forest; if (!f) return;
    const i0 = Math.max(0, Math.floor((x - r) / f.st)), i1 = Math.min(f.nx - 1, Math.floor((x + r) / f.st));
    const j0 = Math.max(0, Math.floor((y - r) / f.st)), j1 = Math.min(f.ny - 1, Math.floor((y + r) / f.st));
    let hit = false;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = j * f.nx + i; if (f.d[k] <= 0) continue;
      const q = dist(x, y, (i + 0.5) * f.st, (j + 0.5) * f.st) / r; if (q >= 1) continue;
      f.d[k] = Math.max(0, f.d[k] - C.FOREST_SHELL * (1 - 0.6 * q)); hit = true;
    }
    if (hit) f.ver++;
  }

