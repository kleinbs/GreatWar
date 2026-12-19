  // FILE ui/terrain.js : the topographic map sheet, drawn once per battle.
  /* ---------- terrain: drawn once per battle as a topographic sheet ---------- */
  const HILL_LEVELS = [0.25, 0.4, 0.55, 0.7, 0.85, 1.0, 1.15];          // contour heights; roads keep below the lowest
  const MOUNTAIN_LEVELS = HILL_LEVELS.concat([1.3, 1.45, 1.6, 1.75]);     // (12-19) the Italian Front's ridges stand higher
  let terrain = null;
  const ROCK_COLOUR = [156, 150, 140], CLIFF_COLOUR = [88, 80, 72];
  // (12-19) Heights on a staff map of the mountains read in hundreds of metres: a valley about 100 m up, a ridge of 1.8 near 1,100 m.
  const metresOf = height => Math.round(((sim.land && sim.land.mountains) ? 100 + height * 550 : height * 120) / 5) * 5;
  function buildTerrain() {
    const mountains = !!(sim.land && sim.land.mountains), LEVELS = mountains ? MOUNTAIN_LEVELS : HILL_LEVELS;
    // Height tint: each band a shade warmer, on a small canvas that is stretched over the map.
    const fine = sim.land && (sim.land.front === 'western' || mountains);   // farm fields need a finer sheet to show their hedges, and cliffs their faces
    const tintWidth = fine ? 1000 : 400, tintHeight = fine ? 625 : 250, tintCanvas = document.createElement('canvas'); tintCanvas.width = tintWidth; tintCanvas.height = tintHeight;
    const tint = tintCanvas.getContext('2d'), pixels = tint.createImageData(tintWidth, tintHeight);
    // (12-19) Each front its own country: the Western Front a patchwork of farm fields, the Eastern Front a paler,
    // drier plain; the standard map plain meadow.
    const front = sim.land && sim.land.front;
    const lowColour = front === 'eastern' ? [158, 172, 108] : [143, 174, 102], highColour = [150, 128, 78];   // meadow green, rising to olive-brown uplands
    const FIELD_TINTS = [[0, 0, 0], [10, 6, -6], [-8, -4, -6], [18, 10, -14], [6, -8, -10], [-4, 6, 2]];       // grass, stubble, dark crop, wheat, ploughland, young crop
    const fieldTint = (x, y) => {
      // Fields on a grid turned a little off true, each square split in two, each half its own crop.
      const along = x * 0.97 + y * 0.24, across = -x * 0.24 + y * 0.97, col = Math.floor(along / 170), row = Math.floor(across / 120);
      const alongShare = along / 170 - col, acrossShare = across / 120 - row, half = alongShare > 0.5 ? 1 : 0;
      // Hedgerows along the field edges: a darker line.
      if (alongShare < 0.035 || acrossShare < 0.05 || Math.abs(alongShare - 0.5) < 0.018) return [-18, -12, -16];
      let bits = Math.imul(col * 73856093 ^ row * 19349663 ^ half * 83492791, 2654435761); bits ^= bits >>> 15;
      return FIELD_TINTS[(bits >>> 0) % FIELD_TINTS.length];
    };
    for (let j = 0; j < tintHeight; j++) for (let i = 0; i < tintWidth; i++) {
      const h = Sim.heightAt(sim, (i + 0.5) * C.W / tintWidth, (j + 0.5) * C.H / tintHeight);
      let band = 0; for (const level of LEVELS) if (h >= level) band++;
      const t = band / LEVELS.length * 0.9, pixelIndex = (j * tintWidth + i) * 4;
      let noise = Math.imul(i * 374761393 + j * 668265263, 1274126177); noise ^= noise >>> 13; noise = Math.imul(noise, 1103515245); const mottle = ((noise >>> 8) & 255) / 255 * 10 - 5;     // fixed grass mottling
      const crop = front === 'western' ? fieldTint((i + 0.5) * C.W / tintWidth, (j + 0.5) * C.H / tintHeight) : null;
      // (12-19) Bare rock above the rock line in the mountains: grey stone, paler the higher it goes; cliffs dark.
      const x = (i + 0.5) * C.W / tintWidth, y = (j + 0.5) * C.H / tintHeight, rock = mountains ? Math.min(1, Math.max(0, (h - C.ROCK_LINE) / 0.25)) * (0.75 + 0.25 * Math.min(1, Math.max(0, (h - C.ROCK_LINE) / 0.8))) : 0;
      const cliff = mountains && Sim.waterAt(sim, x, y) === 3;
      for (let c = 0; c < 3; c++) {
        let value = lowColour[c] + (highColour[c] - lowColour[c]) * t + mottle * (c === 1 ? 1 : 0.6) + (crop ? crop[c] * (1 - t) : 0);
        if (rock) value = value * (1 - rock) + ROCK_COLOUR[c] * rock + mottle * 0.8;
        if (cliff) value = value * 0.45 + CLIFF_COLOUR[c] * 0.55;
        pixels.data[pixelIndex + c] = value;
      }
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
    for (const h of sim.hills) { const summitHeight = Sim.heightAt(sim, h.x, h.y); if (h.x < 0 || h.y < 0 || h.x > C.W || h.y > C.H || (mountains && summitHeight < 0.6)) continue; if (!tops.some(t => Math.hypot(t.x - h.x, t.y - h.y) < (mountains ? 320 : 150))) tops.push({ x: h.x, y: h.y, m: metresOf(summitHeight) }); }
    // (12-19) Cliff faces: short hachures down the slope from each cliff square, as a staff map draws a rock face.
    const cliffs = new Path2D();
    if (mountains && sim.water) {
      const water = sim.water;
      for (let j = 0; j < water.ny; j++) for (let i = 0; i < water.nx; i++) if (water.kind[j * water.nx + i] === 3) {
        const x = (i + 0.5) * water.st, y = (j + 0.5) * water.st, gx = Sim.heightAt(sim, x + 10, y) - Sim.heightAt(sim, x - 10, y), gy = Sim.heightAt(sim, x, y + 10) - Sim.heightAt(sim, x, y - 10), length = Math.hypot(gx, gy) || 1;
        for (const offset of [-5, 5]) { const sx = x - gy / length * offset, sy = y + gx / length * offset; cliffs.moveTo(sx + gx / length * 6, sy + gy / length * 6); cliffs.lineTo(sx - gx / length * 9, sy - gy / length * 9); }
      }
    }
    // (12-19) Passes, named on the map: "Pass, 320 m".
    const passes = mountains ? (sim.passes || []).map(pass => ({ x: pass.x, y: pass.y, m: metresOf(Sim.heightAt(sim, pass.x, pass.y)) })) : [];
    terrain = { cv: tintCanvas, lines, tops, cliffs, passes };
    resetMarks();
  }

