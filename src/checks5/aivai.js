// AI v AI matches: how often each side plans offensives, how they end.
const { Sim, AI } = require('./lib');
const N = +process.argv[2] || 4, T = +process.argv[3] || 1200;
const tally = {};
for (let seed = 1; seed <= N; seed++) {
  const sim = Sim.create(seed * 7 + 3), ais = [AI.create(sim, 0), AI.create(sim, 1)];
  while (sim.winner === null && sim.time < T) { for (const ai of ais) AI.update(ai, 1 / 30); Sim.step(sim, 1 / 30); }
  const r = sim.reports.map(r => `${r.side}:${r.barrage[0]}:${r.forecast}:${r.won ? 'WON' : r.result.replace(/ /g,'_')}:${r.mine}/${r.theirs}`);
  for (const x of sim.reports) { const k = x.forecast + ' ' + (x.won ? 'won' : x.result.split(':')[0]); tally[k] = (tally[k] || 0) + 1; }
  console.log('seed', seed, 'winner', sim.winner, 't', sim.time.toFixed(0), 'str', Sim.strength(sim, 0), Sim.strength(sim, 1), 'plans', sim.reports.length, r.join(' '));
}
console.log(tally);
