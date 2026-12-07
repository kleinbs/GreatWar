  // FILE ui/roster-log.js : the army roster, warnings and the battle log.
  /* ---------- roster, warnings and the battle log ---------- */
  const shortName = u => u.name.replace(' Army', '').replace(' Battery', ' Bty');
  // Every warning that applies to one of your units: [kind, text, severity]. 'bad' ones turn the card and label red.
  function warningsOf(u) {
    const w = [];
    if (u.gun) {
      if (u.ammo < 1) w.push(['shells', 'Out of shells', 'bad']); else if (u.ammo < C.GUN_AMMO * 0.25) w.push(['shellsLow', 'Low on shells', 'mild']);
      if (u.hp < C.GUN_HP * 0.4) w.push(['hp', 'Badly damaged', 'bad']); else if (u.hp < C.GUN_HP) w.push(['hpMild', 'Damaged', 'mild']);
      if (u.underFire) w.push(['fire', 'Under rifle fire', 'bad']); else if (sim.time - (u.shelled || -99) < 5) w.push(['shelled', 'Under shellfire', 'mild']);
      if (u.supply === 0) w.push(['supply', 'No shells getting through', 'mild']);
      return w;
    }
    if (u.plane) {
      const max = (u.kind === 'scout' ? C.SCOUT : C.FIGHTER).hp;
      if (u.state !== 'landed' && u.hp < max * C.PLANE_LOW) w.push(['hp', 'Badly hit', 'bad']);
      else if (u.hit) w.push(['fire', 'Under fire', 'mild']);
      return w;
    }
    const det = Sim.detOf(sim, u), total = u.dots.length + (det ? det.dots.length : 0);
    if (u.rear) w.push(['rear', 'Hit from the rear', 'bad']);
    else if (u.flanked) w.push(['flank', 'Flanked', 'bad']);
    if (u.mode === 'column' && u.firing) w.push(['column', 'Caught in column', 'bad']);
    if (total < u.n0 * 0.3) w.push(['low', 'Close to breaking', 'bad']);
    else if (total < C.MAX_ARMY * 0.4) w.push(['lowMild', 'Low on men', 'mild']);
    if (u.roads && u.roads.length === 0 && sim.roads.length) w.push(['cut', 'Cut off', 'bad']);
    else if (u.roads && u.roads.length < sim.roads.length) w.push(['roads', 'Supply ' + u.roads.length + ' of ' + sim.roads.length + ' roads', 'mild']);
    if (u.entrenched && u.trench < 0.6) w.push(['trench', 'Trench wrecked', 'mild']);
    if (u.supp >= 0.4) w.push(['pinned', 'Pinned down by shellfire', 'mild']);
    if (u.stamina < 0.25) w.push(['tired', 'Exhausted: fights much worse', 'mild']);
    else if (u.stamina < 0.55) w.push(['tired', 'Tired: fights worse', 'mild']);
    if (u.rout) w.push(['routed', 'Retreating: takes no orders', 'bad']); else if (Sim.disordered(sim, u)) w.push(['routed', 'Disordered', 'bad']);
    return w;
  }
  const dangerOf = u => warningsOf(u).some(x => x[2] === 'bad');
  const ALERT_TEXT = { rear: ' is being hit from the rear', flank: ' is being flanked', column: ' is caught in column under fire', low: ' is close to breaking', cut: ' is cut off from supply', shells: ' is out of shells', hp: ' is badly damaged' };
  function addLog(side, text, opts) {
    const o = opts || {};
    logItems.push({ t: sim.time, side, text, cls: o.cls || '', x: o.x, y: o.y });
    const li = document.createElement('li');
    li.className = (side === 0 ? 'blue' : side === 1 ? 'red' : '') + ' ' + (o.cls || '') + ' fresh';
    const t = Math.floor(sim.time);
    li.innerHTML = '<time>' + Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0') + '</time>';
    li.appendChild(document.createTextNode(text.charAt(0).toUpperCase() + text.slice(1)));
    if (o.x != null) { li.dataset.x = o.x; li.dataset.y = o.y; li.title = 'Show on the map'; }
    const log = $('log'); log.prepend(li);
    while (log.children.length > 60) log.lastChild.remove();
  }
  // Where an event happened: the unit it names, if you can see it.
  function placeOf(text, side) {
    const units = [...sim.armies, ...sim.guns, ...sim.planes].filter(u => u.side === side && text.includes(u.name)).sort((a, b) => b.name.length - a.name.length);
    const u = units[0]; if (!u) return null;
    if (side !== 0 && u.alive && !spot.has(u.id)) return null;
    if (u.dots && u.dots.length) { let x = 0, y = 0; u.dots.forEach(d => { x += d.x; y += d.y; }); return { x: x / u.dots.length, y: y / u.dots.length }; }
    return u.x != null ? { x: u.x, y: u.y } : null;
  }
  const QUIET = /reinforcements:|is ready to fly|has landed for repairs|is entrenched$|is coming up/;
  // An enemy event reaches the log only if you could see the unit it happened to.
  function witnessed(ev) {
    if (ev.side === 0) return true;
    if (ev.secret) return false;                          // the enemy's plans are its own: you see only the shells
    if (ev.town != null) return canSee(ev.x, ev.y);
    const u = [...sim.armies, ...sim.guns, ...sim.planes].filter(o => o.side === ev.side && ev.text.includes(o.name)).sort((a, b) => b.name.length - a.name.length)[0];
    return !!u && sim.time - (lastSeen.get(u.id) || -99) < 2.5;
  }
  function logEvent(ev) {
    if (!witnessed(ev)) return;
    const text = (ev.side === 0 ? 'your ' : 'enemy ') + ev.text;
    const at = ev.x != null ? { x: ev.x, y: ev.y } : placeOf(ev.text, ev.side);
    addLog(ev.side, text, { cls: ev.big ? 'big' : ev.side !== 0 || QUIET.test(ev.text) ? 'quiet' : '', x: at && at.x, y: at && at.y });
    if (ev.big) toast(text.charAt(0).toUpperCase() + text.slice(1), ev.side === 0 ? 'blue' : 'red');
  }
  // New warnings go in the log once (again only after a quiet spell) and pop up briefly.
  function checkAlerts() {
    for (const u of [...sim.armies, ...sim.guns, ...sim.planes]) {
      if (!u.alive || u.side !== 0 || u.parent) continue;
      for (const [kind, , sev] of warningsOf(u)) {
        if (sev !== 'bad' || !ALERT_TEXT[kind]) continue;
        const key = u.id + ':' + kind, last = alerts.get(key);
        alerts.set(key, sim.time);
        if (last != null && sim.time - last < 30) continue;
        const at = placeOf(u.name, 0), text = 'your ' + u.name + ALERT_TEXT[kind];
        addLog(0, text, { cls: 'alert', x: at && at.x, y: at && at.y });
        toast('⚠ ' + text.charAt(0).toUpperCase() + text.slice(1), 'red');
      }
    }
  }
  function centreOn(x, y) { cam.x = x; cam.y = y; if (cam.scale < 0.55) cam.scale = Math.min(0.75, Math.max(cam.scale, Math.min(cw / C.W, ch / C.H) * 1.8)); clampCam(); }
  function findUnit(u) {
    if (u.dots && u.dots.length) { let x = 0, y = 0; u.dots.forEach(d => { x += d.x; y += d.y; }); centreOn(x / u.dots.length, y / u.dots.length); }
    else centreOn(u.x, u.y);
  }
  // Aircraft tiles, top right of the map: one per aircraft, in the air or away for repairs.
  let hangarKey = '';
  function refreshHangar() {
    const box = $('hangar'); if (!box) return;
    const list = sim.planes.filter(p => p.alive && p.side === 0);
    box.hidden = !list.length;
    const key = list.map(p => p.id).join(',');
    if (key !== hangarKey) {
      hangarKey = key;
      box.innerHTML = list.map(p => '<button type="button" class="tile" data-id="' + p.id + '"><span class="nm">' + p.name + '</span><span class="st"></span><span class="bar"><i></i></span></button>').join('');
    }
    for (const el of box.children) {
      const p = list.find(o => o.id === Number(el.dataset.id)); if (!p) continue;
      const max = (p.kind === 'scout' ? C.SCOUT : C.FIGHTER).hp, away = p.state === 'landed', ready = away && p.hp >= max;
      el.querySelector('.st').textContent = ready ? 'Ready · click to launch' : away ? 'Repairing · ' + Math.ceil((max - p.hp) / max * C.PLANE_REPAIR) + ' s' + (p.next ? ' · then launches' : '') : planeState(p).replace(/^./, c => c.toUpperCase());
      el.querySelector('i').style.width = Math.round(p.hp / max * 100) + '%';
      el.className = 'tile' + (ready ? ' ready' : away ? ' repair' : '') + (selected.has(p.id) ? ' sel' : '') + (!away && p.hp < max * C.PLANE_LOW ? ' danger' : '');
      el.dataset.tip = ready ? 'Click to bring it on to the map. It flies to your front and circles; right click the map to send it elsewhere.' : away ? (p.next ? 'It will launch as soon as it is repaired.' : 'Being repaired off the map. Click to launch it as soon as it is ready.') : 'Click to select it. Q sends it off the map for free repairs.';
    }
  }
  // Where an aircraft goes when launched from its tile: over the middle of your armies, a little forward.
  function launchSpot() {
    const mine = sim.armies.filter(a => a.alive && a.side === 0 && !a.parent);
    let x = 0, y = 0; for (const a of mine) { x += a.x; y += a.y; }
    return mine.length ? { x: x / mine.length + 250, y: y / mine.length } : { x: 600, y: C.H / 2 };
  }
  const rosterEls = new Map();
  function groupOf(id) { const g = []; for (const [n, set] of groups) if (set.has(id)) g.push(n); return g.join(''); }
  function refreshRoster() {
    const box = $('roster'); if (!box || box.offsetParent === null) return;
    const units = [
      ['Armies', sim.armies.filter(a => a.alive && a.side === 0 && !a.parent)],
      ['Artillery', sim.guns.filter(g => g.alive && g.side === 0)]
    ];
    refreshHangar();
    const want = [];
    for (const [title, list] of units) { if (!list.length) continue; want.push('h:' + title); list.forEach(u => want.push(u.id)); }
    const order = want.join(',');
    if (box.dataset.order !== order) {                       // only rebuild when units come or go, so clicks land
      box.innerHTML = ''; rosterEls.clear();
      for (const [title, list] of units) {
        if (!list.length) continue;
        const h = document.createElement('div'); h.className = 'sub'; h.textContent = title; box.appendChild(h);
        for (const u of list) {
          const el = document.createElement('button'); el.type = 'button'; el.className = 'unit'; el.dataset.id = u.id;
          el.innerHTML = '<span class="top"><span class="nm"></span><span class="n"></span><span class="gp" title="Group key"></span></span><span class="bar"><i></i></span>' + (u.dots ? '<span class="bar sta" title="Stamina: drains in sustained fighting, comes back in a quiet trench"><i></i></span>' : '') + '<span class="st"></span><span class="wn"></span>';
          box.appendChild(el); rosterEls.set(u.id, el);
        }
      }
      box.dataset.order = order;
    }
    for (const [, list] of units) for (const u of list) {
      const el = rosterEls.get(u.id); if (!el) continue;
      let n, frac, st;
      if (u.gun) { n = Math.ceil(u.hp) + ' hp'; frac = u.hp / C.GUN_HP; st = gunState(u) + (u.state === 'deployed' ? ' · ' + Math.floor(u.ammo) + ' shells' : ''); }
      else if (u.plane) { const max = (u.kind === 'scout' ? C.SCOUT : C.FIGHTER).hp; n = Math.ceil(u.hp) + ' hp'; frac = u.hp / max; st = planeState(u); }
      else {
        const det = Sim.detOf(sim, u), tot = u.dots.length + (det ? det.dots.length : 0);
        n = men(tot); frac = tot / C.MAX_ARMY;
        st = (det ? 'Half charging · ' : '') + stateText(u) + (u.hgt > 0.25 ? ' · ▲ hill' : '') + (u.wood > 0.3 ? ' · ♣ woods' : '');
        const q = queue.get(u.id); if (q && q.length) st += ' · ' + q.length + (q.length === 1 ? ' stop' : ' stops') + ' to go';
      }
      const ws = warningsOf(u), wn = ws.map(x => '<span class="' + (x[2] === 'bad' ? '' : 'mild') + '">' + x[1] + '</span>').join('');
      const set = (sel, v, prop) => { const c = el.querySelector(sel); if (c[prop || 'textContent'] !== v) c[prop || 'textContent'] = v; };
      const role = planRole(u); if (role) st = '⚑ ' + role + ' · ' + st;
      el.classList.toggle('inplan', !!role);
      set('.nm', u.name); set('.n', n); set('.st', st); set('.wn', wn, 'innerHTML'); set('.gp', groupOf(u.id));
      const bw = Math.round(Math.max(0, Math.min(1, frac)) * 100) + '%'; const bar = el.querySelector('.bar i'); if (bar.style.width !== bw) bar.style.width = bw;
      const sta = el.querySelector('.sta i');
      if (sta) { const v = Sim.stamina(sim, u), w = Math.round(v * 100) + '%'; if (sta.style.width !== w) sta.style.width = w; sta.style.background = v < 0.25 ? '#d8594d' : v < 0.55 ? '#e0a23a' : '#7fb069'; }
      el.classList.toggle('sel', selected.has(u.id));
      el.classList.toggle('danger', ws.some(x => x[2] === 'bad'));
      el.title = st;
    }
  }

