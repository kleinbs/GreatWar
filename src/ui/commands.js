  // FILE ui/commands.js : turning player clicks into sim orders, waypoints, and the mode banner.
  /* ---------- commands from the player ---------- */
  function moveGuns(wx, wy, deploy) {
    const gl = selGuns(); if (!gl.length) return;
    let cx = 0, cy = 0; gl.forEach(g => { cx += g.x; cy += g.y; }); cx /= gl.length; cy /= gl.length;
    const packing = gl.filter(g => g.state !== 'limbered').length;
    for (const g of gl) Sim.gunMove(sim, g, wx + (g.x - cx) * 0.6, wy + (g.y - cy) * 0.6, deploy);
    if (packing) toast((packing === 1 && gl.length === 1 ? gl[0].name + ' limbers up' : packing + ' batteries limber up') + ' first. That takes ' + C.GUN_TEARDOWN + ' seconds.');
  }
  // foe: the enemy unit that was right clicked, if any; the march becomes an attack on it.
  function cmdMove(wx, wy, digIn, skipGuns, foe) {
    leavePlan([...selArmies(), ...(skipGuns ? [] : selGuns()), ...selPlanes()]);
    if (!skipGuns) moveGuns(wx, wy, digIn);
    selPlanes().forEach((p, i) => Sim.planeTo(sim, p, wx + i * 60, wy + i * 40));
    const list = selArmies();
    if (!list.length) { if ((!skipGuns && selGuns().length) || selPlanes().length) mark(digIn ? 'dig' : 'move', wx, wy); refreshPanel(); return; }
    let cx = 0, cy = 0; list.forEach(a => { cx += a.x; cy += a.y; }); cx /= list.length; cy /= list.length;
    let blocked = 0;
    for (const a of list) {
      queue.delete(a.id);
      // Attacking: every army heads for the enemy itself, not a spot offset like a march in formation.
      const tx = foe ? wx + (a.x - cx) * 0.3 : wx + (a.x - cx), ty = foe ? wy + (a.y - cy) * 0.3 : wy + (a.y - cy);
      const ok = Sim.orderMove(sim, a, tx, ty, digIn);
      if (!ok) blocked++;
      else if (foe && a.order) { attackOrders.add(a.order); if (foe.gun) a.order.gun = foe.id; }   // a battery is followed if it moves off
    }
    if (blocked === list.length && !list.some(a => a.charge)) mark('no', wx, wy);
    else mark(foe ? 'attack' : digIn ? 'dig' : 'move', wx, wy, foe);
    if (blocked && !list.some(a => a.charge)) toast(blocked === 1 && list.length === 1 ? list[0].name + ' is entrenched and cannot move. Leave the trenches first.' : blocked + ' entrenched ' + (blocked === 1 ? 'army' : 'armies') + ' stayed put. Leave the trenches first.');
    refreshPanel();
  }
  // Shift + right click: add a stop after the current march (or start one).
  function cmdWaypoint(wx, wy, digIn) {
    leavePlan(selArmies());
    const list = selArmies().filter(a => !a.entrenched && !a.charge && a.leaving <= 0);
    if (!list.length) { cmdMove(wx, wy, digIn); return; }
    let cx = 0, cy = 0; list.forEach(a => { cx += a.x; cy += a.y; }); cx /= list.length; cy /= list.length;
    for (const a of list) {
      const x = wx + (a.x - cx), y = wy + (a.y - cy);
      const q = queue.get(a.id) || [];
      if (!a.order && !q.length) Sim.orderMove(sim, a, x, y, digIn);
      else {
        if (q.length && q[q.length - 1].dig) q[q.length - 1].dig = false;   // only the last stop can be a dig-in
        q.push({ x, y, dig: !!digIn }); queue.set(a.id, q);
        if (a.order) a.order.entrench = false;
      }
    }
    mark('way', wx, wy); refreshPanel();
  }
  // Walk each army on to its next stop when it arrives; contact with the enemy drops the rest of the route.
  function runQueues() {
    for (const [id, q] of queue) {
      const a = sim.armies.find(o => o.id === id);
      if (!a || !a.alive || a.charge || a.entrenched || a.digging || !q.length) { queue.delete(id); continue; }
      if (a.order) continue;
      if (a.firing || (a.near && a.nearDist < C.RELEASE)) { queue.delete(id); addLog(0, 'your ' + a.name + ' met the enemy and dropped the rest of its route', { cls: '', x: a.x, y: a.y }); continue; }
      const w = q.shift();
      Sim.orderMove(sim, a, w.x, w.y, w.dig);
      if (!q.length) queue.delete(id);
    }
  }
  function cmdEntrench() {
    const gl = selGuns();
    leavePlan([...gl, ...selArmies()]);
    selArmies().forEach(a => queue.delete(a.id));
    if (gl.length) {
      const allUp = gl.every(g => g.state === 'deployed' || g.state === 'setup');
      gl.forEach(g => allUp ? Sim.gunPack(sim, g) : Sim.gunDeploy(sim, g));
    }
    const list = selArmies(); if (!list.length) { refreshPanel(); return; }
    const allIn = list.every(a => a.entrenched);
    for (const a of list) {
      if (allIn) Sim.entrench(sim, a);
      else if (list.length === 1 || (!a.entrenched && !a.digging)) Sim.entrench(sim, a);
    }
    refreshPanel();
  }
  function cmdBend() { selArmies().forEach(a => Sim.bendToEnemy(sim, a)); refreshPanel(); }
  const ARM_HINT = {
    dig: 'Click the map where the army should march and dig in · the gold line shows where the trench will go · click an old trench to move into it · Esc cancels',
    fallback: 'Click an old trench, or any spot, for this army to fall back to and dig in when it is driven out or told to retreat · click the army itself to clear it · Esc cancels',
    connect: 'Click the friendly trench to connect this one to · Esc cancels',
    draw: 'Drag along the map to draw the shape of the trench · Esc cancels',
    fire: 'Click an enemy army, an enemy battery or a spot on the map for the guns to shell · Esc cancels',
    plan: 'Click an enemy trench you can see · drag along it to choose how much · Esc cancels'
  };
  const ARM_TITLE = { plan: 'PLANNING AN OFFENSIVE', fallback: 'FALL-BACK LINE', dig: 'MARCH & DIG', connect: 'CONNECT', draw: 'DRAW TRENCH', fire: 'PICK A TARGET' };
  function refreshBanner() {
    const el = $('banner'); let html = '', cls = '';
    if (armed === 'plan' && draft && draft.target != null) html = '<b>' + ARM_TITLE.plan + '</b>Click your units to add or remove them · Shift + click an army for the follow-up · 1 2 3 barrage · Enter confirms · Esc cancels';
    else if (armed) html = '<b>' + ARM_TITLE[armed] + '</b>' + ARM_HINT[armed];
    else if (started && paused && $('intro').hidden && $('end').hidden) { html = '<b>PAUSED</b>Space or Resume to carry on · you can still give orders'; cls = 'paused'; }
    if (el.innerHTML !== html) el.innerHTML = html;
    el.hidden = !html; el.className = cls;
  }
  function arm(mode) {
    if (mode && mode !== 'plan' && !selArmies().length && !selGuns().length) mode = null;
    if (armed === 'plan' && mode !== 'plan') planClear();
    if (mode === 'fire' && !selGuns().some(g => g.state === 'deployed' || g.state === 'setup')) mode = null;
    if (mode === armed) mode = null;                      // pressing the same button again cancels
    if (armed === 'plan' && !mode) planClear();
    armed = mode;
    $('planBtn').setAttribute('aria-pressed', armed === 'plan');
    $('marchDig').setAttribute('aria-pressed', armed === 'dig');
    $('gMarch').setAttribute('aria-pressed', armed === 'dig'); $('gFire').setAttribute('aria-pressed', armed === 'fire');
    $('connect').setAttribute('aria-pressed', armed === 'connect'); $('fallback').setAttribute('aria-pressed', armed === 'fallback');
    $('drawShape').setAttribute('aria-pressed', armed === 'draw');
    canvas.style.cursor = armed ? 'cell' : '';
    $('hint').textContent = armed ? ARM_HINT[armed] : HINT;
    refreshBanner();
  }
  function cmdRetreat() {
    const list = selArmies(); if (!list.length) return;
    leavePlan(list);
    let n = 0; list.forEach(a => { if (Sim.retreat(sim, a)) n++; });
    if (!n) toast('That army cannot retreat now: it is charging, or already running.');
    refreshPanel();
  }
  function cmdFortify(what) {
    const list = selArmies(); if (!list.length) return;
    let n = 0, why = '';
    list.forEach(a => { const c = Sim.cantFortify(sim, a, what); if (c) why = why || c; else if (Sim.fortify(sim, a, what)) n++; });
    if (!n) toast(why + '.');
    refreshPanel(); refreshBar();
  }
  function cmdCharge() {
    const list = selArmies(); if (!list.length) return;
    leavePlan(list);
    const charging = list.filter(a => a.charge || Sim.detOf(sim, a));
    if (charging.length) charging.forEach(a => Sim.fallBack(sim, a));
    else {
      let sent = 0; list.forEach(a => { if (Sim.charge(sim, a)) sent++; });
      if (!sent) toast(list.some(a => Sim.chargeWait(sim, a) > 0) ? 'That army is still reorganising after its last charge. It needs a minute between charges.' : 'That army cannot charge now. It must be deployed or dug in, with an enemy in sight and no charge already under way.');
    }
    refreshPanel();
  }
  const NO_SHAPE = 'The trench cannot go there. It would come too close to the enemy, turn its back on its front, or leave the map.';
  // Turn a freehand stroke into the trench's shape. The stretch of trench the stroke runs along is replaced
  // by the stroke; a stroke that carries on past an end of the trench extends it that way.
  function applyStroke(a, pts) {
    const fx = Math.cos(a.facing), fy = Math.sin(a.facing), front = a.depth / 2 + 7;
    const lat = p => -(p.x - a.x) * fy + (p.y - a.y) * fx;
    let st = pts.map(p => ({ x: p.x - fx * front, y: p.y - fy * front }));
    if (lat(st[st.length - 1]) < lat(st[0])) st.reverse();
    const thin = [st[0]];
    for (const p of st) { const l = thin[thin.length - 1]; if (Math.hypot(p.x - l.x, p.y - l.y) >= 35) thin.push(p); }
    if (thin.length < 2) { toast('Draw along the length of the trench to reshape it.'); return; }
    const lo = Math.min(...thin.map(lat)), hi = Math.max(...thin.map(lat));
    const own = a.bend.map((v, k) => { const c = handlePos(a, k, a.bend); return { x: c.x - fx * front, y: c.y - fy * front }; });
    const shape = own.filter(p => lat(p) < lo - 30).concat(thin, own.filter(p => lat(p) > hi + 30));
    if (!Sim.shapeTo(sim, a, shape)) toast(NO_SHAPE);
  }
  function cmdHalt() { leavePlan([...selArmies(), ...selGuns()]); selArmies().forEach(a => { Sim.halt(sim, a); queue.delete(a.id); }); selGuns().forEach(g => { g.order = null; g.next = null; }); refreshPanel(); }
