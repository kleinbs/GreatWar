  // FILE ui/aircraft.js : drawing aircraft and their labels.
  /* ---------- aircraft ---------- */
  const smoke = [];
  let smokeTime = 0;
  function drawPlanes(now) {
    const onePixel = 1 / cam.scale, dt = Math.max(0, sim.time - smokeTime); smokeTime = sim.time;
    // Smoke from damaged aircraft: the worse the damage, the thicker and darker the trail.
    for (const plane of sim.planes) if (plane.alive && plane.state !== 'landed' && shown(plane)) {
      const maxHp = (plane.kind === 'scout' ? C.SCOUT : C.FIGHTER).hp, damage = 1 - plane.hp / maxHp;
      if (damage < 0.08) continue;
      plane.smokeAcc = (plane.smokeAcc || 0) + dt * damage * 26;
      while (plane.smokeAcc >= 1) { plane.smokeAcc -= 1; smoke.push({ x: plane.x - Math.cos(plane.heading) * 10 + (Math.random() - 0.5) * 6, y: plane.y - Math.sin(plane.heading) * 10 + (Math.random() - 0.5) * 6, t: sim.time, d: damage }); }
    }
    while (smoke.length && sim.time - smoke[0].t > 3) smoke.shift();
    for (const q of smoke) {
      const age = sim.time - q.t; if (age < 0) continue;
      const shade = Math.round(150 - 110 * q.d);
      ctx.fillStyle = 'rgba(' + shade + ',' + shade + ',' + shade + ',' + (0.55 * (1 - age / 3) * (0.5 + q.d)).toFixed(3) + ')';
      ctx.beginPath(); ctx.arc(q.x, q.y - age * 6, 4 + age * 7 * (0.6 + q.d), 0, 7); ctx.fill();
    }
    for (const plane of sim.planes) if (plane.alive && plane.state !== 'landed' && shown(plane)) {   // one off the map for repairs is on its tile, not here
      const isSelected = selected.has(plane.id), size = Math.max(13, 10 * onePixel), headX = Math.cos(plane.heading), headY = Math.sin(plane.heading), acrossX = -headY, acrossY = headX;
      if (isSelected) {
        ctx.save(); ctx.setLineDash([10 * onePixel, 8 * onePixel]); ctx.lineWidth = 1.5 * onePixel;
        if (plane.order && plane.state === 'air') { ctx.strokeStyle = 'rgba(242,194,48,0.8)'; ctx.beginPath(); ctx.arc(plane.order.x, plane.order.y, C.ORBIT, 0, 7); ctx.stroke(); }
        if (plane.state !== 'landed') { ctx.strokeStyle = 'rgba(242,194,48,0.35)'; ctx.beginPath(); ctx.arc(plane.x, plane.y, plane.kind === 'scout' ? C.VIS_SCOUT : C.VIS_FIGHTER, 0, 7); ctx.stroke(); }
        ctx.restore();
        ctx.strokeStyle = COLOURS.sel; ctx.lineWidth = 2.5 * onePixel; ctx.beginPath(); ctx.arc(plane.x, plane.y, size * 1.5, 0, 7); ctx.stroke();
      }
      // Machine-gun fire at the aircraft it is shooting.
      if (plane.firing && !paused) {
        const q = plane.firingAt != null ? sim.planes.find(other => other.id === plane.firingAt) : plane.strafeAt;
        if (q) { ctx.strokeStyle = 'rgba(255,240,170,0.95)'; ctx.lineWidth = 1.6 * onePixel; ctx.beginPath();
          for (let k = 0; k < 3; k++) { const t0 = Math.random() * 0.7, t1 = t0 + 0.18; ctx.moveTo(plane.x + (q.x - plane.x) * t0, plane.y + (q.y - plane.y) * t0); ctx.lineTo(plane.x + (q.x - plane.x) * t1, plane.y + (q.y - plane.y) * t1); }
          ctx.stroke();
          // Strafing: bullets kicking up dust along the column.
          if (plane.firingAt == null) { ctx.fillStyle = 'rgba(200,180,140,0.6)'; for (let k = 0; k < 4; k++) { ctx.beginPath(); ctx.arc(q.x + (Math.random() - 0.5) * 30, q.y + (Math.random() - 0.5) * 30, 2.5 * onePixel, 0, 7); ctx.fill(); } } }
      }
      const air = plane.state !== 'landed';
      if (air) { ctx.fillStyle = 'rgba(20,20,20,0.18)'; ctx.beginPath(); ctx.ellipse(plane.x + 14, plane.y + 22, size * 0.9, size * 0.35, plane.heading, 0, 7); ctx.fill(); }   // shadow on the ground
      // A biplane seen from above: fuselage, wings, tail. Fighters have short wings, scouts long ones.
      const wing = plane.kind === 'scout' ? 1.25 : 0.95;
      ctx.strokeStyle = COLOURS.side[plane.side]; ctx.lineCap = 'round';
      ctx.lineWidth = size * 0.34; ctx.beginPath(); ctx.moveTo(plane.x - headX * size, plane.y - headY * size); ctx.lineTo(plane.x + headX * size * 0.9, plane.y + headY * size * 0.9); ctx.stroke();
      ctx.lineWidth = size * 0.32; ctx.beginPath(); ctx.moveTo(plane.x + headX * size * 0.25 - acrossX * size * wing, plane.y + headY * size * 0.25 - acrossY * size * wing); ctx.lineTo(plane.x + headX * size * 0.25 + acrossX * size * wing, plane.y + headY * size * 0.25 + acrossY * size * wing); ctx.stroke();
      ctx.lineWidth = size * 0.22; ctx.beginPath(); ctx.moveTo(plane.x - headX * size * 0.85 - acrossX * size * 0.42, plane.y - headY * size * 0.85 - acrossY * size * 0.42); ctx.lineTo(plane.x - headX * size * 0.85 + acrossX * size * 0.42, plane.y - headY * size * 0.85 + acrossY * size * 0.42); ctx.stroke();
      ctx.lineCap = 'butt';
      if (plane.kind === 'fighter') { ctx.fillStyle = '#f2ead2'; ctx.beginPath(); ctx.arc(plane.x + headX * size * 0.25, plane.y + headY * size * 0.25, size * 0.14, 0, 7); ctx.fill(); }
      const maxHp = (plane.kind === 'scout' ? C.SCOUT : C.FIGHTER).hp;
      if (plane.hp < maxHp) {
        const width = size * 2.2, y = plane.y + size * 1.3;
        ctx.fillStyle = 'rgba(22,27,23,0.8)'; ctx.fillRect(plane.x - width / 2, y, width, 3.5 * onePixel + 2);
        ctx.fillStyle = plane.hp > maxHp * C.PLANE_LOW ? '#7fb069' : '#d8594d'; ctx.fillRect(plane.x - width / 2 + 1, y + 1, (width - 2) * plane.hp / maxHp, 3.5 * onePixel);
      }
    }
  }
  const planeState = plane => {
    const maxHp = (plane.kind === 'scout' ? C.SCOUT : C.FIGHTER).hp;
    if (plane.state === 'landed') return plane.hp < maxHp ? 'repairing, ready in ' + Math.ceil((maxHp - plane.hp) / maxHp * C.PLANE_REPAIR) + ' s' + (plane.next ? ', then takes off' : '') : 'ready to fly';
    if (plane.state === 'returning') return 'heading home';
    if (plane.target) return 'dogfighting';
    if (plane.order && Math.hypot(plane.x - plane.order.x, plane.y - plane.order.y) < C.ORBIT * 1.7) return 'circling';
    return 'flying out';
  };
  function planeLabels() {
    for (const plane of sim.planes) if (plane.alive && plane.state !== 'landed' && shown(plane)) {
      const text = plane.name + ' · ' + planeState(plane).replace(/, then takes off/, '');
      const point = toScreen(plane.x, plane.y), size = Math.max(13, 10 / cam.scale) * cam.scale, labelY = point.y - size * 1.6 - 10;
      const width = ctx.measureText(text).width + 10;
      ctx.fillStyle = 'rgba(22,27,23,0.75)'; ctx.beginPath(); ctx.roundRect(point.x - width / 2, labelY - 8, width, 16, 3); ctx.fill();
      ctx.fillStyle = plane.side === 0 ? '#bcd3f2' : '#f3c0b8'; ctx.textAlign = 'center'; ctx.fillText(text, point.x, labelY + 0.5);
    }
  }

