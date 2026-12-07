  // FILE ui/pointer.js : mouse and touch input on the map.
  /* ---------- pointer input ---------- */
  let drag = null, hover = null;      // hover: where the mouse is on the map, for the dig preview
  const pointers = new Map();
  let pinch = null;
  const local = e => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };

  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('pointerdown', e => {
    if (!started) return;
    canvas.setPointerCapture(e.pointerId);
    const p = local(e);
    pointers.set(e.pointerId, p);
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) }; drag = null; return;
    }
    drag = { sx: p.x, sy: p.y, cx: p.x, cy: p.y, button: e.button, touch: e.pointerType !== 'mouse', moved: false, box: false, shift: e.shiftKey, alt: e.altKey, camx: cam.x, camy: cam.y, handle: null };
    if (armed === 'plan' && e.button === 0) {
      const w = toWorld(p.x, p.y), f = armyAt(w.x, w.y, 1);
      if (f && (f.entrenched || f.digging)) { drag.planFrom = w; drag.planFor = f.id; return; }
    }
    const ha = handleArmy();
    if (ha && armed === 'draw' && e.button === 0) { drag.stroke = [toWorld(p.x, p.y)]; drag.army = ha; return; }
    if (ha && e.button === 0) {
      const grab = drag.touch ? 22 : 12;
      for (let k = 0; k < ha.bend.length; k++) {
        const h = handlePos(ha, k, ha.bend), q = toScreen(h.x, h.y);
        if (Math.hypot(q.x - p.x, q.y - p.y) < grab) {
          // Work on the points of the trench's own line; the handles are drawn a little in front of it.
          const front = ha.depth / 2 + 7; drag.off = { x: Math.cos(ha.facing) * front, y: Math.sin(ha.facing) * front };
          drag.handle = k; drag.army = ha; drag.geom = null;
          drag.pts = ha.bend.map((v, j) => { const c = handlePos(ha, j, ha.bend); return { x: c.x - drag.off.x, y: c.y - drag.off.y }; });
          break;
        }
      }
    }
  });
  canvas.addEventListener('pointerleave', () => { hover = null; });
  canvas.addEventListener('pointermove', e => {
    const p = local(e);
    hover = e.pointerType === 'touch' ? null : toWorld(p.x, p.y);
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, p);
    if (pinch && pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch.d > 0) zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, d / pinch.d);
      pinch.d = d; return;
    }
    if (!drag) return;
    drag.cx = p.x; drag.cy = p.y;
    if (!drag.moved && Math.hypot(p.x - drag.sx, p.y - drag.sy) > 6) drag.moved = true;
    if (drag.stroke) { drag.stroke.push(toWorld(p.x, p.y)); return; }
    if (drag.planFrom) return;
    if (drag.handle != null) {
      const w = toWorld(p.x, p.y);
      drag.pts[drag.handle] = { x: w.x - drag.off.x, y: w.y - drag.off.y };      // any direction
      drag.geom = Sim.shapeTo(sim, drag.army, drag.pts, true);
      return;
    }
    if (drag.moved) {
      if (drag.touch || drag.button !== 0) {
        cam.x = drag.camx - (p.x - drag.sx) / cam.scale; cam.y = drag.camy - (p.y - drag.sy) / cam.scale; clampCam();
      } else drag.box = true;
    }
  });
  const endPointer = e => {
    pointers.delete(e.pointerId);
    if (pinch) { if (pointers.size < 2) pinch = null; drag = null; return; }
    if (!drag) return;
    const d = drag; drag = null;
    const w = toWorld(d.cx, d.cy);
    if (d.handle != null) { if (d.moved && d.army.alive && !Sim.shapeTo(sim, d.army, d.pts)) toast(NO_SHAPE); refreshPanel(); return; }
    if (d.stroke) { if (d.stroke.length > 2 && d.army.alive) applyStroke(d.army, d.stroke); arm(null); refreshPanel(); return; }
    if (armed === 'plan' && draft && d.button === 0 && (d.planFrom || !d.moved)) {
      if (d.planFrom) { const f = sim.armies.find(a => a.id === d.planFor && a.alive); if (f) planPickTarget(f, d.planFrom, d.moved ? w : null); return; }
      const own = planeAt(w.x, w.y, 0) || armyAt(w.x, w.y) || gunAt(w.x, w.y, 0);
      if (own) { planToggle(own, d.shift); return; }
      if (armyAt(w.x, w.y, 1)) { toast('Pick a trench: that enemy army is not dug in.'); return; }
      if (d.shift && draft.follow != null) { draft.followTo = { x: w.x, y: w.y }; mark('dig', w.x, w.y); refreshPlanPanel(); return; }
      toast(draft.target == null ? 'Click an enemy trench you can see.' : 'Click your units to add or remove them, then Enter to confirm.'); return;
    }
    if (d.box) {
      const a = toWorld(Math.min(d.sx, d.cx), Math.min(d.sy, d.cy)), b = toWorld(Math.max(d.sx, d.cx), Math.max(d.sy, d.cy));
      if (!d.shift) selected.clear();
      for (const arm of sim.armies) if (arm.alive && arm.side === 0 && arm.dots.some(q => q.x >= a.x && q.x <= b.x && q.y >= a.y && q.y <= b.y)) selected.add(arm.id);
      for (const g of sim.guns) if (g.alive && g.side === 0 && g.x >= a.x && g.x <= b.x && g.y >= a.y && g.y <= b.y) selected.add(g.id);
      for (const p of sim.planes) if (p.alive && p.side === 0 && p.state !== 'landed' && p.x >= a.x && p.x <= b.x && p.y >= a.y && p.y <= b.y) selected.add(p.id);
      refreshPanel(); return;
    }
    if (d.moved) return;                                    // it was a pan
    if (armed === 'fire' && (d.button === 0 || d.button === 2)) { cmdFire(w.x, w.y); arm(null); return; }
    if (armed === 'dig' && (d.button === 0 || d.button === 2)) { cmdMove(w.x, w.y, true); arm(null); return; }
    if (armed === 'fallback' && (d.button === 0 || d.button === 2)) {
      const list = selArmies(), on = armyAt(w.x, w.y);
      if (on && list.includes(on)) { list.forEach(a => Sim.setFallback(sim, a, null)); toast('Fall-back line cleared.'); }
      else {
        let cx = 0, cy = 0; list.forEach(a => { cx += a.x; cy += a.y; }); cx /= list.length || 1; cy /= list.length || 1;
        list.forEach(a => Sim.setFallback(sim, a, w.x + (list.length > 1 ? (a.x - cx) * 0.6 : 0), w.y + (list.length > 1 ? (a.y - cy) * 0.6 : 0)));
      }
      arm(null); refreshPanel(); return;
    }
    if (!$('store').hidden && d.button === 0) toggleStore(false);
    if (armed === 'connect' && d.button === 0) {
      const a = selArmies()[0], b = armyAt(w.x, w.y);
      if (a && b && b !== a) { if (!Sim.connect(sim, a, b)) toast('Those two trenches cannot be joined. Both must be dug in, with their ends within reach of each other.'); }
      else toast('Click another of your dug-in armies to connect to it.');
      arm(null); refreshPanel(); return;
    }
    if (d.button === 2) {
      if (d.shift) { cmdWaypoint(w.x, w.y, d.alt); return; }
      // Right click on an enemy with deployed guns selected: shell it, don't move the guns.
      const foe = armyAt(w.x, w.y, 1) || gunAt(w.x, w.y, 1);
      const onFoe = selGuns().some(g => g.state === 'deployed' || g.state === 'setup') && foe;
      if (onFoe) cmdFire(w.x, w.y);
      if (onFoe && !selArmies().length) { refreshPanel(); return; }
      cmdMove(w.x, w.y, d.alt, !!onFoe, foe && !d.alt ? foe : null); return;
    }
    if (d.button !== 0) return;
    const hit = planeAt(w.x, w.y, 0) || armyAt(w.x, w.y) || gunAt(w.x, w.y, 0);
    if (hit) {
      if (d.shift) { selected.has(hit.id) ? selected.delete(hit.id) : selected.add(hit.id); }
      else { selected.clear(); selected.add(hit.id); }
      inspected = null;
    } else {
      const foe = planeAt(w.x, w.y, 1) || armyAt(w.x, w.y, 1) || gunAt(w.x, w.y, 1);
      if (foe) { inspected = foe.id; if (!d.shift) selected.clear(); refreshPanel(); return; }
      if (d.touch && selected.size) { cmdMove(w.x, w.y); return; }
      inspected = null;
      if (!d.shift) selected.clear();
    }
    refreshPanel();
  };
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);
  canvas.addEventListener('wheel', e => { e.preventDefault(); const p = local(e); zoomAt(p.x, p.y, Math.exp(-e.deltaY * 0.0015)); }, { passive: false });

