  // FILE ui/terrain.js : the topographic map sheet, drawn once per battle.
  /* ---------- terrain: drawn once per battle as a topographic sheet ---------- */
  const LEVELS = [0.25, 0.4, 0.55, 0.7, 0.85, 1.0, 1.15];          // contour heights; roads keep below the lowest
  let terrain = null;
  function buildTerrain() {
    // Height tint: each band a shade warmer, on a small canvas that is stretched over the map.
    const tw = 400, th = 250, cv = document.createElement('canvas'); cv.width = tw; cv.height = th;
    const g = cv.getContext('2d'), img = g.createImageData(tw, th);
    const lo = [143, 174, 102], hi = [150, 128, 78];          // meadow green, rising to olive-brown uplands
    for (let j = 0; j < th; j++) for (let i = 0; i < tw; i++) {
      const h = Sim.heightAt(sim, (i + 0.5) * C.W / tw, (j + 0.5) * C.H / th);
      let band = 0; for (const l of LEVELS) if (h >= l) band++;
      const t = band / LEVELS.length * 0.9, o = (j * tw + i) * 4;
      let hh = Math.imul(i * 374761393 + j * 668265263, 1274126177); hh ^= hh >>> 13; hh = Math.imul(hh, 1103515245); const n = ((hh >>> 8) & 255) / 255 * 10 - 5;     // fixed grass mottling
      for (let c = 0; c < 3; c++) img.data[o + c] = lo[c] + (hi[c] - lo[c]) * t + n * (c === 1 ? 1 : 0.6);
      img.data[o + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    // Contour lines by marching squares.
    const st = 16, nx = C.W / st, ny = C.H / st, H = [];
    for (let j = 0; j <= ny; j++) { const row = new Float32Array(nx + 1); for (let i = 0; i <= nx; i++) row[i] = Sim.heightAt(sim, i * st, j * st); H.push(row); }
    const lines = LEVELS.map(l => {
      const path = new Path2D();
      const cross = (x0, y0, v0, x1, y1, v1) => { const t = (l - v0) / (v1 - v0); return [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t]; };
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const a = H[j][i], b = H[j][i + 1], c = H[j + 1][i + 1], d = H[j + 1][i];
        const x0 = i * st, y0 = j * st, x1 = x0 + st, y1 = y0 + st, pts = [];
        if ((a >= l) !== (b >= l)) pts.push(cross(x0, y0, a, x1, y0, b));
        if ((b >= l) !== (c >= l)) pts.push(cross(x1, y0, b, x1, y1, c));
        if ((c >= l) !== (d >= l)) pts.push(cross(x1, y1, c, x0, y1, d));
        if ((d >= l) !== (a >= l)) pts.push(cross(x0, y1, d, x0, y0, a));
        for (let k = 0; k + 1 < pts.length; k += 2) { path.moveTo(pts[k][0], pts[k][1]); path.lineTo(pts[k + 1][0], pts[k + 1][1]); }
      }
      return path;
    });
    // Spot heights at the summits, in metres, as on a staff map.
    const tops = [];
    for (const h of sim.hills) { const v = Sim.heightAt(sim, h.x, h.y); if (!tops.some(t => Math.hypot(t.x - h.x, t.y - h.y) < 150)) tops.push({ x: h.x, y: h.y, m: Math.round(v * 120 / 5) * 5 }); }
    terrain = { cv, lines, tops };
    resetMarks();
  }

