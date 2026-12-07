  // FILE ai/update.js : update(): the computer's decision loop, once a second.
  function update(ai, dt) {
    ai.clock += dt;
    if (ai.clock < 1) return;
    const elapsed = ai.clock; ai.clock = 0;
    const sim = ai.sim; SIM = sim;
    const mine = sim.armies.filter(a => a.alive && a.side === ai.side);
    if (!mine.length) return;
    const foes = knownFoes(ai);
    // What each of our armies knows to be nearest: the nearest enemy it can see or remembers.
    for (const a of mine) {
      if (a.near && foes.includes(a.near)) { a.K = { near: a.near, nearDist: a.nearDist, nearPt: a.nearPt }; continue; }
      const k = a.K = { near: null, nearDist: Infinity, nearPt: null };
      for (const f of foes) { const r = Sim.bodyDist(a, f); if (r.d < k.nearDist) { k.nearDist = r.d; k.near = f; k.nearPt = r.pt; } }
    }
    guns(ai, mine, foes, elapsed);
    if (!foes.length) { explore(ai, mine); return; }
    planes(ai, mine, foes);
    const byId = id => foes.find(f => f.id === id);
    const myTotal = Sim.strength(sim, ai.side), foeTotal = foes.reduce((n, f) => n + f.dots.length, 0);
    let anyEngaged = false;
    const dug = f => f.entrenched || f.digging;
    const soft = foes.filter(f => !dug(f));          // enemies caught outside a trench
    // The longer nothing happens, the worse the odds the computer will accept.
    const threshold = Math.max(0.35, 0.9 - ai.idle / 150);

    // Biggest armies choose first so smaller ones can pile on to their targets.
    mine.sort((p, q) => q.dots.length - p.dots.length);

    // Stalemate breaker: if neither side's strength has really moved for two minutes and we are not
    // the weaker side, the strongest dug-in army climbs out to look for a fight.
    if (Math.abs(foeTotal - ai.refFoe) > foeTotal * 0.05 || Math.abs(myTotal - ai.refMine) > myTotal * 0.05) { ai.refFoe = foeTotal; ai.refMine = myTotal; ai.stale = 0; }
    else ai.stale += elapsed;
    // That only applies while there is an enemy in the open to go after. Against a dug-in line the computer holds its own.
    if (ai.stale > 120 && myTotal >= foeTotal * 0.9 && soft.length) {
      const d = mine.find(a => a.entrenched && a.leaving <= 0 && !a.charge && !Sim.detOf(sim, a) && !(a.hgt > 0.45));   // never the one holding a hill
      if (d) { Sim.entrench(sim, d); d.ai.target = null; }
      ai.stale = 60;
    }
    // Trench against trench the computer does not just sit. Every so often it raids the enemy trench it
    // has the best odds against, to wreck it, and it sends one army round an open flank to sit on a supply road.
    const holding = mine.filter(a => !a.parent);
    // An enemy army kept back out of the fighting (a reserve) does not count: the front is still a stalemate.
    const softNear = soft.filter(f => mine.some(a => !a.parent && Sim.dist(a.x, a.y, f.x, f.y) < 600 + a.width / 2 + f.width / 2));
    const stalemate = !softNear.length && holding.every(a => a.entrenched || a.ai.raid);
    ai.dugFor = stalemate ? (ai.dugFor || 0) + elapsed : 0;
    // Planned offensives: the computer's way of breaking a trench stalemate, under the same rules, countdown
    // and fog as the player's. Its own trenches under concentrated fire get bunkers and counter-battery fire.
    offensive(ai, holding, foes, stalemate);
    defend(ai, mine);
    if (stalemate && ai.dugFor > 120 && sim.time > (ai.nextRoadRaid || 0) && holding.length >= 3 && !holding.some(a => a.ai.raid)) {
      ai.nextRoadRaid = sim.time + 60;
      const cand = holding.filter(a => a.entrenched && a.dots.length >= 100 && !Sim.detOf(sim, a)).sort((p, q) => p.dots.length - q.dots.length)[0];
      const way = cand && roadRaidRoute(ai, cand, foes);
      if (way) {
        cand.ai.raid = { phase: 'go', way, wps: way.slice(), n0: cand.dots.length, home: { x: cand.x, y: cand.y } };
        cand.ai.target = null; Sim.entrench(sim, cand);
        ai.nextRoadRaid = sim.time + 300;
      }
    }
    for (const a of mine) {
      const m = a.ai;
      const n = a.dots.length;
      if (a.leaving > 0) continue;
      if (Sim.unitPlan(sim, a)) { if (a.firing) anyEngaged = true; continue; }   // in an offensive: the plan gives its orders
      if (a.charge) { anyEngaged = true; continue; }
      if (m.raid && raidStep(ai, a)) continue;

      if (a.entrenched) {
        if (a.firing) {
          anyEngaged = true; m.quiet = 0;
          // Trench against trench is a stalemate: with a clear edge in numbers, go over the top.
          if (goodCharge(a) && sim.time - (m.charged || -99) > 45) { Sim.charge(sim, a); m.charged = sim.time; continue; }
        }
        // Enemy nearby but out of range: bend the trench forward to reach them.
        else if (a.K.near && !dug(a.K.near) && a.K.nearDist < 650 && sim.time - (m.rebend || -99) > 30) { Sim.bendToEnemy(sim, a); m.rebend = sim.time; }
        else m.quiet = (m.quiet || 0) + elapsed;
        // Climb out once the front has been quiet for a while and we are not outmatched.
        // A hill is held on to while the enemy is anywhere near it. One far from the fighting is given up like any other trench.
        if (m.quiet > (a.hgt > 0.45 && a.K.nearDist < 900 ? 240 : 45) && soft.length && !Sim.detOf(sim, a) && ((a.K.nearDist > 700 && myTotal > foeTotal * 0.85) || myTotal > foeTotal * 1.25)) { Sim.entrench(sim, a); m.target = null; }
        // Dug in out of reach of everyone, with nothing to hold the place for: come out and move up to the fighting.
        if (!a.firing && a.K.nearDist > 800 && m.quiet > 30 && !soft.length && !m.raid && !Sim.detOf(sim, a)) { Sim.entrench(sim, a); m.target = null; m.hillTried = m.hillTried || {}; summits(sim).forEach((t, k) => { m.hillTried[k] = sim.time + 120; }); }
        continue;
      }
      if (a.digging) { if (a.firing) anyEngaged = true; continue; }

      // In contact: fight it out, and dig in if outnumbered here.
      if (a.mode === 'line' && a.K.near && a.K.nearDist < C.FIRE + 150 && !a.firing) {
        // Deployed but out of range: walk the line forward, unless they are dug in. Then dig in opposite them.
        if (dug(a.K.near)) Sim.entrench(sim, a);
        else if (!a.order) Sim.orderMove(sim, a, a.K.near.x, a.K.near.y);
        continue;
      }
      if (a.mode === 'line' && a.firing) {
        anyEngaged = true;
        if (goodCharge(a) && sim.time - (m.charged || -99) > 45) { Sim.charge(sim, a); m.charged = sim.time; continue; }
        if (dug(a.K.near)) { Sim.entrench(sim, a); continue; }      // never stand in the open shooting at a trench
        let foeLocal = 0, myLocal = 0;
        for (const f of foes) if (Sim.dist(f.x, f.y, a.x, a.y) < C.FIRE + 250) foeLocal += f.dots.length;
        for (const o of mine) if (Sim.dist(o.x, o.y, a.x, a.y) < 450) myLocal += o.dots.length;
        if (myLocal < foeLocal * 0.85 && !a.flanked) Sim.entrench(sim, a);
        continue;
      }
      if (a.withdraw || (a.order && a.order.entrench)) continue;

      // Towns first, while no fight is at hand: march in and dig in there. They pay points, and the railway towns hold the track.
      if (m.town != null) m.town = null;
      if (a.mode === 'column' && (!a.K.near || a.K.nearDist > 480)) {
        const t = pickTown(ai, a, mine, foes);
        if (t) {
          m.town = t.id; (m.townTried = m.townTried || {})[t.id] = sim.time + 120; m.target = null; m.plan = null;
          Sim.orderMove(sim, a, t.x + (ai.side === 1 ? 60 : -60), t.y, true);
          continue;
        }
      }
      // High ground next: make for a free hill and dig in on top of it.
      if (m.hill != null) m.hill = null;                                  // the last attempt is over, one way or another
      if (a.mode === 'column' && !(a.hgt > 0.45) && (!a.K.near || a.K.nearDist > 480)) {
        const k = pickHill(ai, a, mine, foes);
        if (k != null) {
          const t = summits(sim)[k];
          m.hill = k; (m.hillTried = m.hillTried || {})[k] = sim.time + 90; m.target = null; m.plan = null;
          Sim.orderMove(sim, a, t.x, t.y, true);
          continue;
        }
      }

      // Free to manoeuvre: keep a plan for a while, then think again.
      m.planAge = (m.planAge || 0) + elapsed;
      const tgt = m.target ? byId(m.target) : null;
      const stale = !tgt || m.planAge > 12 || (m.at && Sim.dist(tgt.x, tgt.y, m.at.x, m.at.y) > 200);
      if (!stale) {
        if (!a.order && m.plan && m.plan.length) { const w = m.plan.shift(); Sim.orderMove(sim, a, w.x, w.y); }
        else if (!a.order) m.target = null;
        continue;
      }

      let best = null, bestScore = Infinity;
      for (const f of foes) {
        let support = 0;
        for (const o of mine) if (o !== a && o.ai.target === f.id) support += o.dots.length;
        // A dug-in enemy is only worth attacking with a crushing edge, however long things have been quiet.
        const need = f.dots.length * (f.entrenched ? 3.5 : f.digging ? 2 : 1);
        const odds = (n + support) / need;
        if (odds < (dug(f) ? 0.9 : threshold)) continue;
        const score = Sim.dist(a.x, a.y, f.x, f.y) / 1000 - Math.min(odds, 3) * 0.5;
        if (score < bestScore) { bestScore = score; best = f; }
      }

      if (best) {
        m.target = best.id; m.planAge = 0; m.at = { x: best.x, y: best.y };
        const busy = best.mode === 'line' && (best.entrenched || best.digging || best.firing);
        if (busy && Sim.dist(a.x, a.y, best.x, best.y) > C.FIRE + 60) {
          // Swing wide and come in on the end of the line rather than its front.
          const fx = Math.cos(best.facing), fy = Math.sin(best.facing);
          const rx = -fy, ry = fx;
          const side = ((a.x - best.x) * rx + (a.y - best.y) * ry) >= 0 ? 1 : -1;
          const out = best.width / 2 + C.FIRE + 90;
          const w1 = { x: best.x + rx * side * out + fx * 60, y: best.y + ry * side * out + fy * 60 };
          const w2 = { x: best.x - fx * 110, y: best.y - fy * 110 };
          const inFront = (a.x - best.x) * fx + (a.y - best.y) * fy > 0;
          m.plan = inFront ? [w1, w2] : [w2];
        } else m.plan = [{ x: best.x, y: best.y }];
        const w = m.plan.shift();
        Sim.orderMove(sim, a, w.x, w.y);
      } else {
        // Nothing worth attacking alone: close up on the strongest friend, or dig in if threatened.
        m.target = null; m.plan = null;
        const big = mine[0];
        if (a.K.near && a.K.nearDist < 650 && a.K.near.dots.length > n * 1.1) Sim.entrench(sim, a);
        else if (!soft.length && a.K.near) {
          // Everyone opposite is dug in: take up a line just out of their range and dig in too.
          const p = a.K.nearPt || a.K.near, d = a.K.nearDist, want = C.FIRE + 150;
          if (d < want + 110) Sim.entrench(sim, a);
          else {
            // Take up the line on the best ground on offer: a height within reach of them beats the flat.
            const L = Sim.dist(a.x, a.y, p.x, p.y) || 1, base = Math.atan2(a.y - p.y, a.x - p.x);
            const ground = (x, y) => Sim.heightAt(sim, x, y) + 0.8 * Sim.forestAt(sim, x, y);   // a wood to dig into is worth nearly a hill
            let bx = p.x + (a.x - p.x) / L * (want + 30), by = p.y + (a.y - p.y) / L * (want + 30), bh = ground(bx, by) + 0.15;
            for (const da of [-0.7, -0.35, 0.35, 0.7]) for (const rr of [want - 60, want + 30]) {
              const x = p.x + Math.cos(base + da) * rr, y = p.y + Math.sin(base + da) * rr;
              if (x < 80 || y < 80 || x > C.W - 80 || y > C.H - 80 || foeDist(foes, x, y) < want - 110) continue;
              const h = ground(x, y);
              if (h > bh) { bh = h; bx = x; by = y; }
            }
            Sim.orderMove(sim, a, bx, by, true);
          }
        }
        else if (big !== a && Sim.dist(a.x, a.y, big.x, big.y) > 420) {
          const ang = Math.atan2(a.y - big.y, a.x - big.x);
          Sim.orderMove(sim, a, big.x + Math.cos(ang) * 330, big.y + Math.sin(ang) * 330);
          m.planAge = 6;
        } else Sim.halt(sim, a);
      }
    }
    ai.idle = anyEngaged ? 0 : ai.idle + elapsed;
  }

  return { create, update };
})();
