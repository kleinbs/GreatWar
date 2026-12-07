// Collect forecast score vs outcome for every offensive that reached zero hour. args: mode seeds T
const { Sim, AI } = require('./lib');
const mode = process.argv[2] || 'aivai', seeds = (process.argv[3] || '1').split(',').map(Number), T = +process.argv[4] || 1200;
for (const seed of seeds) {
  const sim = Sim.create(seed * 13 + 5), ais = [AI.create(sim, 1)];
  if (mode === 'aivai') ais.push(AI.create(sim, 0));
  else sim.armies.filter(a => a.side === 0).forEach(a => Sim.orderMove(sim, a, Math.max(a.x, 1150), a.y, true));
  while (sim.winner === null && sim.time < T) {
    for (const ai of ais) AI.update(ai, 1 / 30); Sim.step(sim, 1 / 30);
    if (mode !== 'aivai' && Math.round(sim.time * 30) % 30 === 0) for (const a of sim.armies) if (a.alive && a.side === 0 && a.mode === 'column' && !a.order && !a.parent) Sim.entrench(sim, a);
  }
  for (const r of sim.reports) if (r.sent) console.log(JSON.stringify({ mode, seed, side: r.side, b: r.barrage, score: r.score, word: r.forecast, won: r.won, mine: r.mine, theirs: r.theirs }));
  console.log(JSON.stringify({ mode, seed, end: true, winner: sim.winner, t: sim.time | 0, str: [Sim.strength(sim, 0), Sim.strength(sim, 1)] }));
}
