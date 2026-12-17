  // FILE ui/keys.js : hover tips, the key card, speed and pause, and keyboard shortcuts.
  /* ---------- buttons and keys ---------- */
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('button[aria-disabled="true"]');
    if (b) { e.stopImmediatePropagation(); e.preventDefault(); if (b.dataset.why) toast(b.dataset.why); }
  }, true);
  // Hover tips: what a button does, and why it is greyed out.
  let tipEl = null;
  function showTip(el) {
    const tip = $('tip'); tipEl = el;
    if (!el) { tip.hidden = true; return; }
    tip.innerHTML = ''; tip.appendChild(document.createTextNode(el.dataset.tip));
    if (el.dataset.why) { const reason = document.createElement('span'); reason.className = 'why'; reason.textContent = el.dataset.why; tip.appendChild(reason); }
    tip.hidden = false;
    const box = el.getBoundingClientRect(), tipBox = tip.getBoundingClientRect();
    let x = Math.max(6, Math.min(window.innerWidth - tipBox.width - 6, box.left + box.width / 2 - tipBox.width / 2));
    let y = box.top - tipBox.height - 8; if (y < 6) y = box.bottom + 8;
    tip.style.left = x + 'px'; tip.style.top = y + 'px';
  }
  document.addEventListener('pointerover', e => { if (e.pointerType === 'touch') return; const el = e.target.closest && e.target.closest('[data-tip]'); if (el !== tipEl) showTip(el); });
  document.addEventListener('pointerdown', () => showTip(null));
  // Keep a tip in step with the button under it (the reason can change while you hover).
  setInterval(() => { if (tipEl) { if (!tipEl.isConnected || tipEl.offsetParent === null) showTip(null); else showTip(tipEl); } }, 400);
  $('roster').addEventListener('click', e => {
    const el = e.target.closest('.unit'); if (!el || !started) return;
    const id = Number(el.dataset.id), now = performance.now();
    const u = [...sim.armies, ...sim.guns, ...sim.planes].find(o => o.id === id); if (!u) return;
    if (allied(u)) { findUnit(u); el.blur(); return; }          // a teammate's unit: find it on the map, never select it
    if (armed === 'plan' && draft && draft.target != null && u.alive) { planToggle(u, queuing(e)); el.blur(); return; }
    if (u.plane && u.alive && u.state === 'landed' && !u.next) launchPlane(u);
    if (queuing(e)) { selected.has(id) ? selected.delete(id) : selected.add(id); }
    else { selected.clear(); selected.add(id); }
    inspected = null;
    // On a phone one tap selects, finds the unit and closes the drawer (with Queue on it stays open to pick several).
    if (phoneLayout() && !queuing(e)) { findUnit(u); toggleUnits(false); }
    else if (el.dataset.last && now - Number(el.dataset.last) < 400) findUnit(u);
    el.dataset.last = now;
    refreshPanel(); refreshRoster(); el.blur();
  });
  $('roster').addEventListener('dblclick', e => e.preventDefault());
  $('hangar').addEventListener('click', e => {
    const el = e.target.closest('.tile'); if (!el || !started) return;
    const p = sim.planes.find(o => o.id === Number(el.dataset.id) && o.alive); if (!p) return;
    if (p.state === 'landed' && !p.next) launchPlane(p);
    if (!queuing(e)) selected.clear();
    selected.add(p.id); inspected = null;
    refreshPanel(); refreshRoster(); el.blur();
  });
  $('log').addEventListener('click', e => { const li = e.target.closest('li[data-x]'); if (li) { centreOn(Number(li.dataset.x), Number(li.dataset.y)); addMarker('way', Number(li.dataset.x), Number(li.dataset.y)); } });
  function toggleKeys(open) {
    const el = $('keys'); el.hidden = open === undefined ? !el.hidden : !open;
    $('keysBtn').setAttribute('aria-expanded', !el.hidden);
    if (!el.hidden) toggleStore(false);
  }
  $('keysBtn').addEventListener('click', () => toggleKeys());
  $('keysClose').addEventListener('click', () => toggleKeys(false));
  // In a network game the speed changes only when everyone accepts (ui/lobby.js, proposeNetworkSpeed), and only the
  // server pauses (togglePause).
  function setSpeed(level) { if (networkGame) { proposeNetworkSpeed(SPEEDS[Math.max(0, Math.min(SPEEDS.length - 1, level))]); return; } speedIndex = Math.max(0, Math.min(SPEEDS.length - 1, level)); refreshBar(); }
  function setPaused(isPaused) { if (networkGame) return; showPaused(isPaused); }
  function showPaused(isPaused) { paused = isPaused; refreshBar(); refreshBanner(); }
  // A battle always opens paused, so the player can look the field over first. Back from the help, it carries on.
  function start() { const firstTime = !started; started = true; introSeen = true; $('intro').hidden = true; $('newgame').hidden = true; setPaused(firstTime ? true : false); canvas.focus(); }
  $('start').addEventListener('click', start);
  $('pause').addEventListener('click', () => { if (!$('newgame').hidden) playShownMap(true); else if (started && $('lobby').hidden) togglePause(); });
  document.querySelectorAll('[data-speed]').forEach(el => el.addEventListener('click', () => { if (networkGame) { proposeNetworkSpeed(SPEEDS[Number(el.dataset.speed)]); return; } speedIndex = Number(el.dataset.speed); refreshBar(); }));
  $('entrench').addEventListener('click', cmdEntrench);
  $('halt').addEventListener('click', cmdHalt);
  $('marchDig').addEventListener('click', () => arm('dig'));
  $('drawShape').addEventListener('click', () => arm('draw'));
  $('charge').addEventListener('click', cmdCharge);
  $('retreat').addEventListener('click', cmdRetreat);
  $('fallback').addEventListener('click', () => arm('fallback'));
  $('wire').addEventListener('click', () => cmdFortify('wire'));
  $('bunker').addEventListener('click', () => cmdFortify('bunker'));
  $('mg').addEventListener('click', () => cmdFortify('mg'));
  $('engRoad').addEventListener('click', () => arm('road'));
  $('engRoadwork').addEventListener('click', () => arm('roadwork'));
  $('engTrench').addEventListener('click', () => arm('trench'));
  $('engWire').addEventListener('click', () => arm('engwire'));
  $('engBunker').addEventListener('click', () => arm('engbunker'));
  $('engDepot').addEventListener('click', () => arm('depot'));
  $('engCancel').addEventListener('click', cmdCancelJob);
  $('storeBtn').addEventListener('click', () => { if (started && $('newgame').hidden) toggleStore(); });
  $('storeClose').addEventListener('click', () => toggleStore(false));
  $('storeItems').addEventListener('click', e => { const b = e.target.closest('[data-buy]'); if (b && !b.disabled) buyItem(b.dataset.buy); });
  $('aHome').addEventListener('click', cmdHome);
  $('gDeploy').addEventListener('click', cmdEntrench);
  $('gMarch').addEventListener('click', () => arm('dig'));
  $('gFire').addEventListener('click', () => arm('fire'));
  $('gStorm').addEventListener('click', () => cmdStorm());
  $('gFree').addEventListener('click', cmdFreeFire);
  $('gHalt').addEventListener('click', cmdHalt);
  $('planBtn').addEventListener('click', () => planStart());
  $('planPanel').addEventListener('click', e => {
    const b = e.target.closest('[data-barrage]'); if (b) { planBarrage(b.dataset.barrage); return; }
    if (e.target.closest('#planGo')) { planConfirm(); return; }
    if (e.target.closest('#planCancelDraft')) { arm(null); return; }
    const li = e.target.closest('li[data-id]'); if (li) { const u = unitById(Number(li.dataset.id)); if (u) planToggle(u, queuing(e)); }
  });
  $('planBar').addEventListener('click', e => { const b = e.target.closest('[data-plan]'); if (b) { planCmd(b.dataset.plan, +b.dataset.id); b.blur(); } });
  $('planReport').addEventListener('click', e => {
    const el = $('planReport');
    if (e.target.closest('.x')) { el.hidden = true; reportHide = 0; return; }
    centreOn(Number(el.dataset.x), Number(el.dataset.y)); addMarker('way', Number(el.dataset.x), Number(el.dataset.y));
  });
  $('fit').addEventListener('click', fit);
  $('help').addEventListener('click', () => { $('intro').hidden = false; $('start').textContent = started ? 'Back to the battle' : 'Begin'; setPaused(true); });
  $('again').addEventListener('click', () => openNewGame(randomSeed()));
  $('restart').addEventListener('click', () => openNewGame(randomSeed()));
  $('enemyNumbers').addEventListener('change', e => { showEnemyNumbers = e.target.checked; });

  const heldKeys = new Set();
  window.addEventListener('keydown', e => {
    if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) && e.target.type !== 'checkbox') return;
    const k = e.key.toLowerCase();
    if (!$('saveMap').hidden) { if (k === 'escape') closeSaveCard(); return; }
    if (!$('newgame').hidden) { if (k === ' ') { e.preventDefault(); playShownMap(true); } return; }   // Space fights on the map shown
    if (!$('lobby').hidden) return;                          // the lobby card: no battle keys behind it
    if (k === ' ') { e.preventDefault(); if (!started) start(); else if (!$('intro').hidden) start(); else togglePause(); return; }
    if (!started || !$('intro').hidden) return;              // no orders from behind the help page
    const digit = /^Digit[1-9]$/.test(e.code) ? Number(e.code.slice(5)) : /^Numpad[1-9]$/.test(e.code) ? Number(e.code.slice(6)) : 0;
    if (armed === 'plan' && draft && digit >= 1 && digit <= 3 && !e.shiftKey && !e.ctrlKey && !e.metaKey) { planBarrage(BARRAGE_KEYS[digit - 1]); return; }
    if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (armed === 'plan' && draft) { e.preventDefault(); planConfirm(); return; }
      const p0 = Sim.plansOf(sim, mySide)[0];
      if (p0 && (p0.phase === 'moving' || p0.phase === 'barrage')) { e.preventDefault(); planCmd('go'); return; }
    }
    if (digit && (e.shiftKey || e.ctrlKey || e.metaKey)) {
      // Save the selection as a group.
      e.preventDefault();
      const ids = [...selected].filter(id => [...sim.armies, ...sim.guns, ...sim.planes].some(unit => unit.id === id && mine(unit) && unit.alive));
      if (!ids.length) { groups.delete(digit); toast('Group ' + digit + ' cleared.'); }
      else { for (const set of groups.values()) ids.forEach(id => set.delete(id)); groups.set(digit, new Set(ids)); toast('Group ' + digit + ' saved: press ' + digit + ' to select it, twice to find it.'); }
      refreshRoster(); return;
    }
    if (digit) {
      const set = groups.get(digit);
      if (!set) { toast('No group ' + digit + ' yet. Select some units and press Shift + ' + digit + ' to save one.'); return; }
      const alive = [...sim.armies, ...sim.guns, ...sim.planes].filter(u => set.has(u.id) && u.alive);
      selected.clear(); alive.forEach(u => selected.add(u.id)); inspected = null;
      const now = performance.now();
      if (lastGroup.n === digit && now - lastGroup.t < 450 && alive.length) {
        let x = 0, y = 0; alive.forEach(u => { x += u.x; y += u.y; }); centreOn(x / alive.length, y / alive.length);
      }
      lastGroup = { n: digit, t: now };
      refreshPanel(); refreshRoster(); return;
    }
    if (e.key === '?' || (k === '/' && e.shiftKey)) { toggleKeys(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;         // browser shortcuts (Ctrl+R, Ctrl+F...) are not game orders
    if (e.key === '+' || e.key === '=' || e.code === 'NumpadAdd') setSpeed(speedIndex + 1);
    else if (e.key === '-' || e.key === '_' || e.code === 'NumpadSubtract') setSpeed(speedIndex - 1);
    else if (k === 'i') toggleStats();
    else if (k === 'm') cmdStorm();
    else if (k === 'b') toggleStore();
    else if (k === 'o') planStart();
    else if (k === 'p') { if (Sim.plansOf(sim, mySide).length) planCmd('hold'); }
    else if (k === 'q') cmdHome();
    else if (k === 'x') arm('fire');
    else if (k === 'e') cmdEntrench();
    else if (k === 'h') cmdHalt();
    else if (k === 'g') arm('dig');
    else if (k === 'r') { if (handleArmy()) arm('draw'); }
    else if (k === 't') cmdCharge();
    else if (k === 'v') cmdRetreat();
    else if (k === 'z') arm('fallback');
    else if (k === 'w' && selectedArmies().length && selectedArmies().every(army => army.engineer)) arm('engwire');
    else if (k === 'k' && selectedArmies().length && selectedArmies().every(army => army.engineer)) arm('engbunker');
    else if (k === 'w') cmdFortify('wire');
    else if (k === 'k') cmdFortify('bunker');
    else if (k === 'c') cmdFortify('mg');
    else if (k === 'n') arm('road');
    else if (k === 'j') arm('roadwork');
    else if (k === 'u') arm('trench');
    else if (k === 'y') arm('depot');
    else if (k === 'f') fit();
    else if (k === 'l') toggleMute();
    else if (k === 'escape') { if (!$('stats').hidden) toggleStats(false); else if (!$('keys').hidden) toggleKeys(false); else if (!$('store').hidden) toggleStore(false); else if (armed) arm(null); else { selected.clear(); inspected = null; refreshPanel(); } }
    else if (k === 'tab') {
      e.preventDefault();
      const own = sim.armies.filter(army => army.alive && mine(army) && !army.parent); if (!own.length) return;
      const current = own.findIndex(army => selected.has(army.id));
      selected.clear(); selected.add(own[(current + 1) % own.length].id); refreshPanel(); refreshRoster();
    }
    else if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'w', 'a', 's', 'd'].includes(k)) { heldKeys.add(k); e.preventDefault(); }
  });
  window.addEventListener('keyup', e => heldKeys.delete(e.key.toLowerCase()));
  window.addEventListener('blur', () => heldKeys.clear());

