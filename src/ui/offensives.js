  // FILE ui/offensives.js : the offensive planner, countdown and report card.
  /* ---------- planned offensives ---------- */
  // Planning is a mode (armed === 'plan') with its own draft. The draft becomes a plan in the rules on Confirm.
  let draft = null;              // { target, stretch, assault [], follow, followTo, guns [], scout, barrage }
  const PHASES = [['moving', 'Moving up'], ['barrage', 'Barrage'], ['zero', 'Zero hour'], ['assault', 'Assault'], ['exploit', 'Exploitation']];
  const BARRAGE_KEYS = ['hurricane', 'standard', 'long'];
  const unitById = id => sim.armies.find(army => army.id === id && army.alive) || sim.guns.find(gun => gun.id === id && gun.alive) || sim.planes.find(plane => plane.id === id && plane.alive);
  const planTarget = () => draft && draft.target != null ? sim.armies.find(army => army.id === draft.target && army.alive) : null;
  function planStart() {
    if (!started || watching) return;       // a spectator plans nothing
    const block = Sim.planBlock(sim, mySide);
    if (block) { toast(block + '.'); return; }
    if (armed === 'plan') { arm(null); return; }
    draft = { target: null, stretch: null, assault: [], follow: null, followTo: null, guns: [], scout: null, barrage: 'standard' };
    armed = null; arm('plan');
  }
  function planClear() { draft = null; refreshPlanPanel(); }
  // Choose the target: a stretch of an enemy trench you can see. A drag along it sets how much of it.
  function planPickTarget(foe, from, to) {
    if (!foe.entrenched && !foe.digging) { toast('Pick a trench: that enemy army is not dug in.'); return; }
    const fresh = draft.target !== foe.id;
    const proposal = fresh ? Sim.planPropose(sim, mySide, foe.id) : null;
    if (fresh && !proposal) { toast('Pick an enemy trench you can see.'); return; }
    if (proposal) Object.assign(draft, { target: foe.id, assault: proposal.assault, guns: proposal.guns, scout: proposal.scout, follow: null, followTo: null });
    draft.stretch = Sim.makeStretch(foe, from.x, from.y, to && to.x, to && to.y);
    if (fresh && !draft.assault.length) toast('None of your armies can go over the top at that trench yet: they must be dug in within ' + C.CHARGE_RANGE + ' of it and at least half rested.');
    refreshPlanPanel(); refreshBanner();
  }
  // A click on one of your own units while planning: add it or take it out. Shift + click an army: the follow-up.
  function planToggle(unit, shift) {
    const target = planTarget(); if (!target) { toast('Pick the target first: click an enemy trench.'); return; }
    if ((unit.gun || unit.plane) && Sim.unitPlan(sim, unit)) { toast(unit.name + ' is in your other offensive.'); return; }
    if (unit.gun) { draft.guns = draft.guns.includes(unit.id) ? draft.guns.filter(unitId => unitId !== unit.id) : draft.guns.concat(unit.id); }
    else if (unit.plane) {
      if (unit.kind !== 'scout') { toast('Only a scout can spot for the barrage.'); return; }
      draft.scout = draft.scout === unit.id ? null : unit.id;
    } else if (shift) {
      if (draft.follow === unit.id) { draft.follow = null; draft.followTo = null; }
      else { const why = Sim.planWhy(sim, mySide, target, unit, 'follow'); if (why) { toast(unit.name + ' cannot be the follow-up: ' + why + ' (it must be within ' + C.PLAN_FOLLOW + ' of the target).'); return; } draft.follow = unit.id; draft.assault = draft.assault.filter(unitId => unitId !== unit.id); draft.followTo = null; }
    } else if (draft.assault.includes(unit.id)) draft.assault = draft.assault.filter(unitId => unitId !== unit.id);
    else {
      const why = Sim.planWhy(sim, mySide, target, unit, 'assault');
      if (why) { toast(unit.name + ' cannot go over the top in this offensive: ' + why + '.'); return; }
      if (draft.assault.length >= C.PLAN_ASSAULT_MAX) { toast('At most ' + C.PLAN_ASSAULT_MAX + ' assault armies in one offensive.'); return; }
      draft.assault = draft.assault.concat(unit.id); if (draft.follow === unit.id) draft.follow = null;
    }
    refreshPlanPanel();
  }
  function planBarrage(barrageKey) { if (!draft) return; draft.barrage = barrageKey; refreshPlanPanel(); }
  function planConfirm() {
    if (!draft) return;
    const target = planTarget(); if (!target) { toast('Pick the target first: click an enemy trench.'); return; }
    const sentDraft = draft;
    sendOrder('planOffensive', null, { spec: draft }, result => {
      if (!result.ok) { toast(result.why + '.'); return; }
      if (draft !== sentDraft) return;            // a network answer, after the player moved on
      $('planReport').hidden = true; reportHide = 0;
      draft = null; arm(null); refreshPlanPanel(); refreshPlanBar();
    });
  }
  // Each unit of the draft with its role, and why it cannot take part if it cannot.
  function draftRows() {
    const target = planTarget(), rows = [];
    if (!target) return rows;
    const ownArmies = sim.armies.filter(army => army.alive && mine(army) && !army.parent);
    for (const army of ownArmies) {
      const role = draft.assault.includes(army.id) ? 'assault' : draft.follow === army.id ? 'follow' : null;
      const why = role ? Sim.planWhy(sim, mySide, target, army, role) : Sim.planWhy(sim, mySide, target, army, 'assault');
      rows.push({ u: army, role, why });
    }
    for (const gun of sim.guns.filter(gun => gun.alive && mine(gun))) {
      const stretch = draft.stretch, inReach = stretch && Sim.gunReach(sim, gun, stretch.x, stretch.y);
      rows.push({ u: gun, role: draft.guns.includes(gun.id) ? 'gun' : null, why: Sim.unitPlan(sim, gun) ? 'in another offensive' : '', note: inReach ? (gun.state === 'deployed' ? 'in range' : 'will deploy') : 'will move up' });
    }
    for (const plane of sim.planes.filter(plane => plane.alive && mine(plane) && plane.kind === 'scout')) rows.push({ u: plane, role: draft.scout === plane.id ? 'scout' : null, why: Sim.unitPlan(sim, plane) ? 'in another offensive' : '' });
    return rows;
  }
  const ROLE_LABEL = { assault: 'Assault', follow: 'Follow-up', gun: 'Barrage', scout: 'Spotting' };
  function refreshPlanPanel() {
    const el = $('planPanel'); if (!el) return;
    el.hidden = !draft;
    if (!draft) return;
    $('planReport').hidden = true; reportHide = 0;
    const target = planTarget();
    if (draft.target != null && !target) { draft.target = null; draft.stretch = null; }
    const forecast = target ? Sim.planForecast(sim, mySide, draft) : null;
    let html = '<div class="head"><h2>Plan an offensive</h2></div>';
    if (!target) html += '<p class="step">Click an enemy trench you can see. Drag along it to choose how much of it (up to ' + C.PLAN_STRETCH + ').</p>';
    else {
      html += '<p class="tgt">Target: enemy <b>' + target.name + '</b>, ' + Math.round(draft.stretch.half * 2) + ' of its trench' + (target.bunker ? ' · bunkers' : '') + ((target.wire || 0) > 0.03 ? ' · wire ' + Math.round(target.wire * 100) + '%' : ' · no wire') + ' · trench ' + Math.round(target.trench * 100) + '%</p>';
      html += '<ul class="units">' + draftRows().map(row => {
        const shortName = row.u.name.replace(' Army', '').replace(' Battery', ' Bty');
        const tag = row.role ? '<span class="role ' + row.role + '">' + ROLE_LABEL[row.role] + '</span>' : row.why ? '<span class="why">' + row.why + '</span>' : '<span class="why">not in</span>';
        return '<li data-id="' + row.u.id + '" class="' + (row.role ? 'in' : row.why ? 'off' : '') + '"><span class="nm">' + shortName + '</span>' + tag + (row.note && row.role ? '<span class="note">' + row.note + '</span>' : '') + '</li>';
      }).join('') + '</ul>';
      html += '<p class="small">Click a unit (here or on the map) to add or remove it. Shift + click an army to make it the follow-up' + (draft.follow != null ? ', then Shift + click a spot, town or depot to send it there (now: ' + (draft.followTo ? 'that spot' : 'after the beaten defenders') + ')' : '') + '.</p>';
      html += '<div class="barr">' + BARRAGE_KEYS.map((barrageKey, i) => '<button type="button" data-barrage="' + barrageKey + '" aria-pressed="' + (draft.barrage === barrageKey) + '" data-tip="' + Sim.BARRAGES[barrageKey].name + ' barrage: ' + Sim.BARRAGES[barrageKey].len + ' s of drumfire.">' + (i + 1) + ' · ' + Sim.BARRAGES[barrageKey].name + ' ' + Sim.BARRAGES[barrageKey].len + ' s</button>').join('') + '</div>';
      if (forecast) html += '<div class="fc"><span>Wire at zero hour <b>' + (forecast.wire0 < 0.03 ? 'none' : Math.round(forecast.wire * 100) + '%') + '</b></span><span>Trench at zero hour <b>' + Math.round(forecast.trench * 100) + '%</b></span><span>Pinned <b>' + Math.round(forecast.pin * 100) + '%</b></span><span>Shells <b>' + forecast.shells + '</b></span><span>Going over <b>' + men(forecast.attackers) + '</b></span>'
        + '<span class="odds ' + forecast.word + '">Odds <b>' + forecast.word + '</b></span></div>'
        + (!forecast.guns ? '<p class="small warn">No guns: the defenders will be in a whole trench and not pinned down.</p>' : forecast.late ? '<p class="small warn">' + forecast.late + ' of ' + forecast.guns + ' batteries will not be up for the whole barrage: the forecast counts only the shells they can fire.</p>' : '');
    }
    html += '<div class="row"><button type="button" id="planGo" class="primary"' + (target && draft.assault.length ? '' : ' aria-disabled="true" data-why="Pick a target and at least one assault army first."') + '>Confirm (Enter)</button><button type="button" id="planCancelDraft">Cancel (Esc)</button></div>';
    if (el.innerHTML !== html) el.innerHTML = html;
  }
  // The countdown bar across the top of the map while your offensive runs.
  function refreshPlanBar() {
    const el = $('planBar'); if (!el) return;
    const plans = Sim.plansOf(sim, mySide), block = Sim.planBlock(sim, mySide);
    el.hidden = !plans.length;
    $('planBtn').textContent = plans.length && block ? (plans.length > 1 ? 'Two offensives under way' : 'Offensive under way') : plans.length ? 'Plan a second offensive (O)' : 'Plan offensive (O)';
    disableIf($('planBtn'), block ? block + '.' : '');
    const banner = $('banner'), bannerTop = plans.length ? (el.offsetHeight + 18) + 'px' : '';
    if (banner && banner.style.top !== bannerTop) banner.style.top = bannerTop;
    if (!plans.length) return;
    const html = plans.map(planBarRow).join('');
    if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; }
  }
  function planBarRow(plan) {
    const currentPhase = plan.phase === 'assault' && sim.time - plan.zeroAt < 3 ? 'zero' : plan.phase;
    let status = '';
    if (plan.phase === 'moving') status = 'guns moving up · ' + plan.guns.filter(id => { const gun = unitById(id); return gun && gun.state === 'deployed' && Sim.gunReach(sim, gun, (plan.seen || plan.stretch).x, (plan.seen || plan.stretch).y); }).length + ' of ' + plan.guns.length + ' ready';
    else if (plan.phase === 'barrage') status = 'zero hour in ' + Math.max(0, Math.ceil(plan.zero - sim.time)) + ' s';
    else if (plan.phase === 'assault') status = plan.sent.length + ' going over';
    else if (plan.phase === 'exploit') status = Math.max(0, Math.ceil(C.PLAN_EXPLOIT - (sim.time - plan.exploitAt))) + ' s left';
    const steps = PHASES.map(([phaseKey, phaseName]) => '<span class="ph' + (phaseKey === currentPhase ? ' on' : '') + '">' + phaseName + '</span>').join('<i>›</i>');
    const isFirst = Sim.plansOf(sim, mySide)[0] === plan, keyHint = keyName => isFirst ? ' (' + keyName + ')' : '';
    return '<div class="pbrow' + (plan.held ? ' held' : '') + '"><span class="nm">Offensive on ' + plan.targetName.replace(' Army', '') + (plan.held ? ' · <b>held</b>' : '') + '</span>' + steps + '<span class="left">' + status + '</span>'
      + (watching ? '' : plan.phase === 'moving' || plan.phase === 'barrage' ? '<button type="button" data-plan="hold" data-id="' + plan.id + '">' + (plan.held ? 'Resume' : 'Hold') + keyHint('P') + '</button><button type="button" data-plan="go" data-id="' + plan.id + '">Go now' + keyHint('Enter') + '</button>' : '')
      + (watching ? '' : '<button type="button" data-plan="off" data-id="' + plan.id + '">Call off</button>') + '</div>';   // a spectator only watches
  }
  // id: which offensive; without it the first one (the keys act on that).
  function planCmd(command, id) {
    const plan = id != null ? Sim.planById(sim, id) : Sim.plansOf(sim, mySide)[0]; if (!plan || plan.side !== mySide) return;
    if (command === 'hold') { sendOrder('planHold', null, { plan: plan.id }); toast(plan.held ? 'Countdown held. The guns keep up a slow fire.' : 'Countdown running again.'); }
    else if (command === 'go') sendOrder('planGo', null, { plan: plan.id }, done => { if (done) toast('Zero hour now: the assault armies go without their full rehearsal.'); });
    else if (command === 'off') sendOrder('planCancel', null, { plan: plan.id });
    refreshPlanBar();
  }
  // Your units in the live plan, or in the draft, for the gold flag on their cards.
  function planRole(unit) {
    if (draft) return draft.assault.includes(unit.id) ? 'assault' : draft.follow === unit.id ? 'follow-up' : draft.guns.includes(unit.id) ? 'barrage' : draft.scout === unit.id ? 'spotting' : '';
    const plan = Sim.unitPlan(sim, unit); if (!plan) return '';
    return plan.assault.includes(unit.id) ? 'assault' : plan.follow === unit.id ? 'follow-up' : plan.guns.includes(unit.id) ? 'barrage' : plan.scout === unit.id ? 'spotting' : '';
  }
  // Orders given by hand to a unit in the live plan take it out of the plan.
  function leavePlan(units) {
    const leaving = units.filter(unit => { const plan = Sim.unitPlan(sim, unit); return plan && !(unit.dots && plan.sent.length && plan.assault.includes(unit.id)); });
    for (const unit of leaving) sendOrder('planDrop', null, { unit: unit.id });
    if (leaving.length) toast(leaving.map(unit => unit.name).join(', ') + (leaving.length === 1 ? ' has' : ' have') + ' left the offensive.');
  }
  // The report card after an offensive ends: yours, or the enemy's against your line. Success or
  // failure, the losses of the armies in it, and what the whole front lost over the same minutes.
  let reportsSeen = 0, reportHide = 0;
  const num = n => Math.round(n).toLocaleString('en-US');
  function exchangeText(yourLoss, enemyLoss) {
    if (!yourLoss && !enemyLoss) return '';
    if (!yourLoss) return 'you lost no one';
    if (!enemyLoss) return 'the enemy lost no one';
    return enemyLoss >= yourLoss ? 'the enemy lost ' + (enemyLoss / yourLoss).toFixed(1) + ' for each man of yours' : 'you lost ' + (yourLoss / enemyLoss).toFixed(1) + ' for each man of theirs';
  }
  function reportCard(report) {
    const ours = report.side === mySide, front = report.front || null;
    const why = report.result.replace(/^[a-z ]+: ?/, '').replace(/^\(|\)$/g, '');
    const calledOff = /^called off/.test(report.result), barrageWon = report.won && /barrage/.test(report.result);
    // Success seen from the player's side: your offensive won, or theirs failed.
    const good = ours ? report.won : !report.won && report.kind !== 'ended';
    const head = ours
      ? (report.won ? (barrageWon ? 'Success: the barrage won it' : 'Success: trench taken') : report.kind === 'ended' ? 'Offensive ended early' : calledOff ? 'Offensive called off' : 'Failure: trench not taken')
      : (report.won ? 'Enemy offensive succeeded: ' + report.target + ' lost its trench' : report.kind === 'ended' ? 'Enemy offensive ended' : calledOff ? 'Enemy offensive called off' : 'Enemy offensive beaten off');
    // An enemy offensive on a teammate's army in co-op is against theirs, not yours.
    const targetOwner = ours ? 'the enemy' : ownerWord(report.target) === 'our' ? 'your' : ownerWord(report.target);
    const where = ours ? 'Offensive on enemy ' + report.target : 'Against ' + targetOwner + ' ' + report.target;
    const row = (label, mine, theirs) => '<tr><th>' + label + '</th><td>' + (ours ? mine : theirs) + '</td><td>' + (ours ? theirs : mine) + '</td></tr>';
    let rows = row('Men lost in the attack', num(report.mine), num(report.theirs));
    if (front) {
      rows += row('Men lost, whole front', num(front.menMine), num(front.menTheirs));
      if (front.armiesMine || front.armiesTheirs) rows += row('Armies broken', front.armiesMine, front.armiesTheirs);
      if (front.gunsMine || front.gunsTheirs) rows += row('Batteries lost', front.gunsMine, front.gunsTheirs);
      if (front.planesMine || front.planesTheirs) rows += row('Aircraft lost', front.planesMine, front.planesTheirs);
    }
    // The exchange, always said the way round that gives a number of at least 1 (playtest 13: "0.0 for each man").
    const yourLoss = ours ? report.mine : report.theirs, enemyLoss = ours ? report.theirs : report.mine;
    const lines = [];
    lines.push(Math.floor(report.time / 60) + ' min ' + (report.time % 60) + ' s');
    if (ours) lines.push('shells fired ' + report.shells);
    if (report.sent) lines.push((ours ? '' : 'they sent ') + report.sent + ' charging part' + (report.sent === 1 ? 'y' : 'ies'));
    if (front && ours) lines.push('points earned ' + num(front.earned));
    const exchange = exchangeText(yourLoss, enemyLoss); if (exchange) lines.push(exchange);
    const fate = front ? { destroyed: ' was destroyed', 'driven out': ' was driven out', held: ' held on' }[front.targetFate] : '';
    const detail = [];
    if (!(report.won && !barrageWon) && why) detail.push(why);
    if (front && fate) detail.push(targetOwner + ' ' + report.target + fate);
    if (front && front.assaultNames && front.assaultNames.length) detail.push((ours ? 'attacking: ' : 'attacked by ') + front.assaultNames.join(', '));
    return forSpectator('<b class="' + (good ? 'won' : report.kind === 'ended' || calledOff ? 'ended' : 'lost') + '">' + head + '</b><div>' + where + (detail.length ? ': ' + detail.join(' · ') : '') + '</div>' +
      '<table class="statTable"><tr><th></th>' + youEnemyHeads() + '</tr>' + rows + '</table>' +
      '<div>' + lines.join(' · ') + '</div>' +
      (ours && report.tired.length ? '<div>Stamina after: ' + report.tired.join(', ') + '</div>' : '') +
      '<span class="small">' + (ours ? 'Forecast was ' + report.forecast + ' · the next offensive can be planned in ' + (report.won ? C.PLAN_WAIT_WON : C.PLAN_WAIT) + ' s · ' : '') + 'click to show the place</span><button type="button" class="x" aria-label="Close">×</button>');
  }
  function showReports() {
    while (reportsSeen < sim.reports.length) {
      const report = sim.reports[reportsSeen++];
      // The enemy's offensives are reported when they were aimed at you (you were there) and got as far as zero hour.
      if (report.side !== mySide && (report.kind === 'ended' || (/^called off/.test(report.result) && !report.sent))) continue;
      const el = $('planReport');
      el.innerHTML = reportCard(report);
      el.dataset.x = report.x; el.dataset.y = report.y; el.dataset.t = report.t; el.hidden = false; reportHide = performance.now() + 40000;
    }
    // Gone after 40 s, or as soon as a newer offensive of yours is under way.
    if (reportHide && (performance.now() > reportHide || Sim.plansOf(sim, mySide).some(plan => plan.t0 > +$('planReport').dataset.t))) { $('planReport').hidden = true; reportHide = 0; }
  }
  // On the map: the target stretch in gold, red arrows from the assault armies, a blue one from the follow-up,
  // thin arcs from the batteries and a dotted ring for the scout.
  function drawPlan(now) {
    for (const plan of Sim.plansOf(sim, mySide)) drawPlanOne(now, plan);
    if (draft) drawPlanOne(now, null);
  }
  function drawPlanOne(now, plan) {
    const shown = plan || draft; if (!shown) return;
    const target = sim.armies.find(army => army.id === shown.target && army.alive);
    const savedStretch = plan ? (plan.seen || plan.stretch) : draft.stretch;
    const pixel = 1 / cam.scale;
    if (!plan && armed === 'plan' && !draft.target) {
      // Every enemy trench you can see glows, to show what can be picked.
      for (const foe of sim.armies) if (foe.alive && foe.side === enemySide() && foe.entrenched && spottedIds.has(foe.id)) drawTrench(foe, 1, 0.5 + 0.3 * Math.sin(now / 250), COLOURS.sel);
      if (hover) { const foe = armyAt(hover.x, hover.y, enemySide()); if (foe && foe.entrenched) drawTrench(foe, 1, 1, '#fff2b0'); }
      return;
    }
    if (!savedStretch) return;
    let stretch = savedStretch;
    if (!plan && drag && drag.planFrom && drag.moved && target) { const dragEnd = toWorld(drag.cx, drag.cy); stretch = Sim.makeStretch(target, drag.planFrom.x, drag.planFrom.y, dragEnd.x, dragEnd.y); }
    const faceX = target ? Math.cos(target.facing) : (savedStretch.fx || 1), faceY = target ? Math.sin(target.facing) : (savedStretch.fy || 0), alongX = -faceY, alongY = faceX;
    const live = !!plan;
    // The stretch: a gold band along the trench.
    ctx.lineCap = 'round';
    ctx.strokeStyle = live && plan.phase === 'barrage' ? 'rgba(242,120,48,' + (0.45 + 0.2 * Math.sin(now / 120)) + ')' : 'rgba(242,194,48,0.55)';
    ctx.lineWidth = 34 * Math.max(1, pixel * 0.6);
    ctx.beginPath();
    for (let k = 0; k <= 12; k++) {
      const along = (k / 12 * 2 - 1) * stretch.half;
      let x = stretch.x + alongX * along, y = stretch.y + alongY * along;
      if (target && target.mode === 'line') { const closest = Sim.closestOnLine(target, x, y); x = closest.x; y = closest.y; }
      k ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.stroke(); ctx.lineCap = 'butt';
    const arrow = (from, x, y, colour, width) => {
      const dx = x - from.x, dy = y - from.y, length = Math.hypot(dx, dy) || 1, dirX = dx / length, dirY = dy / length, headSize = 18 * Math.max(1, pixel * 0.8);
      const tipX = x - dirX * 30, tipY = y - dirY * 30;
      ctx.strokeStyle = colour; ctx.fillStyle = colour; ctx.lineWidth = width * Math.max(1, pixel * 0.7);
      ctx.beginPath(); ctx.moveTo(from.x + dirX * 30, from.y + dirY * 30); ctx.lineTo(tipX - dirX * headSize * 0.6, tipY - dirY * headSize * 0.6); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(tipX, tipY); ctx.lineTo(tipX - dirX * headSize - dirY * headSize * 0.55, tipY - dirY * headSize + dirX * headSize * 0.55); ctx.lineTo(tipX - dirX * headSize + dirY * headSize * 0.55, tipY - dirY * headSize - dirX * headSize * 0.55); ctx.closePath(); ctx.fill();
    };
    for (const id of shown.assault) {
      const army = sim.armies.find(unit => unit.id === id && unit.alive); if (!army) continue;
      const closest = target && target.mode === 'line' ? Sim.closestOnLine(target, army.x, army.y) : stretch;
      arrow(army, closest.x, closest.y, 'rgba(200,48,36,0.85)', 5);
    }
    if (shown.follow != null) {
      const army = sim.armies.find(unit => unit.id === shown.follow && unit.alive);
      if (army) {
        const g = shown.followTo || { x: stretch.x - faceX * 260, y: stretch.y - faceY * 260 };
        ctx.setLineDash([12 * pixel, 8 * pixel]); arrow(army, g.x, g.y, 'rgba(60,110,200,0.9)', 4); ctx.setLineDash([]);
        if (shown.followTo) { ctx.strokeStyle = 'rgba(60,110,200,0.9)'; ctx.lineWidth = 2 * pixel; ctx.beginPath(); ctx.arc(g.x, g.y, 16 * pixel, 0, 7); ctx.stroke(); }
      }
    }
    for (const id of shown.guns) {
      const g = sim.guns.find(unit => unit.id === id && unit.alive); if (!g) continue;
      const curveX = (g.x + stretch.x) / 2 - (stretch.y - g.y) * 0.18, curveY = (g.y + stretch.y) / 2 + (stretch.x - g.x) * 0.18;
      ctx.strokeStyle = 'rgba(242,194,48,0.75)'; ctx.lineWidth = 1.6 * pixel; ctx.setLineDash([3 * pixel, 5 * pixel]);
      ctx.beginPath(); ctx.moveTo(g.x, g.y); ctx.quadraticCurveTo(curveX, curveY, stretch.x, stretch.y); ctx.stroke(); ctx.setLineDash([]);
    }
    if (shown.scout != null) {
      ctx.strokeStyle = 'rgba(242,194,48,0.7)'; ctx.lineWidth = 1.6 * pixel; ctx.setLineDash([2 * pixel, 6 * pixel]);
      ctx.beginPath(); ctx.arc(stretch.x, stretch.y, C.SPOT_RADIUS, 0, 7); ctx.stroke(); ctx.setLineDash([]);
    }
  }

