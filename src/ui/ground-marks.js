  // FILE ui/ground-marks.js : trench scars and shell craters that stay for the whole battle.
  /* ---------- ground marks: trench scars and shell craters stay for the whole battle ---------- */
  const MARK_SCALE = 0.75;                                   // craters are baked onto a sheet at this many pixels per world unit
  let marks = null;
  function resetMarks() {
    const craterCanvas = document.createElement('canvas'); craterCanvas.width = Math.round(C.W * MARK_SCALE); craterCanvas.height = Math.round(C.H * MARK_SCALE);
    marks = { scars: [], keys: new Set(), last: new Map(), cv: craterCanvas, g: craterCanvas.getContext('2d'), cursor: 0, unseen: [], checkedAt: -1 };
  }
  // Note every trench line as it is dug or reshaped; once noted it stays, even after the army leaves it.
  function noteMarks() {
    if (!marks) return;
    for (const army of sim.armies) {
      if (!army.alive || army.mode !== 'line' || !army.entrenched) continue;
      if (army.side !== mySide && !spottedIds.has(army.id)) continue;         // enemy trenches go on the map only once you have seen them
      const points = trenchPoints(army, 1);
      if (points.length < 2) continue;
      const key = points.filter((_, k) => k % 6 === 0).map(point => Math.round(point.x / 8) + ',' + Math.round(point.y / 8)).join(';');
      if (marks.last.get(army.id) === key) continue;
      marks.last.set(army.id, key);
      if (marks.keys.has(key)) continue;
      marks.keys.add(key);
      const path = new Path2D();
      points.forEach((point, k) => k ? path.lineTo(point.x, point.y) : path.moveTo(point.x, point.y));
      marks.scars.push(path);
    }
    // (Brian 12-09) A crater goes on the map only once you can see where it is, like rubble: a shell that
    // lands in the fog waits until you have eyes on the spot. Your own shells too: you know where you aimed, not what they hit.
    const impacts = sim.impacts || [];
    while (marks.cursor < impacts.length) { const impact = impacts[marks.cursor++]; if (canSee(impact.x, impact.y)) bakeCrater(impact); else marks.unseen.push(impact); }
    if (marks.unseen.length && marks.checkedAt !== visionAt) {
      marks.checkedAt = visionAt;
      marks.unseen = marks.unseen.filter(impact => { if (!canSee(impact.x, impact.y)) return true; bakeCrater(impact); return false; });
    }
  }
  // A shell hole: thrown-up grey spoil, a dark pit, and clods scattered round it.
  function bakeCrater(impact) {
    const sheet = marks.g, scale = MARK_SCALE, radius = Math.max(7, Math.min(60, impact.r || 45) * 0.4) * scale, x = impact.x * scale, y = impact.y * scale;
    let randomState = (Math.abs(impact.x * 73.1 + impact.y * 19.7) | 0) + 1;
    const nextRandom = () => (randomState = (randomState * 16807) % 2147483647) / 2147483647;
    sheet.save(); sheet.translate(x, y); sheet.rotate(nextRandom() * 6.3);
    const blob = (size, jaggedness) => {
      sheet.beginPath();
      for (let i = 0; i <= 14; i++) { const angle = i / 14 * Math.PI * 2, edgeRadius = size * (1 - jaggedness + nextRandom() * jaggedness * 2); i ? sheet.lineTo(Math.cos(angle) * edgeRadius, Math.sin(angle) * edgeRadius) : sheet.moveTo(edgeRadius, 0); }
      sheet.closePath(); sheet.fill();
    };
    // (12-08) Churned mud round every hole: where the shells keep falling the grass goes, and no man's land turns brown.
    if (!impact.crash) { sheet.fillStyle = 'rgba(104,82,52,0.10)'; blob(radius * 2.3, 0.3); sheet.fillStyle = 'rgba(92,72,46,0.08)'; blob(radius * 1.7, 0.25); }
    sheet.fillStyle = 'rgba(136,134,124,0.3)'; blob(radius * 1.25, 0.22);          // spoil ring
    sheet.fillStyle = 'rgba(108,106,100,0.45)'; blob(radius * 0.85, 0.15);
    sheet.fillStyle = 'rgba(64,63,60,0.6)'; blob(radius * 0.48, 0.12);            // the pit
    sheet.fillStyle = 'rgba(96,94,88,0.7)';
    for (let i = 0; i < 9; i++) { const angle = nextRandom() * 6.3, distance = radius * (1.2 + nextRandom() * 0.9), clodSize = 0.8 + nextRandom() * 1.8 * scale; sheet.fillRect(Math.cos(angle) * distance, Math.sin(angle) * distance, clodSize, clodSize); }
    sheet.restore();
  }
  function drawMarks() {
    if (!marks) return;
    if (!marks.scars.length) return;
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(118,86,48,0.5)'; ctx.lineWidth = 11;            // churned earth either side
    for (const scar of marks.scars) ctx.stroke(scar);
    ctx.strokeStyle = 'rgba(78,54,28,0.85)'; ctx.lineWidth = 4;              // the cut itself
    for (const scar of marks.scars) ctx.stroke(scar);
    ctx.lineCap = 'butt';
  }
