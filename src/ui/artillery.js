  // FILE ui/artillery.js : drawing batteries, their camps and shell bursts.
  /* ---------- artillery ---------- */
  function drawGuns(now) {
    const u = 1 / cam.scale;
    // Shells in flight, and the flash and smoke where they burst. (Lasting craters are drawn with the ground.)
    for (const sh of sim.shells) {
      if (sh.side !== 0 && !canSee(sh.x0 + (sh.x - sh.x0) * Math.min(1, (sim.time - sh.t0) / (sh.t1 - sh.t0)), sh.y0 + (sh.y - sh.y0) * Math.min(1, (sim.time - sh.t0) / (sh.t1 - sh.t0)))) continue;
      const f = Math.min(1, (sim.time - sh.t0) / (sh.t1 - sh.t0)), L = Math.hypot(sh.x - sh.x0, sh.y - sh.y0);
      const x = sh.x0 + (sh.x - sh.x0) * f, y = sh.y0 + (sh.y - sh.y0) * f - Math.sin(Math.PI * f) * L * 0.18;
      ctx.fillStyle = 'rgba(30,28,24,0.9)'; ctx.beginPath(); ctx.arc(x, y, Math.max(2.5, 2 * u), 0, 7); ctx.fill();
    }
    for (let i = sim.impacts.length - 1; i >= 0; i--) {
      const im = sim.impacts[i], age = sim.time - im.t; if (age > 2.5) break; if (age < 0 || !canSee(im.x, im.y)) continue;
      if (age < 0.35) { const f = age / 0.35; ctx.fillStyle = 'rgba(255,214,130,' + (0.9 * (1 - f)) + ')'; ctx.beginPath(); ctx.arc(im.x, im.y, im.r * (0.4 + 0.8 * f), 0, 7); ctx.fill(); }
      const f = age / 2.5; ctx.fillStyle = 'rgba(70,68,62,' + (0.5 * (1 - f)) + ')'; ctx.beginPath(); ctx.arc(im.x, im.y - age * 14, im.r * (0.5 + 0.9 * f), 0, 7); ctx.fill();
    }
    for (const g of sim.guns) if (g.alive && shown(g)) {
      const sel = selected.has(g.id), s = Math.max(10, 7 * u), hx = Math.cos(g.heading), hy = Math.sin(g.heading);
      if (sel) {
        ctx.save(); ctx.setLineDash([10 * u, 8 * u]); ctx.lineWidth = 1.5 * u; ctx.strokeStyle = 'rgba(242,194,48,0.75)';
        ctx.beginPath(); ctx.arc(g.x, g.y, C.GUN_RANGE, 0, 7); ctx.stroke();
        ctx.strokeStyle = 'rgba(242,194,48,0.4)'; ctx.beginPath(); ctx.arc(g.x, g.y, C.GUN_MIN, 0, 7); ctx.stroke();
        if (g.order) { ctx.strokeStyle = COL.sel; ctx.beginPath(); ctx.moveTo(g.x, g.y); for (const w of g.order.path || []) ctx.lineTo(w.x, w.y); ctx.lineTo(g.order.x, g.order.y); ctx.stroke(); }
        ctx.restore();
        ctx.strokeStyle = COL.sel; ctx.lineWidth = 2.5 * u; ctx.beginPath(); ctx.arc(g.x, g.y, g.state === 'limbered' ? s * 1.6 : s * 3.2, 0, 7); ctx.stroke();
      }
      // How well it has ranged in: a ring round the spot it is shelling, the size of where its shells land.
      // It starts wide and amber and draws in, turning green, as the gunners range in. Your own batteries only.
      if (g.side === 0 && g.state === 'deployed' && g.aimPt && sim.time - (g.shotAt || -99) < 12) {
        const f = Math.min(1, g.laid / C.GUN_ZERO_TIME), r = g.aimPt.sd * 1.3 + C.GUN_BLAST * 0.5;
        const col = f >= 1 ? '72,150,70' : f > 0.5 ? '200,170,40' : '220,120,40';
        ctx.save(); ctx.strokeStyle = 'rgba(' + col + ',0.85)'; ctx.fillStyle = 'rgba(' + col + ',0.08)'; ctx.lineWidth = 2 * u; ctx.setLineDash([6 * u, 5 * u]);
        ctx.beginPath(); ctx.arc(g.aimPt.x, g.aimPt.y, r, 0, 7); ctx.fill(); ctx.stroke();
        ctx.setLineDash([]); ctx.lineWidth = 3 * u; ctx.beginPath(); ctx.arc(g.aimPt.x, g.aimPt.y, r + 6 * u, -Math.PI / 2, -Math.PI / 2 + f * Math.PI * 2); ctx.stroke();
        ctx.restore();
      }
      // Where it is shooting: a thin line to the target for your own selected guns.
      const t = g.side === 0 && sel ? g.aim || (g.state === 'deployed' && g.target) : null;
      if (t) {
        const o = t.gun != null ? sim.guns.find(q => q.id === t.gun && q.alive) : t.army != null ? sim.armies.find(q => q.id === t.army && q.alive) : t;
        if (o) { ctx.save(); ctx.strokeStyle = 'rgba(200,60,40,0.7)'; ctx.lineWidth = 1.5 * u; ctx.setLineDash([3 * u, 6 * u]); ctx.beginPath(); ctx.moveTo(g.x, g.y); ctx.lineTo(o.x, o.y); ctx.stroke(); ctx.restore();
          if (t.x != null) { ctx.strokeStyle = 'rgba(200,60,40,0.8)'; ctx.lineWidth = 2 * u; ctx.beginPath(); ctx.arc(t.x, t.y, C.GUN_BLAST, 0, 7); ctx.moveTo(t.x - 10 * u, t.y); ctx.lineTo(t.x + 10 * u, t.y); ctx.moveTo(t.x, t.y - 10 * u); ctx.lineTo(t.x, t.y + 10 * u); ctx.stroke(); } }
      }
      const up = g.state === 'deployed' || g.state === 'setup' || g.state === 'packing';
      const rx = -hy, ry = hx;
      // One field gun: carriage, wheels and barrel, in the side's colour, at (x, y) pointing along (hx, hy).
      const oneGun = (x, y, k, laid) => {
        ctx.fillStyle = '#2b2a26';
        for (const sg of [-1, 1]) { ctx.beginPath(); ctx.arc(x + rx * sg * k * 0.62, y + ry * sg * k * 0.62, k * 0.34, 0, 7); ctx.fill(); }
        ctx.strokeStyle = COL.side[g.side]; ctx.lineCap = 'round';
        ctx.lineWidth = k * 0.42; ctx.beginPath(); ctx.moveTo(x - hx * k * 0.7, y - hy * k * 0.7); ctx.lineTo(x + hx * k * (laid ? 1.35 : 0.9), y + hy * k * (laid ? 1.35 : 0.9)); ctx.stroke();
        if (!laid) { ctx.lineWidth = k * 0.25; ctx.beginPath(); ctx.moveTo(x - hx * k * 0.7, y - hy * k * 0.7); ctx.lineTo(x - hx * k * 1.6, y - hy * k * 1.6); ctx.stroke(); }   // limber pole
        ctx.lineCap = 'butt';
      };
      if (up) {
        // A gun position: an earth bank, four guns side by side, and the crews' tents and ammunition behind.
        const k = s * 0.75, n = Math.max(1, Math.ceil(4 * g.hp / C.GUN_HP));     // guns knocked out are gone from the picture
        ctx.strokeStyle = 'rgba(96,70,38,0.85)'; ctx.lineWidth = k * 0.55; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(g.x + hx * k * 1.9 - rx * k * 4, g.y + hy * k * 1.9 - ry * k * 4); ctx.quadraticCurveTo(g.x + hx * k * 2.6, g.y + hy * k * 2.6, g.x + hx * k * 1.9 + rx * k * 4, g.y + hy * k * 1.9 + ry * k * 4); ctx.stroke();
        ctx.lineCap = 'butt';
        for (const sg of [-1.4, 1.4]) {          // tents
          const tx = g.x - hx * k * 2.6 + rx * sg * k * 1.6, ty = g.y - hy * k * 2.6 + ry * sg * k * 1.6;
          ctx.fillStyle = '#cfc4a0'; ctx.strokeStyle = '#6b5f40'; ctx.lineWidth = 1 * u;
          ctx.beginPath(); ctx.moveTo(tx + hx * k * 0.9, ty + hy * k * 0.9); ctx.lineTo(tx - hx * k * 0.6 + rx * k * 0.8, ty - hy * k * 0.6 + ry * k * 0.8); ctx.lineTo(tx - hx * k * 0.6 - rx * k * 0.8, ty - hy * k * 0.6 - ry * k * 0.8); ctx.closePath(); ctx.fill(); ctx.stroke();
        }
        ctx.fillStyle = '#5a4a2a'; ctx.fillRect(g.x - hx * k * 2.6 - k * 0.4, g.y - hy * k * 2.6 - k * 0.4, k * 0.8, k * 0.8);   // shell stack
        for (let i = 0; i < 4; i++) {
          const off = (i - 1.5) * k * 2.1, x = g.x + rx * off, y = g.y + ry * off;
          if (i < n) oneGun(x, y, k, true); else { ctx.fillStyle = 'rgba(40,36,30,0.6)'; ctx.beginPath(); ctx.arc(x, y, k * 0.6, 0, 7); ctx.fill(); }
          if (i < n && g.state === 'deployed' && sim.time - (g.shotAt || -99) < 0.25) { ctx.fillStyle = 'rgba(255,230,150,0.95)'; ctx.beginPath(); ctx.arc(x + hx * k * 1.8, y + hy * k * 1.8, k * 0.5, 0, 7); ctx.fill(); }
        }
      } else oneGun(g.x, g.y, s, false);
      if (g.state === 'setup' || g.state === 'packing') {
        const f = 1 - g.t / (g.state === 'setup' ? C.GUN_SETUP : C.GUN_TEARDOWN);
        ctx.strokeStyle = COL.sel; ctx.lineWidth = 2.5 * u; ctx.beginPath(); ctx.arc(g.x, g.y, s * 3.2, -Math.PI / 2, -Math.PI / 2 + f * Math.PI * 2); ctx.stroke();
      }
      if (g.hp < C.GUN_HP) {
        const w = s * 2.4, y = g.y + s * (g.state === 'limbered' ? 1.5 : 2.9);
        ctx.fillStyle = 'rgba(22,27,23,0.8)'; ctx.fillRect(g.x - w / 2, y, w, 3.5 * u + 2);
        ctx.fillStyle = g.hp > 40 ? '#7fb069' : '#d8594d'; ctx.fillRect(g.x - w / 2 + 1, y + 1, (w - 2) * g.hp / C.GUN_HP, 3.5 * u);
      }
    }
  }
  function gunLabels() {
    for (const g of sim.guns) if (g.alive && shown(g)) {
      const rng = g.side === 0 ? (g.laid >= C.GUN_ZERO_TIME ? ' · ranged in' : ' · ranging ' + Math.round(g.laid / C.GUN_ZERO_TIME * 100) + '%') + (g.spotted && sim.time - (g.shotAt || -99) < 12 ? ' · scout spotting' : '') : '';
      const st = g.state === 'setup' ? 'unlimbering' : g.state === 'packing' ? 'limbering up' : g.state === 'deployed' ? (g.ammo < 1 ? 'out of shells' : (g.firing ? 'firing' : 'deployed') + rng) : g.order ? 'marching' : 'limbered';
      const text = g.name.replace(' Battery', ' Bty') + ' · ' + st;
      const p = toScreen(g.x, g.y), s = Math.max(10, 7 / cam.scale) * cam.scale, by = p.y - s * (g.state === 'limbered' ? 2 : 3.4) - 10;
      const w = ctx.measureText(text).width + 10;
      ctx.fillStyle = 'rgba(22,27,23,0.75)'; ctx.beginPath(); ctx.roundRect(p.x - w / 2, by - 8, w, 16, 3); ctx.fill();
      ctx.fillStyle = g.side === 0 ? '#bcd3f2' : '#f3c0b8'; ctx.textAlign = 'center'; ctx.fillText(text, p.x, by + 0.5);
    }
  }

