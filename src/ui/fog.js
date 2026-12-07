  // FILE ui/fog.js : drawing the fog and the last-seen ghosts.
  /* ---------- fog of war ---------- */
  let vis = null, visAt = -1, fogCv = null;
  const spot = new Set();             // enemy units you can see this frame
  const lastSeen = new Map();         // when each enemy unit was last in sight
  const canSee = (x, y) => !vis || Sim.seen(vis, x, y);
  function updateFog() {
    if (vis && Math.abs(sim.time - visAt) < 0.2 && visAt <= sim.time) return;
    visAt = sim.time; vis = Sim.vision(sim, 0, vis);
    if (!fogCv || fogCv.width !== vis.nx) { fogCv = document.createElement('canvas'); fogCv.width = vis.nx; fogCv.height = vis.ny; }
    const g = fogCv.getContext('2d'), img = g.createImageData(vis.nx, vis.ny);
    // Soften the edge: each square's fog is the average of the squares round it, twice over.
    const nx = vis.nx, ny = vis.ny; let A = new Float32Array(vis.v.length);
    // Thick woods you are not close enough to see into stay half fogged.
    for (let i = 0; i < A.length; i++) A[i] = vis.v[i] === 2 ? 0 : vis.v[i] === 1 ? (Sim.seen(vis, (i % nx + 0.5) * vis.st, (Math.floor(i / nx) + 0.5) * vis.st) ? 0 : 0.4) : 1;
    for (let pass = 0; pass < 2; pass++) {
      const B = new Float32Array(A.length);
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        let t = 0, n = 0;
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const x = i + di, y = j + dj; if (x >= 0 && y >= 0 && x < nx && y < ny) { t += A[y * nx + x]; n++; } }
        B[j * nx + i] = t / n;
      }
      A = B;
    }
    for (let i = 0; i < A.length; i++) { img.data[i * 4] = 24; img.data[i * 4 + 1] = 30; img.data[i * 4 + 2] = 27; img.data[i * 4 + 3] = Math.round(A[i] * 160); }
    g.putImageData(img, 0, 0);
  }
  // Last known positions: an enemy unit that slips back into the fog leaves a fading ghost where it was last seen.
  // The ghost goes at once when that spot is seen again, or when the unit itself is spotted.
  const GHOST_LIFE = 60;                // seconds of battle time for a ghost to fade away
  const ghosts = new Map();             // unit id -> { name, side, pts, x, y, t, kind }
  let prevSpot = new Set();
  function snapshot(u) {
    const pts = u.dots ? u.dots.filter((_, i) => i % 2 === 0).map(d => ({ x: d.x, y: d.y })) : [{ x: u.x, y: u.y }];
    let x = 0, y = 0; pts.forEach(p => { x += p.x; y += p.y; });
    return { name: u.name, side: u.side, pts, x: x / pts.length, y: y / pts.length, t: sim.time, kind: u.plane ? 'plane' : u.gun ? 'gun' : 'army' };
  }
  function updateGhosts() {
    const units = [...sim.armies, ...sim.guns, ...sim.planes];
    for (const id of prevSpot) if (!spot.has(id)) { const u = units.find(o => o.id === id); if (u && u.alive) ghosts.set(id, snapshot(u)); }
    for (const [id, g] of ghosts) {
      if (spot.has(id) || sim.time - g.t > GHOST_LIFE || sim.time < g.t) { ghosts.delete(id); continue; }
      // Seen again: most of the ghost's ground is back in sight.
      let seen = 0; const step = Math.max(1, Math.floor(g.pts.length / 12)), n = Math.ceil(g.pts.length / step);
      for (let i = 0; i < g.pts.length; i += step) if (canSee(g.pts[i].x, g.pts[i].y)) seen++;
      if (seen > n * 0.5) ghosts.delete(id);
    }
    prevSpot = new Set(spot);
  }
  function drawGhosts(dot) {
    for (const g of ghosts.values()) {
      const f = 1 - (sim.time - g.t) / GHOST_LIFE;
      ctx.globalAlpha = 0.85 * f;
      ctx.fillStyle = '#e0675a';
      const d = dot * 1.3;
      if (g.kind === 'army') for (const p of g.pts) ctx.fillRect(p.x - d / 2, p.y - d / 2, d, d);
      else { ctx.strokeStyle = COL.side[g.side]; ctx.lineWidth = 2 / cam.scale; ctx.setLineDash([4 / cam.scale, 3 / cam.scale]); ctx.beginPath(); ctx.arc(g.x, g.y, 14 / cam.scale + 6, 0, 7); ctx.stroke(); ctx.setLineDash([]); }
    }
    ctx.globalAlpha = 1;
  }
  function ghostLabels() {
    ctx.font = '600 11px "IBM Plex Sans", system-ui, sans-serif'; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
    for (const g of ghosts.values()) {
      const f = 1 - (sim.time - g.t) / GHOST_LIFE, ago = Math.floor(sim.time - g.t);
      const text = shortName(g) + ' · last seen ' + (ago < 60 ? ago + ' s' : Math.floor(ago / 60) + ' min') + ' ago';
      const p = toScreen(g.x, g.y), w = ctx.measureText(text).width + 10, by = p.y - 22;
      ctx.globalAlpha = Math.max(0.25, f);
      ctx.fillStyle = 'rgba(22,27,23,0.7)'; ctx.beginPath(); ctx.roundRect(p.x - w / 2, by - 8, w, 16, 3); ctx.fill();
      ctx.fillStyle = '#e8b4ab'; ctx.font = 'italic 600 11px "IBM Plex Sans", system-ui, sans-serif'; ctx.fillText(text, p.x, by + 0.5);
      ctx.font = '600 11px "IBM Plex Sans", system-ui, sans-serif';
    }
    ctx.globalAlpha = 1;
  }
  function spotEnemies() {
    spot.clear();
    for (const a of sim.armies) if (a.alive && a.side !== 0) { for (let i = 0; i < a.dots.length; i += 4) if (canSee(a.dots[i].x, a.dots[i].y)) { spot.add(a.id); break; } }
    for (const g of sim.guns) if (g.alive && g.side !== 0 && canSee(g.x, g.y)) spot.add(g.id);
    for (const p of sim.planes) if (p.alive && p.side !== 0 && canSee(p.x, p.y)) spot.add(p.id);
    for (const id of spot) lastSeen.set(id, sim.time);
    updateGhosts();
  }
  const shown = u => u.side === 0 || spot.has(u.id);
  function drawFog() {
    ctx.save(); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(fogCv, 0, 0, vis.nx * vis.st, vis.ny * vis.st); ctx.restore();
  }

