  // FILE ui/fog.js : drawing the fog and the last-seen ghosts.
  /* ---------- fog of war ---------- */
  let vision = null, visionAt = -1, fogCanvas = null;
  const spottedIds = new Set();             // enemy units you can see this frame
  const canSee = (x, y) => !vision || Sim.seen(vision, x, y);
  // What you can see comes with the view (sim.viewSight): the page never works out sight from the battle itself.
  function updateFog() {
    if (vision === sim.viewSight && Math.abs(sim.time - visionAt) < 0.2 && visionAt <= sim.time) return;
    visionAt = sim.time; vision = sim.viewSight;
    if (!fogCanvas || fogCanvas.width !== vision.nx) { fogCanvas = document.createElement('canvas'); fogCanvas.width = vision.nx; fogCanvas.height = vision.ny; }
    const sheet = fogCanvas.getContext('2d'), pixels = sheet.createImageData(vision.nx, vision.ny);
    // Soften the edge: each square's fog is the average of the squares round it, twice over.
    const cols = vision.nx, rows = vision.ny; let fog = new Float32Array(vision.v.length);
    // Thick woods you are not close enough to see into stay half fogged.
    for (let i = 0; i < fog.length; i++) fog[i] = vision.v[i] === 2 ? 0 : vision.v[i] === 1 ? (Sim.seen(vision, (i % cols + 0.5) * vision.st, (Math.floor(i / cols) + 0.5) * vision.st) ? 0 : 0.4) : 1;
    for (let pass = 0; pass < 2; pass++) {
      const blurred = new Float32Array(fog.length);
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
        let total = 0, count = 0;
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const x = i + di, y = j + dj; if (x >= 0 && y >= 0 && x < cols && y < rows) { total += fog[y * cols + x]; count++; } }
        blurred[j * cols + i] = total / count;
      }
      fog = blurred;
    }
    for (let i = 0; i < fog.length; i++) { pixels.data[i * 4] = 24; pixels.data[i * 4 + 1] = 30; pixels.data[i * 4 + 2] = 27; pixels.data[i * 4 + 3] = Math.round(fog[i] * 160); }
    sheet.putImageData(pixels, 0, 0);
  }
  // Last known positions: an enemy unit that slips back into the fog leaves a fading ghost where it was last seen.
  // The ghost goes at once when that spot is seen again, or when the unit itself is spotted.
  const GHOST_LIFE = 60;                // seconds of battle time for a ghost to fade away
  const ghosts = new Map();             // unit id -> { name, side, pts, x, y, t, kind }
  // The enemy units in sight last frame, by id. A unit that leaves the view is gone from sim's lists, but its object
  // still holds where it was last seen.
  let spottedBefore = new Map();
  function snapshot(unit) {
    const points = unit.dots ? unit.dots.filter((_, i) => i % 2 === 0).map(dot => ({ x: dot.x, y: dot.y })) : [{ x: unit.x, y: unit.y }];
    let x = 0, y = 0; points.forEach(point => { x += point.x; y += point.y; });
    return { name: unit.name, side: unit.side, pts: points, x: x / points.length, y: y / points.length, t: sim.time, kind: unit.plane ? 'plane' : unit.gun ? 'gun' : 'army', engineer: !!unit.engineer };
  }
  function updateGhosts() {
    for (const [id, unit] of spottedBefore) if (!spottedIds.has(id) && unit.alive) ghosts.set(id, snapshot(unit));
    for (const [id, ghost] of ghosts) {
      if (spottedIds.has(id) || sim.time - ghost.t > GHOST_LIFE || sim.time < ghost.t) { ghosts.delete(id); continue; }
      // Seen again: most of the ghost's ground is back in sight.
      let seen = 0; const step = Math.max(1, Math.floor(ghost.pts.length / 12)), sampleCount = Math.ceil(ghost.pts.length / step);
      for (let i = 0; i < ghost.pts.length; i += step) if (canSee(ghost.pts[i].x, ghost.pts[i].y)) seen++;
      if (seen > sampleCount * 0.5) ghosts.delete(id);
    }
    spottedBefore = new Map();
    for (const list of [sim.armies, sim.guns, sim.planes]) for (const unit of list) if (spottedIds.has(unit.id)) spottedBefore.set(unit.id, unit);
  }
  function drawGhosts(dot) {
    for (const ghost of ghosts.values()) {
      const fade = 1 - (sim.time - ghost.t) / GHOST_LIFE;
      ctx.globalAlpha = 0.85 * fade;
      ctx.fillStyle = '#e0675a';
      const size = dot * 1.3;
      if (ghost.kind === 'army') for (const p of ghost.pts) ctx.fillRect(p.x - size / 2, p.y - size / 2, size, size);
      else { ctx.strokeStyle = COLOURS.side[ghost.side]; ctx.lineWidth = 2 / cam.scale; ctx.setLineDash([4 / cam.scale, 3 / cam.scale]); ctx.beginPath(); ctx.arc(ghost.x, ghost.y, 14 / cam.scale + 6, 0, 7); ctx.stroke(); ctx.setLineDash([]); }
    }
    ctx.globalAlpha = 1;
  }
  function ghostLabels() {
    ctx.font = '600 11px "IBM Plex Sans", system-ui, sans-serif'; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
    for (const ghost of ghosts.values()) {
      const fade = 1 - (sim.time - ghost.t) / GHOST_LIFE, ago = Math.floor(sim.time - ghost.t);
      const text = shortName(ghost) + ' · last seen ' + (ago < 60 ? ago + ' s' : Math.floor(ago / 60) + ' min') + ' ago';
      const point = toScreen(ghost.x, ghost.y), width = ctx.measureText(text).width + 10, labelY = point.y - 22;
      ctx.globalAlpha = Math.max(0.25, fade);
      ctx.fillStyle = 'rgba(22,27,23,0.7)'; ctx.beginPath(); ctx.roundRect(point.x - width / 2, labelY - 8, width, 16, 3); ctx.fill();
      ctx.fillStyle = '#e8b4ab'; ctx.font = 'italic 600 11px "IBM Plex Sans", system-ui, sans-serif'; ctx.fillText(text, point.x, labelY + 0.5);
      if (ghost.kind !== 'plane') badgeBesideLabel(ghost, point.x, width, labelY, 0.7);
      ctx.font = '600 11px "IBM Plex Sans", system-ui, sans-serif';
    }
    ctx.globalAlpha = 1;
  }
  function spotEnemies() {
    spottedIds.clear();
    for (const army of sim.armies) if (army.alive && army.side !== mySide) { for (let i = 0; i < army.dots.length; i += 4) if (canSee(army.dots[i].x, army.dots[i].y)) { spottedIds.add(army.id); break; } }
    for (const gun of sim.guns) if (gun.alive && gun.side !== mySide && canSee(gun.x, gun.y)) spottedIds.add(gun.id);
    for (const plane of sim.planes) if (plane.alive && plane.side !== mySide && canSee(plane.x, plane.y)) spottedIds.add(plane.id);
    updateGhosts();
  }
  const shown = unit => unit.side === mySide || spottedIds.has(unit.id);
  function drawFog() {
    if (drawingPicture) return;      // the end card's picture shows the whole field (ui/heat-map.js)
    ctx.save(); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(fogCanvas, 0, 0, vision.nx * vision.st, vision.ny * vision.st); ctx.restore();
  }

