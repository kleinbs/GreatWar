  // FILE ui/convoys.js : drawing shell convoys and the dirt tracks they wear.
  /* ---------- shell convoys and the dirt tracks they wear ---------- */
  // Tracks are ground: you see one once any of your units has seen that square (the enemy's included).
  const trackSeen = new Set();
  function drawTracks() {
    const T = sim.track; if (!T) return;
    const u = 1 / cam.scale, min = C.TRACK_WEAR * 0.5;
    const worn = k => T.w[k] >= min && (trackSeen.has(k) || (canSee((k % T.nx + 0.5) * T.st, ((k / T.nx) | 0) * T.st + T.st / 2) && trackSeen.add(k)));
    // One track: each worn square joins the square the wagons went on to next, through where they really passed.
    const segs = [], at = k => ({ x: T.px[k] / T.w[k], y: T.py[k] / T.w[k] });
    for (const k of T.cells) {
      if (!worn(k)) continue;
      const n = T.next[k];
      if (n >= 0 && worn(n)) segs.push([k, n]);
    }
    ctx.lineCap = 'round';
    for (const [k, n] of segs) {
      const p = at(k), q = at(n), w = Math.min(T.w[k], T.w[n]), a = Math.min(1, w / C.TRACK_FULL);
      ctx.strokeStyle = 'rgba(150,118,72,' + (0.18 + 0.4 * a) + ')'; ctx.lineWidth = Math.max(9, 3 * u);
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
    }
    // Wheel ruts along the worn stretches, drawn after so the joins stay clean.
    for (const [k, n] of segs) {
      const w = Math.min(T.w[k], T.w[n]); if (w < C.TRACK_WEAR) continue;
      const p = at(k), q = at(n), a = Math.min(1, w / C.TRACK_FULL), L = Math.hypot(q.x - p.x, q.y - p.y) || 1, nx = -(q.y - p.y) / L, ny = (q.x - p.x) / L;
      ctx.strokeStyle = 'rgba(96,72,40,' + (0.2 + 0.35 * a) + ')'; ctx.lineWidth = Math.max(1.2, 0.8 * u);
      for (const o of [-2.6, 2.6]) { ctx.beginPath(); ctx.moveTo(p.x + nx * o, p.y + ny * o); ctx.lineTo(q.x + nx * o, q.y + ny * o); ctx.stroke(); }
    }
    ctx.lineCap = 'butt';
  }
  // A convoy: a short file of wagons with a crate of shells on each.
  function drawConvoys() {
    const u = Math.max(1.4, 1 / cam.scale);
    for (const c of sim.convoys) {
      if (c.side !== 0 && !canSee(c.x, c.y)) continue;
      const fx = Math.cos(c.heading), fy = Math.sin(c.heading);
      for (let k = 0; k < 3; k++) {
        const x = c.x - fx * k * 11 * u, y = c.y - fy * k * 11 * u;
        ctx.save(); ctx.translate(x, y); ctx.rotate(c.heading);
        ctx.fillStyle = '#5a4527'; ctx.fillRect(-4.5 * u, -3.2 * u, 9 * u, 6.4 * u);
        ctx.fillStyle = COL.side[c.side]; ctx.fillRect(-3 * u, -2 * u, 6 * u, 4 * u);
        ctx.fillStyle = '#2b2116'; ctx.fillRect(-3.5 * u, -4.2 * u, 2.2 * u, 1.2 * u); ctx.fillRect(1.3 * u, -4.2 * u, 2.2 * u, 1.2 * u); ctx.fillRect(-3.5 * u, 3 * u, 2.2 * u, 1.2 * u); ctx.fillRect(1.3 * u, 3 * u, 2.2 * u, 1.2 * u);
        ctx.restore();
      }
    }
  }

