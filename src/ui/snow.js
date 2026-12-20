  // FILE ui/snow.js : drawing the snow (late fall to early spring): a white cover, thick on the high ground, with a few
  // drifts, drawn once a battle on its own sheet (the snow never changes during a battle).
  /* ---------- snow ---------- */
  const SNOW_SCALE = 0.5;                                      // pixels per world unit on the snow sheet
  let snowSheet = null;
  function drawSnow() {
    const snow = sim.snow; if (!snow) return;
    if (!snowSheet || snowSheet.snow !== snow) snowSheet = { snow, cv: paintSnow(snow) };
    ctx.drawImage(snowSheet.cv, 0, 0, C.W, C.H);
  }
  function paintSnow(snow) {
    const sheetCanvas = document.createElement('canvas'); sheetCanvas.width = Math.round(C.W * SNOW_SCALE); sheetCanvas.height = Math.round(C.H * SNOW_SCALE);
    const sheet = sheetCanvas.getContext('2d'), cellSize = snow.st;
    sheet.setTransform(SNOW_SCALE, 0, 0, SNOW_SCALE, 0, 0);
    const hash = (i, j, salt) => { let bits = Math.imul(i * 374761393 + j * 668265263 + salt * 2246822519, 1274126177); bits ^= bits >>> 13; bits = Math.imul(bits, 1103515245); return ((bits >>> 8) & 65535) / 65535; };
    // The cover: a cold white wash, whiter where it lies deeper. Painted one pixel a square, then stretched with
    // smoothing, so its edge fades softly instead of showing the squares.
    const small = document.createElement('canvas'); small.width = snow.nx; small.height = snow.ny;
    const smallContext = small.getContext('2d'), pixels = smallContext.createImageData(snow.nx, snow.ny);
    for (let cell = 0; cell < snow.d.length; cell++) {
      const depth = snow.d[cell];
      pixels.data[cell * 4] = 240; pixels.data[cell * 4 + 1] = 244; pixels.data[cell * 4 + 2] = 248;
      pixels.data[cell * 4 + 3] = depth ? Math.round(255 * (0.2 + 0.62 * depth)) : 0;
    }
    smallContext.putImageData(pixels, 0, 0);
    sheet.imageSmoothingEnabled = true; sheet.imageSmoothingQuality = 'high';
    sheet.drawImage(small, 0, 0, snow.nx * cellSize, snow.ny * cellSize);
    // Drifts: soft blue-grey shadows on the leeward side of little humps, where it lies deepest.
    sheet.strokeStyle = 'rgba(150,170,196,0.45)'; sheet.lineWidth = 2; sheet.lineCap = 'round';
    sheet.beginPath();
    for (let j = 0; j < snow.ny; j++) for (let i = 0; i < snow.nx; i++) {
      const depth = snow.d[j * snow.nx + i]; if (depth < 0.55 || hash(i, j, 1) > 0.16) continue;
      const x = (i + hash(i, j, 2)) * cellSize, y = (j + hash(i, j, 3)) * cellSize, length = 8 + hash(i, j, 4) * 12;
      sheet.moveTo(x - length, y); sheet.quadraticCurveTo(x, y + 4, x + length, y - 1);
    }
    sheet.stroke();
    return sheetCanvas;
  }
