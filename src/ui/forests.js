  // FILE ui/forests.js : drawing the trees, redrawn as shellfire strips them.
  /* ---------- forests: trees on their own sheet, redrawn as shellfire strips them ---------- */
  const WOOD_RES = 0.5;                                    // pixels per world unit on the forest sheet
  let wood = null;
  function drawForest() {
    const f = sim.forest; if (!f) return;
    const now = performance.now();
    if (!wood || wood.f !== f) { const cv = document.createElement('canvas'); cv.width = Math.round(C.W * WOOD_RES); cv.height = Math.round(C.H * WOOD_RES); wood = { f, cv, g: cv.getContext('2d'), ver: -1, at: 0 }; }
    if (wood.ver !== f.ver && now - wood.at > 400) { paintForest(); wood.ver = f.ver; wood.at = now; }
    ctx.drawImage(wood.cv, 0, 0, C.W, C.H);
  }
  function paintForest() {
    const f = sim.forest, g = wood.g, k = WOOD_RES, st = f.st;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, wood.cv.width, wood.cv.height); g.setTransform(k, 0, 0, k, 0, 0);
    const hash = (i, j, s) => { let h = Math.imul(i * 374761393 + j * 668265263 + s * 2246822519, 1274126177); h ^= h >>> 13; h = Math.imul(h, 1103515245); return ((h >>> 8) & 65535) / 65535; };
    // The forest floor: dark green where it stands, churned brown where it has been shot away.
    for (let j = 0; j < f.ny; j++) for (let i = 0; i < f.nx; i++) {
      const o = f.d0[j * f.nx + i]; if (!o) continue;
      const d = f.d[j * f.nx + i], gone = o - d;
      g.fillStyle = 'rgba(58,92,42,' + (0.28 * d).toFixed(3) + ')'; g.fillRect(i * st, j * st, st + 0.5, st + 0.5);
      if (gone > 0.05) { g.fillStyle = 'rgba(104,84,56,' + (0.35 * gone).toFixed(3) + ')'; g.fillRect(i * st, j * st, st + 0.5, st + 0.5); }
    }
    // Trees: each square grew a fixed set of them; the thinner it is now, the fewer still stand, the rest are stumps.
    const stumps = [], shade = [], crown = [], light = [];
    for (let j = 0; j < f.ny; j++) for (let i = 0; i < f.nx; i++) {
      const o = f.d0[j * f.nx + i]; if (!o) continue;
      const d = f.d[j * f.nx + i], n = Math.max(1, Math.round(o * 2.2));
      for (let t = 0; t < n; t++) {
        const x = (i + hash(i, j, t * 3)) * st, y = (j + hash(i, j, t * 3 + 1)) * st, r = 6 + hash(i, j, t * 3 + 2) * 5;
        if (hash(j, i, t + 7) < d / o) { shade.push(x + 2, y + 2.5, r); crown.push(x, y, r); light.push(x - r * 0.3, y - r * 0.3, r * 0.45); }
        else stumps.push(x, y);
      }
    }
    const disks = (arr, col) => { g.fillStyle = col; g.beginPath(); for (let q = 0; q < arr.length; q += 3) { g.moveTo(arr[q] + arr[q + 2], arr[q + 1]); g.arc(arr[q], arr[q + 1], arr[q + 2], 0, 6.2832); } g.fill(); };
    g.fillStyle = 'rgba(70,50,30,0.85)';
    for (let q = 0; q < stumps.length; q += 2) g.fillRect(stumps[q] - 1.6, stumps[q + 1] - 1.6, 3.2, 3.2);
    disks(shade, 'rgba(30,48,22,0.35)');
    disks(crown, 'rgba(52,86,40,0.92)');
    disks(light, 'rgba(98,134,70,0.55)');
  }
  function drawTerrain() {
    if (!terrain) return;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(terrain.cv, 0, 0, C.W, C.H);
    noteMarks();
    if (marks) ctx.drawImage(marks.cv, 0, 0, C.W, C.H);               // craters sit under the contours so hill heights stay readable
    drawForest();                                                   // woods too: contours run over the trees, as on a staff map
    ctx.lineCap = 'round';
    terrain.lines.forEach((path, k) => {
      const index = k % 3 === 2;                                    // every third contour is drawn heavier
      ctx.strokeStyle = index ? 'rgba(84,58,26,0.9)' : 'rgba(96,70,36,0.62)';
      ctx.lineWidth = Math.max(index ? 2.2 : 1.3, (index ? 1.4 : 0.8) / cam.scale);
      ctx.stroke(path);
    });
    ctx.fillStyle = 'rgba(62,42,18,0.92)'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const u = Math.max(1, 1 / cam.scale);
    ctx.font = 'italic ' + (17 * u) + 'px Georgia, serif';
    for (const t of terrain.tops) {
      ctx.beginPath(); ctx.moveTo(t.x, t.y - 7 * u); ctx.lineTo(t.x + 6 * u, t.y + 4 * u); ctx.lineTo(t.x - 6 * u, t.y + 4 * u); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(214,226,186,0.8)'; ctx.lineWidth = 3.5 * u; ctx.lineJoin = 'round';   // pale halo so heights read over craters
      ctx.strokeText(t.m + ' m', t.x, t.y + 18 * u);
      ctx.fillText(t.m + ' m', t.x, t.y + 18 * u);
    }
    ctx.lineCap = 'butt';
  }

