  // FILE sim/combat.js : rifle fire, flank and rear hits, tiredness, and losses.
  // An army shoots at every enemy it has in range and divides its fire among them. (Chargers, and
  // anyone with chargers on top of them, fight the nearest enemy only.)
  function fire(sim, a, dt) {
    a.firing = false; a.outOfArc = false; a.targets = [];
    const near = a.near;
    if (!near || a.rout) return;
    let list;
    if (a.charge) list = a.nearDist <= rangeOf(a, near) ? [near] : [];
    else if (near.charge) {
      // Men coming over the top draw every rifle: all the charging parties in range, not just the nearest.
      list = sim.armies.filter(e => e.alive && e.side !== a.side && e.charge && e.body.length && (e === near ? a.nearDist : closest(a, e).d) <= rangeOf(a, e));
    }
    else list = sim.armies.filter(e => e.alive && e.side !== a.side && e.body.length && (e === near ? a.nearDist : closest(a, e).d) <= rangeOf(a, e));
    if (!list.length) return;
    a.firing = true;
    for (const e of list) fireAt(sim, a, e, 1 / list.length, dt);
  }
  function fireAt(sim, a, e, share, dt) {
    const c = closest(a, e), S = c.s, T = c.t;                // where the fire leaves this army and where it lands
    a.targets.push({ id: e.id, s: S, t: T });
    const L = c.d || 1, ux = (T.x - S.x) / L, uy = (T.y - S.y) / L;
    let eff = (a.mode === 'line' ? 0.25 + 0.75 * a.formed : C.COLUMN_FIRE) * share;
    if (a.leaving > 0) eff *= 0.5;
    eff *= 1 - C.SUPP_FIRE * (a.supp || 0);                   // heads down under shellfire
    eff *= 1 - C.TIRED_FIRE * (1 - stamina(sim, a));          // tired men shoot worse
    if (disordered(sim, a)) eff *= C.ROUT_FIRE;
    const ac = a.charge, ec = e.charge;
    if (ac) eff *= ac.phase === 'advance' ? 0.3 : ac.phase === 'retreat' ? 0.1 : 1;
    if (a.mode === 'line' && c.d > 1) {
      const n = frontAt(a, S), ca = n.x * ux + n.y * uy;      // shooting out to a flank or behind is clumsy
      if (ca < C.FLANK_COS) { eff *= ca < C.REAR_COS ? C.REAR_DEALT : C.FLANK_DEALT; if (e === a.near) a.outOfArc = true; }
    }
    // Where does it land on the target: front, flank or rear of that stretch of its line?
    let ce = 1;
    if (e.mode === 'line' && c.d > 1) { const n = frontAt(e, T); ce = -(n.x * ux + n.y * uy); }
    let mult = 1, men = a.dots.length;
    // A charge is the business of the trench it is aimed at. Neighbours along the line can only help
    // from an angle and at longer range, with their own front to watch.
    if (ec && ec.phase !== 'retreat' && ec.target !== a.id && !ac) eff *= C.CHARGE_SUPPORT;
    if (ec && ec.target === a.id && a.entrenched) eff *= trenchHold(a);   // chargers meet only the men on the stretch they hit
    if (ec) {
      mult = ec.phase === 'advance' ? C.CHARGE_EXPOSED : ec.phase === 'retreat' ? C.CHARGE_RETREAT : C.CHARGE_MELEE;
      // A wrecked trench has lost its wire and firing steps: the men storming it cross more cheaply.
      if (ec.phase === 'advance' && ec.target === a.id && a.entrenched) mult -= (C.CHARGE_EXPOSED - C.CHARGE_WRECKED) * (1 - clamp((a.trench - C.TRENCH_FLOOR) / (1 - C.TRENCH_FLOOR), 0, 1));
    }
    else if (ac && ac.phase === 'melee') {
      // Hand to hand the trench gives no cover from fire, only an edge that shrinks as it is wrecked.
      // The state of the trench matters to the chargers alone: everyone else still shoots at full cover.
      const whole = e.entrenched ? clamp((e.trench - C.TRENCH_FLOOR) / (1 - C.TRENCH_FLOOR), 0, 1) : 0;
      mult = C.CHARGE_DEFENDER - (C.CHARGE_DEFENDER - C.MELEE_INTACT) * whole;
      if (e.entrenched || e.digging) {
        // A trench has only so much frontage, shared between every party storming it.
        let all = 0; for (const o of sim.armies) if (o.alive && o.charge && o.charge.phase === 'melee' && o.charge.target === e.id) all += o.dots.length;
        men = Math.min(men, e.dots.length * C.MELEE_FRONT * men / Math.max(men, all));
      }
      if (e.mode === 'line' && behind(e, a)) { mult = C.CHARGE_DEFENDER * C.REAR_MELEE; men = a.dots.length; e.flankedNow = true; e.rearNow = true; }   // taken from behind: the trench is no help at all
    }
    else if (e.mode === 'column') mult = C.COLUMN_VULN;
    else {
      const cover = e.entrenched ? 1 : e.digging && !e.digAt ? e.dig * 0.5 : 0;
      let def = 1 - (1 - C.ENTRENCH_DEF) * cover;
      if (e.entrenched) def = Math.min(1, def / trenchHold(e));          // a thinly held trench shelters its men less
      if (ce < C.REAR_COS) { def = C.REAR_TAKEN; e.flankedNow = true; e.rearNow = true; }            // from behind: devastating, trench or no trench
      else if (ce < C.FLANK_COS) { def = Math.min(1, def * 2) * C.FLANK_TAKEN; e.flankedNow = true; }
      mult = def;
    }
    if (e.rout) mult *= C.ROUT_COVER; else if (disordered(sim, e) && !e.entrenched) mult *= C.DISORDER_TAKEN;
    if (!(ac && ac.phase === 'melee') && ce >= C.REAR_COS) mult *= forestCover(sim, e);   // trees: cover from fire, not from men in the trench or behind
    mult *= 1 - C.HILL_DEF * Math.min(1.6, highGround(e, a));   // shooting uphill: the height shelters them, more so in a trench
    e.pending += C.FIRE_K * men * eff * mult * dt;
  }

  const disordered = (sim, a) => a.routed != null && sim.time - a.routed < C.DISORDER;
  // An army's stamina. An assault party is as tired as the army it came from: they share one meter.
  function stamina(sim, a) { const p = a.parent ? armyById(sim, a.parent) : null, v = (p || a).stamina; return v === undefined ? 1 : v; }
  // Tiredness comes from sustained fighting and goes with rest. Sitting in a trench trading pot shots
  // is rest; charging, being charged, fighting in the open and being pinned by shellfire are not.
  function updateStamina(sim, live, dt) {
    const charged = new Set();
    for (const p of live) if (p.alive && p.charge && p.charge.phase !== 'retreat' && p.charge.phase !== 'take') charged.add(p.charge.target);
    for (const a of live) if (a.alive && !a.parent) {
      if (a.stamina === undefined) a.stamina = 1;
      let d;
      if (detOf(sim, a)) d = -1 / C.TIRE_CHARGE;
      else if (charged.has(a.id)) d = -1 / C.TIRE_STORMED;
      else if (a.entrenched) d = (a.supp || 0) >= 0.4 ? 0 : 1 / C.REST_TRENCH;     // no rest under shellfire, but it does not tire them either
      else if (a.firing || (a.gunShots && a.gunShots.length)) d = -1 / C.TIRE_OPEN;
      else d = 1 / C.REST_IDLE;
      a.stamina = clamp(a.stamina + d * dt, 0, 1); a.tiring = d < 0;
    }
  }
  // Is army `a` behind the line of army `e`?
  function behind(e, a) {
    const o = segClosest(e, a.x, a.y);
    return Math.cos(Math.atan2(a.y - o.y, a.x - o.x) - e.facing) < C.REAR_COS;
  }
  function applyLosses(sim, a) {
    a.dmgAcc += a.pending; a.pending = 0;
    while (a.dmgAcc >= 1 && a.dots.length) {
      a.dmgAcc -= 1;
      const k = Math.floor(sim.rand() * a.dots.length);
      const d = a.dots[k];
      a.dots.splice(k, 1); a.lost++;
      sim.points[1 - a.side] += C.GUN_POINT;
      sim.corpses.push({ x: d.x, y: d.y, side: a.side, t: sim.time });
    }
    const away = a.det ? detOf(sim, a) : null;
    if (a.dots.length + (away ? away.dots.length : 0) <= Math.max(5, C.BREAK_FRAC * a.n0)) {
      for (const d of a.dots) sim.corpses.push({ x: d.x, y: d.y, side: a.side, t: sim.time });
      if (a.entrenched) leaveTrench(sim, a);
      a.dots.length = 0; a.alive = false;
      sim.events.push({ t: sim.time, side: a.side, text: a.name + (a.parent ? ' has been wiped out' : ' has broken'), big: true });
    }
    if (sim.corpses.length > C.MAX_CORPSES) sim.corpses.splice(0, sim.corpses.length - C.MAX_CORPSES);
  }

