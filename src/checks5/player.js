// A scripted player against the computer. mode: plan (planned offensives) | hand (guns + timed charges by hand) | hold (dig in, nothing more)
const { Sim, AI } = require('./lib'); const C = Sim.C;
const seed = +process.argv[2] || 1, T = +process.argv[3] || 1200, big = process.argv[4] === 'plan8', mode = big ? 'plan' : process.argv[4] || 'plan';
const sim = Sim.create(seed), ai = AI.create(sim, 1);
const B = () => sim.armies.filter(a => a.alive && a.side === 0 && !a.parent), R = () => sim.armies.filter(a => a.alive && a.side === 1 && !a.parent);
B().forEach(a => Sim.orderMove(sim, a, Math.max(a.x, 1150), a.y, true));
const st = { ch: 0, fail: 0, taken: 0 }; let ev = 0, tgt = null, tgtAt = 0; const placed = new Set();
while (sim.winner === null && sim.time < T) {
  AI.update(ai, 1 / 30); Sim.step(sim, 1 / 30);
  for (; ev < sim.events.length; ev++) { const e = sim.events[ev]; if (e.side === 0 && /over the top/.test(e.text) && !e.secret) st.ch++; if (e.side === 0 && /broken off/.test(e.text)) st.fail++; if (e.side === 0 && /has taken the trench/.test(e.text)) st.taken++; }
  if (Math.round(sim.time * 30) % 30) continue;
  for (const a of B()) if (a.mode === 'column' && !a.order && !Sim.unitPlan(sim, a)) Sim.entrench(sim, a);
  if (mode === 'hold') continue;
  if (B().length < 4) Sim.buy(sim, 0, 'army'); Sim.buy(sim, 0, 'gun');
  if (big && sim.guns.filter(g => g.alive && g.side === 0).length >= 4) Sim.buy(sim, 0, 'army');
  if (mode === 'plan' && !sim.planes.some(p => p.alive && p.side === 0 && p.kind === 'scout') && sim.guns.filter(g => g.alive && g.side === 0).length >= 3) Sim.buy(sim, 0, 'scout');
  for (const g of sim.guns.filter(g => g.alive && g.side === 0)) {
    if (g.state === 'limbered' && !g.order && !placed.has(g.id)) { const bs = B().filter(a => a.near && a.entrenched).sort((p, q) => p.nearDist - q.nearDist); const a = bs[0]; if (!a) continue; Sim.gunMove(sim, g, a.x - Math.cos(a.facing) * 450, a.y - Math.sin(a.facing) * 450 + (placed.size % 2 ? 120 : -120), true); placed.add(g.id); }
  }
  for (const p of sim.planes) if (p.alive && p.side === 0 && p.state === 'landed' && p.hp >= C.SCOUT.hp && !p.next) { const a = B()[0]; if (a) Sim.planeTo(sim, p, a.x + 300, a.y); }
  const mine = B().filter(a => a.entrenched && a.near && a.near.entrenched && a.nearDist < C.FIRE + 40 && Sim.sees(sim, 0, a.near));
  if (mode === 'plan') {
    if (Sim.planBlock(sim, 0)) continue;
    let best = null;
    for (const f of R()) {
      if (!f.entrenched || !Sim.sees(sim, 0, f)) continue;
      const pr = Sim.planPropose(sim, 0, f.id); if (!pr || !pr.assault.length) continue;
      const as = pr.assault.map(id => sim.armies.find(a => a.id === id)); let x = 0, y = 0; as.forEach(a => { x += a.x; y += a.y; });
      pr.stretch = Sim.makeStretch(f, x / as.length, y / as.length);
      pr.barrage = (f.wire || 0) > 0.3 ? 'long' : f.trench < 0.7 && (f.wire || 0) < 0.1 ? 'hurricane' : 'standard';
      const fc = Sim.planForecast(sim, 0, pr);
      if (fc && (!best || fc.score > best.fc.score)) best = { pr, fc, f };
    }
    if (!best || best.fc.word === 'poor') continue;
    const res = B().find(a => !best.pr.assault.includes(a.id) && !Sim.planWhy(sim, 0, best.f, a, 'follow'));
    if (res) best.pr.follow = res.id;
    Sim.planOffensive(sim, 0, best.pr);
    continue;
  }
  if (!mine.length) continue;
  if (!tgt || !tgt.alive || !tgt.entrenched || sim.time - tgtAt > 120) { const a = mine.sort((p, q) => q.dots.length / q.near.dots.length * (2 - q.near.trench) - p.dots.length / p.near.dots.length * (2 - p.near.trench))[0]; tgt = a.near; tgtAt = sim.time; }
  for (const g of sim.guns.filter(g => g.alive && g.side === 0 && g.state === 'deployed')) Sim.gunTarget(sim, g, { army: tgt.id });
  const ready = (tgt.suppression || 0) >= 0.6 && tgt.trench < 0.75;
  if (ready) for (const a of mine) if (a.near === tgt && a.dots.length >= tgt.dots.length * 0.8 && !Sim.detOf(sim, a) && Sim.chargeWait(sim, a) <= 0) Sim.charge(sim, a);
}
const rep = sim.reports.map(r => `${r.side ? 'R' : 'B'}:${r.barrage[0]}:${r.forecast}${r.score}:${r.won ? (/barrage/.test(r.result) ? 'WON-barrage' : 'WON') : r.result.slice(0, 18).replace(/ /g, '_')}`);
console.log(big ? 'plan8' : mode, 'seed', seed, 'winner', sim.winner, 't', sim.time | 0, 'blue', Sim.strength(sim, 0), 'red', Sim.strength(sim, 1), 'hand-charges', st.ch, 'broken', st.fail, 'taken', st.taken, 'armies', B().length + '/' + R().length, 'guns', [0, 1].map(s => sim.guns.filter(g => g.alive && g.side === s).length).join('/'), '|', rep.join(' '));
