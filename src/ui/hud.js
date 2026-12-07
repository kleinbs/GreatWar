  // FILE ui/hud.js : the command bar, battery and aircraft panels, and toasts.
  /* ---------- HUD ---------- */
  function refreshBar() {
    // The enemy's side of the bar counts only what you can see through the fog right now, never their true total.
    const b = Sim.strength(sim, 0), over = sim.winner !== null;
    const r = over ? Sim.strength(sim, 1) : sim.armies.reduce((n, a) => n + (a.alive && a.side !== 0 && spot.has(a.id) ? a.dots.length : 0), 0);
    const tell = over || showEnemyNumbers;
    $('blueMen').textContent = men(b); $('redMen').textContent = !tell ? '?' : over ? men(r) : r ? men(r) + ' in sight' : 'none in sight';
    $('redMen').title = over ? '' : tell ? 'Enemy troops you can see right now. The rest are hidden in the fog.' : 'Tick "Enemy numbers" to count the enemy troops you can see.';
    $('balance').style.setProperty('--blue', (tell && r ? b / (b + r) * 100 : 50) + '%');
    $('balance').style.opacity = tell && r ? 1 : 0.45;
    const t = Math.floor(sim.time);
    $('clock').textContent = Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
    const wait = Math.max(0, Math.ceil(sim.nextReinf - sim.time)), open = sim.roadsOpen[0];
    const shortOf = sim.armies.filter(a => a.alive && a.side === 0 && !a.parent && a.roads && a.roads.length < sim.roads.length).length;
    $('supply').textContent = 'Reinforcements in ' + wait + ' s · ' + (shortOf ? shortOf + (shortOf === 1 ? ' army has' : ' armies have') + ' roads cut' : (sim.roads.length === 1 ? 'the road is open' : (sim.roads.length === 2 ? 'both' : 'all ' + sim.roads.length) + ' roads open'));
    const myTowns = sim.towns.filter(t => t.owner === 0).length;
    $('supply').textContent += (' · rail depots ' + sim.depots.filter(d => d.owner === 0).length + ' of ' + sim.depots.length + (sim.rail.held[0] ? ': you run the railway, supplies doubled' : '')) + (myTowns ? ' · ' + myTowns + (myTowns === 1 ? ' town' : ' towns') + ' (+' + myTowns * C.TOWN_POINTS + ' points a convoy)' : '');
    $('supply').classList.toggle('warn', shortOf > 0);
    const pts = Math.floor(sim.points[0]);
    $('points').textContent = pts.toLocaleString('en-US');
    const any = STORE.some(s => !Sim.cantBuy(sim, 0, s.item));
    $('storeBtn').classList.toggle('ready', any);
    refreshStore();
    $('pause').textContent = paused ? 'Resume' : 'Pause';
    $('pause').setAttribute('aria-pressed', paused);
    document.querySelectorAll('[data-speed]').forEach(el => el.setAttribute('aria-pressed', Number(el.dataset.speed) === speedIdx));
  }

  function selArmies() {
    // An assault party that has rejoined its army hands the selection back to that army.
    for (const id of [...selected]) { const a = sim.armies.find(o => o.id === id); if (a && !a.alive && a.mergedInto) { selected.delete(id); selected.add(a.mergedInto); } }
    return sim.armies.filter(a => a.alive && selected.has(a.id));
  }

  // Your batteries in the selection, and the battery (or enemy battery) under a point on the map.
  function selPlanes() { return sim.planes.filter(p => p.alive && p.side === 0 && selected.has(p.id)); }
  function planeAt(wx, wy, side) {
    let best = null, bd = Math.max(22, 18 / cam.scale) ** 2;
    for (const p of sim.planes) if (p.alive && p.side === (side || 0) && (p.side === 0 || spot.has(p.id))) { const q = (p.x - wx) ** 2 + (p.y - wy) ** 2; if (q < bd) { bd = q; best = p; } }
    return best;
  }
  function planePanel(p, foe) {
    const max = (p.kind === 'scout' ? C.SCOUT : C.FIGHTER).hp;
    $('pTitle').textContent = (foe ? 'Enemy ' : '') + p.name;
    $('pBody').innerHTML = (p.kind === 'scout' ? 'Scout: sees far, takes pot shots at aircraft' : 'Fighter: hunts enemy aircraft') + ' · health <b>' + Math.ceil(p.hp) + '</b> / ' + max + ' · ' + planeState(p) +
      (p.hit ? ' · <span class="warn">under fire</span>' : '');
  }
  function selGuns() { return sim.guns.filter(g => g.alive && g.side === 0 && selected.has(g.id)); }
  function gunAt(wx, wy, side) {
    let best = null, bd = Math.max(18, 16 / cam.scale) ** 2;
    for (const g of sim.guns) if (g.alive && g.side === (side || 0) && shown(g)) { const q = (g.x - wx) ** 2 + (g.y - wy) ** 2; if (q < bd) { bd = q; best = g; } }
    return best;
  }
  const gunState = g => g.state === 'setup' ? 'Unlimbering, ready in ' + Math.ceil(g.t) + ' s' : g.state === 'packing' ? 'Limbering up, can move in ' + Math.ceil(g.t) + ' s'
    : g.state === 'deployed' ? (g.planFire === 'hold' ? 'Deployed, holding fire for the offensive' : g.planFire === 'barrage' ? 'Barrage' + (g.firing ? ', drumfire' : ', out of shells') : g.planFire && g.firing ? 'Firing for the offensive' : g.firing ? 'Deployed, firing' : 'Deployed, nothing in reach') : g.order ? (g.order.deploy ? 'Marching to deploy' : 'On the march') : 'Limbered';
  function gunTargetText(g) {
    const t = g.aim || (g.state === 'deployed' && g.target);
    if (!t) return '';
    const who = t.gun != null ? sim.guns.find(o => o.id === t.gun) : t.army != null ? sim.armies.find(o => o.id === t.army) : null;
    const name = who ? (who.side === g.side ? 'your ' : 'enemy ') + who.name : 'a spot on the map';
    return (g.aim ? ' · ordered to shell ' : ' · shelling ') + name;
  }
  function gunPanel(g, foe) {
    $('pTitle').textContent = (foe ? 'Enemy ' : '') + g.name;
    $('pBody').innerHTML = 'Artillery · health <b>' + Math.ceil(g.hp) + '</b> / ' + C.GUN_HP + (g.hp < C.GUN_HP ? ' (fires ' + Math.round(C.GUN_RELOAD / Sim.gunReload(g) * 100) + '% as fast)' : '') + ' · ' + gunState(g) + gunTargetText(g) +
      (foe ? '' : ' · shells <b>' + Math.floor(g.ammo) + '</b> / ' + C.GUN_AMMO + (g.supply < 1 ? ' · <span class="warn">' + (g.supply === 0 ? 'no shells getting through: supply roads cut' : 'supply roads partly cut') + '</span>' : '') +
        (g.ammo < 1 ? ' · <span class="warn">out of shells</span>' : '') + (foe ? '' : (n => n ? ' · ' + n + ' shell ' + (n === 1 ? 'convoy' : 'convoys') + ' on the way' : '')(sim.convoys.filter(c => c.gun === g.id).length)) +
        (g.state === 'deployed' ? ' · ranging in ' + Math.round(Math.min(1, g.laid / C.GUN_ZERO_TIME) * 100) + '%' : '')) +
      (g.underFire ? ' · <span class="warn">under rifle fire</span>' : sim.time - (g.shelled || -99) < 5 ? ' · <span class="warn">under shellfire</span>' : '') +
      (foe ? '' : ' · range ' + C.GUN_MIN + ' to ' + C.GUN_RANGE);
  }

  function refreshPanel() {
    const list = selArmies();
    const panel = $('panel');
    const guns = selGuns(), planes = selPlanes();
    $('aActions').hidden = !planes.length;
    if (planes.length) offIf($('aHome'), planes.every(p => p.state !== 'air') ? 'Already landed or on the way home.' : '');
    if (!list.length && !guns.length && planes.length) {
      $('panel').classList.remove('enemy'); $('gActions').hidden = true;
      if (planes.length === 1) planePanel(planes[0]);
      else { $('pTitle').textContent = planes.length + ' aircraft selected'; $('pBody').innerHTML = planes.map(p => p.name + ': ' + planeState(p)).join(' · '); }
      $('pActions').hidden = true; $('pTip').hidden = true; $('hint').hidden = !armed; return;
    }
    const foePlane = !list.length && !guns.length && inspected ? sim.planes.find(p => p.id === inspected && p.alive && spot.has(p.id)) : null;
    if (foePlane) { $('panel').classList.add('enemy'); planePanel(foePlane, true); $('pActions').hidden = true; $('gActions').hidden = true; $('pTip').hidden = true; $('hint').hidden = true; return; }
    $('gActions').hidden = !guns.length;
    if (guns.length) {
      const allUp = guns.every(g => g.state === 'deployed' || g.state === 'setup');
      $('gDeploy').textContent = allUp ? 'Limber up (E)' : 'Deploy here (E)';
      offIf($('gDeploy'), guns.every(g => g.state === 'packing') ? 'Already limbering up.' : '');
      $('gFire').hidden = $('gFree').hidden = !guns.some(g => g.state === 'deployed' || g.state === 'setup');
      offIf($('gFree'), !guns.some(g => g.aim) ? 'The guns already pick their own targets.' : '');
    }
    if (!list.length && guns.length) {
      $('panel').classList.remove('enemy');
      if (guns.length === 1) gunPanel(guns[0]);
      else { $('pTitle').textContent = guns.length + ' batteries selected'; $('pBody').innerHTML = guns.map(g => g.name.replace(' Battery', '') + ': ' + gunState(g).toLowerCase()).join(' · '); }
      $('pActions').hidden = true; $('pTip').hidden = true; $('hint').hidden = !armed; return;
    }
    const foeGun = !list.length && inspected ? sim.guns.find(g => g.id === inspected && g.alive && spot.has(g.id)) : null;
    if (foeGun) { $('panel').classList.add('enemy'); gunPanel(foeGun, true); $('pActions').hidden = true; $('pTip').hidden = true; $('hint').hidden = true; if (armed && armed !== 'plan') arm(null); return; }
    const foe = !list.length && inspected ? sim.armies.find(a => a.id === inspected && a.alive && spot.has(a.id)) : null;
    $('panel').classList.toggle('enemy', !!foe);
    if (foe) {
      $('pTitle').textContent = 'Enemy ' + foe.name;
      $('pBody').innerHTML = (showEnemyNumbers ? '<b>' + men(foe.dots.length) + '</b> troops · ' : 'Strength unknown: judge it by the dots, or tick Enemy numbers · ') + stateText(foe) +
        (foe.charge ? ' · charge morale <b>' + Math.round(foe.charge.morale * 100) + '%</b>' : '') + (foe.firing && foe.near ? ' · firing on your ' + foe.near.name : '');
      $('pActions').hidden = true; $('pTip').hidden = true; $('hint').hidden = true; if (armed && armed !== 'plan') arm(null); return;
    }
    if (!list.length) {
      $('pTitle').textContent = 'No army selected';
      $('pBody').textContent = 'Click one of your blue armies, or drag a box around several.';
      $('pActions').hidden = true; $('pTip').hidden = true; $('hint').hidden = false; if (armed && armed !== 'plan') arm(null); return;
    }
    $('pActions').hidden = false;
    if (list.length === 1) {
      const a = list[0];
      $('pTitle').textContent = a.name;
      $('pBody').innerHTML = '<b>' + men(a.dots.length) + '</b> / ' + men(C.MAX_ARMY) + ' troops' + ' · ' + stateText(a) +
        ' · stamina ' + Math.round(Sim.stamina(sim, a) * 100) + '%' + (Sim.stamina(sim, a) < 0.55 ? ' <span class="warn">(' + (Sim.stamina(sim, a) < 0.25 ? 'exhausted' : 'tired') + ')</span>' : '') +
        (a.rear ? ' · <span class="warn">hit from the rear</span>' : a.flanked ? ' · <span class="warn">flanked</span>' : '') +
        (a.charge ? ' · charge morale <b>' + Math.round(a.charge.morale * 100) + '%</b>' : '') +
        (Sim.detOf(sim, a) ? ' · half the army is out on a charge (morale <b>' + Math.round(Sim.detOf(sim, a).charge.morale * 100) + '%</b>)' : '') +
        (a.rout ? ' · <span class="warn">running for ' + (a.rout.line ? 'its fall-back line' : 'its road end') + '</span>' : Sim.disordered(sim, a) ? ' · <span class="warn">disordered: fires badly' + (a.entrenched ? '' : ' and is easy to hurt') + '</span>' : '') +
        (a.entrenched && Sim.trenchHold(a) < 0.995 ? ' · <span class="warn">trench ' + holdWord(Sim.trenchHold(a)) + ': ' + Math.round(Sim.trenchHold(a) * 100) + '% strength</span>' : '') +
        (a.entrenched && a.wire > 0.03 ? ' · wire ' + Math.round(a.wire * 100) + '%' : '') + (a.entrenched && a.bunker ? ' · bunkers' : '') + (a.fallback ? ' · fall-back line set' : '') +
        (a.entrenched && a.trench < 0.95 ? ' · <span class="warn">trench wrecked to ' + Math.round(a.trench * 100) + '%</span>' : '') +
        (a.short > 0 ? ' · <span class="warn">losing men to short supply</span>' : '') +
        (a.firing && a.targets && a.targets.length > 1 ? ' · firing on ' + a.targets.length + ' enemy armies' : a.firing && a.near ? ' · firing on enemy ' + a.near.name : '') +
        (a.roads && a.roads.length < sim.roads.length ? ' · <span class="warn">supply ' + a.roads.length + ' of ' + sim.roads.length + ' roads</span>' : '') +
        (a.hgt > 0.25 ? ' · on high ground (' + Math.round(a.hgt * 120 / 5) * 5 + ' m): more range and cover against anyone lower' + (a.entrenched ? ', more again dug in' : '') : '') +
        (a.entrenched || a.digging || a.charge ? '' : ' · speed ' + Math.round(Sim.speedOf(a.dots.length) * (a.order ? a.pace || 1 : 1)) + (a.order && a.pace > 1.2 ? ' (on a road)' : a.order && a.pace < 0.85 ? ' (uphill)' : ''));
    } else {
      const n = list.reduce((s, a) => s + a.dots.length, 0);
      $('pTitle').textContent = list.length + ' armies selected';
      $('pBody').innerHTML = '<b>' + men(n) + '</b> troops · ' + list.map(a => a.name.replace(' Army', '')).join(', ');
    }
    if (guns.length) $('pBody').innerHTML += ' · with ' + guns.length + (guns.length === 1 ? ' battery' : ' batteries');
    const allIn = list.every(a => a.entrenched), anyDig = list.some(a => a.digging);
    $('marchDig').hidden = list.every(a => a.entrenched || a.charge);
    $('bend').hidden = !list.some(a => a.bend && a.leaving <= 0);
    $('pTip').hidden = !handleArmy();
    $('hint').hidden = !armed;
    $('connect').hidden = $('drawShape').hidden = !handleArmy();
    const charging = list.some(a => a.charge || Sim.detOf(sim, a));
    const canGo = list.some(a => a.mode === 'line' && a.leaving <= 0 && !a.parent && a.near && a.nearDist < C.CHARGE_RANGE);
    $('charge').hidden = false;
    const waits = list.filter(a => a.mode === 'line' && !a.parent).map(a => Sim.chargeWait(sim, a)), wait = waits.length ? Math.min(...waits) : 0;
    $('charge').textContent = charging ? 'Fall back (T)' : wait > 0 && canGo ? 'Reorganising ' + Math.ceil(wait) + ' s' : 'Over the top (T)';
    offIf($('charge'), charging ? '' : !list.some(a => a.mode === 'line') ? 'Deploy or dig in first: an army in column cannot charge.'
      : !canGo ? 'No enemy within reach (' + C.CHARGE_RANGE + '). Get closer first.' : wait > 0 ? 'Still reorganising after the last charge: ready in ' + Math.ceil(wait) + ' s.' : '');
    $('charge').dataset.tip = charging ? 'Call the chargers back to their own line.' : 'Half the army leaves the line and charges the nearest enemy. Heavy losses crossing open ground; the other half holds the trench.';
    $('entrench').hidden = $('halt').hidden = list.every(a => a.charge);
    $('wire').hidden = $('bunker').hidden = !list.some(a => a.entrenched);
    const dug = list.filter(a => a.entrenched);
    offIf($('wire'), dug.length && dug.every(a => Sim.cantFortify(sim, a, 'wire')) ? Sim.cantFortify(sim, dug[0], 'wire') + '.' : '');
    offIf($('bunker'), dug.length && dug.every(a => Sim.cantFortify(sim, a, 'bunker')) ? Sim.cantFortify(sim, dug[0], 'bunker') + '.' : '');
    $('retreat').hidden = $('fallback').hidden = list.every(a => a.parent);
    offIf($('retreat'), list.every(a => a.rout) ? 'Already running: it takes orders again when it has rallied.' : list.every(a => a.charge) ? 'Call the charge off first.' : '');
    $('entrench').textContent = allIn ? 'Leave trench (E)' : anyDig && list.length === 1 ? 'Stop digging (E)' : 'Entrench (E)';
  }

  // Grey a button out but keep it hoverable, so its tip can say why it cannot be used.
  function offIf(el, why) {
    if (why) { el.setAttribute('aria-disabled', 'true'); el.dataset.why = why; }
    else { el.removeAttribute('aria-disabled'); delete el.dataset.why; }
  }
  function toast(text, cls) {
    // The same notice twice within a few seconds is shown once.
    const same = toasts.find(t => t.text === text);
    if (same) { same.until = performance.now() + 4500; renderToasts(); return; }
    toasts.push({ text, cls, until: performance.now() + 4500 });
    renderToasts();
  }
  function renderToasts() {
    const now = performance.now();
    while (toasts.length && toasts[0].until < now) toasts.shift();
    const el = $('toasts');
    const html = toasts.slice(-3).map(t => '<div class="toast ' + (t.cls || '') + '">' + t.text + '</div>').join('');
    if (el.innerHTML !== html) el.innerHTML = html;
    // Notices sit below the offensive bar and the mode banner, never over them.
    let top = 12;
    for (const id of ['planBar', 'banner']) { const b = $(id); if (b && !b.hidden && b.offsetHeight) top = Math.max(top, b.offsetTop + b.offsetHeight + 8); }
    const want = top + 'px'; if (el.style.top !== want) el.style.top = want;
  }

