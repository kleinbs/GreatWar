  // FILE ui/pointer.js : mouse and touch input on the map.
  /* ---------- pointer input ---------- */
  let drag = null, hover = null;      // hover: where the mouse is on the map, for the dig preview
  let shiftHeld = false;              // for previews that change with Shift (queuing engineer jobs)
  let queueMode = false;              // the Queue button (phones): a sticky Shift for stops, job queues and adding to the selection
  const queuing = e => !!(e && e.shiftKey) || queueMode;
  addEventListener('keydown', e => { if (e.key === 'Shift') shiftHeld = true; });
  addEventListener('keyup', e => { if (e.key === 'Shift') shiftHeld = false; });
  addEventListener('blur', () => { shiftHeld = false; });
  const pointers = new Map();
  let pinch = null;
  const pointerPos = e => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };

  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('pointerdown', e => {
    if (!started) return;
    canvas.setPointerCapture(e.pointerId);
    const p = pointerPos(e);
    pointers.set(e.pointerId, p);
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) }; drag = null; return;
    }
    drag = { sx: p.x, sy: p.y, cx: p.x, cy: p.y, button: e.button, touch: e.pointerType !== 'mouse', moved: false, box: false, shift: queuing(e), alt: e.altKey, camx: cam.x, camy: cam.y, handle: null };
    if (armed === 'plan' && e.button === 0) {
      const w = toWorld(p.x, p.y), f = armyAt(w.x, w.y, enemySide());
      if (f && (f.entrenched || f.digging)) { drag.planFrom = w; drag.planFor = f.id; return; }
    }
    if ((armed === 'road' || armed === 'trench') && e.button === 0) { drag.engFrom = toWorld(p.x, p.y); return; }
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
  canvas.addEventListener('pointerleave', () => { hover = null; updateOccupyCursor(); });
  canvas.addEventListener('pointermove', e => {
    const p = pointerPos(e);
    hover = e.pointerType === 'touch' ? null : toWorld(p.x, p.y); shiftHeld = e.shiftKey;
    updateOccupyCursor();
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
    if (drag.planFrom || drag.engFrom) return;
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
    const gesture = drag; drag = null;
    const worldPos = toWorld(gesture.cx, gesture.cy);
    if (gesture.handle != null) { if (gesture.moved && gesture.army.alive) shapeTrench(gesture.army, gesture.pts); refreshPanel(); return; }
    if (gesture.stroke) { if (gesture.stroke.length > 2 && gesture.army.alive) applyStroke(gesture.army, gesture.stroke); arm(null); refreshPanel(); return; }
    if (armed === 'plan' && draft && gesture.button === 0 && (gesture.planFrom || !gesture.moved)) {
      if (gesture.planFrom) { const targetArmy = sim.armies.find(a => a.id === gesture.planFor && a.alive); if (targetArmy) planPickTarget(targetArmy, gesture.planFrom, gesture.moved ? worldPos : null); return; }
      const ownUnit = planeAt(worldPos.x, worldPos.y) || armyAt(worldPos.x, worldPos.y) || gunAt(worldPos.x, worldPos.y);
      if (ownUnit) { planToggle(ownUnit, gesture.shift); return; }
      if (armyAt(worldPos.x, worldPos.y, enemySide())) { toast('Pick a trench: that enemy army is not dug in.'); return; }
      if (gesture.shift && draft.follow != null) { draft.followTo = { x: worldPos.x, y: worldPos.y }; addMarker('dig', worldPos.x, worldPos.y); refreshPlanPanel(); return; }
      toast(draft.target == null ? 'Click an enemy trench you can see.' : 'Click your units to add or remove them, then Enter to confirm.'); return;
    }
    if (gesture.engFrom) { cmdEngineer(armed, gesture.engFrom, gesture.moved ? worldPos : null, gesture.shift); if (!gesture.shift && (armed !== 'road' || !gesture.moved || selectedEngineers().every(army => army.job))) arm(null); return; }
    if (ENG_MODES[armed] && !gesture.moved && (gesture.button === 0 || gesture.button === 2)) { cmdEngineer(armed, worldPos, null, gesture.shift); if (!gesture.shift) arm(null); return; }
    if (gesture.box) {
      const a = toWorld(Math.min(gesture.sx, gesture.cx), Math.min(gesture.sy, gesture.cy)), b = toWorld(Math.max(gesture.sx, gesture.cx), Math.max(gesture.sy, gesture.cy));
      if (!gesture.shift) selected.clear();
      for (const army of sim.armies) if (army.alive && mine(army) && army.dots.some(dot => dot.x >= a.x && dot.x <= b.x && dot.y >= a.y && dot.y <= b.y)) selected.add(army.id);
      for (const gun of sim.guns) if (gun.alive && mine(gun) && gun.x >= a.x && gun.x <= b.x && gun.y >= a.y && gun.y <= b.y) selected.add(gun.id);
      for (const plane of sim.planes) if (plane.alive && mine(plane) && plane.state !== 'landed' && plane.x >= a.x && plane.x <= b.x && plane.y >= a.y && plane.y <= b.y) selected.add(plane.id);
      refreshPanel(); return;
    }
    if (gesture.moved) return;                                    // it was a pan
    if (armed === 'join' && (gesture.button === 0 || gesture.button === 2)) { const host = joinTarget(worldPos); if (host) { cmdJoin(host); arm(null); } else toast('Click one of your armies that is holding a trench.'); return; }
    if (armed === 'fire' && (gesture.button === 0 || gesture.button === 2)) { cmdFire(worldPos.x, worldPos.y); arm(null); return; }
    if (armed === 'dig' && (gesture.button === 0 || gesture.button === 2)) { cmdMove(worldPos.x, worldPos.y, true); arm(null); return; }
    if (armed === 'fallback' && (gesture.button === 0 || gesture.button === 2)) {
      const armies = selectedArmies(), clicked = armyAt(worldPos.x, worldPos.y);
      if (clicked && armies.includes(clicked)) { armies.forEach(a => sendOrder('setFallback', a, { x: null })); toast('Fall-back line cleared.'); }
      else {
        let centreX = 0, centreY = 0; armies.forEach(a => { centreX += a.x; centreY += a.y; }); centreX /= armies.length || 1; centreY /= armies.length || 1;
        armies.forEach(a => sendOrder('setFallback', a, { x: worldPos.x + (armies.length > 1 ? (a.x - centreX) * 0.6 : 0), y: worldPos.y + (armies.length > 1 ? (a.y - centreY) * 0.6 : 0) }));
      }
      arm(null); refreshPanel(); return;
    }
    if (!$('store').hidden && gesture.button === 0) toggleStore(false);
    // On a touch screen a tap with units selected is an order, like a right click (march, attack, shell, occupy),
    // unless it lands on one of your own units, which selects it instead.
    const touchOrder = gesture.touch && gesture.button === 0 && selected.size > 0 && !(planeAt(worldPos.x, worldPos.y) || armyAt(worldPos.x, worldPos.y) || gunAt(worldPos.x, worldPos.y));
    if (gesture.button === 2 || touchOrder) {
      if (gesture.shift) { cmdWaypoint(worldPos.x, worldPos.y, gesture.alt); return; }
      const host = gesture.button === 2 ? joinTarget(worldPos) : null;
      if (host) { cmdJoin(host); return; }
      const oldTrench = occupyTarget(worldPos);
      if (oldTrench) { moveGuns(worldPos.x, worldPos.y, false); selectedPlanes().forEach((plane, i) => sendOrder('planeTo', plane, { x: worldPos.x + i * 60, y: worldPos.y + i * 40 })); cmdOccupy(oldTrench, worldPos.x, worldPos.y); return; }
      // Right click on an enemy with deployed guns selected: shell it, don't move the guns.
      const foe = armyAt(worldPos.x, worldPos.y, enemySide()) || gunAt(worldPos.x, worldPos.y, enemySide());
      const enemyTrain = foe ? null : trainAt(worldPos.x, worldPos.y, enemySide());
      const onFoe = selectedGuns().some(gun => gun.state === 'deployed' || gun.state === 'setup') && (foe || enemyTrain);
      if (onFoe) cmdFire(worldPos.x, worldPos.y);
      if (onFoe && !selectedArmies().length) { refreshPanel(); return; }
      cmdMove(worldPos.x, worldPos.y, gesture.alt, !!onFoe, foe && !gesture.alt ? foe : null); return;
    }
    if (gesture.button !== 0) return;
    const hit = planeAt(worldPos.x, worldPos.y) || armyAt(worldPos.x, worldPos.y) || gunAt(worldPos.x, worldPos.y);
    if (hit) {
      if (gesture.shift) { selected.has(hit.id) ? selected.delete(hit.id) : selected.add(hit.id); }
      else { selected.clear(); selected.add(hit.id); }
      inspected = null;
    } else {
      // A teammate's unit: seen (shared sight), not ours to order.
      const friend = planeAt(worldPos.x, worldPos.y, mySide) || armyAt(worldPos.x, worldPos.y, mySide) || gunAt(worldPos.x, worldPos.y, mySide);
      if (friend && allied(friend)) { toast(watching ? friend.name + ' (' + escapeText(commanderName(friend)) + ')' : escapeText(commanderName(friend)) + ' commands ' + friend.name + ': you can see it, but only they can order it.', mySide === 0 ? 'blue' : 'red'); if (!gesture.shift) selected.clear(); inspected = null; refreshPanel(); return; }
      const foe = planeAt(worldPos.x, worldPos.y, enemySide()) || armyAt(worldPos.x, worldPos.y, enemySide()) || gunAt(worldPos.x, worldPos.y, enemySide());
      if (foe) { inspected = foe.id; if (!gesture.shift) selected.clear(); refreshPanel(); return; }
      inspected = null;
      if (!gesture.shift) selected.clear();
    }
    refreshPanel();
  };
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);
  // Scrolling. A notched mouse wheel zooms. A touch surface (a Magic Mouse, a trackpad) sends smooth scrolls in
  // any direction: those pan the map, and a trackpad pinch (which the browser sends as Ctrl + scroll) or
  // Ctrl / Cmd + swipe zooms. A wheel notch moves 120 'wheelDelta' units a step; a touch scroll reports
  // wheelDelta as exactly -3 x its pixel delta (Chrome, Safari, Edge). Once a scroll is seen as a touch,
  // the rest of that gesture (its coasting tail included) is treated the same.
  let touchScrollUntil = 0;
  function isTouchScroll(e) {
    const now = performance.now();
    let touch;
    if (e.deltaX !== 0) touch = true;                                          // sideways: only a touch surface does that
    else if (e.deltaMode !== 0) touch = false;                                 // whole lines or pages: a wheel (Firefox)
    else if (e.wheelDeltaY) touch = e.wheelDeltaY === -3 * e.deltaY && Math.abs(e.wheelDeltaY) % 120 !== 0;
    else touch = !Number.isInteger(e.deltaY) || Math.abs(e.deltaY) < 50;       // no wheelDelta: small or fractional steps
    if (touch) touchScrollUntil = now + 250;
    return touch || now < touchScrollUntil;
  }
  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    const p = pointerPos(e);
    const lineScale = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? viewHeight : 1;
    const dx = e.deltaX * lineScale, dy = e.deltaY * lineScale;
    if (e.ctrlKey || e.metaKey) { zoomAt(p.x, p.y, Math.exp(-dy * 0.01)); return; }     // pinch, or Ctrl / Cmd + swipe
    if (isTouchScroll(e)) { cam.x += dx / cam.scale; cam.y += dy / cam.scale; clampCam(); return; }
    // A wheel notch zooms by the same step whatever the browser reports as pixels (100 on Windows, 4 on a Mac).
    zoomAt(p.x, p.y, e.wheelDeltaY && e.deltaMode === 0 ? Math.exp(e.wheelDeltaY * 0.00125) : Math.exp(-dy * 0.0015));
  }, { passive: false });

