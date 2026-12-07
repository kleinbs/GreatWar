  // FILE ai/support.js : battery positions and targets, shopping, aircraft and batteries.
  // A spot for a battery: behind our army that is closest to the enemy, far enough back to be out of
  // rifle range with room to spare, close enough that the enemy is well inside the guns' reach.
  function gunSpot(ai, g, mine, foes) {
    const sim = ai.sim, back = ai.side === 1 ? 1 : -1;
    let best = null, bs = Infinity;
    for (const a of mine) if (!a.parent && a.K.near) {
      const p = a.K.nearPt || a.K.near;
      // Two or three batteries spread along the front rather than all behind one army.
      const crowd = sim.guns.filter(o => o.alive && o !== g && o.side === ai.side && Sim.dist(o.x, o.y, a.x, a.y) < 500).length;
      const sc = a.K.nearDist + crowd * 400;
      if (sc < bs) { bs = sc; best = { a, p }; }
    }
    if (!best) return null;
    const { a, p } = best;
    let dx = a.x - p.x, dy = a.y - p.y, L = Math.hypot(dx, dy) || 1;
    dx /= L; dy /= L;
    if (dx * back < 0.2) { dx = back; dy = 0; }                  // never in front of our own line
    const want = Math.min(C.GUN_RANGE * 0.72, L + 330);
    for (const r of [want, want + 120, want + 240]) {
      const x = Math.max(60, Math.min(C.W - 60, p.x + dx * r)), y = Math.max(60, Math.min(C.H - 60, p.y + dy * r));
      if (foeDist(foes, x, y) <= C.FIRE + 220) continue;
      // Not on top of another of our batteries: one lucky shell should not catch two.
      const near = sim.guns.find(o => o.alive && o !== g && o.side === ai.side && Sim.dist(o.x, o.y, x, y) < 130);
      if (near) { const sy = y + (y > C.H / 2 ? -170 : 170); if (foeDist(foes, x, sy) > C.FIRE + 220) return { x, y: sy }; continue; }
      return { x, y };
    }
    return null;
  }
  // What a deployed battery should shell. Troops in the open in reach: leave it to the guns' own choice.
  // An enemy battery firing from not too far off: knock it out. Otherwise wear down the most battered
  // enemy trench in reach, so the raids that follow find it wrecked.
  function gunAim(ai, g, foes) {
    const sim = ai.sim, inReach = f => f.dots.some((d, i) => i % 9 === 0 && Sim.gunReach(g, d.x, d.y));
    const at = f => f.ghost ? { x: f.x, y: f.y } : { army: f.id };      // a line only remembered is shelled where it was last seen
    if (foes.some(f => !f.entrenched && !f.digging && inReach(f))) return null;
    const cb = sim.guns.filter(o => o.alive && o.side !== ai.side && Sim.sees(sim, ai.side, o) && o.state === 'deployed' && sim.time - (o.shotAt || -99) < 20 && Sim.gunReach(g, o.x, o.y) && Sim.dist(g.x, g.y, o.x, o.y) < 900)
      .sort((p, q) => Sim.dist(g.x, g.y, p.x, p.y) - Sim.dist(g.x, g.y, q.x, q.y))[0];
    if (cb) return { gun: cb.id };
    const t = foes.filter(f => f.entrenched && inReach(f)).sort((p, q) => p.trench - q.trench || Sim.dist(g.x, g.y, p.x, p.y) - Sim.dist(g.x, g.y, q.x, q.y))[0];
    return t ? at(t) : null;
  }
  // The computer's shopping. A scout first, since it cannot see past its own lines without one. Then guns,
  // because guns are what break a trench line, and an army lost is replaced as soon as it can be afforded.
  // Fighters only to answer enemy aircraft it has seen, only two at a time, and fewer the more it has lost.
  function shop(ai, mine, foes) {
    const sim = ai.sim, side = ai.side, can = it => !Sim.cantBuy(sim, side, it), pts = sim.points[side];
    const planes = sim.planes.filter(p => p.alive && p.side === side);
    const count = k => planes.filter(p => p.kind === k).length;
    // Keep count of aircraft lost, so the computer learns not to feed them in.
    for (const k of ['scout', 'fighter']) {
      const key = k + 'Had', n = count(k);
      if (n < (ai[key] || 0)) { ai[k + 'Lost'] = (ai[k + 'Lost'] || 0) + (ai[key] - n); ai[k + 'Wait'] = sim.time + 120 * ai[k + 'Lost']; }
      ai[key] = n;
    }
    const armies = mine.filter(a => !a.parent).length, guns = sim.guns.filter(g => g.alive && g.side === side).length;
    // Works for the trenches in the firing line, once there are a few guns: bunkers where the shells are
    // falling, wire where the enemy is close enough to charge. Never the last points needed for an army.
    if (armies >= 4 && guns >= 3) {
      for (const m of mine) if (m.entrenched && !m.parent) {
        if (!m.bunker && sim.time - (m.shelled || -999) < 20 && !Sim.cantFortify(sim, m, 'bunker')) { Sim.fortify(sim, m, 'bunker'); return; }
        if (!(m.wire > 0.4) && m.K.near && m.K.nearDist < C.CHARGE_RANGE && pts >= C.COST_WIRE + 100 && !Sim.cantFortify(sim, m, 'wire')) { Sim.fortify(sim, m, 'wire'); return; }
      }
    }
    // A fall-back line for every army in a trench: the nearest old trench behind it, well clear of the enemy.
    for (const m of mine) if (m.entrenched && !m.parent && !m.fallback) {
      const back = side === 1 ? 1 : -1; let best = null, bd = 1100;
      for (const w of sim.works) { const d = Sim.dist(w.x, w.y, m.x, m.y); if ((w.x - m.x) * back > 250 && d < bd && foeDist(foes, w.x, w.y) > 500) { bd = d; best = w; } }
      if (best) Sim.setFallback(sim, m, best.x, best.y);
    }
    if (armies < 4 && can('army')) { Sim.buy(sim, side, 'army'); return; }
    if (!count('scout') && sim.time > (ai.scoutWait || 0) && (ai.scoutLost || 0) < 4 && can('scout')) { Sim.buy(sim, side, 'scout'); return; }
    // Down an army: two batteries to hold the line with, then save for the replacement.
    if (armies < 4 && guns >= 2) return;
    // Past four armies: once it has three batteries it alternates, another army then another battery, up to the limits.
    if (guns >= 3 && armies < C.ARMY_LIMIT && (guns >= C.GUN_MAX || guns - 3 >= (armies - 4) * 2)) {
      if (can('army')) { Sim.buy(sim, side, 'army'); return; }
      if (guns < C.GUN_MAX && pts < C.COST_ARMY) return;                 // saving for the army
    }
    if (can('gun')) { Sim.buy(sim, side, 'gun'); return; }
    if (guns < C.GUN_MAX) return;                                        // saving for the next battery
    const theirs = sim.planes.filter(p => p.alive && p.side !== side && p.state !== 'landed' && Sim.sees(sim, side, p));
    if (theirs.length) ai.airSeen = sim.time;
    if (sim.time - (ai.airSeen || -999) < 90 && !count('fighter') && sim.time > (ai.fighterWait || 0) && (ai.fighterLost || 0) < 6 && pts >= 2 * C.COST_FIGHTER && planes.length + 2 <= C.PLANE_MAX) {
      Sim.buy(sim, side, 'fighter'); Sim.buy(sim, side, 'fighter'); return;
    }
    // Guns at the limit and points to spare: another army for the line.
    if (pts >= C.COST_ARMY + 2 * C.COST_FIGHTER && can('army')) Sim.buy(sim, side, 'army');
  }
  // The computer's aircraft: a scout circles over the enemy's front, fighters over our own front to guard it.
  // Repaired aircraft go back up. (They head home on their own when badly hit.)
  function planes(ai, mine, foes) {
    const sim = ai.sim, mid = list => { let x = 0, y = 0; for (const a of list) { x += a.x; y += a.y; } return list.length ? { x: x / list.length, y: y / list.length } : null; };
    const front = mine.filter(a => a.K.near && a.K.nearDist < 900), theirs = mid(foes), ours = mid(front.length ? front : mine);
    if (!theirs || !ours) return;
    for (const p of sim.planes) if (p.alive && p.side === ai.side) {
      if (p.state === 'returning' || Sim.unitPlan(sim, p)) continue;
      // The scout circles just behind their front, where it can see their guns as well as their line.
      const tgt = p.kind === 'scout' ? { x: theirs.x + (ai.side === 1 ? -150 : 150), y: theirs.y } : { x: (ours.x * 2 + theirs.x) / 3, y: ours.y };
      if (p.state === 'landed') {
        // Fighters go up in pairs when it has a pair: one on its own waits for the other to be repaired.
        const mates = sim.planes.filter(q => q.alive && q.side === ai.side && q.kind === 'fighter' && q !== p);
        if (p.kind === 'fighter' && mates.some(q => q.state === 'landed' && q.hp < C.FIGHTER.hp * 0.95)) continue;
        if (!p.next) Sim.planeTo(sim, p, tgt.x, tgt.y); continue;
      }
      if (!p.order || Sim.dist(p.order.x, p.order.y, tgt.x, tgt.y) > 400) Sim.planeTo(sim, p, tgt.x, tgt.y);
    }
  }
  // The computer's batteries: buy when it can, set up behind the front, get out from under rifle fire,
  // shift when shelled hard or when nothing is in reach.
  function guns(ai, mine, foes, elapsed) {
    const sim = ai.sim;
    shop(ai, mine, foes);
    for (const g of sim.guns) if (g.alive && g.side === ai.side) {
      const m = g.ai;
      if (Sim.unitPlan(sim, g)) { m.idle = 0; continue; }          // the offensive moves and aims it
      if (g.state === 'limbered') {
        if (g.order) continue;
        if (m.wait > sim.time) continue;
        const s = gunSpot(ai, g, mine, foes);
        if (s && Sim.dist(s.x, s.y, g.x, g.y) > 40) Sim.gunMove(sim, g, s.x, s.y, true);
        else if (s || foeDist(foes, g.x, g.y) > C.FIRE + 100) Sim.gunDeploy(sim, g);
        m.wait = sim.time + 10; m.idle = 0;
      } else if (g.state === 'deployed' || g.state === 'setup') {
        // Enemy troops close enough to shoot the crews: pack up and pull back.
        if (g.underFire || foeDist(foes, g.x, g.y) < C.FIRE + 60) { Sim.gunPack(sim, g); m.wait = 0; continue; }
        if (g.state === 'deployed' && sim.time - (m.aimed || -99) > 8) { m.aimed = sim.time; Sim.gunTarget(sim, g, m.cb > sim.time && m.cbGun != null && sim.guns.some(o => o.id === m.cbGun && o.alive) ? { gun: m.cbGun } : gunAim(ai, g, foes)); }
        m.idle = g.firing ? 0 : (m.idle || 0) + elapsed;
        // Nothing in reach for a while: move up to where it can do some good.
        if (m.idle > 40) { Sim.gunPack(sim, g); m.idle = 0; continue; }
        // Shelled and badly hurt: shift a little way so their guns have to find it again.
        if (g.hp < 45 && sim.time - (g.shelled || -99) < 4 && !m.shifted) {
          m.shifted = true; const back = ai.side === 1 ? 1 : -1;
          Sim.gunMove(sim, g, g.x + back * 150, g.y + (sim.rand() < 0.5 ? -1 : 1) * 220, true);
        }
      }
    }
  }

