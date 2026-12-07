  // FILE ui/offensives.js : the offensive planner, countdown and report card.
  /* ---------- planned offensives ---------- */
  // Planning is a mode (armed === 'plan') with its own draft. The draft becomes a plan in the rules on Confirm.
  let draft = null;              // { target, stretch, assault [], follow, followTo, guns [], scout, barrage }
  const PHASES = [['moving', 'Moving up'], ['barrage', 'Barrage'], ['zero', 'Zero hour'], ['assault', 'Assault'], ['exploit', 'Exploitation']];
  const BKEY = ['hurricane', 'standard', 'long'];
  const unitById = id => sim.armies.find(a => a.id === id && a.alive) || sim.guns.find(g => g.id === id && g.alive) || sim.planes.find(p => p.id === id && p.alive);
  const planTarget = () => draft && draft.target != null ? sim.armies.find(a => a.id === draft.target && a.alive) : null;
  function planStart() {
    if (!started) return;
    const block = Sim.planBlock(sim, 0);
    if (block) { toast(block + '.'); return; }
    if (armed === 'plan') { arm(null); return; }
    draft = { target: null, stretch: null, assault: [], follow: null, followTo: null, guns: [], scout: null, barrage: 'standard' };
    armed = null; arm('plan');
  }
  function planClear() { draft = null; refreshPlanPanel(); }
  // Choose the target: a stretch of an enemy trench you can see. A drag along it sets how much of it.
  function planPickTarget(f, a, b) {
    if (!f.entrenched && !f.digging) { toast('Pick a trench: that enemy army is not dug in.'); return; }
    const fresh = draft.target !== f.id;
    const pr = fresh ? Sim.planPropose(sim, 0, f.id) : null;
    if (fresh && !pr) { toast('Pick an enemy trench you can see.'); return; }
    if (pr) Object.assign(draft, { target: f.id, assault: pr.assault, guns: pr.guns, scout: pr.scout, follow: null, followTo: null });
    draft.stretch = Sim.makeStretch(f, a.x, a.y, b && b.x, b && b.y);
    if (fresh && !draft.assault.length) toast('None of your armies can go over the top at that trench yet: they must be dug in within ' + C.CHARGE_RANGE + ' of it and at least half rested.');
    refreshPlanPanel(); refreshBanner();
  }
  // A click on one of your own units while planning: add it or take it out. Shift + click an army: the follow-up.
  function planToggle(u, shift) {
    const t = planTarget(); if (!t) { toast('Pick the target first: click an enemy trench.'); return; }
    if ((u.gun || u.plane) && Sim.unitPlan(sim, u)) { toast(u.name + ' is in your other offensive.'); return; }
    if (u.gun) { draft.guns = draft.guns.includes(u.id) ? draft.guns.filter(i => i !== u.id) : draft.guns.concat(u.id); }
    else if (u.plane) {
      if (u.kind !== 'scout') { toast('Only a scout can spot for the barrage.'); return; }
      draft.scout = draft.scout === u.id ? null : u.id;
    } else if (shift) {
      if (draft.follow === u.id) { draft.follow = null; draft.followTo = null; }
      else { const why = Sim.planWhy(sim, 0, t, u, 'follow'); if (why) { toast(u.name + ' cannot be the follow-up: ' + why + ' (it must be within ' + C.PLAN_FOLLOW + ' of the target).'); return; } draft.follow = u.id; draft.assault = draft.assault.filter(i => i !== u.id); draft.followTo = null; }
    } else if (draft.assault.includes(u.id)) draft.assault = draft.assault.filter(i => i !== u.id);
    else {
      const why = Sim.planWhy(sim, 0, t, u, 'assault');
      if (why) { toast(u.name + ' cannot go over the top in this offensive: ' + why + '.'); return; }
      if (draft.assault.length >= C.PLAN_ASSAULT_MAX) { toast('At most ' + C.PLAN_ASSAULT_MAX + ' assault armies in one offensive.'); return; }
      draft.assault = draft.assault.concat(u.id); if (draft.follow === u.id) draft.follow = null;
    }
    refreshPlanPanel();
  }
  function planBarrage(k) { if (!draft) return; draft.barrage = k; refreshPlanPanel(); }
  function planConfirm() {
    if (!draft) return;
    const t = planTarget(); if (!t) { toast('Pick the target first: click an enemy trench.'); return; }
    const r = Sim.planOffensive(sim, 0, draft);
    if (!r.ok) { toast(r.why + '.'); return; }
    $('planReport').hidden = true; reportHide = 0;
    draft = null; arm(null); refreshPlanPanel(); refreshPlanBar();
  }
  // Each unit of the draft with its role, and why it cannot take part if it cannot.
  function draftRows() {
    const t = planTarget(), rows = [];
    if (!t) return rows;
    const own = sim.armies.filter(a => a.alive && a.side === 0 && !a.parent);
    for (const a of own) {
      const role = draft.assault.includes(a.id) ? 'assault' : draft.follow === a.id ? 'follow' : null;
      const why = role ? Sim.planWhy(sim, 0, t, a, role) : Sim.planWhy(sim, 0, t, a, 'assault');
      rows.push({ u: a, role, why });
    }
    for (const g of sim.guns.filter(g => g.alive && g.side === 0)) {
      const s = draft.stretch, ok = s && Sim.gunReach(g, s.x, s.y);
      rows.push({ u: g, role: draft.guns.includes(g.id) ? 'gun' : null, why: Sim.unitPlan(sim, g) ? 'in another offensive' : '', note: ok ? (g.state === 'deployed' ? 'in range' : 'will deploy') : 'will move up' });
    }
    for (const p of sim.planes.filter(p => p.alive && p.side === 0 && p.kind === 'scout')) rows.push({ u: p, role: draft.scout === p.id ? 'scout' : null, why: Sim.unitPlan(sim, p) ? 'in another offensive' : '' });
    return rows;
  }
  const ROLE = { assault: 'Assault', follow: 'Follow-up', gun: 'Barrage', scout: 'Spotting' };
  function refreshPlanPanel() {
    const el = $('planPanel'); if (!el) return;
    el.hidden = !draft;
    if (!draft) return;
    $('planReport').hidden = true; reportHide = 0;
    const t = planTarget();
    if (draft.target != null && !t) { draft.target = null; draft.stretch = null; }
    const fc = t ? Sim.planForecast(sim, 0, draft) : null;
    let html = '<div class="head"><h2>Plan an offensive</h2></div>';
    if (!t) html += '<p class="step">Click an enemy trench you can see. Drag along it to choose how much of it (up to ' + C.PLAN_STRETCH + ').</p>';
    else {
      html += '<p class="tgt">Target: enemy <b>' + t.name + '</b>, ' + Math.round(draft.stretch.half * 2) + ' of its trench' + (t.bunker ? ' · bunkers' : '') + ((t.wire || 0) > 0.03 ? ' · wire ' + Math.round(t.wire * 100) + '%' : ' · no wire') + ' · trench ' + Math.round(t.trench * 100) + '%</p>';
      html += '<ul class="units">' + draftRows().map(r => {
        const nm = r.u.name.replace(' Army', '').replace(' Battery', ' Bty');
        const tag = r.role ? '<span class="role ' + r.role + '">' + ROLE[r.role] + '</span>' : r.why ? '<span class="why">' + r.why + '</span>' : '<span class="why">not in</span>';
        return '<li data-id="' + r.u.id + '" class="' + (r.role ? 'in' : r.why ? 'off' : '') + '"><span class="nm">' + nm + '</span>' + tag + (r.note && r.role ? '<span class="note">' + r.note + '</span>' : '') + '</li>';
      }).join('') + '</ul>';
      html += '<p class="small">Click a unit (here or on the map) to add or remove it. Shift + click an army to make it the follow-up' + (draft.follow != null ? ', then Shift + click a spot, town or depot to send it there (now: ' + (draft.followTo ? 'that spot' : 'after the beaten defenders') + ')' : '') + '.</p>';
      html += '<div class="barr">' + BKEY.map((k, i) => '<button type="button" data-barrage="' + k + '" aria-pressed="' + (draft.barrage === k) + '" data-tip="' + Sim.BARRAGES[k].name + ' barrage: ' + Sim.BARRAGES[k].len + ' s of drumfire.">' + (i + 1) + ' · ' + Sim.BARRAGES[k].name + ' ' + Sim.BARRAGES[k].len + ' s</button>').join('') + '</div>';
      if (fc) html += '<div class="fc"><span>Wire at zero hour <b>' + (fc.wire0 < 0.03 ? 'none' : Math.round(fc.wire * 100) + '%') + '</b></span><span>Trench at zero hour <b>' + Math.round(fc.trench * 100) + '%</b></span><span>Pinned <b>' + Math.round(fc.pin * 100) + '%</b></span><span>Shells <b>' + fc.shells + '</b></span><span>Going over <b>' + men(fc.attackers) + '</b></span>'
        + '<span class="odds ' + fc.word + '">Odds <b>' + fc.word + '</b></span></div>'
        + (!fc.guns ? '<p class="small warn">No guns: the defenders will be in a whole trench and not pinned down.</p>' : fc.late ? '<p class="small warn">' + fc.late + ' of ' + fc.guns + ' batteries will not be up for the whole barrage: the forecast counts only the shells they can fire.</p>' : '');
    }
    html += '<div class="row"><button type="button" id="planGo" class="primary"' + (t && draft.assault.length ? '' : ' aria-disabled="true" data-why="Pick a target and at least one assault army first."') + '>Confirm (Enter)</button><button type="button" id="planCancelDraft">Cancel (Esc)</button></div>';
    if (el.innerHTML !== html) el.innerHTML = html;
  }
  // The countdown bar across the top of the map while your offensive runs.
  function refreshPlanBar() {
    const el = $('planBar'); if (!el) return;
    const ps = Sim.plansOf(sim, 0), block = Sim.planBlock(sim, 0);
    el.hidden = !ps.length;
    $('planBtn').textContent = ps.length && block ? (ps.length > 1 ? 'Two offensives under way' : 'Offensive under way') : ps.length ? 'Plan a second offensive (O)' : 'Plan offensive (O)';
    offIf($('planBtn'), block ? block + '.' : '');
    const bn = $('banner'), bt = ps.length ? (el.offsetHeight + 18) + 'px' : '';
    if (bn && bn.style.top !== bt) bn.style.top = bt;
    if (!ps.length) return;
    const html = ps.map(planBarRow).join('');
    if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; }
  }
  function planBarRow(p) {
    const cur = p.phase === 'assault' && sim.time - p.zeroAt < 3 ? 'zero' : p.phase;
    let left = '';
    if (p.phase === 'moving') left = 'guns moving up · ' + p.guns.filter(id => { const g = unitById(id); return g && g.state === 'deployed' && Sim.gunReach(g, (p.seen || p.stretch).x, (p.seen || p.stretch).y); }).length + ' of ' + p.guns.length + ' ready';
    else if (p.phase === 'barrage') left = 'zero hour in ' + Math.max(0, Math.ceil(p.zero - sim.time)) + ' s';
    else if (p.phase === 'assault') left = p.sent.length + ' going over';
    else if (p.phase === 'exploit') left = Math.max(0, Math.ceil(C.PLAN_EXPLOIT - (sim.time - p.exploitAt))) + ' s left';
    const steps = PHASES.map(([k, n]) => '<span class="ph' + (k === cur ? ' on' : '') + '">' + n + '</span>').join('<i>›</i>');
    const first = Sim.plansOf(sim, 0)[0] === p, key = s => first ? ' (' + s + ')' : '';
    return '<div class="pbrow' + (p.held ? ' held' : '') + '"><span class="nm">Offensive on ' + p.targetName.replace(' Army', '') + (p.held ? ' · <b>held</b>' : '') + '</span>' + steps + '<span class="left">' + left + '</span>'
      + (p.phase === 'moving' || p.phase === 'barrage' ? '<button type="button" data-plan="hold" data-id="' + p.id + '">' + (p.held ? 'Resume' : 'Hold') + key('P') + '</button><button type="button" data-plan="go" data-id="' + p.id + '">Go now' + key('Enter') + '</button>' : '')
      + '<button type="button" data-plan="off" data-id="' + p.id + '">Call off</button></div>';
  }
  // id: which offensive; without it the first one (the keys act on that).
  function planCmd(k, id) {
    const p = id != null ? Sim.planById(sim, id) : Sim.plansOf(sim, 0)[0]; if (!p || p.side !== 0) return;
    if (k === 'hold') { Sim.planHold(sim, 0, undefined, p.id); toast(p.held ? 'Countdown held. The guns keep up a slow fire.' : 'Countdown running again.'); }
    else if (k === 'go') { if (Sim.planGo(sim, 0, p.id)) toast('Zero hour now: the assault armies go without their full rehearsal.'); }
    else if (k === 'off') Sim.planCancel(sim, 0, undefined, p.id);
    refreshPlanBar();
  }
  // Your units in the live plan, or in the draft, for the gold flag on their cards.
  function planRole(u) {
    if (draft) return draft.assault.includes(u.id) ? 'assault' : draft.follow === u.id ? 'follow-up' : draft.guns.includes(u.id) ? 'barrage' : draft.scout === u.id ? 'spotting' : '';
    const p = Sim.unitPlan(sim, u); if (!p) return '';
    return p.assault.includes(u.id) ? 'assault' : p.follow === u.id ? 'follow-up' : p.guns.includes(u.id) ? 'barrage' : p.scout === u.id ? 'spotting' : '';
  }
  // Orders given by hand to a unit in the live plan take it out of the plan.
  function leavePlan(units) {
    const out = units.filter(u => { const p = Sim.unitPlan(sim, u); return p && !(u.dots && p.sent.length && p.assault.includes(u.id)); });
    for (const u of out) Sim.planDrop(sim, u.id);
    if (out.length) toast(out.map(u => u.name).join(', ') + (out.length === 1 ? ' has' : ' have') + ' left the offensive.');
  }
  // The report card after an offensive ends, yours or (if you saw it) the enemy's.
  let reportsSeen = 0, reportHide = 0;
  function showReports() {
    while (reportsSeen < sim.reports.length) {
      const r = sim.reports[reportsSeen++];
      if (r.side !== 0) continue;
      const el = $('planReport');
      const why = r.result.replace(/^[a-z ]+: ?/, '').replace(/^\(|\)$/g, '');
      const head = r.won ? (/barrage/.test(r.result) ? 'Barrage won it' : 'Trench taken') : r.kind === 'ended' ? 'Offensive ended early' : /^called off/.test(r.result) ? 'Offensive called off' : 'Trench not taken';
      el.innerHTML = '<b class="' + (r.won ? 'won' : r.kind === 'ended' ? 'ended' : 'lost') + '">' + head + '</b> · offensive on enemy ' + r.target + (r.won && !/barrage/.test(r.result) ? '' : ': ' + why) +
        '<br>Men lost by the armies in it: yours ' + r.mine.toLocaleString('en-US') + ', the defenders ' + r.theirs.toLocaleString('en-US') + ' · shells ' + r.shells + ' · ' + Math.floor(r.time / 60) + ' min ' + (r.time % 60) + ' s' +
        (r.tired.length ? '<br>Stamina after: ' + r.tired.join(', ') : '') + '<br><span class="small">Forecast was ' + r.forecast + ' · click to show the place · the next offensive can be planned in ' + (r.won ? C.PLAN_WAIT_WON : C.PLAN_WAIT) + ' s</span><button type="button" class="x" aria-label="Close">×</button>';
      el.dataset.x = r.x; el.dataset.y = r.y; el.dataset.t = r.t; el.hidden = false; reportHide = performance.now() + 25000;
    }
    // Gone after 25 s, or as soon as a newer offensive of yours is under way.
    if (reportHide && (performance.now() > reportHide || Sim.plansOf(sim, 0).some(p => p.t0 > +$('planReport').dataset.t))) { $('planReport').hidden = true; reportHide = 0; }
  }
  // On the map: the target stretch in gold, red arrows from the assault armies, a blue one from the follow-up,
  // thin arcs from the batteries and a dotted ring for the scout.
  function drawPlan(now) {
    for (const p of Sim.plansOf(sim, 0)) drawPlanOne(now, p);
    if (draft) drawPlanOne(now, null);
  }
  function drawPlanOne(now, p) {
    const d = p || draft; if (!d) return;
    const t = sim.armies.find(a => a.id === d.target && a.alive);
    const s = p ? (p.seen || p.stretch) : draft.stretch;
    const u = 1 / cam.scale;
    if (!p && armed === 'plan' && !draft.target) {
      // Every enemy trench you can see glows, to show what can be picked.
      for (const f of sim.armies) if (f.alive && f.side === 1 && f.entrenched && spot.has(f.id)) drawTrench(f, 1, 0.5 + 0.3 * Math.sin(now / 250), COL.sel);
      if (hover) { const f = armyAt(hover.x, hover.y, 1); if (f && f.entrenched) drawTrench(f, 1, 1, '#fff2b0'); }
      return;
    }
    if (!s) return;
    let st = s;
    if (!p && drag && drag.planFrom && drag.moved && t) { const w = toWorld(drag.cx, drag.cy); st = Sim.makeStretch(t, drag.planFrom.x, drag.planFrom.y, w.x, w.y); }
    const fx = t ? Math.cos(t.facing) : (s.fx || 1), fy = t ? Math.sin(t.facing) : (s.fy || 0), rx = -fy, ry = fx;
    const live = !!p;
    // The stretch: a gold band along the trench.
    ctx.lineCap = 'round';
    ctx.strokeStyle = live && p.phase === 'barrage' ? 'rgba(242,120,48,' + (0.45 + 0.2 * Math.sin(now / 120)) + ')' : 'rgba(242,194,48,0.55)';
    ctx.lineWidth = 34 * Math.max(1, u * 0.6);
    ctx.beginPath();
    for (let k = 0; k <= 12; k++) {
      const l = (k / 12 * 2 - 1) * st.half;
      let x = st.x + rx * l, y = st.y + ry * l;
      if (t && t.mode === 'line') { const c = Sim.segClosest(t, x, y); x = c.x; y = c.y; }
      k ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.stroke(); ctx.lineCap = 'butt';
    const arrow = (a, x, y, col, w) => {
      const dx = x - a.x, dy = y - a.y, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L, h = 18 * Math.max(1, u * 0.8);
      const ex = x - ux * 30, ey = y - uy * 30;
      ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = w * Math.max(1, u * 0.7);
      ctx.beginPath(); ctx.moveTo(a.x + ux * 30, a.y + uy * 30); ctx.lineTo(ex - ux * h * 0.6, ey - uy * h * 0.6); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(ex - ux * h - uy * h * 0.55, ey - uy * h + ux * h * 0.55); ctx.lineTo(ex - ux * h + uy * h * 0.55, ey - uy * h - ux * h * 0.55); ctx.closePath(); ctx.fill();
    };
    for (const id of d.assault) {
      const a = sim.armies.find(o => o.id === id && o.alive); if (!a) continue;
      const c = t && t.mode === 'line' ? Sim.segClosest(t, a.x, a.y) : st;
      arrow(a, c.x, c.y, 'rgba(200,48,36,0.85)', 5);
    }
    if (d.follow != null) {
      const a = sim.armies.find(o => o.id === d.follow && o.alive);
      if (a) {
        const g = d.followTo || { x: st.x - fx * 260, y: st.y - fy * 260 };
        ctx.setLineDash([12 * u, 8 * u]); arrow(a, g.x, g.y, 'rgba(60,110,200,0.9)', 4); ctx.setLineDash([]);
        if (d.followTo) { ctx.strokeStyle = 'rgba(60,110,200,0.9)'; ctx.lineWidth = 2 * u; ctx.beginPath(); ctx.arc(g.x, g.y, 16 * u, 0, 7); ctx.stroke(); }
      }
    }
    for (const id of d.guns) {
      const g = sim.guns.find(o => o.id === id && o.alive); if (!g) continue;
      const mx = (g.x + st.x) / 2 - (st.y - g.y) * 0.18, my = (g.y + st.y) / 2 + (st.x - g.x) * 0.18;
      ctx.strokeStyle = 'rgba(242,194,48,0.75)'; ctx.lineWidth = 1.6 * u; ctx.setLineDash([3 * u, 5 * u]);
      ctx.beginPath(); ctx.moveTo(g.x, g.y); ctx.quadraticCurveTo(mx, my, st.x, st.y); ctx.stroke(); ctx.setLineDash([]);
    }
    if (d.scout != null) {
      ctx.strokeStyle = 'rgba(242,194,48,0.7)'; ctx.lineWidth = 1.6 * u; ctx.setLineDash([2 * u, 6 * u]);
      ctx.beginPath(); ctx.arc(st.x, st.y, C.SPOT_RADIUS, 0, 7); ctx.stroke(); ctx.setLineDash([]);
    }
  }

