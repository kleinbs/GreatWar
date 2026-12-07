  // FILE ui/markers.js : click feedback: move, attack, dig, shell and refused markers.
  /* ---------- click feedback ---------- */
  // A crosshair: a ring with four ticks, the ticks turned by spin.
  function reticle(x, y, radius, spin) {
    ctx.moveTo(x + radius, y); ctx.arc(x, y, radius, 0, 7);
    for (let k = 0; k < 4; k++) {
      const angle = spin + k * Math.PI / 2, cos = Math.cos(angle), sin = Math.sin(angle);
      ctx.moveTo(x + cos * radius * 0.45, y + sin * radius * 0.45); ctx.lineTo(x + cos * radius * 1.45, y + sin * radius * 1.45);
    }
  }
  function addMarker(kind, x, y, target) { markers.push({ kind, x, y, target, t0: performance.now() }); if (markers.length > 24) markers.shift(); }
  const MARK_LIFE = { move: 900, way: 900, dig: 1000, attack: 1300, fire: 1300, no: 900 };
  function drawMarkers(now) {
    for (let i = markers.length - 1; i >= 0; i--) {
      const marker = markers[i], progress = (now - marker.t0) / MARK_LIFE[marker.kind];
      if (progress >= 1) { markers.splice(i, 1); continue; }
      let x = marker.x, y = marker.y;
      if (marker.target) {                                         // an attack marker rides on the unit it marks
        const target = marker.target;
        if (target.alive && target.dots && target.dots.length) { const nearestDot = target.dots.reduce((best, dot) => (dot.x - marker.x) ** 2 + (dot.y - marker.y) ** 2 < (best.x - marker.x) ** 2 + (best.y - marker.y) ** 2 ? dot : best, target.dots[0]); x = nearestDot.x; y = nearestDot.y; }
        else if (target.alive && target.x != null) { x = target.x; y = target.y; }
      }
      const point = toScreen(x, y), fade = progress < 0.7 ? 1 : 1 - (progress - 0.7) / 0.3;
      ctx.save(); ctx.globalAlpha = fade; ctx.lineCap = 'round';
      if (marker.kind === 'move' || marker.kind === 'way') {
        // A ring that closes in on the spot, with a chevron dropping onto it.
        const radius = 26 - 16 * Math.min(1, progress * 2.2), drop = 14 * Math.max(0, 1 - progress * 3);
        ctx.strokeStyle = 'rgba(22,27,23,0.6)'; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(point.x, point.y, radius, 0, 7); ctx.stroke();
        ctx.strokeStyle = marker.kind === 'way' ? '#f7dc85' : COLOURS.sel; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(point.x, point.y, radius, 0, 7); ctx.stroke();
        ctx.fillStyle = COLOURS.sel; ctx.beginPath(); ctx.arc(point.x, point.y, 3, 0, 7); ctx.fill();
        ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(22,27,23,0.7)';
        const chevronY = point.y - 16 - drop;
        ctx.beginPath(); ctx.moveTo(point.x - 7, chevronY - 6); ctx.lineTo(point.x, chevronY); ctx.lineTo(point.x + 7, chevronY - 6); ctx.stroke();
        ctx.lineWidth = 2; ctx.strokeStyle = COLOURS.sel; ctx.stroke();
      } else if (marker.kind === 'attack' || marker.kind === 'fire') {
        // A red crosshair that snaps tight onto the target and turns.
        const radius = 30 - 14 * Math.min(1, progress * 2.5), spin = progress * 1.2 + Math.PI / 4;
        ctx.strokeStyle = 'rgba(22,27,23,0.65)'; ctx.lineWidth = 5; ctx.beginPath(); reticle(point.x, point.y, radius, spin); ctx.stroke();
        ctx.strokeStyle = marker.kind === 'fire' ? '#ff9a3c' : '#ff4a3d'; ctx.lineWidth = 2.5; ctx.beginPath(); reticle(point.x, point.y, radius, spin); ctx.stroke();
        ctx.fillStyle = ctx.strokeStyle; ctx.beginPath(); ctx.arc(point.x, point.y, 3, 0, 7); ctx.fill();
        ctx.font = '700 11px "IBM Plex Sans", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        const word = marker.kind === 'fire' ? 'SHELL' : 'ATTACK', labelWidth = ctx.measureText(word).width + 10;
        ctx.fillStyle = 'rgba(22,27,23,0.85)'; ctx.beginPath(); ctx.roundRect(point.x - labelWidth / 2, point.y + radius + 10, labelWidth, 16, 3); ctx.fill();
        ctx.fillStyle = marker.kind === 'fire' ? '#ffb877' : '#ff8a80'; ctx.fillText(word, point.x, point.y + radius + 18.5);
      } else if (marker.kind === 'dig') {
        const radius = 24 - 12 * Math.min(1, progress * 2.2);
        ctx.strokeStyle = 'rgba(22,27,23,0.6)'; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(point.x, point.y, radius, 0, 7); ctx.stroke();
        ctx.strokeStyle = COLOURS.sel; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(point.x, point.y, radius, 0, 7); ctx.stroke();
        ctx.beginPath(); for (let k = -3; k <= 3; k++) { const zigX = point.x + k * 4, zigY = point.y + (k % 2 ? 4 : -4); k === -3 ? ctx.moveTo(zigX, zigY) : ctx.lineTo(zigX, zigY); } ctx.stroke();
      } else if (marker.kind === 'no') {
        // Order refused: a grey cross that shakes.
        const shake = Math.sin(progress * 40) * 4 * (1 - progress), radius = 9;
        ctx.strokeStyle = 'rgba(22,27,23,0.7)'; ctx.lineWidth = 6;
        ctx.beginPath(); ctx.moveTo(point.x + shake - radius, point.y - radius); ctx.lineTo(point.x + shake + radius, point.y + radius); ctx.moveTo(point.x + shake + radius, point.y - radius); ctx.lineTo(point.x + shake - radius, point.y + radius); ctx.stroke();
        ctx.strokeStyle = '#d6d0bd'; ctx.lineWidth = 3; ctx.stroke();
      }
      ctx.restore();
    }
  }

