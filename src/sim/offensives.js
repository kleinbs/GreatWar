  // FILE sim/offensives.js : planned offensives: proposing, forecasting, countdown, barrage, assault, and their report.
  /* ---------- planned offensives ---------- */
  // One order ties assault armies, a follow-up army, batteries and a scout to a stretch of enemy trench and a
  // countdown: moving up, barrage, zero hour, assault, exploitation. Both sides use the same rules and the same
  // fog: a plan can only be laid against a trench its side can see, and its guns fire on what the side sees.
  const BARRAGES = { hurricane: { len: C.PLAN_HURRICANE, name: 'Hurricane' }, standard: { len: C.PLAN_STANDARD, name: 'Standard' }, long: { len: C.PLAN_LONG, name: 'Long' } };
  // A side's live offensives (a big side can run two at once), and one by its id.
  const plansOf = (sim, side) => sim.plans.filter(p => p.side === side);
  const planById = (sim, id) => sim.plans.find(p => p.id === id) || null;
  // The plan a unit is in, if it is in one of its side's live plans.
  function unitPlan(sim, u) {
    for (const p of sim.plans) if (p.side === u.side && (p.assault.includes(u.id) || p.follow === u.id || p.guns.includes(u.id) || p.scout === u.id)) return p;
    return null;
  }
  // How many offensives a side may run at once.
  const planMax = (sim, side) => sim.armies.filter(a => a.alive && a.side === side && !a.parent).length >= C.PLAN_BIG ? C.PLAN_MAX_BIG : 1;
  // The stretch of trench under attack, as it stands now: its centre, its run along the trench and its facing.
  function stretchNow(sim, p) {
    const t = armyById(sim, p.target);
    if (t && sees(sim, p.side, t)) {
      const s = p.stretch, rx = -Math.sin(t.facing), ry = Math.cos(t.facing);
      // Keep the stretch where it was laid: its centre slides along the trench as the trench moves.
      const lat = clamp((s.x - t.x) * rx + (s.y - t.y) * ry, -t.width / 2, t.width / 2), c = segClosest(t, t.x + rx * lat, t.y + ry * lat);
      p.seen = { x: c.x, y: c.y, rx, ry, fx: Math.cos(t.facing), fy: Math.sin(t.facing), half: Math.min(s.half, t.width / 2 + 30), at: sim.time };
    }
    return p.seen;
  }
  // A point to shell along the stretch: a man of the target's in it, or, out of sight, somewhere along where it was.
  function stretchPoint(sim, p, back) {
    const s = stretchNow(sim, p), t = armyById(sim, p.target);
    if (!back && t && sees(sim, p.side, t) && t.dots.length) {
      for (let k = 0; k < 8; k++) {
        const d = t.dots[Math.floor(sim.rand() * t.dots.length)];
        if (Math.abs((d.x - s.x) * s.rx + (d.y - s.y) * s.ry) <= s.half) return { x: d.x, y: d.y };
      }
    }
    const u = (sim.rand() * 2 - 1) * s.half, b = back || 0, lost = !t || !sees(sim, p.side, t);
    // A target lost in the fog is shelled where it was last seen, and the shells are spread wider.
    const j = lost ? (sim.rand() - 0.5) * 120 : 0;
    return { x: s.x + s.rx * (u + j) - s.fx * b, y: s.y + s.ry * (u + j) - s.fy * b };
  }
  // Why a unit cannot take part in an offensive against this target, or '' if it can.
  function planWhy(sim, side, t, u, role) {
    if (!u || !u.alive || u.side !== side) return 'gone';
    if (unitPlan(sim, u)) return 'in another offensive';
    if (role === 'assault') {
      if (u.parent || u.charge || detOf(sim, u)) return 'charging';
      if (u.rout || disordered(sim, u)) return 'disordered';
      if (!u.entrenched) return 'not dug in';
      if (stamina(sim, u) < C.PLAN_REST) return 'tired';
      if (u.dots.length < 60) return 'too weak';
      if (bodyDist(u, t).d > C.CHARGE_RANGE) return 'out of range';
      return '';
    }
    if (role === 'follow') {
      if (u.parent || u.charge || u.rout) return 'busy';
      if (bodyDist(u, t).d > C.PLAN_FOLLOW) return 'too far';
      return '';
    }
    if (role === 'gun') return u.gun || sim.guns.includes(u) ? '' : 'gone';
    if (role === 'scout') return u.plane && u.kind === 'scout' ? '' : 'not a scout';
    return 'gone';
  }
  // Why a side cannot plan an offensive just now, or ''.
  function planBlock(sim, side) {
    const n = plansOf(sim, side).length, max = planMax(sim, side);
    if (n >= max) return max > 1 ? 'Two offensives are already under way' : 'An offensive is already under way' + (n ? ' (with ' + C.PLAN_BIG + ' armies you could run two)' : '');
    const w = (sim.planWon[side] ? C.PLAN_WAIT_WON : C.PLAN_WAIT) - (sim.time - sim.planEnd[side]);
    if (w > 0) return 'The staff need ' + Math.ceil(w) + ' s more before the next offensive';
    return '';
  }
  // A stretch of the target's trench round a point, up to PLAN_STRETCH wide.
  function makeStretch(t, x, y, x2, y2) {
    const rx = -Math.sin(t.facing), ry = Math.cos(t.facing), lat = (px, py) => clamp((px - t.x) * rx + (py - t.y) * ry, -t.width / 2, t.width / 2);
    let a = lat(x, y), b = x2 == null ? null : lat(x2, y2);
    if (b == null || Math.abs(b - a) < 80) { const h = Math.min(C.PLAN_STRETCH, t.width) / 2; a = clamp(a, -t.width / 2 + h, t.width / 2 - h); b = a + h; a -= h; }
    if (a > b) [a, b] = [b, a];
    if (b - a > C.PLAN_STRETCH) { const m = (a + b) / 2; a = m - C.PLAN_STRETCH / 2; b = m + C.PLAN_STRETCH / 2; }
    const m = (a + b) / 2, c = segClosest(t, t.x + rx * m, t.y + ry * m);
    return { x: c.x, y: c.y, half: Math.max(60, (b - a) / 2) };
  }
  // The force the staff would propose: every fit dug-in army in reach, every battery, a scout if one is up.
  function planPropose(sim, side, targetId) {
    const t = armyById(sim, targetId);
    if (!t || t.side === side || !t.entrenched || !sees(sim, side, t)) return null;
    const own = sim.armies.filter(a => a.alive && a.side === side && !a.parent);
    const assault = own.filter(a => !planWhy(sim, side, t, a, 'assault')).sort((p, q) => bodyDist(p, t).d - bodyDist(q, t).d).slice(0, C.PLAN_ASSAULT_MAX).map(a => a.id);
    const guns = sim.guns.filter(g => g.alive && g.side === side && !unitPlan(sim, g)).map(g => g.id);
    const sc = sim.planes.find(p => p.alive && p.side === side && p.kind === 'scout' && !unitPlan(sim, p));
    return { target: t.id, assault, follow: null, followTo: null, guns, scout: sc ? sc.id : null, barrage: 'standard' };
  }
  // What the staff expect, from what the side has seen of the target: wire and trench at zero hour, how
  // pinned the defenders will be, shells fired, and an odds word.
  function planForecast(sim, side, spec) {
    const t = armyById(sim, spec.target);
    if (!t || !sees(sim, side, t)) return null;
    const B = BARRAGES[spec.barrage] || BARRAGES.standard, len = B.len;
    const sp = spec.stretch || makeStretch(t, t.x, t.y);
    let shells = 0, hits = 0, ready = 0, late = 0;
    // When each battery can open fire: those not deployed in reach must march up and unlimber first.
    const arrive = {}; let last = 0;
    for (const id of spec.guns) {
      const g = gunById(sim, id); if (!g) continue;
      const r = dist(g.x, g.y, sp.x, sp.y), inRange = r >= C.GUN_MIN && r <= C.GUN_RANGE;
      let w = 0;
      if (!(inRange && g.state === 'deployed')) {
        const go = r > C.GUN_RANGE ? r - C.GUN_RANGE * 0.8 : r < C.GUN_MIN ? C.GUN_MIN + 250 - r : 0;
        w = go / (C.GUN_SPEED * 0.9) + (g.state === 'setup' ? g.t || 0 : C.GUN_SETUP) + (g.state === 'deployed' && go > 0 ? C.GUN_TEARDOWN : 0);
        if (g.state === 'setup' && !go) w = g.t || 0;
      }
      arrive[id] = w; last = Math.max(last, w);
    }
    // The barrage opens when the last gun is up (or the wait runs out), never so early that zero hour comes before PLAN_MIN.
    const open = Math.max(Math.min(last, C.PLAN_MOVE_MAX), C.PLAN_MIN - len);
    for (const id of spec.guns) {
      const g = gunById(sim, id); if (!g) continue;
      const r = dist(g.x, g.y, sp.x, sp.y), inRange = r >= C.GUN_MIN && r <= C.GUN_RANGE;
      if (inRange && g.state === 'deployed') ready++;
      const fireFor = Math.max(0, len - Math.max(0, arrive[id] - open));
      if (fireFor < len) late++;
      const reload = gunReload(g) * C.PLAN_DRUMFIRE;
      const n = Math.min(fireFor / reload, g.ammo + C.GUN_AMMO_RATE * (g.supply == null ? 1 : g.supply) * railBonus(sim, side) * len);
      shells += n;
      // Share of shells that burst among the men on the stretch: tighter the nearer and better ranged in, much tighter spotted.
      const rr = Math.max(C.GUN_MIN, Math.min(C.GUN_RANGE, r)), sd = (C.GUN_SCATTER + C.GUN_SCATTER_K * rr) * 0.8 * (inRange && g.state === 'deployed' ? gunSpread(g) : 1) / (spec.scout != null ? C.SPOT_GAIN : 1);
      hits += n * clamp(1.1 * C.GUN_BLAST / (sd + C.GUN_BLAST * 0.6), 0.15, 0.95);
    }
    const wire = Math.max(0, (t.wire || 0) - hits * C.WIRE_SHELL);
    const trench = Math.max(C.TRENCH_FLOOR, t.trench - hits * C.GUN_TRENCH);
    const rate = hits / len;   // bursts a second on the stretch
    let pin = clamp(rate * C.SUPP_HIT * C.SUPP_DECAY * 0.7 * (t.bunker ? 0.5 : 1), 0, 1);
    if (spec.barrage === 'hurricane' && sim.time - (t.shelled || -999) > C.PLAN_SURPRISE_QUIET) pin = Math.min(1, pin * C.PLAN_SURPRISE);
    // Men going over the top against men in the stretch.
    let atk = 0;
    for (const id of spec.assault) { const a = armyById(sim, id); if (a) atk += a.dots.length * C.CHARGE_SHARE; }
    // Neighbouring enemy armies the side can see fire on the chargers too, at CHARGE_SUPPORT strength.
    let help = 0;
    for (const o of sim.armies) if (o.alive && o !== t && o.side === t.side && !o.parent && o.dots.length && sees(sim, side, o)) { const c = segClosest(o, sp.x, sp.y); if (o.mode === 'line' && dist(c.x, c.y, sp.x, sp.y) < C.FIRE + sp.half) help += o.dots.length * C.CHARGE_SUPPORT; }
    const share = Math.min(1, (sp.half * 2) / Math.max(1, t.width)), def = Math.max(1, t.dots.length * Math.max(share, 0.6) * trenchHold(t, t.dots.length) + help);
    const kills = hits * C.GUN_BLAST * 0.3 * (C.GUN_KILL_DUG + (C.GUN_KILL_WRECKED - C.GUN_KILL_DUG) * 0.5) * (t.bunker ? C.BUNKER_SHELL : 1);
    // Trench cover: a whole trench whose men are not pinned down makes every defender count for much more.
    const whole = clamp((trench - C.TRENCH_FLOOR) / (1 - C.TRENCH_FLOOR), 0, 1);
    const score = atk / Math.max(1, def - kills) * (1 + 1.2 * pin) * (1 - 0.35 * wire) / (1 + C.PLAN_COVER * whole * (1 - pin)) * C.PLAN_ODDS_K;
    const word = !atk ? 'none' : score < C.PLAN_EVEN ? 'poor' : score < C.PLAN_GOOD ? 'even' : 'good';
    return { wire, trench, pin, shells: Math.round(shells), hits: Math.round(hits), score, word, ready, late, guns: spec.guns.length, bunker: !!t.bunker, wire0: t.wire || 0, trench0: t.trench, attackers: Math.round(atk), defenders: t.dots.length };
  }
  // Confirm an offensive. spec: { target, stretch {x, y, half} or click point, assault [ids], follow, followTo, guns [ids], scout, barrage }.
  function planOffensive(sim, side, spec) {
    const why = planBlock(sim, side); if (why) return { ok: false, why };
    const t = armyById(sim, spec.target);
    if (!t || t.side === side || !t.entrenched || !sees(sim, side, t)) return { ok: false, why: 'Pick an enemy trench you can see' };
    if (plansOf(sim, side).some(q => q.target === t.id)) return { ok: false, why: 'That trench is already the target of an offensive' };
    const assault = (spec.assault || []).filter(id => !planWhy(sim, side, t, armyById(sim, id), 'assault')).slice(0, C.PLAN_ASSAULT_MAX);
    if (!assault.length) return { ok: false, why: 'No assault army: one must be dug in within ' + C.CHARGE_RANGE + ' of the target, at least half rested' };
    let follow = spec.follow != null && !assault.includes(spec.follow) && !planWhy(sim, side, t, armyById(sim, spec.follow), 'follow') ? spec.follow : null;
    const guns = (spec.guns || []).filter(id => gunById(sim, id) && gunById(sim, id).side === side && !unitPlan(sim, gunById(sim, id))).slice(0, C.GUN_MAX);
    const sc = spec.scout != null ? sim.planes.find(p => p.id === spec.scout && p.alive && p.side === side && p.kind === 'scout' && !unitPlan(sim, p)) : null;
    const B = BARRAGES[spec.barrage] ? spec.barrage : 'standard';
    const st = spec.stretch && spec.stretch.half ? spec.stretch : makeStretch(t, (spec.stretch || t).x, (spec.stretch || t).y);
    const lost0 = {}; for (const id of assault.concat(follow != null ? [follow] : [], [t.id])) lost0[id] = armyById(sim, id).lost || 0;
    const p = {
      id: sim.nextId++, side, target: t.id, targetName: t.name, stretch: { x: st.x, y: st.y, half: st.half }, assault, follow, followTo: follow != null ? spec.followTo || null : null,
      guns, scout: sc ? sc.id : null, barrage: B, phase: 'moving', t0: sim.time, barrageAt: null, zero: null, held: false, rehearsed: true,
      lost0, shells: 0, forecast: planForecast(sim, side, Object.assign({}, spec, { assault, guns, stretch: st, barrage: B })), sent: [], ai: !!spec.ai
    };
    sim.plans.push(p);
    stretchNow(sim, p);
    for (const id of guns) { const g = gunById(sim, id); g.aim = null; }
    const names = assault.map(id => armyById(sim, id).name.replace(' Army', '')).join(' and ');
    sim.events.push({ t: sim.time, side, secret: true, text: 'offensive planned against ' + (side === 0 ? 'enemy ' : 'your ') + t.name + ': ' + names + ' to go over the top after a ' + BARRAGES[B].name.toLowerCase() + ' barrage', x: st.x, y: st.y });
    return { ok: true, plan: p };
  }
  // Hold the countdown, or let it run again.
  // id picks one of the side's offensives; without it, the first.
  const pickPlan = (sim, side, id) => id != null ? sim.plans.find(p => p.id === id && p.side === side) : plansOf(sim, side)[0];
  function planHold(sim, side, on, id) {
    const p = pickPlan(sim, side, id); if (!p || p.phase === 'assault' || p.phase === 'exploit') return false;
    p.held = on === undefined ? !p.held : !!on; return true;
  }
  // Zero hour now, with whatever the barrage has done so far. The assault armies lose their rehearsal.
  function planGo(sim, side, id) {
    const p = pickPlan(sim, side, id); if (!p || (p.phase !== 'moving' && p.phase !== 'barrage')) return false;
    p.held = false; p.rehearsed = false; p.zero = sim.time; if (p.phase === 'moving') { p.phase = 'barrage'; p.barrageAt = sim.time; }
    return true;
  }
  // Call it off. Before zero hour it costs only the shells fired; after, the chargers fall back.
  function planCancel(sim, side, why, id) {
    const p = pickPlan(sim, side, id); if (!p) return false;
    if (p.phase === 'assault') for (const id of p.sent) { const q = armyById(sim, id); if (q && q.charge) fallBack(sim, q); }
    endPlan(sim, p, 'called off' + (why ? ' (' + why + ')' : ''), false);
    return true;
  }
  // A unit given other orders leaves the plan.
  function planDrop(sim, id) {
    for (const p of sim.plans) {
      if (p.follow === id) { p.follow = null; p.followTo = null; }
      if (p.scout === id) p.scout = null;
      const g = p.guns.indexOf(id); if (g >= 0) p.guns.splice(g, 1);
      const a = p.assault.indexOf(id); if (a >= 0 && (p.phase === 'moving' || p.phase === 'barrage')) p.assault.splice(a, 1);
    }
  }
  // kind: 'won', 'failed' or 'ended' (the target went for some other reason: neither a win nor a defeat).
  function endPlan(sim, p, result, won, kind) {
    // Losses of the armies in it only: the assault armies, their charging parties and the follow-up, against the target.
    const any = id => sim.armies.find(o => o.id === id);
    let mine = 0, theirs = 0;
    for (const id in p.lost0) { const a = any(Number(id)); if (!a) continue; const d = (a.lost || 0) - p.lost0[id]; if (a.side === p.side) mine += d; else theirs += d; }
    for (const id of p.sent) { const q = any(id); if (q) mine += q.lost || 0; }
    const s = p.seen || p.stretch;
    const tired = p.assault.map(id => armyById(sim, id)).filter(Boolean).map(a => a.name.replace(' Army', '') + ' ' + Math.round(stamina(sim, a) * 100) + '%');
    p.report = { id: p.id, side: p.side, won, kind: kind || (won ? 'won' : 'failed'), result, target: p.targetName, mine: mine * C.MEN_PER_DOT, theirs: theirs * C.MEN_PER_DOT, shells: p.shells, time: Math.round(sim.time - p.t0), x: s.x, y: s.y, t: sim.time, tired, barrage: p.barrage, forecast: p.forecast && p.forecast.word, score: p.forecast && Math.round(p.forecast.score * 100) / 100, sent: p.sent.length };
    sim.reports.push(p.report);
    for (const id of p.guns) { const g = gunById(sim, id); if (g) g.aim = null; }
    const i = sim.plans.indexOf(p); if (i >= 0) sim.plans.splice(i, 1);
    sim.planEnd[p.side] = sim.time; sim.planWon[p.side] = !!won;
    sim.events.push({ t: sim.time, side: p.side, secret: true, big: true, report: p.report,
      text: 'offensive against ' + (p.side === 0 ? 'enemy ' : 'your ') + p.targetName + ' ' + result + ': ' + Math.round(mine * C.MEN_PER_DOT).toLocaleString('en-US') + ' men lost, ' + Math.round(theirs * C.MEN_PER_DOT).toLocaleString('en-US') + ' of theirs', x: s.x, y: s.y });
  }
  // Where a battery in the plan should stand: in reach of the stretch, as far back as it can be.
  function planGunSpot(sim, p, g) {
    const s = p.seen || p.stretch;
    let dx = g.x - s.x, dy = g.y - s.y, L = Math.hypot(dx, dy) || 1; dx /= L; dy /= L;
    const back = p.side === 0 ? -1 : 1;
    if (dx * back < 0.3) { dx = back * 0.8; dy = dy < 0 ? -0.6 : 0.6; }
    for (const r of [Math.min(Math.max(L, C.GUN_MIN + 250), C.GUN_RANGE * 0.8), C.GUN_RANGE * 0.88, C.GUN_RANGE * 0.94]) {
      const x = clamp(s.x + dx * r, 60, C.W - 60), y = clamp(s.y + dy * r, 60, C.H - 60);
      if (enemyClear(sim, p.side, x, y) > C.FIRE + 150) return { x, y };
    }
    return null;
  }
  // What a battery in a live plan does this moment: { hold } to save its shells, { pt } to fire there, or null for its own choice.
  function planGunAim(sim, g) {
    const p = sim.plans.find(q => q.side === g.side && q.guns.includes(g.id)); if (!p) return null;
    const r = planGunAim1(sim, g, p); if (r) r.plan = p;
    return r;
  }
  function planGunAim1(sim, g, p) {
    if (p.phase === 'moving') return { hold: true };
    if (p.phase === 'barrage') return { pt: stretchPoint(sim, p), fast: !p.held };
    if (p.phase === 'assault') {
      // A third of the guns stay on the trench until the chargers are close to it; the rest lift beyond it and onto enemy batteries.
      const k = p.guns.indexOf(g.id), stay = k % 3 === 0 && !p.lifted;
      if (stay) return { pt: stretchPoint(sim, p) };
      if (k % 3 === 1) {
        let best = null, bd = Infinity;
        for (const o of sim.guns) if (o.alive && o.side !== g.side && sees(sim, g.side, o) && gunReach(g, o.x, o.y)) { const d = dist(g.x, g.y, o.x, o.y); if (d < bd) { bd = d; best = o; } }
        if (best) return { pt: { x: best.x, y: best.y } };
      }
      return { pt: stretchPoint(sim, p, C.PLAN_LIFT) };
    }
    if (p.phase === 'exploit') { const t = armyById(sim, p.target); return t && sees(sim, g.side, t) ? { aim: { army: t.id } } : { pt: stretchPoint(sim, p, C.PLAN_LIFT * 2) }; }
    return null;
  }
  function updatePlans(sim, dt) {
    for (const p of sim.plans.slice()) {
      const side = p.side, t = armyById(sim, p.target);
      // Units that are gone or have left the plan.
      p.guns = p.guns.filter(id => gunById(sim, id));
      if (p.scout != null && !sim.planes.some(q => q.id === p.scout && q.alive)) p.scout = null;
      if (p.follow != null && !armyById(sim, p.follow)) p.follow = null;
      if (p.phase === 'moving' || p.phase === 'barrage') {
        p.assault = p.assault.filter(id => { const a = armyById(sim, id); return a && a.entrenched && !a.rout; });
        if (!p.assault.length) { endPlan(sim, p, 'called off: no assault army left', false); continue; }
        if (!t || !(t.entrenched || t.digging)) {
          // The target is out of its trench. If our own barrage did it, that is a win; otherwise the plan just ends.
          const rec = sim.armies.find(o => o.id === p.target), nm = (side === 0 ? 'enemy ' : 'your ') + p.targetName;
          const ours = rec && p.phase === 'barrage' && p.shells > 0 && rec.shellBy && p.guns.some(id => sim.time - (rec.shellBy[id] || -999) < 15);
          const gone = !rec || !rec.alive;
          if (ours) {
            p.phase = 'exploit'; p.exploitAt = sim.time; p.lifted = true;
            p.byBarrage = gone ? 'succeeded: the barrage broke them' : 'succeeded: the barrage drove them out';
            sim.events.push({ t: sim.time, side, secret: true, big: side === 0, text: nm + (gone ? ' has been broken by the barrage before zero hour' : ' has been shelled out of its trench before zero hour') + ': the offensive goes on to exploit it', x: p.seen.x, y: p.seen.y });
            continue;
          }
          endPlan(sim, p, 'ended early: ' + (gone ? 'the defenders were destroyed by other fire' : t.rout ? 'the defenders were driven out by another attack' : 'the defenders left that trench'), false, 'ended');
          continue;
        }
        if (p.held) { if (p.zero != null) p.zero += dt; }
      }
      // The scout goes to the target and circles it.
      if (p.scout != null && (p.phase !== 'exploit') && (!sim.planAir || sim.time - sim.planAir > 2)) {
        const q = sim.planes.find(o => o.id === p.scout), s = p.seen || p.stretch;
        if (q && q.state !== 'returning' && (!q.order || dist(q.order.x, q.order.y, s.x, s.y) > 150) && !(q.state === 'landed' && q.next)) planeTo(sim, q, s.x, s.y);
      }
      if (p.phase === 'moving') {
        // Guns move up and deploy where they can reach the stretch; meanwhile they hold their fire and fill up.
        let ready = 0;
        if (!p.moveAt || sim.time - p.moveAt > 1) {
          p.moveAt = sim.time;
          const s = stretchNow(sim, p);
          for (const id of p.guns) {
            const g = gunById(sim, id), ok = gunReach(g, s.x, s.y);
            if (g.state === 'limbered' && !g.order) { if (ok) gunDeploy(sim, g); else { const sp = planGunSpot(sim, p, g); if (sp) gunMove(sim, g, sp.x, sp.y, true); } }
            else if ((g.state === 'deployed' || g.state === 'setup') && !ok && !g.next) { const sp = planGunSpot(sim, p, g); if (sp) gunMove(sim, g, sp.x, sp.y, true); }
          }
        }
        for (const id of p.guns) { const g = gunById(sim, id), s = p.seen || p.stretch; if (g.state === 'deployed' && gunReach(g, s.x, s.y)) ready++; }
        const allUp = ready === p.guns.length, len = BARRAGES[p.barrage].len;
        // The barrage opens once every gun is up (or the wait has run too long), timed so zero hour is never sooner than the shortest countdown.
        if (!p.held && (allUp || sim.time - p.t0 > C.PLAN_MOVE_MAX) && sim.time >= p.t0 + C.PLAN_MIN - len) {
          p.phase = 'barrage'; p.barrageAt = sim.time; p.zero = sim.time + len;
          if (t) p.surprise = sim.time - (t.shelled || -999) > C.PLAN_SURPRISE_QUIET;
          sim.events.push({ t: sim.time, side, secret: true, text: (p.guns.length ? 'barrage has opened on ' : 'countdown has started against ') + (side === 0 ? 'enemy ' : 'your ') + p.targetName + ': zero hour in ' + Math.round(len) + ' s', x: p.seen.x, y: p.seen.y });
        }
        continue;
      }
      if (p.phase === 'barrage') {
        if (p.held || sim.time < p.zero) continue;
        // Zero hour: every assault army sends its men over the top in the same second.
        p.phase = 'assault'; p.zeroAt = sim.time;
        for (const id of p.assault) {
          const a = armyById(sim, id); if (!a) continue;
          a.chargedAt = undefined;                         // the plan has given it the time it needs
          if (charge(sim, a, t)) { const q = detOf(sim, a); if (q) { if (p.rehearsed) q.charge.brk = C.PLAN_BREAK; q.charge.plan = p.id; p.sent.push(q.id); } }
        }
        sim.events.push({ t: sim.time, side, secret: true, big: side === 0, text: 'zero hour: ' + (p.sent.length ? p.sent.length + (p.sent.length === 1 ? ' assault goes' : ' assaults go') + ' over the top' : 'nobody could go over the top'), x: p.seen.x, y: p.seen.y });
        if (!p.sent.length) endPlan(sim, p, 'failed: nobody went over the top', false);
        continue;
      }
      if (p.phase === 'assault') {
        const parties = p.sent.map(id => sim.armies.find(o => o.id === id)).filter(q => q && q.alive && q.charge);
        if (!p.lifted && parties.some(q => q.charge.reached || (q.near && q.near.id === p.target && q.nearDist < C.PLAN_LIFT_AT))) p.lifted = true;
        // Taken: a party is holding the trench, or the defenders have been thrown out of it.
        const won = parties.some(q => q.charge.phase === 'take') || (t && (t.rout || t.takenBy)) || (!t && p.sent.length && sim.armies.some(o => o.alive && o.side === side && o.entrenched && dist(o.x, o.y, p.seen.x, p.seen.y) < 200));
        if (won) {
          p.phase = 'exploit'; p.exploitAt = sim.time;
          sim.events.push({ t: sim.time, side, secret: true, big: side === 0, text: (side === 0 ? 'enemy ' : 'your ') + p.targetName + ' has been driven from its trench: the offensive has broken in', x: p.seen.x, y: p.seen.y });
          continue;
        }
        if (!parties.length || parties.every(q => q.charge.phase === 'retreat')) endPlan(sim, p, 'failed: the assault was beaten off', false);
        continue;
      }
      if (p.phase === 'exploit') {
        // The follow-up army climbs out and goes through the gap: to the place it was given, dug in there,
        // or after the beaten defenders while they are shaken.
        const f = p.follow != null ? armyById(sim, p.follow) : null;
        if (f && !f.rout && (!p.followAt || sim.time - p.followAt > 3)) {
          p.followAt = sim.time;
          if ((f.entrenched || f.digging) && f.leaving <= 0 && !p.followSent) entrench(sim, f);
          else if (!f.entrenched && f.leaving <= 0 && !f.digging) {
            if (p.followTo) { if (!p.followSent) { orderMove(sim, f, p.followTo.x, p.followTo.y, true); p.followSent = true; } }
            else if (t && t.alive && sees(sim, side, t)) { if (!f.order || dist(f.order.x, f.order.y, t.x, t.y) > 150) orderMove(sim, f, t.x, t.y); p.followSent = true; }
            else if (!p.followSent) { const s = p.seen; orderMove(sim, f, s.x - s.fx * 150, s.y - s.fy * 150, true); p.followSent = true; }
          }
        }
        if (sim.time - p.exploitAt >= C.PLAN_EXPLOIT) endPlan(sim, p, p.byBarrage || 'succeeded: the trench was taken', true);
      }
    }
    // Concentrated shellfire on one army: three or more batteries landing shells on it for a while is a warning sign.
    if (!sim.concAt || sim.time - sim.concAt >= 1) {
      sim.concAt = sim.time;
      for (const a of sim.armies) if (a.alive && !a.parent && a.shellBy) {
        let n = 0; for (const id in a.shellBy) { if (sim.time - a.shellBy[id] < C.PLAN_CONC_WINDOW) n++; else delete a.shellBy[id]; }
        if (n >= C.PLAN_CONC_GUNS) { if (a.concSince == null) a.concSince = sim.time; } else a.concSince = null;
        // A short, heavy burst counts too (a hurricane barrage): two batteries landing five shells in ten seconds.
        const h = a.shellHits || [];
        while (h.length && sim.time - h[0] > C.PLAN_WARN_WINDOW) h.splice(0, 2);
        const from = new Set(); for (let k = 1; k < h.length; k += 2) from.add(h[k]);
        const heavy = from.size >= C.PLAN_WARN_GUNS && h.length / 2 >= C.PLAN_WARN_HITS;
        if ((heavy || (a.concSince != null && sim.time - a.concSince >= C.PLAN_CONC_TIME)) && sim.time - (a.concWarn || -999) > 90) {
          a.concWarn = sim.time;
          const m = Math.max(n, from.size);
          sim.events.push({ t: sim.time, side: a.side, big: true, conc: true, text: a.name + ' is under heavy fire from ' + m + ' enemy batteries: an attack may be coming' });
        }
      }
    }
  }

