  // FILE ui/commands.js : turning player clicks into sim orders, waypoints, and the mode banner.
  /* ---------- commands from the player ---------- */
  function moveGuns(wx, wy, deploy) {
    const guns = selectedGuns(); if (!guns.length) return;
    let centreX = 0, centreY = 0; guns.forEach(gun => { centreX += gun.x; centreY += gun.y; }); centreX /= guns.length; centreY /= guns.length;
    const packing = guns.filter(gun => gun.state !== 'limbered').length;
    for (const gun of guns) sendOrder('gunMove', gun, { x: wx + (gun.x - centreX) * 0.6, y: wy + (gun.y - centreY) * 0.6, deploy });
    // (12-19) In the mountains batteries keep to the valley floor, roads and mule tracks: say so when sent up a bare slope.
    if (sim.heightGrid && !Sim.gunGround(sim, wx, wy)) toast('Guns keep to roads and mule tracks in the mountains: ' + (guns.length === 1 ? guns[0].name + ' goes' : 'the batteries go') + ' as near as the roads allow. Engineers can cut a mule track up.');
    if (packing) toast((packing === 1 && guns.length === 1 ? guns[0].name + ' limbers up' : packing + ' batteries limber up') + ' first. That takes ' + C.GUN_TEARDOWN + ' seconds.');
  }
  // foe: the enemy unit that was right clicked, if any; the march becomes an attack on it.
  function cmdMove(wx, wy, digIn, skipGuns, foe) {
    leavePlan([...selectedArmies(), ...(skipGuns ? [] : selectedGuns()), ...selectedPlanes()]);
    if (!skipGuns) moveGuns(wx, wy, digIn);
    selectedPlanes().forEach((plane, i) => sendOrder('planeTo', plane, { x: wx + i * 60, y: wy + i * 40 }));
    const armies = selectedArmies();
    if (!armies.length) { if ((!skipGuns && selectedGuns().length) || selectedPlanes().length) addMarker(digIn ? 'dig' : 'move', wx, wy); refreshPanel(); return; }
    let centreX = 0, centreY = 0; armies.forEach(army => { centreX += army.x; centreY += army.y; }); centreX /= armies.length; centreY /= armies.length;
    let blocked = 0;
    for (const army of armies) {
      queue.delete(army.id);
      if (army.job) sendOrder('cancelJob', army, { quiet: true });         // a march order takes engineers off their job
      // Attacking: every army heads for the enemy itself, not a spot offset like a march in formation.
      const targetX = foe ? wx + (army.x - centreX) * 0.3 : wx + (army.x - centreX), targetY = foe ? wy + (army.y - centreY) * 0.3 : wy + (army.y - centreY);
      // An attack on a battery follows it if it moves off.
      const moved = sendOrder('orderMove', army, { x: targetX, y: targetY, digIn, follow: foe && foe.gun ? foe.id : null });
      if (!moved) blocked++;
      else if (foe && moved === NETWORK_ORDER) attackWanted.set(army.id, { before: army.order, at: performance.now() });   // marked when the new order shows
      else if (foe && army.order) attackOrders.add(army.order);
    }
    if (blocked === armies.length && !armies.some(army => army.charge)) addMarker('no', wx, wy);
    else addMarker(foe ? 'attack' : digIn ? 'dig' : 'move', wx, wy, foe);
    if (blocked && !armies.some(army => army.charge)) toast(blocked === 1 && armies.length === 1 ? armies[0].name + ' is entrenched and cannot move. Leave the trenches first.' : blocked + ' entrenched ' + (blocked === 1 ? 'army' : 'armies') + ' stayed put. Leave the trenches first.');
    refreshPanel();
  }
  // Right click on an empty old trench you have seen: march there and move into it.
  // The trench under a point, if the selection could occupy it (only armies, not one just leaving or running).
  function occupyTarget(point) {
    if (!point || armed) return null;
    const armies = selectedArmies().filter(army => !army.rout);
    if (!armies.length || armies.every(army => army.entrenched || army.leaving > 0)) return null;
    if (armyAt(point.x, point.y, enemySide()) || gunAt(point.x, point.y, enemySide())) return null;     // an enemy under the mouse means attack
    const work = Sim.workAt(sim, point.x, point.y, Math.max(22, 14 / cam.scale));
    return work || null;
  }
  // Each army takes its own stretch of the trench, in the order they stand along it.
  function cmdOccupy(work, wx, wy) {
    leavePlan(selectedArmies());
    const armies = selectedArmies().filter(army => !army.rout);
    const rightX = -Math.sin(work.facing), rightY = Math.cos(work.facing);
    const along = (x, y) => (x - work.x) * rightX + (y - work.y) * rightY;
    armies.sort((first, second) => along(first.x, first.y) - along(second.x, second.y));
    let blocked = 0;
    armies.forEach((army, i) => {
      queue.delete(army.id);
      if (army.job) sendOrder('cancelJob', army, { quiet: true });
      // One army: the stretch nearest the click. Several: the trench split evenly between them.
      const lateral = armies.length === 1 ? along(wx, wy) : (-0.5 + (i + 0.5) / armies.length) * work.width;
      const spot = Sim.closestOnLine(work, work.x + rightX * lateral, work.y + rightY * lateral);
      if (!sendOrder('orderOccupy', army, { work: work.id, x: spot.x, y: spot.y, share: armies.length > 1 ? work.width / armies.length : null })) blocked++;
    });
    const centre = Sim.closestOnLine(work, wx, wy);
    if (blocked === armies.length) addMarker('no', centre.x, centre.y); else addMarker('dig', centre.x, centre.y);
    if (blocked) toast(blocked === 1 && armies.length === 1 ? armies[0].name + ' is entrenched and cannot move. Leave the trenches first.' : blocked + ' entrenched ' + (blocked === 1 ? 'army' : 'armies') + ' stayed put. Leave the trenches first.');
    else toast(armies.length === 1 ? armies[0].name + ' is marching to occupy the old trench.' : armies.length + ' armies are marching to occupy the old trench.');
    refreshPanel();
  }
  // A cursor that shows a right click will occupy the trench under it: a spade over a trench line.
  const OCCUPY_CURSOR = 'url("data:image/svg+xml,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">' +
    '<path d="M3 22 L9 18 L15 22 L21 18 L29 22" fill="none" stroke="#1d1a12" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>' +
    '<path d="M3 22 L9 18 L15 22 L21 18 L29 22" fill="none" stroke="#f0c85a" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>' +
    '<path d="M16 2 V10" stroke="#1d1a12" stroke-width="5" stroke-linecap="round"/><path d="M16 2 V10" stroke="#fff6d8" stroke-width="2.4" stroke-linecap="round"/>' +
    '<path d="M11 9 H21 L16 15 Z" fill="#fff6d8" stroke="#1d1a12" stroke-width="1.6" stroke-linejoin="round"/>' +
    '</svg>') + '") 16 18, pointer';
  let occupyCursor = false;
  function updateOccupyCursor() {
    const want = !!occupyTarget(hover);
    if (want === occupyCursor) return;
    occupyCursor = want;
    if (!armed) canvas.style.cursor = want ? OCCUPY_CURSOR : '';
  }

  // Shift + right click: add a stop after the current march (or start one).
  function cmdWaypoint(wx, wy, digIn) {
    leavePlan(selectedArmies());
    const armies = selectedArmies().filter(army => !army.entrenched && !army.charge && army.leaving <= 0);
    if (!armies.length) { cmdMove(wx, wy, digIn); return; }
    let centreX = 0, centreY = 0; armies.forEach(army => { centreX += army.x; centreY += army.y; }); centreX /= armies.length; centreY /= armies.length;
    for (const army of armies) {
      const x = wx + (army.x - centreX), y = wy + (army.y - centreY);
      const stops = queue.get(army.id) || [];
      if (!army.order && !stops.length) sendOrder('orderMove', army, { x, y, digIn });
      else {
        if (stops.length && stops[stops.length - 1].dig) stops[stops.length - 1].dig = false;   // only the last stop can be a dig-in
        stops.push({ x, y, dig: !!digIn }); queue.set(army.id, stops);
        if (army.order) sendOrder('dropDigIn', army);
      }
    }
    addMarker('way', wx, wy); refreshPanel();
  }
  // Walk each army on to its next stop when it arrives; contact with the enemy drops the rest of the route.
  function runQueues() {
    for (const [id, stops] of queue) {
      const army = sim.armies.find(other => other.id === id);
      if (!army || !army.alive || army.charge || army.entrenched || army.digging || !stops.length) { queue.delete(id); continue; }
      if (army.order || (networkGame && orderPending(id))) continue;
      if (army.firing || (army.near && army.nearDist < C.RELEASE)) { queue.delete(id); addLog(mySide, 'your ' + army.name + ' met the enemy and dropped the rest of its route', { cls: '', x: army.x, y: army.y }); continue; }
      const nextStop = stops.shift();
      sendOrder('orderMove', army, { x: nextStop.x, y: nextStop.y, digIn: nextStop.dig });
      if (!stops.length) queue.delete(id);
    }
  }
  function cmdEntrench() {
    const guns = selectedGuns();
    leavePlan([...guns, ...selectedArmies()]);
    selectedArmies().forEach(army => queue.delete(army.id));
    if (guns.length) {
      const allUp = guns.every(gun => gun.state === 'deployed' || gun.state === 'setup');
      guns.forEach(gun => allUp ? sendOrder('gunPack', gun) : sendOrder('gunDeploy', gun));
    }
    const armies = selectedArmies(); if (!armies.length) { refreshPanel(); return; }
    const allIn = armies.every(army => army.entrenched);
    for (const army of armies) {
      if (allIn) sendOrder('entrench', army);
      else if (armies.length === 1 || (!army.entrenched && !army.digging)) sendOrder('entrench', army);
    }
    refreshPanel();
  }
  const ARM_HINT = {
    dig: 'Click the map where the army should march and dig in · the gold line shows where the trench will go · click an old trench to move into it · Esc cancels',
    fallback: 'Click an old trench, or any spot, for this army to fall back to and dig in when it is driven out or told to retreat · click the army itself to clear it · Esc cancels',
    draw: 'Drag along the map to draw the shape of the trench · Esc cancels',
    fire: 'Click an enemy army, an enemy battery or a spot on the map for the guns to shell · Esc cancels',
    plan: 'Click an enemy trench you can see · drag along it to choose how much · Esc cancels',
    join: 'Click one of your armies in its trench: the engineers go in with it and its wire, reinforcing and bunkers go up ' + C.ENG_WORKS_PACE + ' times faster · Esc cancels'
  };
  const ARM_TITLE = { join: 'JOIN A TRENCH', plan: 'PLANNING AN OFFENSIVE', fallback: 'FALL-BACK LINE', dig: 'MARCH & DIG', draw: 'DRAW TRENCH', fire: 'PICK A TARGET' };
  function refreshBanner() {
    const el = $('banner'); let html = '', cls = '';
    const network = networkGame && $('end').hidden ? networkBanner() : null;     // a lost connection, a missing player, a pause (ui/lobby.js)
    if (network && network.first) { html = network.html; cls = network.cls; }
    else if (armed === 'plan' && draft && draft.target != null) html = '<b>' + ARM_TITLE.plan + '</b>Click your units to add or remove them · Shift + click an army for the follow-up · 1 2 3 barrage · Enter confirms · Esc cancels';
    else if (armed && ENG_MODES[armed]) html = '<b>' + ENG_TITLE[armed] + '</b>' + ENG_HINT[armed];
    else if (armed) html = '<b>' + ARM_TITLE[armed] + '</b>' + ARM_HINT[armed];
    else if (network) { html = network.html; cls = network.cls; }
    else if (started && paused && $('intro').hidden && $('newgame').hidden && $('end').hidden) { html = '<b>PAUSED</b>Space or Resume to carry on' + (watching ? '' : ' · you can still give orders'); cls = 'paused'; }
    if (el.innerHTML !== html) el.innerHTML = html;
    el.hidden = !html; el.className = cls;
  }
  function arm(mode) {
    if (mode && mode !== 'plan' && !selectedArmies().length && !selectedGuns().length) mode = null;
    if (mode && (ENG_MODES[mode] || mode === 'join') && !selectedEngineers().length) mode = null;
    if (armed === 'plan' && mode !== 'plan') planClear();
    if (mode === 'fire' && !selectedGuns().some(g => g.state === 'deployed' || g.state === 'setup')) mode = null;
    if (mode === armed) mode = null;                      // pressing the same button again cancels
    if (armed === 'plan' && !mode) planClear();
    armed = mode;
    $('planBtn').setAttribute('aria-pressed', armed === 'plan');
    $('marchDig').setAttribute('aria-pressed', armed === 'dig');
    $('gMarch').setAttribute('aria-pressed', armed === 'dig'); $('gFire').setAttribute('aria-pressed', armed === 'fire');
    $('fallback').setAttribute('aria-pressed', armed === 'fallback');
    $('drawShape').setAttribute('aria-pressed', armed === 'draw');
    canvas.style.cursor = armed ? 'cell' : ''; occupyCursor = false;
    $('hint').textContent = armed ? (ENG_HINT[armed] || ARM_HINT[armed]) : HINT;
    if (!$('eActions').hidden) refreshEngineerButtons(selectedArmies());
    refreshBanner();
  }
  function cmdRetreat() {
    const armies = selectedArmies(); if (!armies.length) return;
    leavePlan(armies);
    let retreated = 0; armies.forEach(army => { if (sendOrder('retreat', army)) retreated++; });
    if (!retreated) toast('That army cannot retreat now: it is charging, or already running.');
    refreshPanel();
  }
  function cmdFortify(what) {
    const armies = selectedArmies(); if (!armies.length) return;
    let fortified = 0, why = '';
    armies.forEach(army => { const reason = Sim.cantFortify(sim, army, what); if (reason) why = why || reason; else if (sendOrder('fortify', army, { what })) fortified++; });
    if (!fortified) toast(why + '.');
    refreshPanel(); refreshBar();
  }
  function cmdCharge() {
    const armies = selectedArmies(); if (!armies.length) return;
    leavePlan(armies);
    const charging = armies.filter(army => army.charge || Sim.detOf(sim, army));
    if (charging.length) charging.forEach(army => sendOrder('fallBack', army));
    else {
      let sent = 0; armies.forEach(army => { if (sendOrder('charge', army)) sent++; });
      if (!sent) toast(armies.some(army => Sim.chargeWait(sim, army) > 0) ? 'That army is still reorganising after its last charge. It needs a minute between charges.' : 'That army cannot charge now. It needs an enemy close enough (troops or guns within ' + C.OPEN_CHARGE_RANGE + ' in the open, ' + C.CHARGE_RANGE + ' from a trench) and no charge already under way.');
    }
    refreshPanel();
  }
  const NO_SHAPE = 'The trench cannot go there. It would come too close to the enemy, turn its back on its front, or leave the map.';
  // Turn a freehand stroke into the trench's shape. The stretch of trench the stroke runs along is replaced
  // by the stroke; a stroke that carries on past an end of the trench extends it that way.
  function applyStroke(army, strokePoints) {
    const faceX = Math.cos(army.facing), faceY = Math.sin(army.facing), front = army.depth / 2 + 7;
    const sideways = point => -(point.x - army.x) * faceY + (point.y - army.y) * faceX;
    let stroke = strokePoints.map(point => ({ x: point.x - faceX * front, y: point.y - faceY * front }));
    if (sideways(stroke[stroke.length - 1]) < sideways(stroke[0])) stroke.reverse();
    const thinned = [stroke[0]];
    for (const point of stroke) { const lastKept = thinned[thinned.length - 1]; if (Math.hypot(point.x - lastKept.x, point.y - lastKept.y) >= 35) thinned.push(point); }
    if (thinned.length < 2) { toast('Draw along the length of the trench to reshape it.'); return; }
    const strokeStart = Math.min(...thinned.map(sideways)), strokeEnd = Math.max(...thinned.map(sideways));
    const oldPoints = army.bend.map((bendValue, k) => { const handle = handlePos(army, k, army.bend); return { x: handle.x - faceX * front, y: handle.y - faceY * front }; });
    const shape = oldPoints.filter(point => sideways(point) < strokeStart - 30).concat(thinned, oldPoints.filter(point => sideways(point) > strokeEnd + 30));
    shapeTrench(army, shape);
  }
  // Reshape a trench, and say so when an end snapped onto another of your trenches.
  function shapeTrench(army, shape) {
    sendOrder('shapeTo', army, { points: shape }, result => {
      if (!result) { if (!networkGame) toast(NO_SHAPE); return; }     // a network refusal says so itself
      if (result.joins.length) toast('Joined to ' + result.joins.map(join => join.name.startsWith('the ') ? join.name : join.name + '\'s trench').join(' and ') + '.');
    });
  }
  function cmdHalt() { leavePlan([...selectedArmies(), ...selectedGuns()]); selectedArmies().forEach(army => { sendOrder('halt', army); queue.delete(army.id); }); selectedGuns().forEach(gun => sendOrder('gunHalt', gun)); refreshPanel(); }
