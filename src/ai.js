/* ============================================================
   COMPUTER OPPONENT — reads the simulation and issues the same
   commands a player can. Knows nothing about drawing.
   ============================================================ */
const AI = (() => {
  const C = Sim.C;

  function create(sim, side) {
    return { sim, side, clock: 0, idle: 0 };
  }

  // Is this the moment to go over the top? A dug-in enemy needs a clear edge in numbers;
  // an enemy caught in column or still deploying, or one far weaker, is an opening.
  function goodCharge(a) {
    const e = a.near, n = a.dots.length;
    if (!e || a.flanked || a.nearDist > C.FIRE) return false;
    const en = e.dots.length;
    if (e.charge) return false;
    if (e.entrenched) return n >= en * 1.4;
    if (e.mode === 'column' || e.formed < 0.5) return n >= en * 0.9;
    return n >= en * 1.8;
  }

  function update(ai, dt) {
    ai.clock += dt;
    if (ai.clock < 1) return;
    const elapsed = ai.clock; ai.clock = 0;
    const sim = ai.sim;
    const mine = sim.armies.filter(a => a.alive && a.side === ai.side);
    const foes = sim.armies.filter(a => a.alive && a.side !== ai.side);
    if (!mine.length || !foes.length) return;
    const byId = id => foes.find(f => f.id === id);
    const myTotal = Sim.strength(sim, ai.side), foeTotal = Sim.strength(sim, 1 - ai.side);
    let anyEngaged = false;
    // The longer nothing happens, the worse the odds the computer will accept.
    const threshold = Math.max(0.35, 0.9 - ai.idle / 150);

    // Biggest armies choose first so smaller ones can pile on to their targets.
    mine.sort((p, q) => q.dots.length - p.dots.length);
    for (const a of mine) {
      const m = a.ai;
      const n = a.dots.length;
      if (a.leaving > 0) continue;
      if (a.charge) { anyEngaged = true; continue; }

      if (a.entrenched) {
        if (a.firing) {
          anyEngaged = true; m.quiet = 0;
          // Trench against trench is a stalemate: with a clear edge in numbers, go over the top.
          const e = a.near;
          if (goodCharge(a) && sim.time - (m.charged || -99) > 45) { Sim.charge(sim, a); m.charged = sim.time; continue; }
        }
        // Enemy nearby but out of range: bend the trench forward to reach them.
        else if (a.near && a.nearDist < 650 && sim.time - (m.rebend || -99) > 30) { Sim.bendToEnemy(sim, a); m.rebend = sim.time; }
        else m.quiet = (m.quiet || 0) + elapsed;
        // Climb out once the front has been quiet for a while and we are not outmatched.
        if (m.quiet > 45 && ((a.nearDist > 700 && myTotal > foeTotal * 0.85) || myTotal > foeTotal * 1.25)) { Sim.entrench(sim, a); m.target = null; }
        continue;
      }
      if (a.digging) { if (a.firing) anyEngaged = true; continue; }

      // In contact: fight it out, and dig in if outnumbered here.
      if (a.mode === 'line' && a.near && a.nearDist < C.FIRE + 150 && !a.firing) {
        // Deployed but out of range: walk the line forward.
        if (!a.order) Sim.orderMove(sim, a, a.near.x, a.near.y);
        continue;
      }
      if (a.mode === 'line' && a.firing) {
        anyEngaged = true;
        if (goodCharge(a) && sim.time - (m.charged || -99) > 45) { Sim.charge(sim, a); m.charged = sim.time; continue; }
        let foeLocal = 0, myLocal = 0;
        for (const f of foes) if (Sim.dist(f.x, f.y, a.x, a.y) < C.FIRE + 250) foeLocal += f.dots.length;
        for (const o of mine) if (Sim.dist(o.x, o.y, a.x, a.y) < 450) myLocal += o.dots.length;
        if (myLocal < foeLocal * 0.85 && !a.flanked) Sim.entrench(sim, a);
        continue;
      }
      if (a.withdraw) continue;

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
        const need = f.dots.length * (f.entrenched ? 2 : f.digging ? 1.4 : 1);
        const odds = (n + support) / need;
        if (odds < threshold) continue;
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
        if (a.near && a.nearDist < 650 && a.near.dots.length > n * 1.1) Sim.entrench(sim, a);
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
