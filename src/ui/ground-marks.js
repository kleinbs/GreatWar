  // FILE ui/ground-marks.js : trench scars and shell craters that stay for the whole battle.
  /* ---------- ground marks: trench scars and shell craters stay for the whole battle ---------- */
  const MARK_RES = 0.75;                                   // craters are baked onto a sheet at this many pixels per world unit
  let marks = null;
  function resetMarks() {
    const cv = document.createElement('canvas'); cv.width = Math.round(C.W * MARK_RES); cv.height = Math.round(C.H * MARK_RES);
    marks = { scars: [], keys: new Set(), last: new Map(), cv, g: cv.getContext('2d'), cursor: 0 };
  }
  // Note every trench line as it is dug or reshaped; once noted it stays, even after the army leaves it.
  function noteMarks() {
    if (!marks) return;
    for (const a of sim.armies) {
      if (!a.alive || a.mode !== 'line' || !a.entrenched) continue;
      if (a.side !== 0 && !spot.has(a.id)) continue;         // enemy trenches go on the map only once you have seen them
      const pts = trenchPts(a, 1);
      if (pts.length < 2) continue;
      const key = pts.filter((_, k) => k % 6 === 0).map(p => Math.round(p.x / 8) + ',' + Math.round(p.y / 8)).join(';');
      if (marks.last.get(a.id) === key) continue;
      marks.last.set(a.id, key);
      if (marks.keys.has(key)) continue;
      marks.keys.add(key);
      const path = new Path2D();
      pts.forEach((p, k) => k ? path.lineTo(p.x, p.y) : path.moveTo(p.x, p.y));
      marks.scars.push(path);
    }
    const imp = sim.impacts || [];
    while (marks.cursor < imp.length) bakeCrater(imp[marks.cursor++]);
  }
  // A shell hole: thrown-up grey spoil, a dark pit, and clods scattered round it.
  function bakeCrater(h) {
    const g = marks.g, k = MARK_RES, r = Math.max(7, Math.min(60, h.r || 45) * 0.4) * k, x = h.x * k, y = h.y * k;
    let sd = (Math.abs(h.x * 73.1 + h.y * 19.7) | 0) + 1;
    const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
    g.save(); g.translate(x, y); g.rotate(rnd() * 6.3);
    const blob = (rad, jag) => {
      g.beginPath();
      for (let i = 0; i <= 14; i++) { const an = i / 14 * Math.PI * 2, rr = rad * (1 - jag + rnd() * jag * 2); i ? g.lineTo(Math.cos(an) * rr, Math.sin(an) * rr) : g.moveTo(rr, 0); }
      g.closePath(); g.fill();
    };
    g.fillStyle = 'rgba(136,134,124,0.3)'; blob(r * 1.25, 0.22);          // spoil ring
    g.fillStyle = 'rgba(108,106,100,0.45)'; blob(r * 0.85, 0.15);
    g.fillStyle = 'rgba(64,63,60,0.6)'; blob(r * 0.48, 0.12);            // the pit
    g.fillStyle = 'rgba(96,94,88,0.7)';
    for (let i = 0; i < 9; i++) { const an = rnd() * 6.3, d = r * (1.2 + rnd() * 0.9), s = 0.8 + rnd() * 1.8 * k; g.fillRect(Math.cos(an) * d, Math.sin(an) * d, s, s); }
    g.restore();
  }
  function drawMarks() {
    if (!marks) return;
    if (!marks.scars.length) return;
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(118,86,48,0.5)'; ctx.lineWidth = 11;            // churned earth either side
    for (const p of marks.scars) ctx.stroke(p);
    ctx.strokeStyle = 'rgba(78,54,28,0.85)'; ctx.lineWidth = 4;              // the cut itself
    for (const p of marks.scars) ctx.stroke(p);
    ctx.lineCap = 'butt';
  }
