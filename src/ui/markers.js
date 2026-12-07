  // FILE ui/markers.js : click feedback: move, attack, dig, shell and refused markers.
  /* ---------- click feedback ---------- */
  // A crosshair: a ring with four ticks, the ticks turned by spin.
  function reticle(x, y, r, spin) {
    ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, 7);
    for (let k = 0; k < 4; k++) {
      const t = spin + k * Math.PI / 2, c = Math.cos(t), s = Math.sin(t);
      ctx.moveTo(x + c * r * 0.45, y + s * r * 0.45); ctx.lineTo(x + c * r * 1.45, y + s * r * 1.45);
    }
  }
  function mark(kind, x, y, target) { markers.push({ kind, x, y, target, t0: performance.now() }); if (markers.length > 24) markers.shift(); }
  const MARK_LIFE = { move: 900, way: 900, dig: 1000, attack: 1300, fire: 1300, no: 900 };
  function drawMarkers(now) {
    for (let i = markers.length - 1; i >= 0; i--) {
      const m = markers[i], f = (now - m.t0) / MARK_LIFE[m.kind];
      if (f >= 1) { markers.splice(i, 1); continue; }
      let x = m.x, y = m.y;
      if (m.target) {                                         // an attack marker rides on the unit it marks
        const t = m.target;
        if (t.alive && t.dots && t.dots.length) { const d = t.dots.reduce((b, q) => (q.x - m.x) ** 2 + (q.y - m.y) ** 2 < (b.x - m.x) ** 2 + (b.y - m.y) ** 2 ? q : b, t.dots[0]); x = d.x; y = d.y; }
        else if (t.alive && t.x != null) { x = t.x; y = t.y; }
      }
      const p = toScreen(x, y), fade = f < 0.7 ? 1 : 1 - (f - 0.7) / 0.3;
      ctx.save(); ctx.globalAlpha = fade; ctx.lineCap = 'round';
      if (m.kind === 'move' || m.kind === 'way') {
        // A ring that closes in on the spot, with a chevron dropping onto it.
        const r = 26 - 16 * Math.min(1, f * 2.2), drop = 14 * Math.max(0, 1 - f * 3);
        ctx.strokeStyle = 'rgba(22,27,23,0.6)'; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7); ctx.stroke();
        ctx.strokeStyle = m.kind === 'way' ? '#f7dc85' : COL.sel; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7); ctx.stroke();
        ctx.fillStyle = COL.sel; ctx.beginPath(); ctx.arc(p.x, p.y, 3, 0, 7); ctx.fill();
        ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(22,27,23,0.7)';
        const cy = p.y - 16 - drop;
        ctx.beginPath(); ctx.moveTo(p.x - 7, cy - 6); ctx.lineTo(p.x, cy); ctx.lineTo(p.x + 7, cy - 6); ctx.stroke();
        ctx.lineWidth = 2; ctx.strokeStyle = COL.sel; ctx.stroke();
      } else if (m.kind === 'attack' || m.kind === 'fire') {
        // A red crosshair that snaps tight onto the target and turns.
        const r = 30 - 14 * Math.min(1, f * 2.5), spin = f * 1.2 + Math.PI / 4;
        ctx.strokeStyle = 'rgba(22,27,23,0.65)'; ctx.lineWidth = 5; ctx.beginPath(); reticle(p.x, p.y, r, spin); ctx.stroke();
        ctx.strokeStyle = m.kind === 'fire' ? '#ff9a3c' : '#ff4a3d'; ctx.lineWidth = 2.5; ctx.beginPath(); reticle(p.x, p.y, r, spin); ctx.stroke();
        ctx.fillStyle = ctx.strokeStyle; ctx.beginPath(); ctx.arc(p.x, p.y, 3, 0, 7); ctx.fill();
        ctx.font = '700 11px "IBM Plex Sans", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        const word = m.kind === 'fire' ? 'SHELL' : 'ATTACK', tw = ctx.measureText(word).width + 10;
        ctx.fillStyle = 'rgba(22,27,23,0.85)'; ctx.beginPath(); ctx.roundRect(p.x - tw / 2, p.y + r + 10, tw, 16, 3); ctx.fill();
        ctx.fillStyle = m.kind === 'fire' ? '#ffb877' : '#ff8a80'; ctx.fillText(word, p.x, p.y + r + 18.5);
      } else if (m.kind === 'dig') {
        const r = 24 - 12 * Math.min(1, f * 2.2);
        ctx.strokeStyle = 'rgba(22,27,23,0.6)'; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7); ctx.stroke();
        ctx.strokeStyle = COL.sel; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7); ctx.stroke();
        ctx.beginPath(); for (let k = -3; k <= 3; k++) { const zx = p.x + k * 4, zy = p.y + (k % 2 ? 4 : -4); k === -3 ? ctx.moveTo(zx, zy) : ctx.lineTo(zx, zy); } ctx.stroke();
      } else if (m.kind === 'no') {
        // Order refused: a grey cross that shakes.
        const sx = Math.sin(f * 40) * 4 * (1 - f), r = 9;
        ctx.strokeStyle = 'rgba(22,27,23,0.7)'; ctx.lineWidth = 6;
        ctx.beginPath(); ctx.moveTo(p.x + sx - r, p.y - r); ctx.lineTo(p.x + sx + r, p.y + r); ctx.moveTo(p.x + sx + r, p.y - r); ctx.lineTo(p.x + sx - r, p.y + r); ctx.stroke();
        ctx.strokeStyle = '#d6d0bd'; ctx.lineWidth = 3; ctx.stroke();
      }
      ctx.restore();
    }
  }

