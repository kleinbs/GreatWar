  // FILE ui/draw-frame.js : draw(): one full frame of the battlefield, and trench handles.
  function draw(now) {
    updateFog(); spotEnemies();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#161b17'; ctx.fillRect(0, 0, cw, ch);
    ctx.save();
    ctx.translate(cw / 2, ch / 2); ctx.scale(cam.scale, cam.scale); ctx.translate(-cam.x, -cam.y);

    ctx.fillStyle = COL.field; ctx.fillRect(0, 0, C.W, C.H);
    drawTerrain();
    ctx.strokeStyle = COL.grid; ctx.lineWidth = 1 / cam.scale; ctx.beginPath();
    for (let x = 200; x < C.W; x += 200) { ctx.moveTo(x, 0); ctx.lineTo(x, C.H); }
    for (let y = 200; y < C.H; y += 200) { ctx.moveTo(0, y); ctx.lineTo(C.W, y); }
    ctx.stroke();
    drawRail();
    drawTowns(true);
    // Supply roads, with a marker at each end showing whether that side's supply still gets through.
    ctx.lineCap = 'round';
    for (const r of sim.roads) {
      ctx.beginPath();
      for (let x = 0; x <= C.W; x += 40) { const y = Sim.roadY(r, x); x ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
      ctx.strokeStyle = 'rgba(122,100,62,0.55)'; ctx.lineWidth = 9; ctx.stroke();
      ctx.strokeStyle = 'rgba(226,214,176,0.9)'; ctx.lineWidth = 4.5; ctx.stroke();
      for (const side of [0, 1]) {
        const x = side === 0 ? 0 : C.W, y = Sim.roadY(r, x), u = Math.max(13, 8 / cam.scale);
        ctx.fillStyle = COL.side[side]; ctx.strokeStyle = COL.side[side]; ctx.lineWidth = Math.max(4, 2.5 / cam.scale);
        // Filled: open to every army. Ring: one or more armies have lost it. Crossed ring: cut for all of them.
        const own = sim.armies.filter(a => a.alive && a.side === side && !a.parent && a.roads);
        const lost = own.filter(a => !a.roads.includes(r)).length;
        if (lost && lost < own.length) { ctx.fillStyle = COL.field; ctx.beginPath(); ctx.arc(x, y, u, 0, 7); ctx.fill(); ctx.stroke(); }
        else if (lost) {
          ctx.fillStyle = COL.field; ctx.beginPath(); ctx.arc(x, y, u, 0, 7); ctx.fill(); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(x - u * 0.55, y - u * 0.55); ctx.lineTo(x + u * 0.55, y + u * 0.55); ctx.moveTo(x + u * 0.55, y - u * 0.55); ctx.lineTo(x - u * 0.55, y + u * 0.55); ctx.stroke();
        } else { ctx.beginPath(); ctx.arc(x, y, u, 0, 7); ctx.fill(); }
      }
    }
    ctx.lineCap = 'butt';
    drawMarks();
    drawTracks();
    drawWorks();
    ctx.strokeStyle = COL.edge; ctx.lineWidth = 3 / cam.scale; ctx.strokeRect(0, 0, C.W, C.H);

    const dot = Math.max(1.5 / cam.scale, Math.min(3.6, 4.4 / Math.sqrt(cam.scale) * 0.5));
    // The fallen stay on the field for a while, so you can see where the fighting was.
    for (const c of sim.corpses) {
      if (c.side !== 0 && !canSee(c.x, c.y)) continue;
      const age = sim.time - c.t;
      ctx.globalAlpha = Math.max(0.18, 0.7 - age / 120);
      ctx.fillStyle = COL.dead[c.side];
      ctx.fillRect(c.x - dot / 2, c.y - dot / 2, dot, dot);
    }
    ctx.globalAlpha = 1;

    const live = sim.armies.filter(a => a.alive);
    for (const a of live) {
      if (!shown(a)) continue;
      const sel = selected.has(a.id);
      const fx = Math.cos(a.facing), fy = Math.sin(a.facing), rx = -fy, ry = fx;
      if (sel) {
        ctx.strokeStyle = COL.sel; ctx.fillStyle = 'rgba(242,194,48,0.13)'; ctx.lineWidth = 2 / cam.scale;
        if (a.mode === 'line') {
          ctx.save(); ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(242,194,48,0.30)'; ctx.lineWidth = a.depth + 26;
          ctx.beginPath();
          for (let k = 0; k <= 32; k++) {
            const s = (k / 32 - 0.5) * a.width, o = Sim.bendAt(a, s);
            const x = a.x + rx * s + fx * o, y = a.y + ry * s + fy * o;
            k ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
          }
          ctx.stroke(); ctx.restore();
        } else if (a.ranks.length) {
          ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(242,194,48,0.30)'; ctx.lineWidth = 46;
          ctx.beginPath(); ctx.moveTo(a.ranks[0].x, a.ranks[0].y);
          for (let k = 1; k < a.ranks.length; k += 2) ctx.lineTo(a.ranks[k].x, a.ranks[k].y);
          ctx.lineTo(a.ranks[0].x + 0.01, a.ranks[0].y); ctx.stroke(); ctx.restore();
        }
        if (a.order) {
          ctx.save(); ctx.strokeStyle = COL.sel; ctx.lineWidth = 1.5 / cam.scale; ctx.setLineDash([8 / cam.scale, 6 / cam.scale]);
          ctx.beginPath(); ctx.moveTo(a.x, a.y); for (const w of (a.mode === 'column' && a.order.path) || []) ctx.lineTo(w.x, w.y); ctx.lineTo(a.order.x, a.order.y); ctx.stroke(); ctx.setLineDash([]);
          ctx.beginPath();
          if (a.order.entrench) {                 // a little zigzag marks a dig-in destination
            const u = 5 / cam.scale;
            for (let k = -3; k <= 3; k++) { const x = a.order.x + (k % 2 ? u : -u), y = a.order.y + k * u * 1.4; k === -3 ? ctx.moveTo(x, y) : ctx.lineTo(x, y); }
            ctx.lineWidth = 2.5 / cam.scale;
          } else if (attackOrders.has(a.order)) {
            ctx.stroke(); ctx.beginPath(); reticle(a.order.x, a.order.y, 9 / cam.scale, 0); ctx.strokeStyle = '#e0453a'; ctx.lineWidth = 2 / cam.scale;
          } else ctx.arc(a.order.x, a.order.y, 6 / cam.scale, 0, 7);
          ctx.stroke(); ctx.restore();
        }
        const q = queue.get(a.id);
        if (q && q.length) {
          ctx.save(); ctx.strokeStyle = 'rgba(242,194,48,0.75)'; ctx.lineWidth = 1.5 / cam.scale; ctx.setLineDash([4 / cam.scale, 6 / cam.scale]);
          const from = a.order || a;
          ctx.beginPath(); ctx.moveTo(from.x, from.y); q.forEach(w => ctx.lineTo(w.x, w.y)); ctx.stroke(); ctx.setLineDash([]);
          q.forEach((w, k) => {
            ctx.beginPath(); ctx.arc(w.x, w.y, 8 / cam.scale, 0, 7); ctx.fillStyle = 'rgba(22,27,23,0.85)'; ctx.fill(); ctx.strokeStyle = COL.sel; ctx.stroke();
            ctx.fillStyle = COL.sel; ctx.font = '700 ' + (10 / cam.scale) + 'px "IBM Plex Sans", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillText(w.dig ? '⛏' : String(k + 1), w.x, w.y + 0.5 / cam.scale);
          });
          ctx.restore();
        }
      }
      if (a.mode === 'line') {
        const front = a.depth / 2 + 7;
        const cx = a.x + fx * front, cy = a.y + fy * front;
        if (a.charge) {
          drawTrench(a.charge.home, a.charge.home.entrenched ? 1 : 0, 0.55);        // the trench it left, waiting for it
        } else if (a.entrenched || a.digging || a.leaving > 0) {
          drawTrench(a, a.entrenched ? 1 : a.digging ? a.dig : 1, a.leaving > 0 ? 0.45 : 1);
          if (!a.digAt) drawFort(a, a.wire, a.bunker, a.entrenched ? 1 : 0.5);
          // Your own trench shows its strength when it is selected or stretched thin.
          if (a.side === 0 && !a.digAt) { const h = Sim.trenchHold(a); if (h < C.THIN_OK || selected.has(a.id)) { drawTrench(a, a.entrenched ? 1 : a.dig, 0.95, holdColour(h)); } }
        } else {
          ctx.strokeStyle = COL.side[a.side]; ctx.globalAlpha = 0.35; ctx.lineWidth = 1.2 / cam.scale;
          ctx.beginPath(); ctx.moveTo(cx - rx * a.width / 2, cy - ry * a.width / 2); ctx.lineTo(cx + rx * a.width / 2, cy + ry * a.width / 2); ctx.stroke();
          ctx.globalAlpha = 1;
        }
      }
      ctx.fillStyle = COL.side[a.side];
      const dots = a.dots;
      if (a.side === 0) for (let i = 0; i < dots.length; i++) ctx.fillRect(dots[i].x - dot / 2, dots[i].y - dot / 2, dot, dot);
      else for (let i = 0; i < dots.length; i++) if (canSee(dots[i].x, dots[i].y)) ctx.fillRect(dots[i].x - dot / 2, dots[i].y - dot / 2, dot, dot);

      // Rifle fire: glowing tracers towards every army it is shooting at, muzzle flashes, and dirt kicked up where rounds land.
      const atGuns = (a.gunShots || []).filter(t => a.side === 0 || spot.has(t.id));
      if ((a.firing || atGuns.length) && !paused && dots.length) {
        const tl = (a.firing ? a.targets || [] : []).map(t => sim.armies.find(b => b.id === t.id)).filter(b => b && b.alive && b.dots.length);
        if (a.firing && !tl.length && a.near && a.near.alive && a.near.dots.length) tl.push(a.near);
        // Batteries it is shooting at: aim at the camp, scattered a little.
        for (const t of atGuns) tl.push({ gunTarget: true, dots: Array.from({ length: 6 }, () => ({ x: t.t.x + (Math.random() - 0.5) * 36, y: t.t.y + (Math.random() - 0.5) * 36 })) });
        if (tl.length) {
          // Full fire only where someone is charging or going over the top. Lines trading fire in the open
          // are steadier, and two sides sitting in trenches just take the odd pot shot at each other.
          const hot = !!a.charge || tl.some(b => b.charge || b.gunTarget);
          const dugIn = q => q.entrenched || (q.digging && !q.digAt);
          const full = Math.max(2, Math.round(dots.length / 55 * (a.mode === 'line' ? a.formed : 0.25)));
          const shots = hot ? full : dugIn(a) || tl.every(dugIn) ? (Math.random() < 0.07 ? 1 : 0) : Math.max(1, Math.round(full * 0.4));
          const u = 1 / cam.scale, lw = Math.max(1.6, 1.3 * u), seg = [];
          for (let s = 0; s < shots; s++) {
            const e = tl[s % tl.length], p = dots[(Math.random() * dots.length) | 0], q = e.dots[(Math.random() * e.dots.length) | 0];
            const d = Math.hypot(q.x - p.x, q.y - p.y) || 1, len = Math.min(0.35, 55 / d), t0 = Math.random() * (1 - len), t1 = t0 + len;
            seg.push([p, q, t0, t1]);
          }
          const path = new Path2D();
          for (const [p, q, t0, t1] of seg) { path.moveTo(p.x + (q.x - p.x) * t0, p.y + (q.y - p.y) * t0); path.lineTo(p.x + (q.x - p.x) * t1, p.y + (q.y - p.y) * t1); }
          ctx.lineCap = 'round';
          ctx.strokeStyle = 'rgba(255,176,40,0.38)'; ctx.lineWidth = lw * 3.2; ctx.stroke(path);
          ctx.strokeStyle = 'rgba(255,252,215,0.95)'; ctx.lineWidth = lw; ctx.stroke(path);
          ctx.lineCap = 'butt';
          ctx.fillStyle = 'rgba(255,214,110,0.95)'; ctx.beginPath();
          for (let s = 0; s < seg.length; s += hot ? 2 : 1) { const p = seg[s][0]; ctx.moveTo(p.x + 2.6 * u, p.y); ctx.arc(p.x, p.y, 2.6 * u, 0, 7); }
          ctx.fill();
          ctx.fillStyle = 'rgba(232,222,190,0.6)'; ctx.beginPath();
          for (let s = 1; s < seg.length; s += 3) { const q = seg[s][1], jx = (Math.random() - 0.5) * 18, jy = (Math.random() - 0.5) * 18; ctx.moveTo(q.x + jx + 3 * u, q.y + jy); ctx.arc(q.x + jx, q.y + jy, 3 * u, 0, 7); }
          ctx.fill();
        }
      }
    }
    // Who is fighting whom: a marching dashed line from each firing army to its target.
    ctx.lineCap = 'butt';
    for (const a of live) if (shown(a)) for (const tg of [...((a.firing && a.targets) || []), ...(a.gunShots || [])]) {
      const q = tg.t, p = tg.s;
      let dx = q.x - p.x, dy = q.y - p.y; const L = Math.hypot(dx, dy); if (L < 20) continue;
      dx /= L; dy /= L;
      const off = (a.side === 0 ? 5 : -5) / cam.scale, px = -dy * off, py = dx * off;     // each side's arrow sits beside the other's
      const u = 1 / cam.scale, x0 = p.x + px + dx * 10, y0 = p.y + py + dy * 10, x1 = q.x + px - dx * 14, y1 = q.y + py - dy * 14;
      ctx.strokeStyle = ctx.fillStyle = a.side === 0 ? 'rgba(20,70,150,0.85)' : 'rgba(165,35,25,0.85)';
      ctx.lineWidth = 2.5 * u; ctx.setLineDash([9 * u, 6 * u]); ctx.lineDashOffset = paused ? 0 : -(now / 40) % 15 * u;
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); ctx.setLineDash([]);
      const h = 9 * u;
      ctx.beginPath(); ctx.moveTo(x1 + dx * h, y1 + dy * h); ctx.lineTo(x1 - dy * h * 0.6, y1 + dx * h * 0.6); ctx.lineTo(x1 + dy * h * 0.6, y1 - dx * h * 0.6); ctx.closePath(); ctx.fill();
    }
    drawTowns(false);
    drawConvoys();
    drawGuns(now);
    drawPlanes(now);
    drawFog();
    drawGhosts(dot);
    // Fall-back lines of the selected armies: a dashed line back to a flag where they will run to and dig in.
    for (const a of selArmies()) if (a.fallback) {
      const f = a.fallback, u = 1 / cam.scale;
      ctx.strokeStyle = 'rgba(240,200,90,0.8)'; ctx.lineWidth = 1.6 * u; ctx.setLineDash([4 * u, 7 * u]);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(f.x, f.y); ctx.stroke(); ctx.setLineDash([]);
      ctx.beginPath(); ctx.moveTo(f.x, f.y); ctx.lineTo(f.x, f.y - 26 * u); ctx.stroke();
      ctx.fillStyle = 'rgba(240,200,90,0.95)'; ctx.fillRect(f.x, f.y - 26 * u, 15 * u, 10 * u);
      ctx.font = '600 ' + 11 * u + 'px "IBM Plex Sans", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillText(a.name.replace(' Army', '') + ' fall-back' + (f.work != null ? ' (old trench)' : ''), f.x, f.y + 14 * u); ctx.textAlign = 'start';
    }
    if (armed === 'fallback' && hover) {
      const w = Sim.workAt(sim, hover.x, hover.y, 110), u = 1 / cam.scale;
      if (w && workSeen.has(w.id)) drawTrench(w, 1, 0.95, COL.sel);
      else { ctx.strokeStyle = COL.sel; ctx.lineWidth = 2 * u; ctx.beginPath(); ctx.arc(hover.x, hover.y, 14 * u, 0, 7); ctx.stroke(); }
    }
    if (armed === 'dig' && hover) { const w = Sim.workAt(sim, hover.x, hover.y); if (w && workSeen.has(w.id)) drawTrench(w, 1, 0.95, COL.sel); }
    // March and dig: show where each trench would be laid before the click.
    if (armed === 'dig' && hover) {
      const list = selArmies();
      let cx = 0, cy = 0; list.forEach(a => { cx += a.x; cy += a.y; }); cx /= list.length || 1; cy /= list.length || 1;
      for (const a of list) {
        const pv = Sim.previewDig(sim, a, hover.x + (a.x - cx), hover.y + (a.y - cy));
        if (pv) { const h = Sim.trenchHold(pv, a.dots.length); drawTrench(pv, 1, 0.9, holdColour(h)); if (h < C.THIN_OK) holdTag(pv, h); }
      }
    }
    if (drag && drag.stroke) {
      ctx.strokeStyle = COL.sel; ctx.lineWidth = 3 / cam.scale; ctx.lineJoin = 'round'; ctx.beginPath();
      drag.stroke.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.stroke();
    }
    drawPlan(now);
    // Handles for reshaping the selected trench.
    const ha = handleArmy();
    if (ha) {
      const dragging = drag && drag.handle != null && drag.army === ha;
      const b = ha.bend;
      if (dragging && drag.moved) {
        // The trench as it would be dug: gold if it can go there, a red line through the handles if the enemy is too close.
        if (drag.geom) { const h = Sim.trenchHold(drag.geom, drag.army.dots.length); drawTrench(drag.geom, 1, 0.95, holdColour(h)); holdTag(drag.geom, h); }
        else {
          ctx.strokeStyle = '#c0392b'; ctx.lineWidth = 2.5 / cam.scale; ctx.setLineDash([7 / cam.scale, 5 / cam.scale]); ctx.beginPath();
          drag.pts.forEach((p, k) => k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
          ctx.stroke(); ctx.setLineDash([]);
        }
      }
      for (let k = 0; k < b.length; k++) {
        const p = dragging ? { x: drag.pts[k].x + drag.off.x, y: drag.pts[k].y + drag.off.y } : handlePos(ha, k, b);
        ctx.beginPath(); ctx.arc(p.x, p.y, 6 / cam.scale, 0, 7);
        ctx.fillStyle = dragging && drag.handle === k ? '#fff' : COL.sel; ctx.fill();
        ctx.strokeStyle = '#3a2c08'; ctx.lineWidth = 1.5 / cam.scale; ctx.stroke();
      }
    }
    ctx.restore();

    // Labels in screen space so they stay readable at any zoom.
    ctx.font = '600 11px "IBM Plex Sans", system-ui, sans-serif'; ctx.textBaseline = 'middle';
    for (const a of live) {
      if (!shown(a)) continue;
      const own = a.side === 0;
      const tired = a.side === 0 || showEnemyNumbers ? Sim.stamina(sim, a) : 1;
      const st = [shortState(a), tired < 0.25 ? 'exhausted' : tired < 0.55 ? 'tired' : ''].filter(Boolean).join(' · ');
      let text = shortName(a);
      if (own || showEnemyNumbers) text += ' · ' + (a.dots.length * C.MEN_PER_DOT / 1000).toFixed(1) + 'k';
      if (st) text += (text ? ' · ' : '') + st;
      if (a.firing && !st) text += (text ? ' · ' : '') + 'engaged';
      if (a.hgt > 0.25) text += (text ? ' · ' : '') + '▲';
      if (a.wood > 0.3) text += (text ? ' · ' : '') + '♣';
      if (a.rear) text += (text ? ' · ' : '') + 'hit from the rear';
      else if (a.flanked) text += (text ? ' · ' : '') + 'flanked';
      if (a.short > 0.5) text += (text ? ' · ' : '') + 'cut off';
      if (!text) continue;
      const mid = a.mode === 'line' ? Sim.bendAt(a, 0) : 0;
      const p = toScreen(a.x + Math.cos(a.facing) * mid, a.y + Math.sin(a.facing) * mid);
      const off = (a.mode === 'line' ? a.depth / 2 + 16 : 20) * cam.scale + 12;
      const bx = a.mode === 'line' ? p.x - Math.cos(a.facing) * off : p.x;
      const by = a.mode === 'line' ? p.y - Math.sin(a.facing) * off : p.y - off;
      const w = ctx.measureText(text).width + 10;
      const danger = own && dangerOf(a);
      ctx.fillStyle = danger ? 'rgba(120,28,20,' + (0.78 + 0.18 * Math.sin(now / 160)) + ')' : 'rgba(22,27,23,0.82)';
      ctx.beginPath(); ctx.roundRect(bx - w / 2, by - 8, w, 16, 3); ctx.fill();
      if (danger) {                                   // a warning badge beside the label
        const r = 8, ix = bx - w / 2 - r - 3;
        ctx.fillStyle = '#d8594d'; ctx.beginPath(); ctx.arc(ix, by, r * (1 + 0.12 * Math.sin(now / 160)), 0, 7); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.font = '700 12px "IBM Plex Sans", system-ui, sans-serif'; ctx.fillText('!', ix, by + 0.5);
        ctx.font = '600 11px "IBM Plex Sans", system-ui, sans-serif';
      }
      ctx.fillStyle = danger ? '#ffe3de' : own ? '#bcd3f2' : '#f3c0b8'; ctx.textAlign = 'center';
      ctx.fillText(text, bx, by + 0.5);
      if (a.charge) {                                  // charge morale
        const mw = Math.max(w, 44);
        ctx.fillStyle = 'rgba(22,27,23,0.82)'; ctx.fillRect(bx - mw / 2, by + 10, mw, 6);
        ctx.fillStyle = a.charge.morale > 0.35 ? '#f2c230' : '#d8594d'; ctx.fillRect(bx - mw / 2 + 1, by + 11, (mw - 2) * a.charge.morale, 4);
      }
    }

    gunLabels(); planeLabels(); ghostLabels();
    drawMarkers(now);
    if (drag && drag.box) {
      ctx.strokeStyle = COL.sel; ctx.fillStyle = 'rgba(242,194,48,0.10)'; ctx.lineWidth = 1;
      const x = Math.min(drag.sx, drag.cx), y = Math.min(drag.sy, drag.cy), w = Math.abs(drag.cx - drag.sx), h = Math.abs(drag.cy - drag.sy);
      ctx.fillRect(x, y, w, h); ctx.strokeRect(x + 0.5, y + 0.5, w, h);
    }
  }

  // Trench handles: one per control point, drawn on the front of the trench.
  function handleArmy() {
    const list = selArmies();
    return list.length === 1 && list[0].bend && list[0].mode === 'line' && list[0].leaving <= 0 ? list[0] : null;
  }
  function handlePos(a, k, b) {
    const fx = Math.cos(a.facing), fy = Math.sin(a.facing);
    const lat = (k / (b.length - 1) - 0.5) * a.width, o = b[k] + a.depth / 2 + 7;
    return { x: a.x - fy * lat + fx * o, y: a.y + fx * lat + fy * o };
  }

