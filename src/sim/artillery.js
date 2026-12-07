  // FILE sim/artillery.js : batteries: buying, moving, deploying, aiming, firing, shell bursts and counter-battery.
  /* ---------- artillery ---------- */

  const GUN_NAMES = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th', '10th', '11th', '12th'];
  // Buy a battery with points earned from kills. It comes in from that side's supply base, at the head of a road.
  function buyGun(sim, side) {
    if (sim.points[side] < C.GUN_COST || sim.guns.filter(g => g.alive && g.side === side).length >= C.GUN_MAX) return null;
    sim.points[side] -= C.GUN_COST;
    const r = sim.roads[sim.gunsBought[side] % sim.roads.length];
    const x0 = side === 0 ? 30 : C.W - 30, x1 = side === 0 ? 220 : C.W - 220;
    const g = { id: sim.nextId++, gun: true, side, name: GUN_NAMES[sim.gunsBought[side]++ % 12] + ' Battery', x: x0, y: roadY(r, x0), heading: side === 0 ? 0 : Math.PI,
      hp: C.GUN_HP, state: 'limbered', t: 0, order: null, aim: null, target: null, reload: 2, alive: true, firing: false, underFire: 0, ai: {},
      ammo: C.GUN_AMMO, laid: 0, supply: 1 };
    sim.guns.push(g);
    gunMove(sim, g, x1, roadY(r, x1));
    sim.events.push({ t: sim.time, side, text: g.name + ' has been bought and is coming up from the supply base' });
    return g;
  }
  // March a limbered battery. With `deploy` it unlimbers on arrival.
  function gunMove(sim, g, x, y, deploy) {
    if (!g.alive) return false;
    if (g.state !== 'limbered') {
      if (g.state !== 'packing') gunPack(sim, g);
      // Limbering up takes time: go once ready. (A battery that had not finished setting up is off at once.)
      if (g.state !== 'limbered') { g.next = { x, y, deploy: !!deploy }; return true; }
    }
    x = clamp(x, 30, C.W - 30); y = clamp(y, 30, C.H - 30);
    g.order = { x, y, deploy: !!deploy, path: route(sim, g.x, g.y, x, y) };
    return true;
  }
  function gunDeploy(sim, g) {
    if (!g.alive || g.state !== 'limbered') return false;
    g.order = null; g.next = null; g.state = 'setup'; g.t = C.GUN_SETUP; return true;
  }
  function gunPack(sim, g) {
    if (!g.alive || (g.state !== 'deployed' && g.state !== 'setup')) return false;
    g.next = null;
    if (g.state === 'setup') { g.state = 'limbered'; g.t = 0; return true; }   // never finished setting up: off at once
    g.state = 'packing'; g.t = C.GUN_TEARDOWN; g.firing = false; g.laid = 0; return true;
  }
  const gunToggle = (sim, g) => g.state === 'limbered' ? gunDeploy(sim, g) : gunPack(sim, g);
  // Give a battery something to shoot at: an enemy army or battery ({ army: id } / { gun: id }) or a spot ({ x, y }). null = its own choice.
  function gunTarget(sim, g, aim) { if (!g.alive) return false; g.aim = aim; return true; }

  const gunById = (sim, id) => sim.guns.find(o => o.id === id && o.alive);
  const armyById = (sim, id) => sim.armies.find(o => o.id === id && o.alive);
  // Where a battery would aim at what it has been told to hit, or null if that is gone or out of range.
  function aimAt(sim, g, aim) {
    let p = null;
    if (aim.gun != null) { const o = gunById(sim, aim.gun); if (o && sees(sim, g.side, o)) p = { x: o.x, y: o.y }; }
    else if (aim.army != null) {
      const a = armyById(sim, aim.army);
      if (a && a.dots.length && sees(sim, g.side, a)) {                   // a target lost in the fog cannot be followed
        // The nearest stretch of the army in range: a random man there.
        let best = null, bd = Infinity;
        for (let k = 0; k < 6; k++) { const d = a.dots[Math.floor(sim.rand() * a.dots.length)], r = dist(g.x, g.y, d.x, d.y); if (r >= C.GUN_MIN && r < bd) { bd = r; best = d; } }
        if (best && bd <= C.GUN_RANGE) p = { x: best.x, y: best.y };
      }
    } else p = { x: aim.x, y: aim.y };
    if (!p) return null;
    const r = dist(g.x, g.y, p.x, p.y);
    return r >= C.GUN_MIN && r <= C.GUN_RANGE ? p : null;
  }
  // A battery left to itself shoots at whatever is worth most: troops caught in the open first, then
  // enemy batteries, and a trench only when nothing better is in reach.
  function pickTarget(sim, g) {
    let best = null, bs = 0;
    for (const a of sim.armies) if (a.alive && a.side !== g.side && a.body.length && sees(sim, g.side, a)) {   // only what its side can see
      let r = Infinity; for (const p of a.body) { const d = dist(g.x, g.y, p.x, p.y); if (d >= C.GUN_MIN && d < r) r = d; }
      if (r > C.GUN_RANGE) continue;
      const v = a.dots.length * (a.entrenched ? 0.25 : a.digging ? 0.6 : a.mode === 'column' ? 1.3 : 1);
      const sc = v / (1 + r / 800);
      if (sc > bs) { bs = sc; best = { army: a.id }; }
    }
    for (const o of sim.guns) if (o.alive && o.side !== g.side && sees(sim, g.side, o)) {
      const r = dist(g.x, g.y, o.x, o.y); if (r < C.GUN_MIN || r > C.GUN_RANGE) continue;
      const sc = (o.state === 'deployed' ? 200 : 120) / (1 + r / 800);
      if (sc > bs) { bs = sc; best = { gun: o.id }; }
    }
    return best;
  }
  function gaussian(sim) { let u = 0; for (let i = 0; i < 4; i++) u += sim.rand(); return (u - 2) * 1.73; }  // about normal, sd 1
  function fireGun(sim, g, p) {
    g.spotted = spotted(sim, g.side, p.x, p.y);
    const r = dist(g.x, g.y, p.x, p.y), sd = (C.GUN_SCATTER + C.GUN_SCATTER_K * r) * 0.8 * gunSpread(g) / (g.spotted ? C.SPOT_GAIN : 1);
    const x = clamp(p.x + gaussian(sim) * sd, 0, C.W), y = clamp(p.y + gaussian(sim) * sd, 0, C.H);
    g.heading = Math.atan2(p.y - g.y, p.x - g.x);
    g.aimPt = { x: p.x, y: p.y, sd };
    sim.shells.push({ side: g.side, from: g.id, x0: g.x, y0: g.y, x, y, t0: sim.time, t1: sim.time + 0.6 + dist(g.x, g.y, x, y) / C.GUN_SHELL_SPEED });
    g.shotAt = sim.time;
  }
  // A scout in the air over the target watches the fall of shot and corrects it.
  const spotted = (sim, side, x, y) => sim.planes.some(p => p.alive && p.side === side && p.kind === 'scout' && p.state !== 'landed' && dist(p.x, p.y, x, y) < C.SPOT_RADIUS);
  // How far off a battery's shells land, as a share of normal: wider when it is shot up, tighter the longer it has been ranging in.
  const gunSpread = g => (1 + 0.6 * (1 - g.hp / C.GUN_HP)) * (1 - C.GUN_ZERO_GAIN * Math.min(1, g.laid / C.GUN_ZERO_TIME));
  // Seconds between shells: a damaged battery has lost guns and crews.
  const gunReload = g => C.GUN_RELOAD / (C.GUN_WORN + (1 - C.GUN_WORN) * Math.max(0, g.hp) / C.GUN_HP);
  function killDot(sim, a, k) {
    const d = a.dots[k];
    a.dots.splice(k, 1); a.lost++;
    sim.points[1 - a.side] += C.GUN_POINT; sim.gunKills[1 - a.side]++;
    sim.corpses.push({ x: d.x, y: d.y, side: a.side, t: sim.time });
  }
  function burst(sim, s) {
    sim.impacts.push({ x: s.x, y: s.y, t: sim.time, r: C.GUN_BLAST });
    shellForest(sim, s.x, s.y, C.GUN_BLAST);   // shellfire slowly turns a wood to stumps
    const B2 = C.GUN_BLAST * C.GUN_BLAST;
    for (const a of sim.armies) if (a.alive && a.side !== s.side && a.dots.length) {
      let p;
      if (a.entrenched) {
        const whole = clamp((a.trench - C.TRENCH_FLOOR) / (1 - C.TRENCH_FLOOR), 0, 1);
        p = C.GUN_KILL_WRECKED - (C.GUN_KILL_WRECKED - C.GUN_KILL_DUG) * whole;
        if (a.bunker) p *= C.BUNKER_SHELL;
      } else if (a.mode === 'column') p = C.GUN_KILL_COLUMN * (a.rout ? C.ROUT_COVER : 1);
      else if (a.digging && !a.digAt) p = C.GUN_KILL_OPEN - (C.GUN_KILL_OPEN - C.GUN_KILL_DUG) * a.dig * 0.5;
      else p = C.GUN_KILL_OPEN;
      p *= 1 - C.FOREST_SHELL_COVER * (a.wood || 0);   // trees take some of the blast, while they stand
      let hit = false;
      for (let k = a.dots.length - 1; k >= 0; k--) {
        const d = a.dots[k], q = (d.x - s.x) * (d.x - s.x) + (d.y - s.y) * (d.y - s.y);
        if (q < B2) { hit = true; if (sim.rand() < p * (1 - 0.4 * q / B2)) killDot(sim, a, k); }
      }
      if (hit) {
        // Surprise: a planned barrage pins men harder in its first seconds, if they had not been shelled for a while.
        const pl = s.plan != null ? sim.plans.find(q => q.id === s.plan) : null;
        const surp = pl && pl.id === s.plan && pl.surprise && pl.target === a.id && pl.phase === 'barrage' && sim.time - pl.barrageAt < C.PLAN_SURPRISE_TIME ? C.PLAN_SURPRISE : 1;
        (a.shellBy = a.shellBy || {})[s.from] = sim.time;
        (a.shellHits = a.shellHits || []).push(sim.time, s.from);
        a.shelled = sim.time; a.supp = Math.min(1, (a.supp || 0) + C.SUPP_HIT * surp * (a.entrenched && a.bunker ? 0.5 : 1));
        if (a.entrenched) { a.trench = Math.max(C.TRENCH_FLOOR, a.trench - C.GUN_TRENCH); a.wire = Math.max(0, (a.wire || 0) - C.WIRE_SHELL); a.hitAt = Math.max(a.hitAt || -999, sim.time); }
        applyLosses(sim, a);                    // only to see whether it breaks
      }
    }
    for (const o of sim.guns) if (o.alive && o.side !== s.side) {
      const d = dist(o.x, o.y, s.x, s.y);
      if (d < C.GUN_BLAST) { o.hp -= C.GUN_SHELL_DMG * (1 - 0.5 * d / C.GUN_BLAST); o.shelled = sim.time; }
    }
  }
