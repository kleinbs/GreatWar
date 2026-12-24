  // FILE ui/hud.js : the command bar, battery and aircraft panels, and toasts.
  /* ---------- HUD ---------- */
  function refreshBar() {
    // The enemy's side of the bar counts only what you can see through the fog right now, never their true total.
    const blueCount = Sim.strength(sim, mySide), gameOver = sim.winner !== null;
    const redCount = gameOver ? Sim.strength(sim, enemySide()) : sim.armies.reduce((sum, army) => sum + (army.alive && army.side !== mySide && spottedIds.has(army.id) ? army.dots.length : 0), 0);
    const showRed = gameOver || showEnemyNumbers || watching;
    $('blueMen').textContent = men(blueCount); $('redMen').textContent = !showRed ? '?' : gameOver ? men(redCount) : redCount ? men(redCount) + ' in sight' : 'none in sight';
    $('redMen').title = gameOver ? '' : showRed ? 'Enemy troops you can see right now. The rest are hidden in the fog.' : 'Tick "Enemy numbers" to count the enemy troops you can see.';
    $('balance').style.setProperty('--blue', (showRed && redCount ? blueCount / (blueCount + redCount) * 100 : 50) + '%');
    $('balance').style.opacity = showRed && redCount ? 1 : 0.45;
    const t = Math.floor(sim.time);
    $('clock').textContent = Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
    const wait = Math.max(0, Math.ceil(sim.nextReinf - sim.time)), open = sim.roadsOpen[mySide];
    const shortOf = sim.armies.filter(army => army.alive && army.side === mySide && !army.parent && army.supplyShare != null && army.supplyShare < 0.999).length;
    $('supply').textContent = 'Reinforcements in ' + wait + ' s · ' + (shortOf ? shortOf + (shortOf === 1 ? ' army is' : ' armies are') + ' short of supply' : (sim.roads.length === 1 ? 'the road is open' : (sim.roads.length === 2 ? 'both' : 'all ' + sim.roads.length) + ' roads open'));
    const myTowns = sim.towns.filter(town => Sim.holderOf(town) === mySide && !town.city).length, myCity = sim.towns.find(town => Sim.holderOf(town) === mySide && town.city);
    const townPay = sim.towns.reduce((total, town) => total + (Sim.holderOf(town) === mySide ? Sim.townPoints(town) : 0), 0);
    const held = sim.depots.filter(depot => Sim.holderOf(depot) === mySide).length, paying = sim.rail.held[mySide] ? sim.rail.held[mySide].depots : 0;
    $('supply').textContent += (!sim.depots.length ? '' : ' · rail depots ' + held + ' of ' + sim.depots.length + (held ? (paying === held ? '' : ', ' + paying + ' paying') + (paying ? ': supplies +' + Math.round(paying * C.RAIL_PER_DEPOT * 100) + '%' : '') : '')) + (townPay ? ' · ' + [myCity ? 'the city' : '', myTowns ? myTowns + (myTowns === 1 ? ' town' : ' towns') : ''].filter(Boolean).join(' and ') + ' (+' + townPay + ' points a convoy)' : '');
    // (12-19) Summits held, on the Isonzo.
    if (sim.peaks && sim.peaks.length) { const peaksHeld = sim.peaks.filter(peak => Sim.holderOf(peak) === mySide).length; $('supply').textContent += ' · summits ' + peaksHeld + ' of ' + sim.peaks.length + (peaksHeld ? ' (+' + peaksHeld * C.SUMMIT_POINTS + ' points a convoy, guns spotted below them)' : ''); }
    $('supply').classList.toggle('warn', shortOf > 0);
    // Separate points: this commander's own purse (the side's total is the sum of its commanders' purses).
    const points = Math.floor(myPoints());
    $('points').textContent = points.toLocaleString('en-US');
    $('points').title = sim.seatPoints && !watching ? 'Your own points: each commander on your side has their own.' : '';
    const canBuy = !watching && STORE.some(entry => !Sim.cantBuy(sim, mySide, entry.item, mySeat));
    $('storeBtn').classList.toggle('ready', canBuy);
    refreshStore();
    $('pause').textContent = networkGame ? networkPauseLabel() : paused ? 'Resume' : 'Pause';
    $('pause').disabled = watching && networkGame; $('storeBtn').hidden = watching; $('planBtn').hidden = watching;
    $('pause').setAttribute('aria-pressed', paused);
    document.querySelectorAll('[data-speed]').forEach(el => el.setAttribute('aria-pressed', Number(el.dataset.speed) === speedIndex));
  }

  function selectedArmies() {
    // An assault party that has rejoined its army hands the selection back to that army.
    for (const id of [...selected]) { const army = sim.armies.find(other => other.id === id); if (army && !army.alive && army.mergedInto) { selected.delete(id); selected.add(army.mergedInto); } }
    return sim.armies.filter(army => army.alive && selected.has(army.id));
  }

  // Your batteries in the selection, and the battery (or enemy battery) under a point on the map.
  function selectedPlanes() { return sim.planes.filter(plane => plane.alive && mine(plane) && selected.has(plane.id)); }
  function planeAt(wx, wy, side) {
    let best = null, bestDist = Math.max(22, 18 / cam.scale) ** 2;
    for (const plane of sim.planes) if (plane.alive && (side == null ? mine(plane) : plane.side === side) && (plane.side === mySide || spottedIds.has(plane.id))) { const distSq = (plane.x - wx) ** 2 + (plane.y - wy) ** 2; if (distSq < bestDist) { bestDist = distSq; best = plane; } }
    return best;
  }
  function planePanel(plane, foe) {
    const maxHp = (plane.kind === 'scout' ? C.SCOUT : C.FIGHTER).hp;
    $('pTitle').textContent = (foe ? 'Enemy ' : '') + plane.name;
    $('pBody').innerHTML = (plane.kind === 'scout' ? 'Scout: sees far, takes pot shots at aircraft' : 'Fighter: hunts enemy aircraft') + ' · health <b>' + Math.ceil(plane.hp) + '</b> / ' + maxHp + ' · ' + planeState(plane) +
      (plane.hit ? ' · <span class="warn">under fire</span>' : '');
  }
  // (12-08) Storm of steel for the selected batteries.
  function cmdStorm() {
    const guns = selectedGuns(); if (!guns.length) { toast('Select a deployed battery first.'); return; }
    const storming = [];
    let answers = 0;
    // Each battery's answer comes at once in single player, or from the server in a network game.
    const answered = () => {
      if (++answers < guns.length) return;
      if (storming.length) toast(storming.map(gun => gun.name).join(', ') + ': storm of steel for ' + C.STORM_TIME + ' s.');
      else if (!networkGame) toast('No storm: ' + Sim.cantStorm(sim, guns[0]) + '.');
    };
    for (const gun of guns) sendOrder('gunStorm', gun, null, done => { if (done) storming.push(gun); answered(); });
    refreshPanel();
  }
  function selectedGuns() { return sim.guns.filter(gun => gun.alive && mine(gun) && selected.has(gun.id)); }
  function gunAt(wx, wy, side) {
    let best = null, bestDist = Math.max(18, 16 / cam.scale) ** 2;
    for (const gun of sim.guns) if (gun.alive && (side == null ? mine(gun) : gun.side === side) && shown(gun)) { const distSq = (gun.x - wx) ** 2 + (gun.y - wy) ** 2; if (distSq < bestDist) { bestDist = distSq; best = gun; } }
    return best;
  }
  const gunState = gun => gun.state === 'setup' ? 'Unlimbering, ready in ' + Math.ceil(gun.t) + ' s' : gun.state === 'packing' ? 'Limbering up, can move in ' + Math.ceil(gun.t) + ' s'
    : gun.state === 'deployed' ? (gun.planFire === 'hold' ? 'Deployed, holding fire for the offensive' : Sim.storming(sim, gun) ? 'Storm of steel: ' + Math.ceil(gun.stormUntil - sim.time) + ' s left' : gun.planFire === 'barrage' ? 'Barrage' + (gun.firing ? ', drumfire' : ', out of shells') : gun.planFire && gun.firing ? 'Firing for the offensive' : gun.firing ? 'Deployed, firing' : 'Deployed, nothing in reach') : gun.order ? (gun.order.deploy ? 'Marching to deploy' : 'On the march') : 'Limbered';
  function gunTargetText(gun) {
    const target = gun.aim || (gun.state === 'deployed' && gun.target);
    if (!target) return '';
    const who = target.gun != null ? sim.guns.find(other => other.id === target.gun) : target.army != null ? sim.armies.find(other => other.id === target.army) : target.train != null ? sim.trains.find(other => other.id === target.train) : null;
    const name = who ? (who.side === gun.side ? 'your ' : 'enemy ') + (who.name || (who.kind === 'armoured' ? 'armoured train' : 'supply train')) : target.train != null ? 'a train' : 'a spot on the map';
    return (gun.aim ? ' · ordered to shell ' : ' · shelling ') + name;
  }
  const REPAIR_TEXT = { resting: '<b>crews repairing</b>', firing: 'repairing slowly while it fires', engineers: '<b>engineers repairing</b> (3x)', 'under fire': 'repairs start ' + C.GUN_REPAIR_QUIET + ' s after it is last hit', 'no supply': '<span class="warn">no repairs: supply cut</span>' };
  // (Brian 12-24) How quickly its shells come up: wagons crawl over open ground, go better on a worn track, best by road.
  function convoyPaceText(gun) {
    if (!gun.convoyGap || gun.convoyGap < C.CONVOY_EVERY + 2) return '';
    const share = Math.round(C.CONVOY_EVERY / gun.convoyGap * 100), how = gun.convoyOpen > 20 ? 'the last ' + Math.round(gun.convoyOpen) + ' over open ground' : 'along a dirt track';
    return ' · <span class="warn">shells coming up slowly (' + share + '% of the road rate, ' + how + '): a road to it would help</span>';
  }
  function gunPanel(gun, foe) {
    $('pTitle').textContent = (foe ? 'Enemy ' : '') + gun.name;
    $('pBody').innerHTML = 'Artillery · health <b>' + Math.ceil(gun.hp) + '</b> / ' + C.GUN_HP + (gun.hp < C.GUN_HP ? ' (fires ' + Math.round(C.GUN_RELOAD / Sim.gunReload(gun) * 100) + '% as fast)' : '') + (gun.hp < C.GUN_HP && gun.repair ? ' · ' + REPAIR_TEXT[gun.repair] : '') + ' · ' + gunState(gun) + gunTargetText(gun) +
      (foe ? '' : ' · shells <b>' + Math.floor(gun.ammo) + '</b> / ' + C.GUN_AMMO + (gun.supply < 1 ? ' · <span class="warn">' + (gun.supply === 0 ? 'no shells getting through: supply roads cut' : 'supply roads partly cut') + '</span>' : '') +
        (gun.ammo < 1 ? ' · <span class="warn">out of shells</span>' : '') + convoyPaceText(gun) + (foe ? '' : (count => count ? ' · ' + count + ' shell ' + (count === 1 ? 'convoy' : 'convoys') + ' on the way' : '')(sim.convoys.filter(convoy => convoy.gun === gun.id).length)) +
        (gun.state === 'deployed' ? ' · ranging in ' + Math.round(Math.min(1, gun.laid / C.GUN_ZERO_TIME) * 100) + '%' : '')) +
      (gun.underFire ? ' · <span class="warn">under rifle fire</span>' : sim.time - (gun.shelled || -99) < 5 ? ' · <span class="warn">under shellfire</span>' : '') +
      (foe ? '' : ' · range ' + C.GUN_MIN + ' to ' + C.GUN_RANGE + ((reach => reach > C.GUN_RANGE + 20 ? ' (up to ' + reach + ' at targets below it on this hill)' : '')(Math.round(Sim.gunRange(sim, gun, -9999, -9999)))));
  }

  function refreshPanel() {
    const armies = selectedArmies();
    const panel = $('panel');
    const guns = selectedGuns(), planes = selectedPlanes();
    $('aActions').hidden = !planes.length;
    if (planes.length) disableIf($('aHome'), planes.every(plane => plane.state !== 'air') ? 'Already landed or on the way home.' : '');
    if (!armies.length && !guns.length && planes.length) {
      $('panel').classList.remove('enemy'); $('gActions').hidden = true;
      if (planes.length === 1) planePanel(planes[0]);
      else { $('pTitle').textContent = planes.length + ' aircraft selected'; $('pBody').innerHTML = planes.map(plane => plane.name + ': ' + planeState(plane)).join(' · '); }
      $('pActions').hidden = true; $('pTip').hidden = true; $('hint').hidden = !armed; return;
    }
    const foePlane = !armies.length && !guns.length && inspected ? sim.planes.find(plane => plane.id === inspected && plane.alive && spottedIds.has(plane.id)) : null;
    if (foePlane) { $('panel').classList.add('enemy'); planePanel(foePlane, true); $('pActions').hidden = true; $('gActions').hidden = true; $('pTip').hidden = true; $('hint').hidden = true; return; }
    $('gActions').hidden = !guns.length;
    if (guns.length) {
      const allUp = guns.every(gun => gun.state === 'deployed' || gun.state === 'setup');
      $('gDeploy').textContent = allUp ? 'Limber up (E)' : 'Deploy here (E)';
      disableIf($('gDeploy'), guns.every(gun => gun.state === 'packing') ? 'Already limbering up.' : '');
      $('gFire').hidden = $('gFree').hidden = $('gStorm').hidden = !guns.some(gun => gun.state === 'deployed' || gun.state === 'setup');
      const stormWhy = guns.map(gun => Sim.cantStorm(sim, gun)); disableIf($('gStorm'), stormWhy.every(Boolean) ? stormWhy[0].replace(/^./, ch => ch.toUpperCase()) + '.' : '');
      disableIf($('gFree'), !guns.some(gun => gun.aim) ? 'The guns already pick their own targets.' : '');
    }
    $('eActions').hidden = true;
    if (!armies.length && guns.length) {
      $('panel').classList.remove('enemy');
      if (guns.length === 1) gunPanel(guns[0]);
      else { $('pTitle').textContent = guns.length + ' batteries selected'; $('pBody').innerHTML = guns.map(gun => gun.name.replace(' Battery', '') + ': ' + gunState(gun).toLowerCase()).join(' · '); }
      $('pActions').hidden = true; $('pTip').hidden = true; $('hint').hidden = !armed; return;
    }
    const foeGun = !armies.length && inspected ? sim.guns.find(gun => gun.id === inspected && gun.alive && spottedIds.has(gun.id)) : null;
    if (foeGun) { $('panel').classList.add('enemy'); gunPanel(foeGun, true); $('pActions').hidden = true; $('pTip').hidden = true; $('hint').hidden = true; if (armed && armed !== 'plan') arm(null); return; }
    const foe = !armies.length && inspected ? sim.armies.find(army => army.id === inspected && army.alive && spottedIds.has(army.id)) : null;
    $('panel').classList.toggle('enemy', !!foe);
    if (foe) {
      $('pTitle').textContent = 'Enemy ' + foe.name;
      $('pBody').innerHTML = (showEnemyNumbers ? '<b>' + men(foe.dots.length) + '</b> troops · ' : 'Strength unknown: judge it by the dots, or tick Enemy numbers · ') + stateText(foe) +
        (foe.charge ? ' · charge morale <b>' + Math.round(foe.charge.morale * 100) + '%</b>' : '') + (foe.firing && foe.near ? ' · firing on your ' + foe.near.name : '');
      $('pActions').hidden = true; $('pTip').hidden = true; $('hint').hidden = true; if (armed && armed !== 'plan') arm(null); return;
    }
    if (!armies.length) {
      $('pTitle').textContent = 'No army selected';
      $('pBody').textContent = watching ? 'You are watching the ' + sideWord(mySide) + ': ' + tapWord() + ' a unit to see what it is doing.' : matchMedia('(pointer: coarse)').matches ? 'Tap one of your ' + nationAdjective(nationOf(mySide)) + ' armies, or open Units. With units selected, a tap on the map is an order.' : 'Click one of your ' + nationAdjective(nationOf(mySide)) + ' armies, or drag a box around several.';
      $('pActions').hidden = true; $('pTip').hidden = true; $('hint').hidden = false; if (armed && armed !== 'plan') arm(null); return;
    }
    $('pActions').hidden = false;
    if (armies.length === 1) {
      const army = armies[0];
      $('pTitle').textContent = army.name;
      $('pBody').innerHTML = '<b>' + men(army.dots.length) + '</b> / ' + men(Sim.capOf(army)) + (army.engineer ? ' men · <b>' + jobText(army) + '</b>' : ' troops') + ' · ' + stateText(army) +
        ' · stamina ' + Math.round(Sim.stamina(sim, army) * 100) + '%' + (Sim.stamina(sim, army) < 0.55 ? ' <span class="warn">(' + (Sim.stamina(sim, army) < 0.25 ? 'exhausted' : 'tired') + ')</span>' : '') +
        (army.rear ? ' · <span class="warn">hit from the rear</span>' : army.flanked ? ' · <span class="warn">flanked</span>' : '') +
        (army.charge ? ' · charge morale <b>' + Math.round(army.charge.morale * 100) + '%</b>' : '') +
        (Sim.detOf(sim, army) ? ' · half the army is out on a charge (morale <b>' + Math.round(Sim.detOf(sim, army).charge.morale * 100) + '%</b>)' : '') +
        (army.rout ? ' · <span class="warn">running for ' + (army.rout.line ? 'its fall-back line' : 'its road end') + '</span>' : Sim.disordered(sim, army) ? ' · <span class="warn">disordered: fires badly' + (army.entrenched ? '' : ' and is easy to hurt') + '</span>' : '') +
        (army.entrenched && Sim.trenchHold(army) < 0.995 ? ' · <span class="warn">trench ' + holdWord(Sim.trenchHold(army)) + ': ' + Math.round(Sim.trenchHold(army) * 100) + '% strength</span>' : '') +
        (army.entrenched ? ' · ' + worksText(army) : '') + (Sim.hasSappers(army) ? ' · <b>' + army.sappers.map(entry => entry.name).join(' and ') + '</b> in the trench (' + army.sappers.reduce((count, entry) => count + (entry.men || 0), 0) * C.MEN_PER_DOT + ' men): works ' + C.ENG_WORKS_PACE + 'x faster' : '') + (army.machineGuns ? ' · machine guns' + (Sim.gunsInTrench(army) ? '' : ' (silent until dug in)') : '') + (army.fallback ? ' · fall-back line set' : '') +
        (army.entrenched && army.trench < 0.95 ? ' · <span class="warn">trench wrecked to ' + Math.round(army.trench * 100) + '%</span>' : '') +
        (army.supplyShortfall > 0 ? ' · <span class="warn">losing men to short supply</span>' : '') +
        (army.firing && army.targets && army.targets.length > 1 ? ' · firing on ' + army.targets.length + ' enemy armies' : army.firing && army.near ? ' · firing on enemy ' + army.near.name : '') +
        (army.supplyShare != null && army.supplyShare < 0.999 ? ' · <span class="warn">supply ' + Math.round(army.supplyShare * 100) + '%' + (army.roads && army.roads.length < sim.roads.length ? ' (' + army.roads.length + ' of ' + sim.roads.length + ' roads)' : ' (over a broken road)') + '</span>' : '') +
        (army.hillHeight > 0.25 ? ' · on high ground (' + Math.round(army.hillHeight * 120 / 5) * 5 + ' m): more range and cover against anyone lower' + (army.entrenched ? ', more again dug in' : '') : '') +
        (army.entrenched || army.digging || army.charge ? '' : ' · speed ' + Math.round(Sim.speedOf(army.dots.length) * (army.order ? army.pace || 1 : 1)) + (army.order && army.pace > 1.2 ? ' (on a road)' : army.order && army.pace < 0.85 ? ' (uphill)' : ''));
    } else {
      const troops = armies.reduce((sum, army) => sum + army.dots.length, 0);
      $('pTitle').textContent = armies.length + ' armies selected';
      $('pBody').innerHTML = '<b>' + men(troops) + '</b> troops · ' + armies.map(army => army.name.replace(' Army', '')).join(', ');
    }
    if (guns.length) $('pBody').innerHTML += ' · with ' + guns.length + (guns.length === 1 ? ' battery' : ' batteries');
    const allIn = armies.every(army => army.entrenched), anyDig = armies.some(army => army.digging);
    $('marchDig').hidden = armies.every(army => army.entrenched || army.charge);
    $('pTip').hidden = !handleArmy();
    $('hint').hidden = !armed;
    $('drawShape').hidden = !handleArmy();
    const charging = armies.some(army => army.charge || Sim.detOf(sim, army));
    const inOpen = armies.some(army => !army.entrenched && !army.digging && !army.engineer);
    const canGo = armies.some(army => army.leaving <= 0 && !army.parent && (army.entrenched || army.digging ? army.mode === 'line' && army.near && army.nearDist < C.CHARGE_RANGE : (army.near && army.nearDist < C.OPEN_CHARGE_RANGE) || (army.gunNear && army.gunDist < C.OPEN_CHARGE_RANGE)));
    $('charge').hidden = armies.every(army => army.engineer);
    refreshEngineerButtons(armies);
    const waits = armies.filter(army => !army.parent).map(army => Sim.chargeWait(sim, army)), wait = waits.length ? Math.min(...waits) : 0;
    $('charge').textContent = charging ? 'Fall back (T)' : wait > 0 && canGo ? 'Reorganising ' + Math.ceil(wait) + ' s' : inOpen ? 'Charge (T)' : 'Over the top (T)';
    disableIf($('charge'), charging ? ''
      : !canGo ? 'No enemy within reach (' + (inOpen ? C.OPEN_CHARGE_RANGE : C.CHARGE_RANGE) + '). Get closer first.' : wait > 0 ? 'Still reorganising after the last charge: ready in ' + Math.ceil(wait) + ' s.' : '');
    $('charge').dataset.tip = charging ? 'Call the chargers back to their own line.' : inOpen ? 'The whole army rushes the nearest enemy, troops or guns. Troops caught in the open that lose too many men break and run; guns reached are overrun. It falls back if it loses a quarter of its men.' : 'Half the army leaves the line and charges the nearest enemy. Heavy losses crossing open ground; the other half holds the trench.';
    $('entrench').hidden = $('halt').hidden = armies.every(army => army.charge);
    const crewless = armies.filter(army => !army.engineer && !army.parent && !army.machineGuns);
    $('mg').hidden = !crewless.length;
    disableIf($('mg'), crewless.length && crewless.every(army => Sim.cantFortify(sim, army, 'mg')) ? Sim.cantFortify(sim, crewless[0], 'mg') + '.' : '');
    $('retreat').hidden = $('fallback').hidden = armies.every(army => army.parent);
    disableIf($('retreat'), armies.every(army => army.rout) ? 'Already running: it takes orders again when it has rallied.' : armies.every(army => army.charge) ? 'Call the charge off first.' : '');
    $('entrench').textContent = allIn ? 'Leave trench (E)' : anyDig && armies.length === 1 ? 'Stop digging (E)' : 'Entrench (E)';
  }

  // Grey a button out but keep it hoverable, so its tip can say why it cannot be used.
  function disableIf(el, why) {
    if (why) { el.setAttribute('aria-disabled', 'true'); el.dataset.why = why; }
    else { el.removeAttribute('aria-disabled'); delete el.dataset.why; }
  }
  function toast(text, cls) {
    // The same notice twice within a few seconds is shown once.
    const same = toasts.find(existing => existing.text === text);
    if (same) { same.until = performance.now() + 4500; renderToasts(); return; }
    toasts.push({ text, cls, until: performance.now() + 4500 });
    renderToasts();
  }
  function renderToasts() {
    const now = performance.now();
    while (toasts.length && toasts[0].until < now) toasts.shift();
    const el = $('toasts');
    const html = toasts.slice(-3).map(item => '<div class="toast ' + (item.cls || '') + '">' + item.text + '</div>').join('');
    if (el.innerHTML !== html) el.innerHTML = html;
    // Notices sit below the offensive bar and the mode banner, never over them.
    let top = 12;
    for (const id of ['planBar', 'banner']) { const bar = $(id); if (bar && !bar.hidden && bar.offsetHeight) top = Math.max(top, bar.offsetTop + bar.offsetHeight + 8); }
    const want = top + 'px'; if (el.style.top !== want) el.style.top = want;
  }

