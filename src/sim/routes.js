  // FILE sim/routes.js : march pace by ground (hill, road, dirt track, wood) and the quickest-route search.
  /* ---------- pace and routes ---------- */

  const onRoad = (sim, x, y) => sim.roads.some(r => Math.abs(y - roadY(r, x)) < C.ROAD_WIDTH);
  // How fast the ground lets an army move in direction (ux, uy): quick along a road (columns only),
  // slow up a slope, normal on the flat and downhill.
  function paceAt(sim, x, y, ux, uy, column) {
    if (column && onRoad(sim, x, y)) return C.ROAD_SPEED;
    const tr = trackPace(sim, x, y);
    const rise = (heightAt(sim, x + ux * 24, y + uy * 24) - heightAt(sim, x, y)) / 24;
    return tr / (1 + Math.max(0, rise) * C.UPHILL) / (1 + C.FOREST_SLOW * forestAt(sim, x + ux * 12, y + uy * 12));
  }
  // How much a dirt track worn in by convoys speeds things up here: 1 where there is none.
  function trackWear(sim, x, y) {
    const t = sim.track; if (!t) return 0;
    const i = Math.floor(x / t.st), j = Math.floor(y / t.st);
    return i >= 0 && j >= 0 && i < t.nx && j < t.ny ? t.w[j * t.nx + i] : 0;
  }
  const trackPace = (sim, x, y) => { const w = trackWear(sim, x, y); return w < C.TRACK_WEAR ? 1 : 1 + (C.TRACK_SPEED - 1) * Math.min(1, 0.5 + 0.5 * (w - C.TRACK_WEAR) / (C.TRACK_FULL - C.TRACK_WEAR)); };
  // The map as squares, each with its height and whether a road runs through it.
  function buildNav(sim) {
    const st = C.NAV, nx = Math.ceil(C.W / st), ny = Math.ceil(C.H / st);
    const H = new Float32Array(nx * ny), road = new Float32Array(nx * ny).fill(-1);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) H[j * nx + i] = heightAt(sim, (i + 0.5) * st, (j + 0.5) * st);
    for (const r of sim.roads) for (let i = 0; i < nx; i++) {
      const y = roadY(r, (i + 0.5) * st), j = clamp(Math.floor(y / st), 0, ny - 1);
      road[j * nx + i] = y;                                   // the exact height of the road in this square
    }
    sim.nav = { st, nx, ny, H, road };
  }
  // Quickest way from (x0, y0) to (x1, y1) over that grid, as a short list of points to march through.
  function route(sim, x0, y0, x1, y1) {
    const { st, nx, ny, H, road } = sim.nav, n = nx * ny;
    const cell = (x, y) => clamp(Math.floor(y / st), 0, ny - 1) * nx + clamp(Math.floor(x / st), 0, nx - 1);
    const s = cell(x0, y0), g = cell(x1, y1);
    if (s === g) return [{ x: x1, y: y1 }];
    // Forest thickness of a route square: the mean of the forest squares inside it.
    const f = sim.forest, woodCell = (i, j) => {
      if (!f) return 0;
      const k = st / f.st; let v = 0;
      for (let b = 0; b < k; b++) for (let a = 0; a < k; a++) { const fi = i * k + a, fj = j * k + b; if (fi < f.nx && fj < f.ny) v += f.d[fj * f.nx + fi]; }
      return v / (k * k);
    };
    const cost = new Float64Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1), heap = [[0, s]];
    cost[s] = 0;
    const push = e => { let i = heap.length; heap.push(e); while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { let m = i; const l = 2 * i + 1, r = l + 1; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    while (heap.length) {
      const [c, u] = pop();
      if (u === g) break;
      if (c > cost[u]) continue;
      const ui = u % nx, uj = (u / nx) | 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const vi = ui + di, vj = uj + dj; if (vi < 0 || vj < 0 || vi >= nx || vj >= ny) continue;
        const v = vj * nx + vi, len = st * (di && dj ? 1.414 : 1);
        const pace = road[u] >= 0 && road[v] >= 0 ? C.ROAD_PLAN : trackPace(sim, (vi + 0.5) * st, (vj + 0.5) * st) / (1 + Math.max(0, (H[v] - H[u]) / len) * C.UPHILL) / (1 + C.FOREST_SLOW * woodCell(vi, vj));
        const nc = c + len / pace;
        if (nc < cost[v]) { cost[v] = nc; prev[v] = u; push([nc, v]); }
      }
    }
    if (prev[g] < 0) return [{ x: x1, y: y1 }];
    const cells = []; for (let u = g; u >= 0; u = prev[u]) cells.push(u); cells.reverse();
    // Squares on a road become points exactly on it, so the column really marches along the road.
    const pts = cells.map(u => { const i = u % nx, j = (u / nx) | 0; return { x: (i + 0.5) * st, y: road[u] >= 0 ? road[u] : (j + 0.5) * st, c: cost[u], road: road[u] >= 0 }; });
    pts[0] = { x: x0, y: y0, c: 0, road: false }; pts[pts.length - 1] = { x: x1, y: y1, c: cost[g], road: false };
    // Straighten: skip ahead to the furthest point that can be reached directly at no real loss of time.
    const paceGrid = (x, y, ux, uy) => {
      const u = cell(x, y);
      if (road[u] >= 0 && Math.abs(y - road[u]) < C.ROAD_WIDTH) return C.ROAD_PLAN;
      return trackPace(sim, x, y) / (1 + Math.max(0, (H[cell(x + ux * st, y + uy * st)] - H[u]) / st) * C.UPHILL) / (1 + C.FOREST_SLOW * forestAt(sim, x, y));
    };
    const direct = (p, q) => {
      const L = dist(p.x, p.y, q.x, q.y), ux = (q.x - p.x) / L, uy = (q.y - p.y) / L; let t = 0;
      for (let d = 0; d < L; d += 30) t += Math.min(30, L - d) / paceGrid(p.x + ux * d, p.y + uy * d, ux, uy);
      return t;
    };
    const out = []; let i = 0;
    while (i < pts.length - 1) {
      let j = i + 1;
      for (const hop of [64, 32, 16, 8, 4, 2]) { const k = Math.min(pts.length - 1, i + hop); if (k > j && direct(pts[i], pts[k]) <= (pts[k].c - pts[i].c) * 1.03 + 2) { j = k; break; } }
      out.push({ x: pts[j].x, y: pts[j].y }); i = j;
    }
    return out;
  }

