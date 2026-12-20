  // FILE ui/forests.js : drawing the trees, redrawn as shellfire strips them.
  /* ---------- forests: trees on their own sheet, redrawn as shellfire strips them ---------- */
  const FOREST_SCALE = 0.5;                                    // pixels per world unit on the forest sheet
  let forestSheet = null;
  function drawForest() {
    const forest = sim.forest; if (!forest) return;
    const now = performance.now();
    if (!forestSheet || forestSheet.f !== forest) { const sheetCanvas = document.createElement('canvas'); sheetCanvas.width = Math.round(C.W * FOREST_SCALE); sheetCanvas.height = Math.round(C.H * FOREST_SCALE); forestSheet = { f: forest, cv: sheetCanvas, g: sheetCanvas.getContext('2d'), ver: -1, at: 0, seen: Float32Array.from(forest.startDensity), dirty: true }; }
    // (Brian 12-09) You see a wood stripped by shellfire only once you can see it: till then it stands as you last saw it.
    if (now - forestSheet.at > 400 && (forestSheet.ver !== forest.ver || forestSheet.dirty)) {
      const seen = forestSheet.seen, cellSize = forest.st; let changed = forestSheet.dirty;
      for (let j = 0; j < forest.ny; j++) for (let i = 0; i < forest.nx; i++) {
        const index = j * forest.nx + i;
        if (seen[index] !== forest.d[index] && canSee((i + 0.5) * cellSize, (j + 0.5) * cellSize)) { seen[index] = forest.d[index]; changed = true; }
      }
      if (changed) paintForest();
      // Some damage still unseen: look again next time, even if no new shell lands.
      forestSheet.dirty = false; forestSheet.ver = forest.ver; forestSheet.at = now;
      for (let index = 0; index < seen.length; index++) if (seen[index] !== forest.d[index]) { forestSheet.ver = -1; break; }
    }
    ctx.drawImage(forestSheet.cv, 0, 0, C.W, C.H);
  }
  function paintForest() {
    const forest = sim.forest, sheet = forestSheet.g, scale = FOREST_SCALE, cellSize = forest.st;
    sheet.setTransform(1, 0, 0, 1, 0, 0); sheet.clearRect(0, 0, forestSheet.cv.width, forestSheet.cv.height); sheet.setTransform(scale, 0, 0, scale, 0, 0);
    const hash = (i, j, salt) => { let bits = Math.imul(i * 374761393 + j * 668265263 + salt * 2246822519, 1274126177); bits ^= bits >>> 13; bits = Math.imul(bits, 1103515245); return ((bits >>> 8) & 65535) / 65535; };
    // The forest floor: dark green where it stands, churned brown where it has been shot away.
    for (let j = 0; j < forest.ny; j++) for (let i = 0; i < forest.nx; i++) {
      const grownDensity = forest.startDensity[j * forest.nx + i]; if (!grownDensity) continue;
      const density = forestSheet.seen[j * forest.nx + i], gone = grownDensity - density;
      sheet.fillStyle = 'rgba(58,92,42,' + (0.28 * density).toFixed(3) + ')'; sheet.fillRect(i * cellSize, j * cellSize, cellSize + 0.5, cellSize + 0.5);
      if (gone > 0.05) { sheet.fillStyle = 'rgba(104,84,56,' + (0.35 * gone).toFixed(3) + ')'; sheet.fillRect(i * cellSize, j * cellSize, cellSize + 0.5, cellSize + 0.5); }
    }
    // Trees: each square grew a fixed set of them; the thinner it is now, the fewer still stand, the rest are stumps.
    const stumps = [], shade = [], crown = [], light = [];
    for (let j = 0; j < forest.ny; j++) for (let i = 0; i < forest.nx; i++) {
      const grownDensity = forest.startDensity[j * forest.nx + i]; if (!grownDensity) continue;
      const density = forestSheet.seen[j * forest.nx + i], treeCount = Math.max(1, Math.round(grownDensity * 2.2));
      for (let tree = 0; tree < treeCount; tree++) {
        const x = (i + hash(i, j, tree * 3)) * cellSize, y = (j + hash(i, j, tree * 3 + 1)) * cellSize, radius = 6 + hash(i, j, tree * 3 + 2) * 5;
        if (hash(j, i, tree + 7) < density / grownDensity) { shade.push(x + 2, y + 2.5, radius); crown.push(x, y, radius); light.push(x - radius * 0.3, y - radius * 0.3, radius * 0.45); }
        else stumps.push(x, y);
      }
    }
    const disks = (circles, colour) => { sheet.fillStyle = colour; sheet.beginPath(); for (let index = 0; index < circles.length; index += 3) { sheet.moveTo(circles[index] + circles[index + 2], circles[index + 1]); sheet.arc(circles[index], circles[index + 1], circles[index + 2], 0, 6.2832); } sheet.fill(); };
    sheet.fillStyle = 'rgba(70,50,30,0.85)';
    for (let index = 0; index < stumps.length; index += 2) sheet.fillRect(stumps[index] - 1.6, stumps[index + 1] - 1.6, 3.2, 3.2);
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
    drawMarsh();                                                    // marshes (Eastern Front) under the woods
    drawSnow();                                                     // (12-20) winter snow, under the woods so the trees stand out
    drawForest();                                                   // woods too: contours run over the trees, as on a staff map
    drawWater();                                                    // rivers and streams
    ctx.lineCap = 'round';
    terrain.lines.forEach((path, contourNumber) => {
      const heavy = contourNumber % 3 === 2;                                    // every third contour is drawn heavier
      ctx.strokeStyle = heavy ? 'rgba(84,58,26,0.9)' : 'rgba(96,70,36,0.62)';
      ctx.lineWidth = Math.max(heavy ? 2.2 : 1.3, (heavy ? 1.4 : 0.8) / cam.scale);
      ctx.stroke(path);
    });
    if (terrain.cliffs) { ctx.strokeStyle = 'rgba(40,32,26,0.85)'; ctx.lineWidth = Math.max(1.4, 0.9 / cam.scale); ctx.stroke(terrain.cliffs); }   // (12-19) cliff faces in the mountains
    ctx.fillStyle = 'rgba(62,42,18,0.92)'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const textScale = Math.max(1, 1 / cam.scale);
    for (const pass of terrain.passes || []) {
      // A pass: two little arcs facing each other, as a staff map marks a saddle, and its height.
      ctx.strokeStyle = 'rgba(62,42,18,0.92)'; ctx.lineWidth = 2.2 * textScale;
      ctx.beginPath(); ctx.arc(pass.x - 13 * textScale, pass.y, 9 * textScale, -0.9, 0.9); ctx.stroke();
      ctx.beginPath(); ctx.arc(pass.x + 13 * textScale, pass.y, 9 * textScale, Math.PI - 0.9, Math.PI + 0.9); ctx.stroke();
      ctx.font = 'italic ' + (15 * textScale) + 'px Georgia, serif';
      ctx.strokeStyle = 'rgba(214,226,186,0.8)'; ctx.lineWidth = 3.5 * textScale; ctx.lineJoin = 'round';
      ctx.strokeText('Pass, ' + pass.m + ' m', pass.x, pass.y + 22 * textScale); ctx.fillText('Pass, ' + pass.m + ' m', pass.x, pass.y + 22 * textScale);
    }
    ctx.font = 'italic ' + (17 * textScale) + 'px Georgia, serif';
    for (const top of terrain.tops) {
      ctx.beginPath(); ctx.moveTo(top.x, top.y - 7 * textScale); ctx.lineTo(top.x + 6 * textScale, top.y + 4 * textScale); ctx.lineTo(top.x - 6 * textScale, top.y + 4 * textScale); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(214,226,186,0.8)'; ctx.lineWidth = 3.5 * textScale; ctx.lineJoin = 'round';   // pale halo so heights read over craters
      ctx.strokeText(top.m + ' m', top.x, top.y + 18 * textScale);
      ctx.fillText(top.m + ' m', top.x, top.y + 18 * textScale);
    }
    ctx.lineCap = 'butt';
  }

