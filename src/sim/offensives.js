  // FILE sim/offensives.js : planned offensives: proposing, forecasting, countdown, barrage, assault, and their report.
  /* ---------- planned offensives ---------- */
  // One order ties assault armies, a follow-up army, batteries and a scout to a stretch of enemy trench and a
  // countdown: moving up, barrage, zero hour, assault, exploitation. Both sides use the same rules and the same
  // fog: a plan can only be laid against a trench its side can see, and its guns fire on what the side sees.
  const BARRAGES = { hurricane: { len: C.PLAN_HURRICANE, name: 'Hurricane' }, standard: { len: C.PLAN_STANDARD, name: 'Standard' }, long: { len: C.PLAN_LONG, name: 'Long' } };
  // A side's live offensives (a big side can run two at once), and one by its id.
  const plansOf = (sim, side) => sim.plans.filter(plan => plan.side === side);
  const planById = (sim, id) => sim.plans.find(plan => plan.id === id) || null;
  // The plan a unit is in, if it is in one of its side's live plans.
  function unitPlan(sim, unit) {
    for (const plan of sim.plans) if (plan.side === unit.side && (plan.assault.includes(unit.id) || plan.follow === unit.id || plan.guns.includes(unit.id) || plan.scout === unit.id)) return plan;
    return null;
  }
  // How many offensives a side may run at once.
  const planMax = (sim, side) => sim.armies.filter(army => army.alive && army.side === side && !army.parent).length >= C.PLAN_BIG ? C.PLAN_MAX_BIG : 1;
  // The stretch of trench under attack, as it stands now: its centre, its run along the trench and its facing.
  function stretchNow(sim, plan) {
    const target = armyById(sim, plan.target);
    if (target && sees(sim, plan.side, target)) {
      const stretch = plan.stretch, alongX = -Math.sin(target.facing), alongY = Math.cos(target.facing);
      // Keep the stretch where it was laid: its centre slides along the trench as the trench moves.
      const offset = clamp((stretch.x - target.x) * alongX + (stretch.y - target.y) * alongY, -target.width / 2, target.width / 2), nearestPoint = closestOnLine(target, target.x + alongX * offset, target.y + alongY * offset);
      plan.seen = { x: nearestPoint.x, y: nearestPoint.y, rx: alongX, ry: alongY, fx: Math.cos(target.facing), fy: Math.sin(target.facing), half: Math.min(stretch.half, target.width / 2 + 30), at: sim.time };
    }
    return plan.seen;
  }
  // A point to shell along the stretch: a man of the target's in it, or, out of sight, somewhere along where it was.
  function stretchPoint(sim, plan, back) {
    const stretch = stretchNow(sim, plan), target = armyById(sim, plan.target);
    if (!back && target && sees(sim, plan.side, target) && target.dots.length) {
      for (let k = 0; k < 8; k++) {
        const dot = target.dots[Math.floor(sim.rand() * target.dots.length)];
        if (Math.abs((dot.x - stretch.x) * stretch.rx + (dot.y - stretch.y) * stretch.ry) <= stretch.half) return { x: dot.x, y: dot.y };
      }
    }
    const offset = (sim.rand() * 2 - 1) * stretch.half, backDist = back || 0, lost = !target || !sees(sim, plan.side, target);
    // A target lost in the fog is shelled where it was last seen, and the shells are spread wider.
    const jitter = lost ? (sim.rand() - 0.5) * 120 : 0;
    return { x: stretch.x + stretch.rx * (offset + jitter) - stretch.fx * backDist, y: stretch.y + stretch.ry * (offset + jitter) - stretch.fy * backDist };
  }
  // Why a unit cannot take part in an offensive against this target, or '' if it can.
  function planWhy(sim, side, target, unit, role) {
    if (!unit || !unit.alive || unit.side !== side) return 'gone';
    if (unitPlan(sim, unit)) return 'in another offensive';
    if (unit.engineer && role !== 'gun' && role !== 'scout') return 'engineers do not attack';
    if (role === 'assault') {
      if (unit.parent || unit.charge || detOf(sim, unit)) return 'charging';
      if (unit.rout || disordered(sim, unit)) return 'disordered';
      if (!unit.entrenched) return 'not dug in';
      if (stamina(sim, unit) < C.PLAN_REST) return 'tired';
      if (unit.dots.length < 60) return 'too weak';
      if (bodyDist(unit, target).d > C.CHARGE_RANGE) return 'out of range';
      return '';
    }
    if (role === 'follow') {
      if (unit.parent || unit.charge || unit.rout) return 'busy';
      if (bodyDist(unit, target).d > C.PLAN_FOLLOW) return 'too far';
      return '';
    }
    if (role === 'gun') return unit.gun || sim.guns.includes(unit) ? '' : 'gone';
    if (role === 'scout') return unit.plane && unit.kind === 'scout' ? '' : 'not a scout';
    return 'gone';
  }
  // Why a side cannot plan an offensive just now, or ''.
  function planBlock(sim, side) {
    const count = plansOf(sim, side).length, max = planMax(sim, side);
    if (count >= max) return max > 1 ? 'Two offensives are already under way' : 'An offensive is already under way' + (count ? ' (with ' + C.PLAN_BIG + ' armies you could run two)' : '');
    const wait = (sim.planWon[side] ? C.PLAN_WAIT_WON : C.PLAN_WAIT) - (sim.time - sim.planEnd[side]);
    if (wait > 0) return 'The staff need ' + Math.ceil(wait) + ' s more before the next offensive';
    return '';
  }
  // A stretch of the target's trench round a point, up to PLAN_STRETCH wide.
  function makeStretch(target, x, y, x2, y2) {
    const alongX = -Math.sin(target.facing), alongY = Math.cos(target.facing), offsetOf = (pointX, pointY) => clamp((pointX - target.x) * alongX + (pointY - target.y) * alongY, -target.width / 2, target.width / 2);
    let start = offsetOf(x, y), end = x2 == null ? null : offsetOf(x2, y2);
    if (end == null || Math.abs(end - start) < 80) { const halfWidth = Math.min(C.PLAN_STRETCH, target.width) / 2; start = clamp(start, -target.width / 2 + halfWidth, target.width / 2 - halfWidth); end = start + halfWidth; start -= halfWidth; }
    if (start > end) [start, end] = [end, start];
    if (end - start > C.PLAN_STRETCH) { const middle = (start + end) / 2; start = middle - C.PLAN_STRETCH / 2; end = middle + C.PLAN_STRETCH / 2; }
    const middle = (start + end) / 2, nearestPoint = closestOnLine(target, target.x + alongX * middle, target.y + alongY * middle);
    return { x: nearestPoint.x, y: nearestPoint.y, half: Math.max(60, (end - start) / 2) };
  }
  // The force the staff would propose: every fit dug-in army in reach, every battery, a scout if one is up.
  function planPropose(sim, side, targetId) {
    const target = armyById(sim, targetId);
    if (!target || target.side === side || !target.entrenched || !sees(sim, side, target)) return null;
    const ownArmies = sim.armies.filter(army => army.alive && army.side === side && !army.parent);
    const assault = ownArmies.filter(army => !planWhy(sim, side, target, army, 'assault')).sort((unit, other) => bodyDist(unit, target).d - bodyDist(other, target).d).slice(0, C.PLAN_ASSAULT_MAX).map(army => army.id);
    const guns = sim.guns.filter(gun => gun.alive && gun.side === side && !unitPlan(sim, gun)).map(gun => gun.id);
    const scoutPlane = sim.planes.find(unit => unit.alive && unit.side === side && unit.kind === 'scout' && !unitPlan(sim, unit));
    return { target: target.id, assault, follow: null, followTo: null, guns, scout: scoutPlane ? scoutPlane.id : null, barrage: 'standard' };
  }
  // What the staff expect, from what the side has seen of the target: wire and trench at zero hour, how
  // pinned the defenders will be, shells fired, and an odds word.
  function planForecast(sim, side, spec) {
    const target = armyById(sim, spec.target);
    if (!target || !sees(sim, side, target)) return null;
    const barrageType = BARRAGES[spec.barrage] || BARRAGES.standard, duration = barrageType.len;
    const stretch = spec.stretch || makeStretch(target, target.x, target.y);
    let shells = 0, hits = 0, ready = 0, late = 0;
    // When each battery can open fire: those not deployed in reach must march up and unlimber first.
    const arrivalTime = {}; let lastArrival = 0;
    for (const id of spec.guns) {
      const gun = gunById(sim, id); if (!gun) continue;
      const range = dist(gun.x, gun.y, stretch.x, stretch.y), reach = gunRange(sim, gun, stretch.x, stretch.y), inRange = range >= C.GUN_MIN && range <= reach;
      let wait = 0;
      if (!(inRange && gun.state === 'deployed')) {
        const moveDist = range > reach ? range - reach * 0.8 : range < C.GUN_MIN ? C.GUN_MIN + 250 - range : 0;
        wait = moveDist / (C.GUN_SPEED * 0.9) + (gun.state === 'setup' ? gun.t || 0 : C.GUN_SETUP) + (gun.state === 'deployed' && moveDist > 0 ? C.GUN_TEARDOWN : 0);
        if (gun.state === 'setup' && !moveDist) wait = gun.t || 0;
      }
      arrivalTime[id] = wait; lastArrival = Math.max(lastArrival, wait);
    }
    // The barrage opens when the last gun is up (or the wait runs out), never so early that zero hour comes before PLAN_MIN.
    const openAt = Math.max(Math.min(lastArrival, C.PLAN_MOVE_MAX), C.PLAN_MIN - duration);
    for (const id of spec.guns) {
      const gun = gunById(sim, id); if (!gun) continue;
      const range = dist(gun.x, gun.y, stretch.x, stretch.y), reach = gunRange(sim, gun, stretch.x, stretch.y), inRange = range >= C.GUN_MIN && range <= reach;
      if (inRange && gun.state === 'deployed') ready++;
      const fireFor = Math.max(0, duration - Math.max(0, arrivalTime[id] - openAt));
      if (fireFor < duration) late++;
      const reload = gunReload(gun) * C.PLAN_DRUMFIRE;
      // The last STORM_TIME before zero hour the battery fires a storm of steel, if it has the shells to start one.
      const stormFor = gun.ammo >= C.STORM_MIN_AMMO ? Math.min(C.STORM_TIME, fireFor) : 0;
      const shellCount = Math.min((fireFor - stormFor) / reload + stormFor / (gunReload(gun) * C.STORM_RELOAD), gun.ammo + C.GUN_AMMO_RATE * (gun.supply == null ? 1 : gun.supply) * railBonus(sim, side) * duration);
      shells += shellCount;
      // Share of shells that burst among the men on the stretch: tighter the nearer and better ranged in, much tighter spotted.
      const clampedRange = Math.max(C.GUN_MIN, Math.min(reach, range)), scatter = (C.GUN_SCATTER + C.GUN_SCATTER_K * clampedRange) * 0.8 * (inRange && gun.state === 'deployed' ? gunSpread(gun) : 1) / (spec.scout != null ? C.SPOT_GAIN : 1);
      hits += shellCount * clamp(1.1 * C.GUN_BLAST / (scatter + C.GUN_BLAST * 0.6), 0.15, 0.95);
    }
    const wire = Math.max(0, (target.wire || 0) - hits * C.WIRE_SHELL);
    const trench = Math.max(C.TRENCH_FLOOR, target.trench - trenchWear(target, hits * C.GUN_TRENCH));
    const rate = hits / duration;   // bursts a second on the stretch
    let pin = clamp(rate * C.SUPP_HIT * C.SUPP_DECAY * 0.7 * (target.bunker ? 0.5 : 1), 0, 1);
    if (spec.barrage === 'hurricane' && sim.time - (target.shelled || -999) > C.PLAN_SURPRISE_QUIET) pin = Math.min(1, pin * C.PLAN_SURPRISE);
    // Men going over the top against men in the stretch.
    let attackers = 0;
    for (const id of spec.assault) { const army = armyById(sim, id); if (army) attackers += army.dots.length * C.CHARGE_SHARE; }
    // Neighbouring enemy armies the side can see fire on the chargers too, at CHARGE_SUPPORT strength.
    let support = 0;
    for (const other of sim.armies) if (other.alive && other !== target && other.side === target.side && !other.parent && other.dots.length && sees(sim, side, other)) { const nearestPoint = closestOnLine(other, stretch.x, stretch.y); if (other.mode === 'line' && dist(nearestPoint.x, nearestPoint.y, stretch.x, stretch.y) < C.FIRE + stretch.half) support += other.dots.length * C.CHARGE_SUPPORT; }
    const stretchShare = Math.min(1, (stretch.half * 2) / Math.max(1, target.width)), defenders = Math.max(1, target.dots.length * Math.max(stretchShare, 0.6) * trenchHold(target, target.dots.length) + support);
    const kills = hits * C.GUN_BLAST * 0.3 * (C.GUN_KILL_DUG + (C.GUN_KILL_WRECKED - C.GUN_KILL_DUG) * 0.5) * (target.bunker ? C.BUNKER_SHELL : 1);
    // Trench cover: a whole trench whose men are not pinned down makes every defender count for much more.
    const whole = clamp((trench - C.TRENCH_FLOOR) / (1 - C.TRENCH_FLOOR), 0, 1);
    const score = attackers / Math.max(1, defenders - kills) * (1 + 1.2 * pin) * (1 - 0.35 * wire) / (1 + C.PLAN_COVER * whole * (1 - pin)) * C.PLAN_ODDS_K;
    const word = !attackers ? 'none' : score < C.PLAN_EVEN ? 'poor' : score < C.PLAN_GOOD ? 'even' : 'good';
    return { wire, trench, pin, shells: Math.round(shells), hits: Math.round(hits), score, word, ready, late, guns: spec.guns.length, bunker: !!target.bunker, wire0: target.wire || 0, trench0: target.trench, attackers: Math.round(attackers), defenders: target.dots.length };
  }
  // Confirm an offensive. spec: { target, stretch {x, y, half} or click point, assault [ids], follow, followTo, guns [ids], scout, barrage }.
  function planOffensive(sim, side, spec) {
    const why = planBlock(sim, side); if (why) return { ok: false, why };
    const target = armyById(sim, spec.target);
    if (!target || target.side === side || !target.entrenched || !sees(sim, side, target)) return { ok: false, why: 'Pick an enemy trench you can see' };
    if (plansOf(sim, side).some(existing => existing.target === target.id)) return { ok: false, why: 'That trench is already the target of an offensive' };
    const assault = (spec.assault || []).filter(id => !planWhy(sim, side, target, armyById(sim, id), 'assault')).slice(0, C.PLAN_ASSAULT_MAX);
    if (!assault.length) return { ok: false, why: 'No assault army: one must be dug in within ' + C.CHARGE_RANGE + ' of the target, at least half rested' };
    let follow = spec.follow != null && !assault.includes(spec.follow) && !planWhy(sim, side, target, armyById(sim, spec.follow), 'follow') ? spec.follow : null;
    const guns = (spec.guns || []).filter(id => gunById(sim, id) && gunById(sim, id).side === side && !unitPlan(sim, gunById(sim, id))).slice(0, C.GUN_MAX);
    const scoutPlane = spec.scout != null ? sim.planes.find(p => p.id === spec.scout && p.alive && p.side === side && p.kind === 'scout' && !unitPlan(sim, p)) : null;
    const barrage = BARRAGES[spec.barrage] ? spec.barrage : 'standard';
    const stretch = spec.stretch && spec.stretch.half ? spec.stretch : makeStretch(target, (spec.stretch || target).x, (spec.stretch || target).y);
    const lossesAtStart = {}; for (const id of assault.concat(follow != null ? [follow] : [], [target.id])) lossesAtStart[id] = armyById(sim, id).lost || 0;
    const p = {
      id: sim.nextId++, side, target: target.id, targetName: target.name, stretch: { x: stretch.x, y: stretch.y, half: stretch.half }, assault, follow, followTo: follow != null ? spec.followTo || null : null,
      guns, scout: scoutPlane ? scoutPlane.id : null, barrage: barrage, phase: 'moving', t0: sim.time, barrageAt: null, zero: null, held: false, rehearsed: true,
      lost0: lossesAtStart, statsAt: statsNow(sim), shells: 0, forecast: planForecast(sim, side, Object.assign({}, spec, { assault, guns, stretch: stretch, barrage: barrage })), sent: [], ai: !!spec.ai
    };
    sim.plans.push(p); tallyLoss(sim, side, 'offensives');
    stretchNow(sim, p);
    for (const id of guns) { const gun = gunById(sim, id); gun.aim = null; }
    const names = assault.map(id => armyById(sim, id).name.replace(' Army', '')).join(' and ');
    sim.events.push({ t: sim.time, side, secret: true, text: 'offensive planned against ' + (side === 0 ? 'enemy ' : 'your ') + target.name + ': ' + names + ' to go over the top after a ' + BARRAGES[barrage].name.toLowerCase() + ' barrage', x: stretch.x, y: stretch.y });
    return { ok: true, plan: p };
  }
  // Hold the countdown, or let it run again.
  // id picks one of the side's offensives; without it, the first.
  const pickPlan = (sim, side, id) => id != null ? sim.plans.find(plan => plan.id === id && plan.side === side) : plansOf(sim, side)[0];
  function planHold(sim, side, on, id) {
    const plan = pickPlan(sim, side, id); if (!plan || plan.phase === 'assault' || plan.phase === 'exploit') return false;
    plan.held = on === undefined ? !plan.held : !!on; return true;
  }
  // Zero hour now, with whatever the barrage has done so far. The assault armies lose their rehearsal.
  function planGo(sim, side, id) {
    const plan = pickPlan(sim, side, id); if (!plan || (plan.phase !== 'moving' && plan.phase !== 'barrage')) return false;
    plan.held = false; plan.rehearsed = false; plan.zero = sim.time; if (plan.phase === 'moving') { plan.phase = 'barrage'; plan.barrageAt = sim.time; }
    return true;
  }
  // Call it off. Before zero hour it costs only the shells fired; after, the chargers fall back.
  function planCancel(sim, side, why, id) {
    const plan = pickPlan(sim, side, id); if (!plan) return false;
    if (plan.phase === 'assault') for (const id of plan.sent) { const charger = armyById(sim, id); if (charger && charger.charge) fallBack(sim, charger); }
    endPlan(sim, plan, 'called off' + (why ? ' (' + why + ')' : ''), false);
    return true;
  }
  // A unit given other orders leaves the plan.
  function planDrop(sim, id) {
    for (const plan of sim.plans) {
      if (plan.follow === id) { plan.follow = null; plan.followTo = null; }
      if (plan.scout === id) plan.scout = null;
      const gunIndex = plan.guns.indexOf(id); if (gunIndex >= 0) plan.guns.splice(gunIndex, 1);
      const assaultIndex = plan.assault.indexOf(id); if (assaultIndex >= 0 && (plan.phase === 'moving' || plan.phase === 'barrage')) plan.assault.splice(assaultIndex, 1);
    }
  }
  // kind: 'won', 'failed' or 'ended' (the target went for some other reason: neither a win nor a defeat).
  function endPlan(sim, plan, result, won, kind) {
    // Losses of the armies in it only: the assault armies, their charging parties and the follow-up, against the target.
    const findArmy = id => sim.armies.find(army => army.id === id);
    let mine = 0, theirs = 0;
    for (const id in plan.lost0) { const army = findArmy(Number(id)); if (!army) continue; const lossDelta = (army.lost || 0) - plan.lost0[id]; if (army.side === plan.side) mine += lossDelta; else theirs += lossDelta; }
    for (const id of plan.sent) { const party = findArmy(id); if (party) mine += party.lost || 0; }
    const stretch = plan.seen || plan.stretch;
    const tired = plan.assault.map(id => armyById(sim, id)).filter(Boolean).map(army => army.name.replace(' Army', '') + ' ' + Math.round(stamina(sim, army) * 100) + '%');
    // The whole front over the same time, not just the armies in it: guns, aircraft, armies broken, points.
    const before = plan.statsAt || statsNow(sim), after = statsNow(sim), other = 1 - plan.side;
    const change = (what, side) => Math.round(after[side][what] - before[side][what]);
    const targetArmy = findArmy(plan.target);
    const front = { menMine: change('men', plan.side) * C.MEN_PER_DOT, menTheirs: change('men', other) * C.MEN_PER_DOT, gunsMine: change('guns', plan.side), gunsTheirs: change('guns', other),
      armiesMine: change('armies', plan.side), armiesTheirs: change('armies', other), planesMine: change('planes', plan.side), planesTheirs: change('planes', other), earned: change('earned', plan.side),
      targetFate: !targetArmy || !targetArmy.alive ? 'destroyed' : won || targetArmy.rout ? 'driven out' : 'held', assaultNames: plan.assault.map(id => findArmy(id)).filter(Boolean).map(army => army.name) };
    if (won) tallyLoss(sim, plan.side, 'offensivesWon');
    plan.report = { front, id: plan.id, side: plan.side, won, kind: kind || (won ? 'won' : 'failed'), result, target: plan.targetName, mine: mine * C.MEN_PER_DOT, theirs: theirs * C.MEN_PER_DOT, shells: plan.shells, time: Math.round(sim.time - plan.t0), x: stretch.x, y: stretch.y, t: sim.time, tired, barrage: plan.barrage, forecast: plan.forecast && plan.forecast.word, score: plan.forecast && Math.round(plan.forecast.score * 100) / 100, sent: plan.sent.length };
    sim.reports.push(plan.report);
    for (const id of plan.guns) { const gun = gunById(sim, id); if (gun) gun.aim = null; }
    const i = sim.plans.indexOf(plan); if (i >= 0) sim.plans.splice(i, 1);
    sim.planEnd[plan.side] = sim.time; sim.planWon[plan.side] = !!won;
    sim.events.push({ t: sim.time, side: plan.side, secret: true, big: true, report: plan.report,
      text: 'offensive against ' + (plan.side === 0 ? 'enemy ' : 'your ') + plan.targetName + ' ' + result + ': ' + Math.round(mine * C.MEN_PER_DOT).toLocaleString('en-US') + ' men lost, ' + Math.round(theirs * C.MEN_PER_DOT).toLocaleString('en-US') + ' of theirs', x: stretch.x, y: stretch.y });
  }
  // Where a battery in the plan should stand: in reach of the stretch, as far back as it can be.
  function planGunSpot(sim, plan, gun) {
    const stretch = plan.seen || plan.stretch;
    let dx = gun.x - stretch.x, dy = gun.y - stretch.y, distance = Math.hypot(dx, dy) || 1; dx /= distance; dy /= distance;
    const rearward = plan.side === 0 ? -1 : 1;
    if (dx * rearward < 0.3) { dx = rearward * 0.8; dy = dy < 0 ? -0.6 : 0.6; }
    // (12-08) The highest ground in reach of the stretch, else the first spot that works.
    let first = null, high = null, highScore = 0.08;
    for (const range of [Math.min(Math.max(distance, C.GUN_MIN + 250), C.GUN_RANGE * 0.8), C.GUN_RANGE * 0.88, C.GUN_RANGE * 0.94]) for (const side of [0, -250, 250]) {
      const x = clamp(stretch.x + dx * range - dy * side, 60, C.W - 60), y = clamp(stretch.y + dy * range + dx * side, 60, C.H - 60);
      if (enemyClear(sim, plan.side, x, y) <= C.GUN_DANGER + 50 || dist(x, y, stretch.x, stretch.y) > gunRange(sim, { x, y }, stretch.x, stretch.y) * 0.95) continue;
      if (!first) first = { x, y };
      const height = heightAt(sim, x, y) - heightAt(sim, stretch.x, stretch.y);
      if (height > highScore) { highScore = height; high = { x, y }; }
    }
    return high || first;
  }
  // What a battery in a live plan does this moment: { hold } to save its shells, { pt } to fire there, or null for its own choice.
  function planGunAim(sim, gun) {
    const plan = sim.plans.find(plan => plan.side === gun.side && plan.guns.includes(gun.id)); if (!plan) return null;
    const aim = gunAimInPlan(sim, gun, plan); if (aim) aim.plan = plan;
    return aim;
  }
  function gunAimInPlan(sim, gun, plan) {
    if (plan.phase === 'moving') return { hold: true };
    if (plan.phase === 'barrage') return { pt: stretchPoint(sim, plan), fast: !plan.held };
    if (plan.phase === 'assault') {
      // A third of the guns stay on the trench until the chargers are close to it; the rest lift beyond it and onto enemy batteries.
      const gunIndex = plan.guns.indexOf(gun.id), stay = gunIndex % 3 === 0 && !plan.lifted;
      if (stay) return { pt: stretchPoint(sim, plan) };
      if (gunIndex % 3 === 1) {
        let best = null, bestDist = Infinity;
        for (const enemyGun of sim.guns) if (enemyGun.alive && enemyGun.side !== gun.side && sees(sim, gun.side, enemyGun) && gunReach(sim, gun, enemyGun.x, enemyGun.y)) { const distance = dist(gun.x, gun.y, enemyGun.x, enemyGun.y); if (distance < bestDist) { bestDist = distance; best = enemyGun; } }
        if (best) return { pt: { x: best.x, y: best.y } };
      }
      return { pt: stretchPoint(sim, plan, C.PLAN_LIFT) };
    }
    if (plan.phase === 'exploit') { const target = armyById(sim, plan.target); return target && sees(sim, gun.side, target) ? { aim: { army: target.id } } : { pt: stretchPoint(sim, plan, C.PLAN_LIFT * 2) }; }
    return null;
  }
  function updatePlans(sim, dt) {
    for (const plan of sim.plans.slice()) {
      const side = plan.side, target = armyById(sim, plan.target);
      // Units that are gone or have left the plan.
      plan.guns = plan.guns.filter(id => gunById(sim, id));
      if (plan.scout != null && !sim.planes.some(unit => unit.id === plan.scout && unit.alive)) plan.scout = null;
      if (plan.follow != null && !armyById(sim, plan.follow)) plan.follow = null;
      if (plan.phase === 'moving' || plan.phase === 'barrage') {
        plan.assault = plan.assault.filter(id => { const army = armyById(sim, id); return army && army.entrenched && !army.rout; });
        if (!plan.assault.length) { endPlan(sim, plan, 'called off: no assault army left', false); continue; }
        if (!target || !(target.entrenched || target.digging)) {
          // The target is out of its trench. If our own barrage did it, that is a win; otherwise the plan just ends.
          const targetRecord = sim.armies.find(other => other.id === plan.target), targetLabel = (side === 0 ? 'enemy ' : 'your ') + plan.targetName;
          const byOurBarrage = targetRecord && plan.phase === 'barrage' && plan.shells > 0 && targetRecord.shellBy && plan.guns.some(id => sim.time - (targetRecord.shellBy[id] || -999) < 15);
          const gone = !targetRecord || !targetRecord.alive;
          if (byOurBarrage) {
            plan.phase = 'exploit'; plan.exploitAt = sim.time; plan.lifted = true;
            plan.byBarrage = gone ? 'succeeded: the barrage broke them' : 'succeeded: the barrage drove them out';
            sim.events.push({ t: sim.time, side, secret: true, big: side === 0, text: targetLabel + (gone ? ' has been broken by the barrage before zero hour' : ' has been shelled out of its trench before zero hour') + ': the offensive goes on to exploit it', x: plan.seen.x, y: plan.seen.y });
            continue;
          }
          endPlan(sim, plan, 'ended early: ' + (gone ? 'the defenders were destroyed by other fire' : target.rout ? 'the defenders were driven out by another attack' : 'the defenders left that trench'), false, 'ended');
          continue;
        }
        if (plan.held) { if (plan.zero != null) plan.zero += dt; }
      }
      // The scout goes to the target and circles it.
      if (plan.scout != null && (plan.phase !== 'exploit') && (!sim.planAir || sim.time - sim.planAir > 2)) {
        const unit = sim.planes.find(other => other.id === plan.scout), stretch = plan.seen || plan.stretch;
        if (unit && unit.state !== 'returning' && (!unit.order || dist(unit.order.x, unit.order.y, stretch.x, stretch.y) > 150) && !(unit.state === 'landed' && unit.next)) planeTo(sim, unit, stretch.x, stretch.y);
      }
      if (plan.phase === 'moving') {
        // Guns move up and deploy where they can reach the stretch; meanwhile they hold their fire and fill up.
        let ready = 0;
        if (!plan.moveAt || sim.time - plan.moveAt > 1) {
          plan.moveAt = sim.time;
          const stretch = stretchNow(sim, plan);
          for (const id of plan.guns) {
            const gun = gunById(sim, id), inReach = gunReach(sim, gun, stretch.x, stretch.y);
            if (gun.state === 'limbered' && !gun.order) { if (inReach) gunDeploy(sim, gun); else { const spot = planGunSpot(sim, plan, gun); if (spot) gunMove(sim, gun, spot.x, spot.y, true); } }
            else if ((gun.state === 'deployed' || gun.state === 'setup') && !inReach && !gun.next) { const spot = planGunSpot(sim, plan, gun); if (spot) gunMove(sim, gun, spot.x, spot.y, true); }
          }
        }
        for (const id of plan.guns) { const gun = gunById(sim, id), stretch = plan.seen || plan.stretch; if (gun.state === 'deployed' && gunReach(sim, gun, stretch.x, stretch.y)) ready++; }
        const allUp = ready === plan.guns.length, duration = BARRAGES[plan.barrage].len;
        // The barrage opens once every gun is up (or the wait has run too long), timed so zero hour is never sooner than the shortest countdown.
        if (!plan.held && (allUp || sim.time - plan.t0 > C.PLAN_MOVE_MAX) && sim.time >= plan.t0 + C.PLAN_MIN - duration) {
          plan.phase = 'barrage'; plan.barrageAt = sim.time; plan.zero = sim.time + duration;
          if (target) plan.surprise = sim.time - (target.shelled || -999) > C.PLAN_SURPRISE_QUIET;
          sim.events.push({ t: sim.time, side, secret: true, text: (plan.guns.length ? 'barrage has opened on ' : 'countdown has started against ') + (side === 0 ? 'enemy ' : 'your ') + plan.targetName + ': zero hour in ' + Math.round(duration) + ' s', x: plan.seen.x, y: plan.seen.y });
        }
        continue;
      }
      if (plan.phase === 'barrage') {
        if (plan.held || sim.time < plan.zero) continue;
        // Zero hour: every assault army sends its men over the top in the same second.
        plan.phase = 'assault'; plan.zeroAt = sim.time;
        for (const id of plan.assault) {
          const army = armyById(sim, id); if (!army) continue;
          army.chargedAt = undefined;                         // the plan has given it the time it needs
          if (charge(sim, army, target)) { const unit = detOf(sim, army); if (unit) { if (plan.rehearsed) unit.charge.breakShare = C.PLAN_BREAK; unit.charge.plan = plan.id; plan.sent.push(unit.id); } }
        }
        sim.events.push({ t: sim.time, side, secret: true, big: side === 0, text: 'zero hour: ' + (plan.sent.length ? plan.sent.length + (plan.sent.length === 1 ? ' assault goes' : ' assaults go') + ' over the top' : 'nobody could go over the top'), x: plan.seen.x, y: plan.seen.y });
        if (!plan.sent.length) endPlan(sim, plan, 'failed: nobody went over the top', false);
        continue;
      }
      if (plan.phase === 'assault') {
        const parties = plan.sent.map(id => sim.armies.find(other => other.id === id)).filter(unit => unit && unit.alive && unit.charge);
        if (!plan.lifted && parties.some(unit => unit.charge.reached || (unit.near && unit.near.id === plan.target && unit.nearDist < C.PLAN_LIFT_AT))) plan.lifted = true;
        // Taken: a party is holding the trench, or the defenders have been thrown out of it.
        const won = parties.some(unit => unit.charge.phase === 'take') || (target && (target.rout || target.takenBy)) || (!target && plan.sent.length && sim.armies.some(other => other.alive && other.side === side && other.entrenched && dist(other.x, other.y, plan.seen.x, plan.seen.y) < 200));
        if (won) {
          plan.phase = 'exploit'; plan.exploitAt = sim.time;
          sim.events.push({ t: sim.time, side, secret: true, big: side === 0, text: (side === 0 ? 'enemy ' : 'your ') + plan.targetName + ' has been driven from its trench: the offensive has broken in', x: plan.seen.x, y: plan.seen.y });
          continue;
        }
        if (!parties.length || parties.every(unit => unit.charge.phase === 'retreat')) endPlan(sim, plan, 'failed: the assault was beaten off', false);
        continue;
      }
      if (plan.phase === 'exploit') {
        // The follow-up army climbs out and goes through the gap: to the place it was given, dug in there,
        // or after the beaten defenders while they are shaken.
        const followArmy = plan.follow != null ? armyById(sim, plan.follow) : null;
        if (followArmy && !followArmy.rout && (!plan.followAt || sim.time - plan.followAt > 3)) {
          plan.followAt = sim.time;
          if ((followArmy.entrenched || followArmy.digging) && followArmy.leaving <= 0 && !plan.followSent) entrench(sim, followArmy);
          else if (!followArmy.entrenched && followArmy.leaving <= 0 && !followArmy.digging) {
            if (plan.followTo) { if (!plan.followSent) { orderMove(sim, followArmy, plan.followTo.x, plan.followTo.y, true); plan.followSent = true; } }
            else if (target && target.alive && sees(sim, side, target)) { if (!followArmy.order || dist(followArmy.order.x, followArmy.order.y, target.x, target.y) > 150) orderMove(sim, followArmy, target.x, target.y); plan.followSent = true; }
            else if (!plan.followSent) { const stretch = plan.seen; orderMove(sim, followArmy, stretch.x - stretch.fx * 150, stretch.y - stretch.fy * 150, true); plan.followSent = true; }
          }
        }
        if (sim.time - plan.exploitAt >= C.PLAN_EXPLOIT) endPlan(sim, plan, plan.byBarrage || 'succeeded: the trench was taken', true);
      }
    }
    // Concentrated shellfire on one army: three or more batteries landing shells on it for a while is a warning sign.
    if (!sim.concAt || sim.time - sim.concAt >= 1) {
      sim.concAt = sim.time;
      for (const army of sim.armies) if (army.alive && !army.parent && army.shellBy) {
        let batteries = 0; for (const id in army.shellBy) { if (sim.time - army.shellBy[id] < C.PLAN_CONC_WINDOW) batteries++; else delete army.shellBy[id]; }
        if (batteries >= C.PLAN_CONC_GUNS) { if (army.concSince == null) army.concSince = sim.time; } else army.concSince = null;
        // A short, heavy burst counts too (a hurricane barrage): two batteries landing five shells in ten seconds.
        const recentHits = army.shellHits || [];
        while (recentHits.length && sim.time - recentHits[0] > C.PLAN_WARN_WINDOW) recentHits.splice(0, 2);
        const firingGuns = new Set(); for (let k = 1; k < recentHits.length; k += 2) firingGuns.add(recentHits[k]);
        const heavy = firingGuns.size >= C.PLAN_WARN_GUNS && recentHits.length / 2 >= C.PLAN_WARN_HITS;
        if ((heavy || (army.concSince != null && sim.time - army.concSince >= C.PLAN_CONC_TIME)) && sim.time - (army.concWarn || -999) > 90) {
          army.concWarn = sim.time;
          const batteryCount = Math.max(batteries, firingGuns.size);
          sim.events.push({ t: sim.time, side: army.side, big: true, conc: true, text: army.name + ' is under heavy fire from ' + batteryCount + ' enemy batteries: an attack may be coming' });
        }
      }
    }
  }

