  // FILE ui/artillery.js : drawing batteries, their camps and shell bursts.
  /* ---------- artillery ---------- */
  function drawGuns(now) {
    const onePixel = 1 / cam.scale;
    // Shells in flight, and the flash and smoke where they burst. (Lasting craters are drawn with the ground.)
    for (const shell of sim.shells) {
      // An enemy shell comes in the view only while in sight, and only as where it is now (no start, no target).
      if (shell.x0 == null) { ctx.fillStyle = 'rgba(30,28,24,0.9)'; ctx.beginPath(); ctx.arc(shell.x, shell.y, Math.max(2.5, 2 * onePixel), 0, 7); ctx.fill(); continue; }
      if (shell.side !== mySide && !canSee(shell.x0 + (shell.x - shell.x0) * Math.min(1, (sim.time - shell.t0) / (shell.t1 - shell.t0)), shell.y0 + (shell.y - shell.y0) * Math.min(1, (sim.time - shell.t0) / (shell.t1 - shell.t0)))) continue;
      const progress = Math.min(1, (sim.time - shell.t0) / (shell.t1 - shell.t0)), flightLength = Math.hypot(shell.x - shell.x0, shell.y - shell.y0);
      const x = shell.x0 + (shell.x - shell.x0) * progress, y = shell.y0 + (shell.y - shell.y0) * progress - Math.sin(Math.PI * progress) * flightLength * 0.18;
      ctx.fillStyle = 'rgba(30,28,24,0.9)'; ctx.beginPath(); ctx.arc(x, y, Math.max(2.5, 2 * onePixel), 0, 7); ctx.fill();
    }
    // Newest last; a crater first seen long after it was made is added late, so look back a little way, not just to the first old one.
    for (let i = sim.impacts.length - 1; i >= Math.max(0, sim.impacts.length - 300); i--) {
      const impact = sim.impacts[i], age = sim.time - impact.t; if (age > 2.5 || age < 0 || !canSee(impact.x, impact.y)) continue;
      if (age < 0.35) { const progress = age / 0.35; ctx.fillStyle = 'rgba(255,214,130,' + (0.9 * (1 - progress)) + ')'; ctx.beginPath(); ctx.arc(impact.x, impact.y, impact.r * (0.4 + 0.8 * progress), 0, 7); ctx.fill(); }
      const progress = age / 2.5; ctx.fillStyle = 'rgba(70,68,62,' + (0.5 * (1 - progress)) + ')'; ctx.beginPath(); ctx.arc(impact.x, impact.y - age * 14, impact.r * (0.5 + 0.9 * progress), 0, 7); ctx.fill();
    }
    for (const gun of sim.guns) if (gun.alive && shown(gun)) {
      const isSelected = selected.has(gun.id), size = Math.max(10, 7 * onePixel), headX = Math.cos(gun.heading), headY = Math.sin(gun.heading);
      if (isSelected) {
        ctx.save(); ctx.setLineDash([10 * onePixel, 8 * onePixel]); ctx.lineWidth = 1.5 * onePixel; ctx.strokeStyle = 'rgba(242,194,48,0.75)';
        ctx.beginPath(); ctx.arc(gun.x, gun.y, C.GUN_RANGE, 0, 7); ctx.stroke();
        // (12-08) On a hill: a second, dashed ring for how far it reaches over low ground.
        const lowReach = Sim.gunRange(sim, gun, -9999, -9999);
        if (lowReach > C.GUN_RANGE + 20) { ctx.save(); ctx.setLineDash([3 * onePixel, 7 * onePixel]); ctx.strokeStyle = 'rgba(242,194,48,0.55)'; ctx.beginPath(); ctx.arc(gun.x, gun.y, lowReach, 0, 7); ctx.stroke(); ctx.restore(); }
        ctx.strokeStyle = 'rgba(242,194,48,0.4)'; ctx.beginPath(); ctx.arc(gun.x, gun.y, C.GUN_MIN, 0, 7); ctx.stroke();
        if (gun.order) { ctx.strokeStyle = COLOURS.sel; ctx.beginPath(); ctx.moveTo(gun.x, gun.y); for (const w of gun.order.path || []) ctx.lineTo(w.x, w.y); ctx.lineTo(gun.order.x, gun.order.y); ctx.stroke(); }
        ctx.restore();
        ctx.strokeStyle = COLOURS.sel; ctx.lineWidth = 2.5 * onePixel; ctx.beginPath(); ctx.arc(gun.x, gun.y, gun.state === 'limbered' ? size * 1.6 : size * 3.2, 0, 7); ctx.stroke();
      }
      // How well it has ranged in: a ring round the spot it is shelling, the size of where its shells land.
      // It starts wide and amber and draws in, turning green, as the gunners range in. Your own batteries only.
      if (gun.side === mySide && gun.state === 'deployed' && gun.aimSpot && sim.time - (gun.shotAt || -99) < 12) {
        const progress = Math.min(1, gun.laid / C.GUN_ZERO_TIME), ringRadius = gun.aimSpot.scatter * 1.3 + C.GUN_BLAST * 0.5;
        const colour = progress >= 1 ? '72,150,70' : progress > 0.5 ? '200,170,40' : '220,120,40';
        ctx.save(); ctx.strokeStyle = 'rgba(' + colour + ',0.85)'; ctx.fillStyle = 'rgba(' + colour + ',0.08)'; ctx.lineWidth = 2 * onePixel; ctx.setLineDash([6 * onePixel, 5 * onePixel]);
        ctx.beginPath(); ctx.arc(gun.aimSpot.x, gun.aimSpot.y, ringRadius, 0, 7); ctx.fill(); ctx.stroke();
        ctx.setLineDash([]); ctx.lineWidth = 3 * onePixel; ctx.beginPath(); ctx.arc(gun.aimSpot.x, gun.aimSpot.y, ringRadius + 6 * onePixel, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2); ctx.stroke();
        ctx.restore();
      }
      // Where it is shooting: a thin line to the target for your own selected guns.
      const target = gun.side === mySide && isSelected ? gun.aim || (gun.state === 'deployed' && gun.target) : null;
      if (target) {
        const aimedAt = target.gun != null ? sim.guns.find(candidate => candidate.id === target.gun && candidate.alive) : target.army != null ? sim.armies.find(candidate => candidate.id === target.army && candidate.alive) : target.train != null ? sim.trains.find(candidate => candidate.id === target.train && candidate.alive) : target;
        if (aimedAt) { ctx.save(); ctx.strokeStyle = 'rgba(200,60,40,0.7)'; ctx.lineWidth = 1.5 * onePixel; ctx.setLineDash([3 * onePixel, 6 * onePixel]); ctx.beginPath(); ctx.moveTo(gun.x, gun.y); ctx.lineTo(aimedAt.x, aimedAt.y); ctx.stroke(); ctx.restore();
          if (target.x != null) { ctx.strokeStyle = 'rgba(200,60,40,0.8)'; ctx.lineWidth = 2 * onePixel; ctx.beginPath(); ctx.arc(target.x, target.y, C.GUN_BLAST, 0, 7); ctx.moveTo(target.x - 10 * onePixel, target.y); ctx.lineTo(target.x + 10 * onePixel, target.y); ctx.moveTo(target.x, target.y - 10 * onePixel); ctx.lineTo(target.x, target.y + 10 * onePixel); ctx.stroke(); } }
      }
      const emplaced = gun.state === 'deployed' || gun.state === 'setup' || gun.state === 'packing';
      const acrossX = -headY, acrossY = headX;
      // One field gun: carriage, wheels and barrel, in the side's colour, at (x, y) pointing along (hx, hy).
      const oneGun = (x, y, size, laid) => {
        ctx.fillStyle = '#2b2a26';
        for (const sign of [-1, 1]) { ctx.beginPath(); ctx.arc(x + acrossX * sign * size * 0.62, y + acrossY * sign * size * 0.62, size * 0.34, 0, 7); ctx.fill(); }
        ctx.strokeStyle = COLOURS.side[gun.side]; ctx.lineCap = 'round';
        ctx.lineWidth = size * 0.42; ctx.beginPath(); ctx.moveTo(x - headX * size * 0.7, y - headY * size * 0.7); ctx.lineTo(x + headX * size * (laid ? 1.35 : 0.9), y + headY * size * (laid ? 1.35 : 0.9)); ctx.stroke();
        if (!laid) { ctx.lineWidth = size * 0.25; ctx.beginPath(); ctx.moveTo(x - headX * size * 0.7, y - headY * size * 0.7); ctx.lineTo(x - headX * size * 1.6, y - headY * size * 1.6); ctx.stroke(); }   // limber pole
        ctx.lineCap = 'butt';
      };
      if (emplaced) {
        // A gun position: an earth bank, four guns side by side, and the crews' tents and ammunition behind.
        const gunSize = size * 0.75, gunsLeft = Math.max(1, Math.ceil(4 * gun.hp / C.GUN_HP));     // guns knocked out are gone from the picture
        ctx.strokeStyle = 'rgba(96,70,38,0.85)'; ctx.lineWidth = gunSize * 0.55; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(gun.x + headX * gunSize * 1.9 - acrossX * gunSize * 4, gun.y + headY * gunSize * 1.9 - acrossY * gunSize * 4); ctx.quadraticCurveTo(gun.x + headX * gunSize * 2.6, gun.y + headY * gunSize * 2.6, gun.x + headX * gunSize * 1.9 + acrossX * gunSize * 4, gun.y + headY * gunSize * 1.9 + acrossY * gunSize * 4); ctx.stroke();
        ctx.lineCap = 'butt';
        for (const sign of [-1.4, 1.4]) {          // tents
          const tentX = gun.x - headX * gunSize * 2.6 + acrossX * sign * gunSize * 1.6, tentY = gun.y - headY * gunSize * 2.6 + acrossY * sign * gunSize * 1.6;
          ctx.fillStyle = '#cfc4a0'; ctx.strokeStyle = '#6b5f40'; ctx.lineWidth = 1 * onePixel;
          ctx.beginPath(); ctx.moveTo(tentX + headX * gunSize * 0.9, tentY + headY * gunSize * 0.9); ctx.lineTo(tentX - headX * gunSize * 0.6 + acrossX * gunSize * 0.8, tentY - headY * gunSize * 0.6 + acrossY * gunSize * 0.8); ctx.lineTo(tentX - headX * gunSize * 0.6 - acrossX * gunSize * 0.8, tentY - headY * gunSize * 0.6 - acrossY * gunSize * 0.8); ctx.closePath(); ctx.fill(); ctx.stroke();
        }
        ctx.fillStyle = '#5a4a2a'; ctx.fillRect(gun.x - headX * gunSize * 2.6 - gunSize * 0.4, gun.y - headY * gunSize * 2.6 - gunSize * 0.4, gunSize * 0.8, gunSize * 0.8);   // shell stack
        for (let i = 0; i < 4; i++) {
          const offset = (i - 1.5) * gunSize * 2.1, x = gun.x + acrossX * offset, y = gun.y + acrossY * offset;
          if (i < gunsLeft) oneGun(x, y, gunSize, true); else { ctx.fillStyle = 'rgba(40,36,30,0.6)'; ctx.beginPath(); ctx.arc(x, y, gunSize * 0.6, 0, 7); ctx.fill(); }
          if (i < gunsLeft && gun.state === 'deployed' && sim.time - (gun.shotAt || -99) < 0.25) { ctx.fillStyle = 'rgba(255,230,150,0.95)'; ctx.beginPath(); ctx.arc(x + headX * gunSize * 1.8, y + headY * gunSize * 1.8, gunSize * 0.5, 0, 7); ctx.fill(); }
        }
      } else oneGun(gun.x, gun.y, size, false);
      if (gun.state === 'setup' || gun.state === 'packing') {
        const progress = 1 - gun.t / (gun.state === 'setup' ? C.GUN_SETUP : C.GUN_TEARDOWN);
        ctx.strokeStyle = COLOURS.sel; ctx.lineWidth = 2.5 * onePixel; ctx.beginPath(); ctx.arc(gun.x, gun.y, size * 3.2, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2); ctx.stroke();
      }
      // (12-08) Shell meter beside your own batteries: brass when stocked, red when nearly out, glowing during a storm of steel.
      if (gun.side === mySide) {
        const meterH = size * 4.6, meterW = Math.max(5 * onePixel, size * 0.75), meterX = gun.x + size * (gun.state === 'limbered' ? 2 : 4.4), meterY = gun.y - meterH / 2, share = Math.max(0, Math.min(1, gun.ammo / C.GUN_AMMO));
        const stormNow = Sim.storming(sim, gun);
        if (stormNow) { ctx.fillStyle = 'rgba(255,170,60,' + (0.35 + 0.25 * Math.sin(now / 90)) + ')'; ctx.fillRect(meterX - meterW, meterY - meterW, meterW * 3, meterH + meterW * 2); }
        ctx.fillStyle = 'rgba(22,27,23,0.85)'; ctx.fillRect(meterX, meterY, meterW, meterH);
        ctx.fillStyle = share < 0.15 ? '#d8594d' : share < 0.4 ? '#e0a040' : '#d9b54a';
        ctx.fillRect(meterX + onePixel, meterY + (meterH - 2 * onePixel) * (1 - share) + onePixel, meterW - 2 * onePixel, (meterH - 2 * onePixel) * share);
        ctx.strokeStyle = 'rgba(230,220,190,0.55)'; ctx.lineWidth = onePixel; ctx.strokeRect(meterX, meterY, meterW, meterH);
      }
      if (gun.hp < C.GUN_HP) {
        const w = size * 2.4, y = gun.y + size * (gun.state === 'limbered' ? 1.5 : 2.9);
        ctx.fillStyle = 'rgba(22,27,23,0.8)'; ctx.fillRect(gun.x - w / 2, y, w, 3.5 * onePixel + 2);
        ctx.fillStyle = gun.hp > 40 ? '#7fb069' : '#d8594d'; ctx.fillRect(gun.x - w / 2 + 1, y + 1, (w - 2) * gun.hp / C.GUN_HP, 3.5 * onePixel);
      }
    }
  }
  function gunLabels() {
    for (const gun of sim.guns) if (gun.alive && shown(gun)) {
      const rangingText = gun.side === mySide ? (gun.laid >= C.GUN_ZERO_TIME ? ' · ranged in' : ' · ranging ' + Math.round(gun.laid / C.GUN_ZERO_TIME * 100) + '%') + (gun.spotted && sim.time - (gun.shotAt || -99) < 12 ? ' · scout spotting' : '') : '';
      const status = gun.state === 'setup' ? 'unlimbering' : gun.state === 'packing' ? 'limbering up' : gun.state === 'deployed' ? (gun.ammo < 1 ? 'out of shells' : Sim.storming(sim, gun) ? 'STORM OF STEEL' : (gun.firing ? 'firing' : 'deployed') + rangingText) : gun.order ? 'marching' : 'limbered';
      const text = gun.name.replace(' Battery', ' Bty') + ' · ' + status;
      const point = toScreen(gun.x, gun.y), size = Math.max(10, 7 / cam.scale) * cam.scale, labelY = point.y - size * (gun.state === 'limbered' ? 2 : 3.4) - 10;
      const width = ctx.measureText(text).width + 10;
      ctx.fillStyle = 'rgba(22,27,23,0.75)'; ctx.beginPath(); ctx.roundRect(point.x - width / 2, labelY - 8, width, 16, 3); ctx.fill();
      ctx.fillStyle = gun.side === 0 ? '#bcd3f2' : '#f3c0b8'; ctx.textAlign = 'center'; ctx.fillText(text, point.x, labelY + 0.5);
      badgeBesideLabel(gun, point.x, width, labelY);
    }
  }

