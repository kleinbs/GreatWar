  // FILE ui/draw-frame.js : draw(): one full frame of the battlefield, and trench handles.
  function draw(now) {
    updateFog(); spotEnemies();
    ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    ctx.fillStyle = '#161b17'; ctx.fillRect(0, 0, viewWidth, viewHeight);
    ctx.save();
    ctx.translate(viewWidth / 2, viewHeight / 2); ctx.scale(cam.scale, cam.scale); ctx.translate(-cam.x, -cam.y);

    ctx.fillStyle = COLOURS.field; ctx.fillRect(0, 0, C.W, C.H);
    drawTerrain();
    ctx.strokeStyle = COLOURS.grid; ctx.lineWidth = 1 / cam.scale; ctx.beginPath();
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
        const x = side === 0 ? 0 : C.W, y = Sim.roadY(r, x), size = Math.max(13, 8 / cam.scale);
        ctx.fillStyle = COLOURS.side[side]; ctx.strokeStyle = COLOURS.side[side]; ctx.lineWidth = Math.max(4, 2.5 / cam.scale);
        // Filled: open to every army. Ring: one or more armies have lost it. Crossed ring: cut for all of them.
        const own = sim.armies.filter(army => army.alive && army.side === side && !army.parent && army.roads);
        const lost = own.filter(army => !army.roads.includes(r)).length;
        if (lost && lost < own.length) { ctx.fillStyle = COLOURS.field; ctx.beginPath(); ctx.arc(x, y, size, 0, 7); ctx.fill(); ctx.stroke(); }
        else if (lost) {
          ctx.fillStyle = COLOURS.field; ctx.beginPath(); ctx.arc(x, y, size, 0, 7); ctx.fill(); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(x - size * 0.55, y - size * 0.55); ctx.lineTo(x + size * 0.55, y + size * 0.55); ctx.moveTo(x + size * 0.55, y - size * 0.55); ctx.lineTo(x - size * 0.55, y + size * 0.55); ctx.stroke();
        } else { ctx.beginPath(); ctx.arc(x, y, size, 0, 7); ctx.fill(); }
      }
    }
    ctx.lineCap = 'butt';
    drawLanes();
    drawBreaks();
    drawCutRoads(now);
    drawBridges();
    drawMarks();
    drawTracks();
    drawWorks();
    drawJobs();
    drawDepotState();
    ctx.strokeStyle = COLOURS.edge; ctx.lineWidth = 3 / cam.scale; ctx.strokeRect(0, 0, C.W, C.H);

    const dot = Math.max(1.5 / cam.scale, Math.min(3.6, 4.4 / Math.sqrt(cam.scale) * 0.5));
    // The fallen stay on the field for a while, so you can see where the fighting was.
    for (const corpse of sim.corpses) {
      if (corpse.side !== mySide && !canSee(corpse.x, corpse.y)) continue;
      const age = sim.time - corpse.t;
      ctx.globalAlpha = Math.max(0.18, 0.7 - age / 120);
      ctx.fillStyle = COLOURS.dead[corpse.side];
      ctx.fillRect(corpse.x - dot / 2, corpse.y - dot / 2, dot, dot);
    }
    ctx.globalAlpha = 1;

    const live = sim.armies.filter(army => army.alive);
    for (const army of live) {
      if (!shown(army)) continue;
      const isSelected = selected.has(army.id);
      const faceX = Math.cos(army.facing), faceY = Math.sin(army.facing), sideX = -faceY, sideY = faceX;
      if (isSelected) {
        ctx.strokeStyle = COLOURS.sel; ctx.fillStyle = 'rgba(242,194,48,0.13)'; ctx.lineWidth = 2 / cam.scale;
        if (army.mode === 'line') {
          ctx.save(); ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(242,194,48,0.30)'; ctx.lineWidth = army.depth + 26;
          ctx.beginPath();
          for (let k = 0; k <= 32; k++) {
            const s = (k / 32 - 0.5) * army.width, bendOffset = Sim.bendAt(army, s);
            const x = army.x + sideX * s + faceX * bendOffset, y = army.y + sideY * s + faceY * bendOffset;
            k ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
          }
          ctx.stroke(); ctx.restore();
        } else if (army.ranks.length) {
          ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(242,194,48,0.30)'; ctx.lineWidth = 46;
          ctx.beginPath(); ctx.moveTo(army.ranks[0].x, army.ranks[0].y);
          for (let k = 1; k < army.ranks.length; k += 2) ctx.lineTo(army.ranks[k].x, army.ranks[k].y);
          ctx.lineTo(army.ranks[0].x + 0.01, army.ranks[0].y); ctx.stroke(); ctx.restore();
        }
        if (army.order) {
          ctx.save(); ctx.strokeStyle = COLOURS.sel; ctx.lineWidth = 1.5 / cam.scale; ctx.setLineDash([8 / cam.scale, 6 / cam.scale]);
          ctx.beginPath(); ctx.moveTo(army.x, army.y); for (const w of (army.mode === 'column' && army.order.path) || []) ctx.lineTo(w.x, w.y); ctx.lineTo(army.order.x, army.order.y); ctx.stroke(); ctx.setLineDash([]);
          ctx.beginPath();
          if (army.order.entrench) {                 // a little zigzag marks a dig-in destination
            const size = 5 / cam.scale;
            for (let k = -3; k <= 3; k++) { const x = army.order.x + (k % 2 ? size : -size), y = army.order.y + k * size * 1.4; k === -3 ? ctx.moveTo(x, y) : ctx.lineTo(x, y); }
            ctx.lineWidth = 2.5 / cam.scale;
          } else if (attackOrders.has(army.order)) {
            ctx.stroke(); ctx.beginPath(); reticle(army.order.x, army.order.y, 9 / cam.scale, 0); ctx.strokeStyle = '#e0453a'; ctx.lineWidth = 2 / cam.scale;
          } else ctx.arc(army.order.x, army.order.y, 6 / cam.scale, 0, 7);
          ctx.stroke(); ctx.restore();
        }
        const q = queue.get(army.id);
        if (q && q.length) {
          ctx.save(); ctx.strokeStyle = 'rgba(242,194,48,0.75)'; ctx.lineWidth = 1.5 / cam.scale; ctx.setLineDash([4 / cam.scale, 6 / cam.scale]);
          const from = army.order || army;
          ctx.beginPath(); ctx.moveTo(from.x, from.y); q.forEach(w => ctx.lineTo(w.x, w.y)); ctx.stroke(); ctx.setLineDash([]);
          q.forEach((w, k) => {
            ctx.beginPath(); ctx.arc(w.x, w.y, 8 / cam.scale, 0, 7); ctx.fillStyle = 'rgba(22,27,23,0.85)'; ctx.fill(); ctx.strokeStyle = COLOURS.sel; ctx.stroke();
            ctx.fillStyle = COLOURS.sel; ctx.font = '700 ' + (10 / cam.scale) + 'px "IBM Plex Sans", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillText(w.dig ? '⛏' : String(k + 1), w.x, w.y + 0.5 / cam.scale);
          });
          ctx.restore();
        }
      }
      if (army.mode === 'line') {
        const front = army.depth / 2 + 7;
        const cx = army.x + faceX * front, cy = army.y + faceY * front;
        if (army.charge) {
          drawTrench(army.charge.home, army.charge.home.entrenched ? 1 : 0, 0.55);        // the trench it left, waiting for it
        } else if (army.entrenched || army.digging || army.leaving > 0) {
          drawTrench(army, army.entrenched ? 1 : army.digging ? army.dig : 1, army.leaving > 0 ? 0.45 : 1);
          if (!army.digAt) drawFort(army, army.entrenched ? 1 : 0.5);
          if (!army.digAt && army.machineGuns) drawGunPits(army, army.entrenched ? 1 : 0.5);
          // Your own trench shows its strength when it is selected or stretched thin.
          if (army.side === mySide && !army.digAt) { const h = Sim.trenchHold(army); if (h < C.THIN_OK || selected.has(army.id)) { drawTrench(army, army.entrenched ? 1 : army.dig, 0.95, holdColour(h)); } }
        } else {
          ctx.strokeStyle = COLOURS.side[army.side]; ctx.globalAlpha = 0.35; ctx.lineWidth = 1.2 / cam.scale;
          ctx.beginPath(); ctx.moveTo(cx - sideX * army.width / 2, cy - sideY * army.width / 2); ctx.lineTo(cx + sideX * army.width / 2, cy + sideY * army.width / 2); ctx.stroke();
          ctx.globalAlpha = 1;
        }
      }
      // A teammate's army is drawn a shade lighter than your own, so you can tell whose men are whose.
      ctx.fillStyle = armyColour(army);   // the nation's colour; a second commander's units in its alternate
      const dots = army.dots;
      if (army.side === mySide) for (let i = 0; i < dots.length; i++) ctx.fillRect(dots[i].x - dot / 2, dots[i].y - dot / 2, dot, dot);
      else for (let i = 0; i < dots.length; i++) if (canSee(dots[i].x, dots[i].y)) ctx.fillRect(dots[i].x - dot / 2, dots[i].y - dot / 2, dot, dot);

      // Rifle fire: glowing tracers towards every army it is shooting at, muzzle flashes, and dirt kicked up where rounds land.
      const shotsAtGuns = (army.gunShots || []).filter(target => army.side === mySide || spottedIds.has(target.id));
      if ((army.firing || shotsAtGuns.length) && !paused && dots.length) {
        const targets = (army.firing ? army.targets || [] : []).map(target => sim.armies.find(b => b.id === target.id)).filter(b => b && b.alive && b.dots.length);
        if (army.firing && !targets.length && army.near && army.near.alive && army.near.dots.length) targets.push(army.near);
        // Batteries it is shooting at: aim at the camp, scattered a little.
        for (const target of shotsAtGuns) targets.push({ gunTarget: true, dots: Array.from({ length: 6 }, () => ({ x: target.t.x + (Math.random() - 0.5) * 36, y: target.t.y + (Math.random() - 0.5) * 36 })) });
        if (targets.length) {
          // Full fire only where someone is charging or going over the top. Lines trading fire in the open
          // are steadier, and two sides sitting in trenches just take the odd pot shot at each other.
          const heavyFire = !!army.charge || targets.some(b => b.charge || b.gunTarget);
          const dugIn = unit => unit.entrenched || (unit.digging && !unit.digAt);
          const fullShots = Math.max(2, Math.round(dots.length / 55 * (army.mode === 'line' ? army.formed : 0.25)));
          const shots = heavyFire ? fullShots : dugIn(army) || targets.every(dugIn) ? (Math.random() < 0.07 ? 1 : 0) : Math.max(1, Math.round(fullShots * 0.4));
          const size = 1 / cam.scale, tracerWidth = Math.max(1.6, 1.3 * size), tracers = [];
          for (let s = 0; s < shots; s++) {
            const enemy = targets[s % targets.length], point = dots[(Math.random() * dots.length) | 0], q = enemy.dots[(Math.random() * enemy.dots.length) | 0];
            const dist = Math.hypot(q.x - point.x, q.y - point.y) || 1, tracerLength = Math.min(0.35, 55 / dist), t0 = Math.random() * (1 - tracerLength), t1 = t0 + tracerLength;
            tracers.push([point, q, t0, t1]);
          }
          const path = new Path2D();
          for (const [point, q, t0, t1] of tracers) { path.moveTo(point.x + (q.x - point.x) * t0, point.y + (q.y - point.y) * t0); path.lineTo(point.x + (q.x - point.x) * t1, point.y + (q.y - point.y) * t1); }
          ctx.lineCap = 'round';
          ctx.strokeStyle = 'rgba(255,176,40,0.38)'; ctx.lineWidth = tracerWidth * 3.2; ctx.stroke(path);
          ctx.strokeStyle = 'rgba(255,252,215,0.95)'; ctx.lineWidth = tracerWidth; ctx.stroke(path);
          ctx.lineCap = 'butt';
          ctx.fillStyle = 'rgba(255,214,110,0.95)'; ctx.beginPath();
          for (let s = 0; s < tracers.length; s += heavyFire ? 2 : 1) { const point = tracers[s][0]; ctx.moveTo(point.x + 2.6 * size, point.y); ctx.arc(point.x, point.y, 2.6 * size, 0, 7); }
          ctx.fill();
          ctx.fillStyle = 'rgba(232,222,190,0.6)'; ctx.beginPath();
          for (let s = 1; s < tracers.length; s += 3) { const q = tracers[s][1], jitterX = (Math.random() - 0.5) * 18, jitterY = (Math.random() - 0.5) * 18; ctx.moveTo(q.x + jitterX + 3 * size, q.y + jitterY); ctx.arc(q.x + jitterX, q.y + jitterY, 3 * size, 0, 7); }
          ctx.fill();
        }
      }
    }
    for (const army of live) if (shown(army) && army.machineGuns) drawGunFire(army);
    // Who is fighting whom: a marching dashed line from each firing army to its target.
    ctx.lineCap = 'butt';
    for (const army of live) if (shown(army)) for (const shot of [...((army.firing && army.targets) || []), ...(army.gunShots || [])]) {
      const q = shot.t, point = shot.s;
      let dx = q.x - point.x, dy = q.y - point.y; const lineLength = Math.hypot(dx, dy); if (lineLength < 20) continue;
      dx /= lineLength; dy /= lineLength;
      const offset = (army.side === 0 ? 5 : -5) / cam.scale, px = -dy * offset, py = dx * offset;     // each side's arrow sits beside the other's
      const size = 1 / cam.scale, x0 = point.x + px + dx * 10, y0 = point.y + py + dy * 10, x1 = q.x + px - dx * 14, y1 = q.y + py - dy * 14;
      ctx.strokeStyle = ctx.fillStyle = army.side === 0 ? 'rgba(20,70,150,0.85)' : 'rgba(165,35,25,0.85)';
      ctx.lineWidth = 2.5 * size; ctx.setLineDash([9 * size, 6 * size]); ctx.lineDashOffset = paused ? 0 : -(now / 40) % 15 * size;
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); ctx.setLineDash([]);
      const h = 9 * size;
      ctx.beginPath(); ctx.moveTo(x1 + dx * h, y1 + dy * h); ctx.lineTo(x1 - dy * h * 0.6, y1 + dx * h * 0.6); ctx.lineTo(x1 + dy * h * 0.6, y1 - dx * h * 0.6); ctx.closePath(); ctx.fill();
    }
    drawTowns(false);
    drawConvoys();
    drawGuns(now);
    drawPlanes(now);
    drawFog();
    drawGhosts(dot);
    // Fall-back lines of the selected armies: a dashed line back to a flag where they will run to and dig in.
    for (const army of selectedArmies()) if (army.fallback) {
      const fallback = army.fallback, size = 1 / cam.scale;
      ctx.strokeStyle = 'rgba(240,200,90,0.8)'; ctx.lineWidth = 1.6 * size; ctx.setLineDash([4 * size, 7 * size]);
      ctx.beginPath(); ctx.moveTo(army.x, army.y); ctx.lineTo(fallback.x, fallback.y); ctx.stroke(); ctx.setLineDash([]);
      ctx.beginPath(); ctx.moveTo(fallback.x, fallback.y); ctx.lineTo(fallback.x, fallback.y - 26 * size); ctx.stroke();
      ctx.fillStyle = 'rgba(240,200,90,0.95)'; ctx.fillRect(fallback.x, fallback.y - 26 * size, 15 * size, 10 * size);
      ctx.font = '600 ' + 11 * size + 'px "IBM Plex Sans", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillText(army.name.replace(' Army', '') + ' fall-back' + (fallback.work != null ? ' (old trench)' : ''), fallback.x, fallback.y + 14 * size); ctx.textAlign = 'start';
    }
    if (armed === 'fallback' && hover) {
      const w = Sim.workAt(sim, hover.x, hover.y, 110), size = 1 / cam.scale;
      if (w) drawTrench(w, 1, 0.95, COLOURS.sel);
      else { ctx.strokeStyle = COLOURS.sel; ctx.lineWidth = 2 * size; ctx.beginPath(); ctx.arc(hover.x, hover.y, 14 * size, 0, 7); ctx.stroke(); }
    }
    drawJobPreview();
    // (12-24) Engineers selected, hovering one of your armies in its trench: light it up, a right click (or a click with Join armed) sends them in.
    if ((!armed || armed === 'join') && hover && !drag) {
      const host = joinTarget(hover);
      if (host && host.body && host.body.length > 1) {
        const size = 1 / cam.scale;
        ctx.strokeStyle = 'rgba(255,226,120,0.35)'; ctx.lineWidth = 16 * size; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
        ctx.beginPath(); host.body.forEach((point, k) => k ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y)); ctx.stroke(); ctx.lineCap = 'butt';
        const label = Sim.closestOnLine(host, hover.x, hover.y), text = (armed ? 'Click' : 'Right click') + ': engineers join this trench';
        ctx.font = '600 ' + 12 * size + 'px "IBM Plex Sans", system-ui, sans-serif'; ctx.textAlign = 'center';
        ctx.lineWidth = 3 * size; ctx.strokeStyle = 'rgba(20,18,12,0.85)'; ctx.strokeText(text, label.x, label.y + 44 * size);
        ctx.fillStyle = '#fff2b0'; ctx.fillText(text, label.x, label.y + 44 * size); ctx.textAlign = 'start';
      }
    }
    // Hovering an empty old trench with armies selected: light it up, a right click occupies it.
    updateOccupyCursor();
    if (!armed && hover && !drag) {
      const work = occupyTarget(hover);
      if (work) {
        const size = 1 / cam.scale;
        ctx.strokeStyle = 'rgba(255,226,120,0.35)'; ctx.lineWidth = 16 * size; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
        ctx.beginPath(); trenchPoints(work, 1).forEach((point, k) => k ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y)); ctx.stroke(); ctx.lineCap = 'butt';
        drawTrench(work, 1, 0.95, COLOURS.sel);
        const label = Sim.closestOnLine(work, hover.x, hover.y);
        ctx.font = '600 ' + 12 * size + 'px "IBM Plex Sans", system-ui, sans-serif'; ctx.textAlign = 'center';
        ctx.lineWidth = 3 * size; ctx.strokeStyle = 'rgba(20,18,12,0.85)'; ctx.strokeText('Right click: occupy trench', label.x, label.y - 34 * size);
        ctx.fillStyle = '#fff2b0'; ctx.fillText('Right click: occupy trench', label.x, label.y - 34 * size); ctx.textAlign = 'start';
      }
    }
    if (armed === 'dig' && hover) { const w = Sim.workAt(sim, hover.x, hover.y); if (w) drawTrench(w, 1, 0.95, COLOURS.sel); }
    // March and dig: show where each trench would be laid before the click.
    if (armed === 'dig' && hover) {
      const list = selectedArmies();
      let cx = 0, cy = 0; list.forEach(army => { cx += army.x; cy += army.y; }); cx /= list.length || 1; cy /= list.length || 1;
      for (const army of list) {
        const preview = Sim.previewDig(sim, army, hover.x + (army.x - cx), hover.y + (army.y - cy));
        if (preview) { const h = Sim.trenchHold(preview, army.dots.length); drawTrench(preview, 1, 0.9, holdColour(h)); if (h < C.THIN_OK) holdTag(preview, h); }
      }
    }
    if (drag && drag.stroke) {
      ctx.strokeStyle = COLOURS.sel; ctx.lineWidth = 3 / cam.scale; ctx.lineJoin = 'round'; ctx.beginPath();
      drag.stroke.forEach((point, i) => i ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y)); ctx.stroke();
      // Where an end of the stroke will snap onto another of your trenches (the stroke is drawn a little in front of the line).
      const front = drag.army.depth / 2 + 7, back = point => ({ x: point.x - Math.cos(drag.army.facing) * front, y: point.y - Math.sin(drag.army.facing) * front });
      const joins = [drag.stroke[0], drag.stroke[drag.stroke.length - 1]].map(point => { const end = back(point); return Sim.trenchEndSnap(sim, drag.army, end.x, end.y); }).filter(Boolean);
      drawJoins(joins, drag.touch);
    }
    drawPlan(now);
    // Handles for reshaping the selected trench.
    const trenchArmy = handleArmy();
    if (trenchArmy) {
      const dragging = drag && drag.handle != null && drag.army === trenchArmy;
      const b = trenchArmy.bend;
      if (dragging && drag.moved) {
        // The trench as it would be dug: gold if it can go there, a red line through the handles if the enemy is too close.
        if (drag.geom) { const h = Sim.trenchHold(drag.geom, drag.army.dots.length); drawTrench(drag.geom, 1, 0.95, holdColour(h)); holdTag(drag.geom, h); drawJoins(drag.geom.joins, drag.touch); }
        else {
          ctx.strokeStyle = '#c0392b'; ctx.lineWidth = 2.5 / cam.scale; ctx.setLineDash([7 / cam.scale, 5 / cam.scale]); ctx.beginPath();
          drag.pts.forEach((point, k) => k ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y));
          ctx.stroke(); ctx.setLineDash([]);
        }
      }
      for (let k = 0; k < b.length; k++) {
        const point = dragging ? { x: drag.pts[k].x + drag.off.x, y: drag.pts[k].y + drag.off.y } : handlePos(trenchArmy, k, b);
        ctx.beginPath(); ctx.arc(point.x, point.y, 6 / cam.scale, 0, 7);
        ctx.fillStyle = dragging && drag.handle === k ? '#fff' : COLOURS.sel; ctx.fill();
        ctx.strokeStyle = '#3a2c08'; ctx.lineWidth = 1.5 / cam.scale; ctx.stroke();
      }
    }
    drawGrenades();
    ctx.restore();

    // Labels in screen space so they stay readable at any zoom.
    ctx.font = '600 11px "IBM Plex Sans", system-ui, sans-serif'; ctx.textBaseline = 'middle';
    for (const army of live) {
      if (!shown(army)) continue;
      const own = army.side === mySide;
      const tired = army.side === mySide || showEnemyNumbers ? Sim.stamina(sim, army) : 1;
      const status = [shortState(army), tired < 0.25 ? 'exhausted' : tired < 0.55 ? 'tired' : ''].filter(Boolean).join(' · ');
      const ally = own && !watching && allied(army);
      let text = (ally ? commanderName(army) + ': ' : '') + shortName(army);
      if (own || showEnemyNumbers) text += ' · ' + (army.dots.length * C.MEN_PER_DOT / 1000).toFixed(1) + 'k';
      if (status) text += (text ? ' · ' : '') + status;
      if (army.firing && !status) text += (text ? ' · ' : '') + 'engaged';
      if (army.hillHeight > 0.25) text += (text ? ' · ' : '') + '▲';
      if (army.wood > 0.3) text += (text ? ' · ' : '') + '♣';
      if (army.rubble > 0.25 && army.mode === 'line') text += (text ? ' · ' : '') + 'in ruins';
      if (army.stream > 0.15 && army.mode === 'line') text += (text ? ' · ' : '') + 'in a stream';
      if (army.rear) text += (text ? ' · ' : '') + 'hit from the rear';
      else if (army.flanked) text += (text ? ' · ' : '') + 'flanked';
      if (army.supplyShortfall > 0.5) text += (text ? ' · ' : '') + 'cut off';
      if (!text) continue;
      const midBend = army.mode === 'line' ? Sim.bendAt(army, 0) : 0;
      const point = toScreen(army.x + Math.cos(army.facing) * midBend, army.y + Math.sin(army.facing) * midBend);
      const offset = (army.mode === 'line' ? army.depth / 2 + 16 : 20) * cam.scale + 12;
      const labelX = army.mode === 'line' ? point.x - Math.cos(army.facing) * offset : point.x;
      const labelY = army.mode === 'line' ? point.y - Math.sin(army.facing) * offset : point.y - offset;
      const flag = flagImage(nationOf(army.side)), flagRoom = flag ? 19 : 0;      // the side's flag at the right end of the label
      const w = ctx.measureText(text).width + 10 + flagRoom;
      const danger = own && !ally && isInDanger(army);
      ctx.fillStyle = danger ? 'rgba(120,28,20,' + (0.78 + 0.18 * Math.sin(now / 160)) + ')' : 'rgba(22,27,23,0.82)';
      ctx.beginPath(); ctx.roundRect(labelX - w / 2, labelY - 8, w, 16, 3); ctx.fill();
      const typeBadgeLeft = badgeBesideLabel(army, labelX, w, labelY);   // infantry or engineers
      if (danger) {                                   // a warning badge beside the type badge
        const r = 8, badgeX = typeBadgeLeft - r - 3;
        ctx.fillStyle = '#d8594d'; ctx.beginPath(); ctx.arc(badgeX, labelY, r * (1 + 0.12 * Math.sin(now / 160)), 0, 7); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.font = '700 12px "IBM Plex Sans", system-ui, sans-serif'; ctx.fillText('!', badgeX, labelY + 0.5);
        ctx.font = '600 11px "IBM Plex Sans", system-ui, sans-serif';
      }
      ctx.fillStyle = danger ? '#ffe3de' : ally ? '#d9ecc4' : own ? '#bcd3f2' : '#f3c0b8'; ctx.textAlign = 'center';
      ctx.fillText(text, labelX - flagRoom / 2, labelY + 0.5);
      if (flag) ctx.drawImage(flag, labelX + w / 2 - 18, labelY - 5, 15, 10);
      if (army.charge) {                                  // charge morale
        const barWidth = Math.max(w, 44);
        ctx.fillStyle = 'rgba(22,27,23,0.82)'; ctx.fillRect(labelX - barWidth / 2, labelY + 10, barWidth, 6);
        ctx.fillStyle = army.charge.morale > 0.35 ? '#f2c230' : '#d8594d'; ctx.fillRect(labelX - barWidth / 2 + 1, labelY + 11, (barWidth - 2) * army.charge.morale, 4);
      }
      // (Brian 12-17) The fight for a trench: a bar, blue from the left and red from the right, that fills toward
      // whoever is winning. Full blue or full red means the other side has lost the trench fight.
      const fight = army.charge && army.charge.phase === 'melee' && army.charge.fight;
      if (fight && fight.trench) drawControlBar(labelX, labelY + 24, army.side === 0 ? fight.control : 1 - fight.control);
    }

    bridgeLabels(); gunLabels(); planeLabels(); ghostLabels();
    drawMarkers(now);
    if (drag && drag.box) {
      ctx.strokeStyle = COLOURS.sel; ctx.fillStyle = 'rgba(242,194,48,0.10)'; ctx.lineWidth = 1;
      const x = Math.min(drag.sx, drag.cx), y = Math.min(drag.sy, drag.cy), w = Math.abs(drag.cx - drag.sx), h = Math.abs(drag.cy - drag.sy);
      ctx.fillRect(x, y, w, h); ctx.strokeRect(x + 0.5, y + 0.5, w, h);
    }
  }

  // Trench handles: one per control point, drawn on the front of the trench.
  // (Brian 12-17) Grenades bursting in a trench where chargers and defenders are fighting hand to hand: a few small
  // flashes and puffs at a time among the chargers' men, timed by the battle clock so they stop when the game is paused.
  function drawGrenades() {
    for (const army of sim.armies) {
      const fight = army.alive && army.charge && army.charge.phase === 'melee' && army.charge.fight;
      if (!fight || !fight.trench || !shown(army) || !army.dots.length) continue;
      const dots = army.dots, bursts = Math.max(2, Math.round(dots.length / 35));
      for (let k = 0; k < bursts; k++) {
        const period = 0.9 + (k % 3) * 0.35, clock = (sim.time + k * 0.53 + army.id * 0.29) / period, round = Math.floor(clock), age = (clock - round) * period;
        if (age > 0.6) continue;
        const dotIndex = Math.abs((army.id * 7919 + k * 104729 + round * 15485863) % dots.length), spot = dots[dotIndex];
        if (army.side !== mySide && !canSee(spot.x, spot.y)) continue;
        const scatterX = ((round * 37 + k * 11) % 9) - 4, scatterY = ((round * 53 + k * 7) % 9) - 4, x = spot.x + scatterX, y = spot.y + scatterY;
        if (age < 0.12) { const grow = age / 0.12; ctx.fillStyle = 'rgba(255,226,140,' + (0.95 * (1 - grow * 0.4)) + ')'; ctx.beginPath(); ctx.arc(x, y, 3 + 7 * grow, 0, 7); ctx.fill(); }
        const fade = age / 0.6; ctx.fillStyle = 'rgba(78,74,66,' + (0.55 * (1 - fade)) + ')'; ctx.beginPath(); ctx.arc(x, y - age * 10, 4 + 8 * fade, 0, 7); ctx.fill();
      }
    }
  }
  // The trench-fight bar in screen space: blueShare of it blue from the left, the rest red from the right.
  function drawControlBar(centreX, centreY, blueShare) {
    const barWidth = 96, barHeight = 8, left = centreX - barWidth / 2, split = left + 1 + (barWidth - 2) * Math.max(0, Math.min(1, blueShare));
    ctx.fillStyle = 'rgba(22,27,23,0.88)'; ctx.fillRect(left - 2, centreY - barHeight / 2 - 2, barWidth + 4, barHeight + 4);
    ctx.fillStyle = COLOURS.ally[0]; ctx.fillRect(left + 1, centreY - barHeight / 2, split - left - 1, barHeight);
    ctx.fillStyle = COLOURS.ally[1]; ctx.fillRect(split, centreY - barHeight / 2, left + barWidth - 1 - split, barHeight);
    ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fillRect(centreX - 0.5, centreY - barHeight / 2 - 3, 1, barHeight + 6);   // the middle
    ctx.fillStyle = '#f3efe2'; ctx.fillRect(split - 1, centreY - barHeight / 2 - 1, 2, barHeight + 2);                      // where the fight stands
  }
  function handleArmy() {
    const list = selectedArmies();
    return list.length === 1 && list[0].bend && list[0].mode === 'line' && list[0].leaving <= 0 ? list[0] : null;
  }
  // (Brian 12-10) A green ring where a trench end will snap onto another of your trenches, with a label saying which.
  function drawJoins(joins, touch) {
    const size = 1 / cam.scale, lift = touch ? 46 * size : 24 * size;
    for (const join of joins || []) {
      ctx.strokeStyle = '#7fe07a'; ctx.lineWidth = 3 * size; ctx.beginPath(); ctx.arc(join.x, join.y, 13 * size, 0, 7); ctx.stroke();
      ctx.fillStyle = '#7fe07a'; ctx.beginPath(); ctx.arc(join.x, join.y, 5 * size, 0, 7); ctx.fill();
      previewLabel('Joins ' + (join.name.startsWith('the ') ? join.name : join.name + '\'s trench'), join.x, join.y - lift, '#c8f5c0');
    }
  }
  function handlePos(army, handleIndex, bends) {
    const faceX = Math.cos(army.facing), faceY = Math.sin(army.facing);
    const lateral = (handleIndex / (bends.length - 1) - 0.5) * army.width, forward = bends[handleIndex] + army.depth / 2 + 7;
    return { x: army.x - faceY * lateral + faceX * forward, y: army.y + faceX * lateral + faceY * forward };
  }

