  // FILE ui/aircraft.js : drawing aircraft and their labels.
  /* ---------- aircraft ---------- */
  const smoke = [];
  let smokeAt = 0;
  function drawPlanes(now) {
    const u = 1 / cam.scale, dt = Math.max(0, sim.time - smokeAt); smokeAt = sim.time;
    // Smoke from damaged aircraft: the worse the damage, the thicker and darker the trail.
    for (const p of sim.planes) if (p.alive && p.state !== 'landed' && shown(p)) {
      const max = (p.kind === 'scout' ? C.SCOUT : C.FIGHTER).hp, dmg = 1 - p.hp / max;
      if (dmg < 0.08) continue;
      p.smokeAcc = (p.smokeAcc || 0) + dt * dmg * 26;
      while (p.smokeAcc >= 1) { p.smokeAcc -= 1; smoke.push({ x: p.x - Math.cos(p.heading) * 10 + (Math.random() - 0.5) * 6, y: p.y - Math.sin(p.heading) * 10 + (Math.random() - 0.5) * 6, t: sim.time, d: dmg }); }
    }
    while (smoke.length && sim.time - smoke[0].t > 3) smoke.shift();
    for (const q of smoke) {
      const age = sim.time - q.t; if (age < 0) continue;
      const shade = Math.round(150 - 110 * q.d);
      ctx.fillStyle = 'rgba(' + shade + ',' + shade + ',' + shade + ',' + (0.55 * (1 - age / 3) * (0.5 + q.d)).toFixed(3) + ')';
      ctx.beginPath(); ctx.arc(q.x, q.y - age * 6, 4 + age * 7 * (0.6 + q.d), 0, 7); ctx.fill();
    }
    for (const p of sim.planes) if (p.alive && p.state !== 'landed' && shown(p)) {   // one off the map for repairs is on its tile, not here
      const sel = selected.has(p.id), s = Math.max(13, 10 * u), hx = Math.cos(p.heading), hy = Math.sin(p.heading), rx = -hy, ry = hx;
      if (sel) {
        ctx.save(); ctx.setLineDash([10 * u, 8 * u]); ctx.lineWidth = 1.5 * u;
        if (p.order && p.state === 'air') { ctx.strokeStyle = 'rgba(242,194,48,0.8)'; ctx.beginPath(); ctx.arc(p.order.x, p.order.y, C.ORBIT, 0, 7); ctx.stroke(); }
        if (p.state !== 'landed') { ctx.strokeStyle = 'rgba(242,194,48,0.35)'; ctx.beginPath(); ctx.arc(p.x, p.y, p.kind === 'scout' ? C.VIS_SCOUT : C.VIS_FIGHTER, 0, 7); ctx.stroke(); }
        ctx.restore();
        ctx.strokeStyle = COL.sel; ctx.lineWidth = 2.5 * u; ctx.beginPath(); ctx.arc(p.x, p.y, s * 1.5, 0, 7); ctx.stroke();
      }
      // Machine-gun fire at the aircraft it is shooting.
      if (p.firing && !paused) {
        const q = sim.planes.find(o => o.id === p.firingAt);
        if (q) { ctx.strokeStyle = 'rgba(255,240,170,0.95)'; ctx.lineWidth = 1.6 * u; ctx.beginPath();
          for (let k = 0; k < 3; k++) { const t0 = Math.random() * 0.7, t1 = t0 + 0.18; ctx.moveTo(p.x + (q.x - p.x) * t0, p.y + (q.y - p.y) * t0); ctx.lineTo(p.x + (q.x - p.x) * t1, p.y + (q.y - p.y) * t1); }
          ctx.stroke(); }
      }
      const air = p.state !== 'landed';
      if (air) { ctx.fillStyle = 'rgba(20,20,20,0.18)'; ctx.beginPath(); ctx.ellipse(p.x + 14, p.y + 22, s * 0.9, s * 0.35, p.heading, 0, 7); ctx.fill(); }   // shadow on the ground
      // A biplane seen from above: fuselage, wings, tail. Fighters have short wings, scouts long ones.
      const wing = p.kind === 'scout' ? 1.25 : 0.95;
      ctx.strokeStyle = COL.side[p.side]; ctx.lineCap = 'round';
      ctx.lineWidth = s * 0.34; ctx.beginPath(); ctx.moveTo(p.x - hx * s, p.y - hy * s); ctx.lineTo(p.x + hx * s * 0.9, p.y + hy * s * 0.9); ctx.stroke();
      ctx.lineWidth = s * 0.32; ctx.beginPath(); ctx.moveTo(p.x + hx * s * 0.25 - rx * s * wing, p.y + hy * s * 0.25 - ry * s * wing); ctx.lineTo(p.x + hx * s * 0.25 + rx * s * wing, p.y + hy * s * 0.25 + ry * s * wing); ctx.stroke();
      ctx.lineWidth = s * 0.22; ctx.beginPath(); ctx.moveTo(p.x - hx * s * 0.85 - rx * s * 0.42, p.y - hy * s * 0.85 - ry * s * 0.42); ctx.lineTo(p.x - hx * s * 0.85 + rx * s * 0.42, p.y - hy * s * 0.85 + ry * s * 0.42); ctx.stroke();
      ctx.lineCap = 'butt';
      if (p.kind === 'fighter') { ctx.fillStyle = '#f2ead2'; ctx.beginPath(); ctx.arc(p.x + hx * s * 0.25, p.y + hy * s * 0.25, s * 0.14, 0, 7); ctx.fill(); }
      const max = (p.kind === 'scout' ? C.SCOUT : C.FIGHTER).hp;
      if (p.hp < max) {
        const w = s * 2.2, y = p.y + s * 1.3;
        ctx.fillStyle = 'rgba(22,27,23,0.8)'; ctx.fillRect(p.x - w / 2, y, w, 3.5 * u + 2);
        ctx.fillStyle = p.hp > max * C.PLANE_LOW ? '#7fb069' : '#d8594d'; ctx.fillRect(p.x - w / 2 + 1, y + 1, (w - 2) * p.hp / max, 3.5 * u);
      }
    }
  }
  const planeState = p => {
    const max = (p.kind === 'scout' ? C.SCOUT : C.FIGHTER).hp;
    if (p.state === 'landed') return p.hp < max ? 'repairing, ready in ' + Math.ceil((max - p.hp) / max * C.PLANE_REPAIR) + ' s' + (p.next ? ', then takes off' : '') : 'ready to fly';
    if (p.state === 'returning') return 'heading home';
    if (p.target) return 'dogfighting';
    if (p.order && Math.hypot(p.x - p.order.x, p.y - p.order.y) < C.ORBIT * 1.7) return 'circling';
    return 'flying out';
  };
  function planeLabels() {
    for (const p of sim.planes) if (p.alive && p.state !== 'landed' && shown(p)) {
      const text = p.name + ' · ' + planeState(p).replace(/, then takes off/, '');
      const q = toScreen(p.x, p.y), s = Math.max(13, 10 / cam.scale) * cam.scale, by = q.y - s * 1.6 - 10;
      const w = ctx.measureText(text).width + 10;
      ctx.fillStyle = 'rgba(22,27,23,0.75)'; ctx.beginPath(); ctx.roundRect(q.x - w / 2, by - 8, w, 16, 3); ctx.fill();
      ctx.fillStyle = p.side === 0 ? '#bcd3f2' : '#f3c0b8'; ctx.textAlign = 'center'; ctx.fillText(text, q.x, by + 0.5);
    }
  }

