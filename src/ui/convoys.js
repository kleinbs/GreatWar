  // FILE ui/convoys.js : drawing shell convoys and the dirt tracks they wear.
  /* ---------- shell convoys and the dirt tracks they wear ---------- */
  // Tracks are ground: you see one once any of your units has seen that square (the enemy's included).
  const trackSeen = new Set();
  function drawTracks() {
    const track = sim.track; if (!track) return;
    const pixel = 1 / cam.scale, minWear = C.TRACK_WEAR * 0.5;
    const worn = cell => track.w[cell] >= minWear && (trackSeen.has(cell) || (canSee((cell % track.nx + 0.5) * track.st, ((cell / track.nx) | 0) * track.st + track.st / 2) && trackSeen.add(cell)));
    // One track: each worn square joins the square the wagons went on to next, through where they really passed.
    const segments = [], cellCentre = cell => ({ x: track.px[cell] / track.w[cell], y: track.py[cell] / track.w[cell] });
    for (const cell of track.cells) {
      if (!worn(cell)) continue;
      const nextCell = track.next[cell];
      if (nextCell >= 0 && worn(nextCell)) segments.push([cell, nextCell]);
    }
    // (12-08, playtest 11) Plain worn earth: one soft brown band, darker down the middle where it is well used. No twin rut
    // lines, which read as rails or ladders.
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const [cell, nextCell] of segments) {
      const from = cellCentre(cell), to = cellCentre(nextCell), wear = Math.min(track.w[cell], track.w[nextCell]), alpha = Math.min(1, wear / C.TRACK_FULL);
      ctx.strokeStyle = 'rgba(146,118,78,' + (0.14 + 0.3 * alpha) + ')'; ctx.lineWidth = Math.max(8, 3 * pixel);
      ctx.beginPath(); ctx.moveTo(from.x, from.y); ctx.lineTo(to.x, to.y); ctx.stroke();
    }
    for (const [cell, nextCell] of segments) {
      const wear = Math.min(track.w[cell], track.w[nextCell]); if (wear < C.TRACK_WEAR) continue;
      const from = cellCentre(cell), to = cellCentre(nextCell), alpha = Math.min(1, wear / C.TRACK_FULL);
      ctx.strokeStyle = 'rgba(112,88,56,' + (0.08 + 0.2 * alpha) + ')'; ctx.lineWidth = Math.max(4, 1.6 * pixel);
      ctx.beginPath(); ctx.moveTo(from.x, from.y); ctx.lineTo(to.x, to.y); ctx.stroke();
    }
    ctx.lineCap = 'butt';
  }
  // A convoy: a short file of wagons with a crate of shells on each.
  function drawConvoys() {
    const size = Math.max(1.4, 1 / cam.scale);
    for (const convoy of sim.convoys) {
      if (convoy.side !== mySide && !canSee(convoy.x, convoy.y)) continue;
      const headX = Math.cos(convoy.heading), headY = Math.sin(convoy.heading);
      for (let wagon = 0; wagon < 3; wagon++) {
        const x = convoy.x - headX * wagon * 11 * size, y = convoy.y - headY * wagon * 11 * size;
        ctx.save(); ctx.translate(x, y); ctx.rotate(convoy.heading);
        ctx.fillStyle = '#5a4527'; ctx.fillRect(-4.5 * size, -3.2 * size, 9 * size, 6.4 * size);
        ctx.fillStyle = COLOURS.side[convoy.side]; ctx.fillRect(-3 * size, -2 * size, 6 * size, 4 * size);
        ctx.fillStyle = '#2b2116'; ctx.fillRect(-3.5 * size, -4.2 * size, 2.2 * size, 1.2 * size); ctx.fillRect(1.3 * size, -4.2 * size, 2.2 * size, 1.2 * size); ctx.fillRect(-3.5 * size, 3 * size, 2.2 * size, 1.2 * size); ctx.fillRect(1.3 * size, 3 * size, 2.2 * size, 1.2 * size);
        ctx.restore();
      }
    }
  }

