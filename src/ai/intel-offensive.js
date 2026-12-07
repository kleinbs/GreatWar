  // FILE ai/intel-offensive.js : what the computer knows under fog, scouting forward, planned offensives and defending a trench.
  // The computer plays under the same fog as the player. It knows of an enemy army only while one of its
  // own units, roads or aircraft can see it. One that slips out of sight is remembered where it was last
  // seen, until that spot is seen empty or the memory is four minutes old.
  function knownFoes(ai) {
    const sim = ai.sim, mem = ai.mem = ai.mem || new Map(), vis = sim.sight && sim.sight[ai.side], out = [];
    for (const f of sim.armies) if (f.side !== ai.side && f.alive && f.body.length && Sim.sees(sim, ai.side, f)) { mem.set(f.id, { live: f, t: sim.time }); out.push(f); }
    for (const [id, m] of mem) {
      if (m.t === sim.time) continue;
      if (m.live) {
        // Just lost sight of it: keep a picture of it as it was.
        const f = m.live;
        m.ghost = Object.assign({}, f, { ghost: true, body: f.body.map(p => ({ x: p.x, y: p.y })), dots: f.dots.map(d => ({ x: d.x, y: d.y })), firing: false, charge: null, near: null, supp: 0, ai: {} });
        m.live = null;
      }
      const g = m.ghost;
      if (sim.time - m.t > 240 || (vis && Sim.seen(vis, g.x, g.y))) { mem.delete(id); continue; }
      out.push(g);
    }
    return out;
  }
  // No enemy seen or remembered: feel forward along the roads until something turns up.
  function explore(ai, mine) {
    const sim = ai.sim, fwd = ai.side === 1 ? -1 : 1;
    // A scout looks ahead of the armies for them.
    for (const p of sim.planes) if (p.alive && p.side === ai.side && p.kind === 'scout' && p.state !== 'returning' && !(p.state === 'landed' && p.next)) {
      let x = 0, y = 0, n = 0; for (const a of mine) { x += a.x; y += a.y; n++; }
      const tx = Math.max(300, Math.min(C.W - 300, x / n + fwd * 900));
      if (!p.order || Sim.dist(p.order.x, p.order.y, tx, y / n) > 400) Sim.planeTo(sim, p, tx, y / n);
    }
    for (const a of mine) {
      if (a.parent || a.charge || a.leaving > 0 || a.order || a.digging) continue;
      // An army dug in at a town stays to hold it. Any other comes out and moves on.
      if (a.entrenched) { if (![...sim.towns, ...sim.depots].some(t => Sim.dist(t.x, t.y, a.x, a.y) < C.TOWN_HOLD)) Sim.entrench(sim, a); continue; }
      const town = pickTown(ai, a, mine, []);
      if (town) { a.ai.town = town.id; (a.ai.townTried = a.ai.townTried || {})[town.id] = sim.time + 120; Sim.orderMove(sim, a, town.x - fwd * 60, town.y, true); continue; }
      const x = Math.max(260, Math.min(C.W - 260, a.x + fwd * 500));
      if (Math.abs(x - a.x) < 60) continue;                                 // at the far edge: nothing more to do
      let road = sim.roads[0];
      for (const r of sim.roads) if (Math.abs(Sim.roadY(r, x) - a.y) < Math.abs(Sim.roadY(road, x) - a.y)) road = r;
      // Keep the armies spread out as they started, drifting toward the nearest road only a little.
      Sim.orderMove(sim, a, x, a.y + (Sim.roadY(road, x) - a.y) * 0.15);
    }
  }

  // Lay a planned offensive against the weakest enemy trench it can see, or watch over the one under way.
  function offensive(ai, holding, foes, stalemate) {
    const sim = ai.sim, side = ai.side, live = Sim.plansOf(sim, side);
    // Before zero hour it calls an attack off if the target has been reinforced or its guns are being knocked out.
    if (live.length && sim.time - (ai.planCheck || 0) > 3) {
      ai.planCheck = sim.time;
      for (const cur of live) {
        if (cur.phase !== 'moving' && cur.phase !== 'barrage') continue;
        const t = foes.find(f => f.id === cur.target && !f.ghost);
        if (t && cur.def0 && t.dots.length > cur.def0 * 1.4 + 20) Sim.planCancel(sim, side, 'the enemy reinforced the trench', cur.id);
        else if (cur.guns.filter(id => { const g = sim.guns.find(o => o.id === id); return g && g.hp < 50 && sim.time - (g.shelled || -99) < 6; }).length >= 2) Sim.planCancel(sim, side, 'our guns are being shelled', cur.id);
      }
    }
    if (!stalemate || ai.dugFor < 40 || Sim.planBlock(sim, side) || sim.time < (ai.planLook || 0)) return;
    ai.planLook = sim.time + 5;
    const fit = a => a.entrenched && !a.ai.raid && !Sim.detOf(sim, a) && a.dots.length >= 150;
    let best = null;
    for (const f of foes) {
      if (f.ghost || !f.entrenched || live.some(q => q.target === f.id)) continue;
      const assault = holding.filter(a => fit(a) && !Sim.planWhy(sim, side, f, a, 'assault'))
        .sort((p, q) => Sim.bodyDist(p, f).d - Sim.bodyDist(q, f).d).slice(0, 2);
      if (!assault.length) continue;
      let x = 0, y = 0; for (const a of assault) { x += a.x; y += a.y; } x /= assault.length; y /= assault.length;
      const stretch = Sim.makeStretch(f, x, y);
      const guns = sim.guns.filter(g => g.alive && g.side === side && g.ammo >= 6 && !Sim.unitPlan(sim, g) && Sim.dist(g.x, g.y, stretch.x, stretch.y) < C.GUN_RANGE + 600).map(g => g.id);
      const sc = sim.planes.find(p => p.alive && p.side === side && p.kind === 'scout' && p.state !== 'returning' && !Sim.unitPlan(sim, p));
      // Hurricane on a worn, unwired trench; Long only against wire it has seen; Standard otherwise.
      const barrage = (f.wire || 0) > 0.3 ? 'long' : f.trench < 0.7 && (f.wire || 0) < 0.1 ? 'hurricane' : 'standard';
      const spec = { target: f.id, stretch, assault: assault.map(a => a.id), guns, scout: sc ? sc.id : null, barrage, ai: true };
      const fc = Sim.planForecast(sim, side, spec);
      if (!fc || fc.word === 'poor') continue;
      // The weakest stretch: thinly held, worn, no bunkers.
      const sc2 = fc.score * (f.bunker ? 0.8 : 1) * (2 - Sim.trenchHold(f));
      if (!best || sc2 > best.sc) best = { sc: sc2, spec, f };
    }
    if (!best) return;
    // A follow-up army, if one is out of the fighting: it makes for the nearest depot or town the computer does not hold, if one is near.
    const f = best.f, assault = best.spec.assault;
    const reserve = holding.filter(a => !assault.includes(a.id) && !a.ai.raid && (!a.K.near || a.K.nearDist > 700) && !Sim.planWhy(sim, side, f, a, 'follow'))[0];
    if (reserve) {
      best.spec.follow = reserve.id;
      const sites = sim.towns.map(t => ({ x: t.x, y: t.y, owner: t.owner })).concat(sim.depots.map(d => ({ x: d.x, y: d.y, owner: d.owner })));
      const goal = sites.filter(t => t.owner !== side && Sim.dist(t.x, t.y, f.x, f.y) < 700).sort((p, q) => Sim.dist(p.x, p.y, f.x, f.y) - Sim.dist(q.x, q.y, f.x, f.y))[0];
      if (goal) best.spec.followTo = { x: goal.x, y: goal.y };
    }
    const r = Sim.planOffensive(sim, side, best.spec);
    if (r.ok) r.plan.def0 = f.dots.length;
  }
  // One of its trenches is under concentrated fire: bunkers if it can pay, and two batteries turned on the enemy guns it can see.
  function defend(ai, mine) {
    const sim = ai.sim, side = ai.side;
    for (const a of mine) {
      if (!a.concWarn || sim.time - a.concWarn > 5 || a.ai.concDone === a.concWarn) continue;
      a.ai.concDone = a.concWarn;
      if (a.entrenched && !a.bunker && !Sim.cantFortify(sim, a, 'bunker')) Sim.fortify(sim, a, 'bunker');
      const theirs = sim.guns.filter(g => g.alive && g.side !== side && g.state === 'deployed' && Sim.sees(sim, side, g));
      let n = 0;
      for (const g of sim.guns) if (g.alive && g.side === side && g.state === 'deployed' && !Sim.unitPlan(sim, g) && n < 2) {
        const o = theirs.filter(o => Sim.gunReach(g, o.x, o.y)).sort((p, q) => Sim.dist(g.x, g.y, p.x, p.y) - Sim.dist(g.x, g.y, q.x, q.y))[0];
        if (o) { g.ai.cb = sim.time + 60; g.ai.cbGun = o.id; g.ai.aimed = -99; n++; }
      }
    }
  }

