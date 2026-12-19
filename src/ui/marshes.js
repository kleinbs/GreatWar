  // FILE ui/marshes.js : drawing the marshes (Eastern Front): wet ground, standing pools and reeds, drawn once a battle.
  /* ---------- marshes: their own sheet, made once (the marsh never changes) ---------- */
  const MARSH_SCALE = 0.5;                                     // pixels per world unit on the marsh sheet
  let marshSheet = null;
  function drawMarsh() {
    const marsh = sim.marsh; if (!marsh) return;
    if (!marshSheet || marshSheet.marsh !== marsh) marshSheet = { marsh, cv: paintMarsh(marsh) };
    ctx.drawImage(marshSheet.cv, 0, 0, C.W, C.H);
  }
  function paintMarsh(marsh) {
    const sheetCanvas = document.createElement('canvas'); sheetCanvas.width = Math.round(C.W * MARSH_SCALE); sheetCanvas.height = Math.round(C.H * MARSH_SCALE);
    const sheet = sheetCanvas.getContext('2d'), cellSize = marsh.st;
    sheet.setTransform(MARSH_SCALE, 0, 0, MARSH_SCALE, 0, 0);
    const hash = (i, j, salt) => { let bits = Math.imul(i * 374761393 + j * 668265263 + salt * 2246822519, 1274126177); bits ^= bits >>> 13; bits = Math.imul(bits, 1103515245); return ((bits >>> 8) & 65535) / 65535; };
    // Wet ground: a grey-green wash, deeper where it is wetter.
    for (let j = 0; j < marsh.ny; j++) for (let i = 0; i < marsh.nx; i++) {
      const wet = marsh.d[j * marsh.nx + i]; if (!wet) continue;
      sheet.fillStyle = 'rgba(70,108,104,' + (0.62 * wet).toFixed(3) + ')'; sheet.fillRect(i * cellSize, j * cellSize, cellSize + 0.5, cellSize + 0.5);
    }
    // Standing water in the wettest parts.
    sheet.fillStyle = 'rgba(96,136,156,0.78)';
    sheet.beginPath();
    for (let j = 0; j < marsh.ny; j++) for (let i = 0; i < marsh.nx; i++) {
      const wet = marsh.d[j * marsh.nx + i]; if (wet < 0.45 || hash(i, j, 1) > 0.42) continue;
      const x = (i + hash(i, j, 2)) * cellSize, y = (j + hash(i, j, 3)) * cellSize, rx = 7 + hash(i, j, 4) * 10 * wet, ry = rx * (0.45 + hash(i, j, 5) * 0.3);
      sheet.moveTo(x + rx, y); sheet.ellipse(x, y, rx, ry, 0, 0, 6.2832);
    }
    sheet.fill();
    // Reeds: little tufts of three strokes, the marsh sign of a staff map.
    sheet.strokeStyle = 'rgba(42,70,46,0.8)'; sheet.lineWidth = 1.6; sheet.lineCap = 'round';
    sheet.beginPath();
    for (let j = 0; j < marsh.ny; j++) for (let i = 0; i < marsh.nx; i++) {
      const wet = marsh.d[j * marsh.nx + i]; if (!wet || hash(i, j, 6) > 0.22 + 0.25 * wet) continue;
      const x = (i + hash(i, j, 7)) * cellSize, y = (j + hash(i, j, 8)) * cellSize;
      sheet.moveTo(x - 5, y); sheet.lineTo(x + 5, y);
      sheet.moveTo(x, y); sheet.lineTo(x, y - 7);
      sheet.moveTo(x - 2.5, y); sheet.lineTo(x - 4.5, y - 5);
      sheet.moveTo(x + 2.5, y); sheet.lineTo(x + 4.5, y - 5);
    }
    sheet.stroke();
    return sheetCanvas;
  }
