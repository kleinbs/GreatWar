  // FILE ui/roster-log.js : the army roster, warnings and the battle log.
  /* ---------- roster, warnings and the battle log ---------- */
  const shortName = unit => unit.name.replace(' Army', '').replace(' Battery', ' Bty');
  // Every warning that applies to one of your units: [kind, text, severity]. 'bad' ones turn the card and label red.
  function warningsOf(unit) {
    const warnings = [];
    if (unit.gun) {
      if (unit.ammo < 1) warnings.push(['shells', 'Out of shells', 'bad']); else if (unit.ammo < C.GUN_AMMO * 0.25) warnings.push(['shellsLow', 'Low on shells', 'mild']);
      if (unit.hp < C.GUN_HP * 0.4) warnings.push(['hp', 'Badly damaged', 'bad']); else if (unit.hp < C.GUN_HP) warnings.push(['hpMild', 'Damaged', 'mild']);
      if (unit.underFire) warnings.push(['fire', 'Under rifle fire', 'bad']); else if (sim.time - (unit.shelled || -99) < 5) warnings.push(['shelled', 'Under shellfire', 'mild']);
      if (unit.supply === 0) warnings.push(['supply', 'No shells getting through', 'mild']);
      return warnings;
    }
    if (unit.plane) {
      const maxHp = (unit.kind === 'scout' ? C.SCOUT : C.FIGHTER).hp;
      if (unit.state !== 'landed' && unit.hp < maxHp * C.PLANE_LOW) warnings.push(['hp', 'Badly hit', 'bad']);
      else if (unit.hit) warnings.push(['fire', 'Under fire', 'mild']);
      return warnings;
    }
    const detachment = Sim.detOf(sim, unit), total = unit.dots.length + (detachment ? detachment.dots.length : 0);
    if (unit.rear) warnings.push(['rear', 'Hit from the rear', 'bad']);
    else if (unit.flanked) warnings.push(['flank', 'Flanked', 'bad']);
    if (unit.mode === 'column' && unit.firing) warnings.push(['column', 'Caught in column', 'bad']);
    if (total < unit.startDots * 0.3) warnings.push(['low', 'Close to breaking', 'bad']);
    else if (total < Sim.capOf(unit) * 0.4) warnings.push(['lowMild', 'Low on men', 'mild']);
    if (unit.supplyShare === 0 && sim.roads.length) warnings.push(['cut', 'Cut off', 'bad']);
    else if (unit.supplyShare != null && unit.supplyShare < 0.999) warnings.push(['roads', 'Supply ' + Math.round(unit.supplyShare * 100) + '%', 'mild']);
    if (unit.entrenched && unit.trench < 0.6) warnings.push(['trench', 'Trench wrecked', 'mild']);
    if (unit.suppression >= 0.4) warnings.push(['pinned', 'Pinned down by shellfire', 'mild']);
    if (unit.stamina < 0.25) warnings.push(['tired', 'Exhausted: fights much worse', 'mild']);
    else if (unit.stamina < 0.55) warnings.push(['tired', 'Tired: fights worse', 'mild']);
    if (unit.snowMarch) warnings.push(['snow', 'Marching through snow: tiring', 'mild']);
    if (unit.rout) warnings.push(['routed', 'Retreating: takes no orders', 'bad']); else if (Sim.disordered(sim, unit)) warnings.push(['routed', 'Disordered', 'bad']);
    return warnings;
  }
  const isInDanger = unit => warningsOf(unit).some(warning => warning[2] === 'bad');
  const ALERT_TEXT = { rear: ' is being hit from the rear', flank: ' is being flanked', column: ' is caught in column under fire', low: ' is close to breaking', cut: ' is cut off from supply', shells: ' is out of shells', hp: ' is badly damaged' };
  function addLog(side, text, opts) {
    const options = opts || {};
    logItems.push({ t: sim.time, side, text, cls: options.cls || '', x: options.x, y: options.y });
    const item = document.createElement('li');
    item.className = (side === 0 ? 'blue' : side === 1 ? 'red' : '') + ' ' + (options.cls || '') + ' fresh';
    const seconds = Math.floor(sim.time);
    item.innerHTML = '<time>' + Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0') + '</time>';
    item.appendChild(document.createTextNode(text.charAt(0).toUpperCase() + text.slice(1)));
    if (options.x != null) { item.dataset.x = options.x; item.dataset.y = options.y; item.title = 'Show on the map'; }
    const log = $('log'); log.prepend(item);
    while (log.children.length > 60) log.lastChild.remove();
  }
  // Where an event happened: the unit it names, if you can see it.
  function placeOf(text, side) {
    const units = [...sim.armies, ...sim.guns, ...sim.planes].filter(unit => unit.side === side && text.includes(unit.name)).sort((first, second) => second.name.length - first.name.length);
    const unit = units[0]; if (!unit) return null;
    if (side !== mySide && unit.alive && !spottedIds.has(unit.id)) return null;
    if (unit.dots && unit.dots.length) { let x = 0, y = 0; unit.dots.forEach(dot => { x += dot.x; y += dot.y; }); return { x: x / unit.dots.length, y: y / unit.dots.length }; }
    return unit.x != null ? { x: unit.x, y: unit.y } : null;
  }
  const QUIET_EVENTS = /reinforcements:|is ready to fly|has landed for repairs|is entrenched$|is coming up/;
  // The view carries only the events this side may know of: its own, and the enemy's it witnessed (sim/view.js).
  // The same line again within a short spell (a battery halted short of the enemy over and over) goes in once (playtest of 0.11.2).
  const lastSaid = new Map();
  const REPEAT_SECONDS = 20;
  function logEvent(ev) {
    const { text, big } = eventText(ev);
    const said = lastSaid.get(ev.side + ':' + text);
    lastSaid.set(ev.side + ':' + text, sim.time);
    if (said != null && sim.time >= said && sim.time - said < REPEAT_SECONDS) return;
    const place = ev.x != null ? { x: ev.x, y: ev.y } : placeOf(ev.text, ev.side);
    addLog(ev.side, text, { cls: big ? 'big' : ev.side !== mySide || QUIET_EVENTS.test(ev.text) ? 'quiet' : '', x: place && place.x, y: place && place.y });
    if (big) toast(text.charAt(0).toUpperCase() + text.slice(1), ev.side === 0 ? 'blue' : 'red');
  }
  // An event as the player at this screen should read it. The battle writes each event from the point of view of the
  // side it happened to ("1st Scout is strafing an enemy column"), and a few offensive ones from the west's ("offensive
  // planned against your 3rd Army" when the east plans it). Here it gets "your" or "enemy" in front, and its own
  // "enemy" words turned round when it is the other side's event ("enemy 1st Scout is strafing your column").
  // The battle's own text stays as it is, so nothing the battle keeps changes.
  const OWNER_BIG = /^zero hour:|the offensive has broken in$|before zero hour: the offensive goes on|halted short of enemy infantry/;
  function eventText(ev) {
    let text = ev.text;
    const own = ev.side === mySide;
    // The offensive events were written for the west: on the east's own events, "your" target means the enemy's.
    if (ev.side === 1 && ev.secret) text = text.replace(/^(offensive planned against|offensive against|barrage has opened on|countdown has started against) your /, '$1 enemy ').replace(/^your (.+ (has been driven from its trench|before zero hour))/, 'enemy $1');
    // Flagged for the west only (big: side === 0): big for whoever owns it.
    const big = OWNER_BIG.test(text) ? own : !!ev.big;
    if (ev.plain) return { text, big };
    text = text.replace(/^a (shell convoy for )/, '$1');
    if (own) return { text: forSpectator(forTeam((/^(enemy |zero hour)/.test(text) ? '' : ownerWord(text) + ' ') + text)), big };
    // The other side's event: its "enemy" is the player at this screen.
    if (/^enemy /.test(text)) text = text.replace(/^enemy (\w+)/, 'your $1').replace(/ of ([^:]+):/, ' of enemy $1:');
    else text = 'enemy ' + text;
    // Only the side that dug a reserve trench can use it: no "any of your armies" on the enemy's (playtest of 0.11.2).
    text = text.replace(/: any of your armies told to dig in there moves straight in$/, ': only its own side can use it')
      .replace(/ lost (.+) to the enemy$/, ' lost $1 to you')
      .replace(/\b(?:an|the) enemy (guns|trench|line|column|shell convoy|supply train)\b/g, 'your $1')
      .replace(/ from (\d+) enemy batteries/, ' from $1 of your batteries')
      .replace(/\benemy (infantry|batteries|trench)\b/g, 'your $1')
      .replace(/ \(([^()]+) ahead\)$/, ' (your $1 ahead)')
      .replace(/\bthe enemy behind it\b/, 'your troops behind it')
      .replace(/\bthe enemy\b/g, 'your troops')
      .replace(/^enemy (.+) has been lost to your troops$/, 'the enemy has lost the $1 to you');      // a town or depot
    return { text: forSpectator(forTeam(text)), big };
  }
  // The word in front of one of our side's events: "your" for this commander's own unit, a teammate's name for theirs
  // ("Anna's 4th Army is under heavy fire"), "our" for the side as a whole in co-op ("our troops have taken the town").
  function ownerWord(text) {
    if (watching) return 'your';                             // forSpectator names the side
    const unit = [...sim.armies, ...sim.guns, ...sim.planes].filter(other => other.side === mySide && text.startsWith(other.name)).sort((first, second) => second.name.length - first.name.length)[0];
    if (unit && unit.seat != null) return allied(unit) ? commanderName(unit) + '\'s' : 'your';
    return sharedSide() ? 'our' : 'your';
  }
  // New warnings go in the log once (again only after a quiet spell) and pop up briefly.
  function checkAlerts() {
    for (const unit of [...sim.armies, ...sim.guns, ...sim.planes]) {
      if (!unit.alive || !mine(unit) || unit.parent) continue;
      for (const [kind, , severity] of warningsOf(unit)) {
        if (severity !== 'bad' || !ALERT_TEXT[kind]) continue;
        const key = unit.id + ':' + kind, lastTime = alerts.get(key);
        alerts.set(key, sim.time);
        if (lastTime != null && sim.time - lastTime < 30) continue;
        const place = placeOf(unit.name, mySide), text = 'your ' + unit.name + ALERT_TEXT[kind];
        addLog(mySide, text, { cls: 'alert', x: place && place.x, y: place && place.y });
        toast('⚠ ' + text.charAt(0).toUpperCase() + text.slice(1), 'red');
      }
    }
  }
  function centreOn(x, y) { cam.x = x; cam.y = y; if (cam.scale < 0.55) cam.scale = Math.min(0.75, Math.max(cam.scale, Math.min(viewWidth / C.W, viewHeight / C.H) * 1.8)); clampCam(); }
  function findUnit(unit) {
    if (unit.dots && unit.dots.length) { let x = 0, y = 0; unit.dots.forEach(dot => { x += dot.x; y += dot.y; }); centreOn(x / unit.dots.length, y / unit.dots.length); }
    else centreOn(unit.x, unit.y);
  }
  // Aircraft tiles, top right of the map: one per aircraft, in the air or away for repairs.
  let hangarKey = '';
  function refreshHangar() {
    const box = $('hangar'); if (!box) return;
    const planes = sim.planes.filter(plane => plane.alive && mine(plane));
    box.hidden = !planes.length;
    const key = planes.map(plane => plane.id).join(',');
    if (key !== hangarKey) {
      hangarKey = key;
      box.innerHTML = planes.map(plane => '<button type="button" class="tile" data-id="' + plane.id + '"><span class="nm">' + plane.name + '</span><span class="st"></span><span class="bar"><i></i></span></button>').join('');
    }
    for (const el of box.children) {
      const plane = planes.find(candidate => candidate.id === Number(el.dataset.id)); if (!plane) continue;
      const maxHp = (plane.kind === 'scout' ? C.SCOUT : C.FIGHTER).hp, away = plane.state === 'landed', ready = away && plane.hp >= maxHp;
      el.querySelector('.st').textContent = ready ? 'Ready · ' + tapWord() + ' to launch' : away ? 'Repairing · ' + Math.ceil((maxHp - plane.hp) / maxHp * C.PLANE_REPAIR) + ' s' + (plane.next ? ' · then launches' : '') : planeState(plane).replace(/^./, letter => letter.toUpperCase());
      el.querySelector('i').style.width = Math.round(plane.hp / maxHp * 100) + '%';
      el.className = 'tile' + (ready ? ' ready' : away ? ' repair' : '') + (selected.has(plane.id) ? ' sel' : '') + (!away && plane.hp < maxHp * C.PLANE_LOW ? ' danger' : '');
      el.dataset.tip = ready ? 'Click to bring it on to the map. It flies to your front and circles; right click the map to send it elsewhere.' : away ? (plane.next ? 'It will launch as soon as it is repaired.' : 'Being repaired off the map. Click to launch it as soon as it is ready.') : 'Click to select it. Q sends it off the map for free repairs.';
    }
  }
  // Bring an aircraft on to the map from off it (its tile or its roster line). Not yet repaired: it goes as soon as it is.
  function launchPlane(plane) {
    const at = launchSpot(), waiting = plane.state === 'landed' && plane.hp < (plane.kind === 'scout' ? C.SCOUT : C.FIGHTER).hp;
    sendOrder('planeTo', plane, { x: at.x, y: at.y });
    toast(plane.name + (waiting ? ' will launch when repaired' : ' is taking off'), 'blue');
  }
  const touchScreen = () => matchMedia('(pointer: coarse)').matches;
  const tapWord = () => touchScreen() ? 'tap' : 'click';
  // Where an aircraft goes when launched from its tile: over the middle of your armies, a little forward.
  function launchSpot() {
    const mine = sim.armies.filter(army => army.alive && army.side === mySide && !army.parent);
    let x = 0, y = 0; for (const army of mine) { x += army.x; y += army.y; }
    return mine.length ? { x: x / mine.length + 250, y: y / mine.length } : { x: 600, y: C.H / 2 };
  }
  const rosterEls = new Map();
  function groupOf(id) { const keys = []; for (const [key, members] of groups) if (members.has(id)) keys.push(key); return keys.join(''); }
  function refreshRoster() {
    refreshHangar();                                         // before the early return: on phones the roster is hidden but the tiles are not
    const box = $('roster'); if (!box || box.offsetParent === null) return;
    const title = $('rosterTitle'), titleText = watching ? 'The ' + sideWord(mySide) + '\'s forces' : 'Your forces';
    if (title && title.textContent !== titleText) title.textContent = titleText;
    const sections = [
      ['Armies', sim.armies.filter(army => army.alive && mine(army) && !army.parent && !army.engineer)],
      ['Engineers', sim.armies.filter(army => army.alive && mine(army) && army.engineer)],
      ['Artillery', sim.guns.filter(gun => gun.alive && mine(gun))],
      ['Aircraft', sim.planes.filter(plane => plane.alive && mine(plane))],
      // A teammate's units (or, watching, the whole side): seen through shared sight, listed, never selectable.
      [watching ? 'Watching' : 'Allies', [...sim.armies.filter(army => army.alive && allied(army) && !army.parent), ...sim.guns.filter(gun => gun.alive && allied(gun)), ...sim.planes.filter(plane => plane.alive && allied(plane))]]
    ];
    const wanted = [];
    for (const [title, list] of sections) { if (!list.length) continue; wanted.push('h:' + title); list.forEach(unit => wanted.push(unit.id)); }
    const order = wanted.join(',');
    if (box.dataset.order !== order) {                       // only rebuild when units come or go, so clicks land
      box.innerHTML = ''; rosterEls.clear();
      for (const [title, list] of sections) {
        if (!list.length) continue;
        const heading = document.createElement('div'); heading.className = 'sub'; heading.textContent = title; box.appendChild(heading);
        for (const unit of list) {
          const el = document.createElement('button'); el.type = 'button'; el.className = 'unit' + (allied(unit) ? ' ally' : ''); el.dataset.id = unit.id;
          el.innerHTML = '<span class="top"><span class="nm"></span><span class="n"></span><span class="gp" title="Group key"></span></span><span class="bar"><i></i></span>' + (unit.dots ? '<span class="bar sta" title="Stamina: drains in sustained fighting, comes back in a quiet trench"><i></i></span>' : '') + '<span class="st"></span><span class="wn"></span>';
          box.appendChild(el); rosterEls.set(unit.id, el);
        }
      }
      box.dataset.order = order;
    }
    for (const [, list] of sections) for (const unit of list) {
      const el = rosterEls.get(unit.id); if (!el) continue;
      let amount, fraction, status;
      if (unit.gun) { amount = Math.ceil(unit.hp) + ' hp'; fraction = unit.hp / C.GUN_HP; status = gunState(unit) + (unit.state === 'deployed' ? ' · ' + Math.floor(unit.ammo) + ' shells' : ''); }
      else if (unit.plane) { const maxHp = (unit.kind === 'scout' ? C.SCOUT : C.FIGHTER).hp; amount = Math.ceil(unit.hp) + ' hp'; fraction = unit.hp / maxHp; status = planeState(unit) + (unit.state === 'landed' ? (unit.next ? ' · launches when repaired' : ' · ' + tapWord() + ' to launch') : ''); }
      else {
        const detachment = Sim.detOf(sim, unit), total = unit.dots.length + (detachment ? detachment.dots.length : 0);
        amount = men(total); fraction = total / Sim.capOf(unit);
        status = (detachment ? 'Half charging · ' : '') + (unit.engineer ? jobText(unit).replace(/^./, letter => letter.toUpperCase()) + ' · ' : '') + stateText(unit) + (unit.rock > 0.5 ? ' · ▲ rock' : unit.hillHeight > 0.25 ? ' · ▲ hill' : '') + (unit.wood > 0.3 ? ' · ♣ woods' : '') + (unit.rubble > 0.25 && unit.mode === 'line' ? ' · in ruins' : '') + (unit.sappers && unit.sappers.length ? ' · engineers in trench' : '');
        const stops = queue.get(unit.id); if (stops && stops.length) status += ' · ' + stops.length + (stops.length === 1 ? ' stop' : ' stops') + ' to go';
      }
      const warnings = warningsOf(unit), warningHtml = warnings.map(warning => '<span class="' + (warning[2] === 'bad' ? '' : 'mild') + '">' + warning[1] + '</span>').join('');
      const setIfChanged = (selector, value, prop) => { const child = el.querySelector(selector); if (child[prop || 'textContent'] !== value) child[prop || 'textContent'] = value; };
      const role = planRole(unit); if (role) status = '⚑ ' + role + ' · ' + status;
      el.classList.toggle('inplan', !!role);
      setIfChanged('.nm', allied(unit) && !watching ? unit.name + ' · ' + commanderName(unit) : unit.name); setIfChanged('.n', amount); setIfChanged('.st', status); setIfChanged('.wn', warningHtml, 'innerHTML'); setIfChanged('.gp', groupOf(unit.id));
      const barWidth = Math.round(Math.max(0, Math.min(1, fraction)) * 100) + '%'; const bar = el.querySelector('.bar i'); if (bar.style.width !== barWidth) bar.style.width = barWidth;
      const staminaBar = el.querySelector('.sta i');
      if (staminaBar) { const stamina = Sim.stamina(sim, unit), width = Math.round(stamina * 100) + '%'; if (staminaBar.style.width !== width) staminaBar.style.width = width; staminaBar.style.background = stamina < 0.25 ? '#d8594d' : stamina < 0.55 ? '#e0a23a' : '#7fb069'; }
      el.classList.toggle('sel', selected.has(unit.id));
      el.classList.toggle('danger', warnings.some(warning => warning[2] === 'bad'));
      el.title = status;
    }
  }

