  // FILE ui/terrain.js : the topographic map sheet, drawn once per battle.
  /* ---------- terrain: drawn once per battle as a topographic sheet ---------- */
  const LEVELS = [0.25, 0.4, 0.55, 0.7, 0.85, 1.0, 1.15];          // contour heights; roads keep below the lowest
  let terrain = null;
  function buildTerrain() {
    // Height tint: each band a shade warmer, on a small canvas that is stretched over the map.
    const tintWidth = 400, tintHeight = 250, tintCanvas = document.createElement('canvas'); tintCanvas.width = tintWidth; tintCanvas.height = tintHeight;
    const tint = tintCanvas.getContext('2d'), pixels = tint.createImageData(tintWidth, tintHeight);
    const lowColour = [143, 174, 102], highColour = [150, 128, 78];          // meadow green, rising to olive-brown uplands
    for (let j = 0; j < tintHeight; j++) for (let i = 0; i < tintWidth; i++) {
      const h = Sim.heightAt(sim, (i + 0.5) * C.W / tintWidth, (j + 0.5) * C.H / tintHeight);
      let band = 0; for (const level of LEVELS) if (h >= level) band++;
      const t = band / LEVELS.length * 0.9, pixelIndex = (j * tintWidth + i) * 4;
      let noise = Math.imul(i * 374761393 + j * 668265263, 1274126177); noise ^= noise >>> 13; noise = Math.imul(noise, 1103515245); const mottle = ((noise >>> 8) & 255) / 255 * 10 - 5;     // fixed grass mottling
      for (let c = 0; c < 3; c++) pixels.data[pixelIndex + c] = lowColour[c] + (highColour[c] - lowColour[c]) * t + mottle * (c === 1 ? 1 : 0.6);
      pixels.data[pixelIndex + 3] = 255;
    }
    tint.putImageData(pixels, 0, 0);
    // Contour lines by marching squares.
    const cellSize = 16, nx = C.W / cellSize, ny = C.H / cellSize, heights = [];
    for (let j = 0; j <= ny; j++) { const row = new Float32Array(nx + 1); for (let i = 0; i <= nx; i++) row[i] = Sim.heightAt(sim, i * cellSize, j * cellSize); heights.push(row); }
    const lines = LEVELS.map(level => {
      const path = new Path2D();
      const cross = (x0, y0, v0, x1, y1, v1) => { const fraction = (level - v0) / (v1 - v0); return [x0 + (x1 - x0) * fraction, y0 + (y1 - y0) * fraction]; };
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const a = heights[j][i], b = heights[j][i + 1], c = heights[j + 1][i + 1], d = heights[j + 1][i];
        const x0 = i * cellSize, y0 = j * cellSize, x1 = x0 + cellSize, y1 = y0 + cellSize, crossings = [];
        if ((a >= level) !== (b >= level)) crossings.push(cross(x0, y0, a, x1, y0, b));
        if ((b >= level) !== (c >= level)) crossings.push(cross(x1, y0, b, x1, y1, c));
        if ((c >= level) !== (d >= level)) crossings.push(cross(x1, y1, c, x0, y1, d));
        if ((d >= level) !== (a >= level)) crossings.push(cross(x0, y1, d, x0, y0, a));
        for (let k = 0; k + 1 < crossings.length; k += 2) { path.moveTo(crossings[k][0], crossings[k][1]); path.lineTo(crossings[k + 1][0], crossings[k + 1][1]); }
      }
      return path;
    });
    // Spot heights at the summits, in metres, as on a staff map.
    const tops = [];
    for (const h of sim.hills) { const summitHeight = Sim.heightAt(sim, h.x, h.y); if (!tops.some(t => Math.hypot(t.x - h.x, t.y - h.y) < 150)) tops.push({ x: h.x, y: h.y, m: Math.round(summitHeight * 120 / 5) * 5 }); }
    terrain = { cv: tintCanvas, lines, tops };
    resetMarks();
  }

