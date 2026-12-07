// AI v AI with engineers: logs engineer events, depot pay, supply, winner.
const fs = require('fs'), vm = require('vm');
const dir = process.argv[2] || require('path').join(__dirname, '..');
const src = fs.readFileSync(dir + '/sim.js', 'utf8') + '\n' + fs.readFileSync(dir + '/ai.js', 'utf8') + '\nthis.Sim=Sim;this.AI=AI;';
const ctx = {}; vm.createContext(ctx); vm.runInContext(src, ctx);
const { Sim, AI } = ctx;
const seeds = (process.argv[3] || '1,2,3').split(',').map(Number), secs = Number(process.argv[4] || 900);
for (const seed of seeds) {
  const sim = Sim.create(seed), ais = [AI.create(sim, 0), AI.create(sim, 1)];
  const t0 = Date.now(); let shown = 0;
  while (sim.winner === null && sim.time < secs) {
    for (const ai of ais) AI.update(ai, 1 / 30);
    Sim.step(sim, 1 / 30);
    for (const a of sim.armies) if (a.engineer) { if (a.alive) a._last = (a.job ? a.job.kind + ':' + a.job.state : 'idle') + ' near' + Math.round(a.nearDist) + ' ' + a.mode + (a.order ? ' moving' : ''); else if (!a._told) { a._told = 1; console.log(seed, Math.round(sim.time), 'DIED', a.side, a.name, a._last); } }
    for (; shown < sim.events.length; shown++) { const e = sim.events[shown]; if (/Engineers|depot|road/.test(e.text) && !/reinforcements/.test(e.text)) console.log(seed, Math.round(e.t), e.side, e.text); }
  }
  console.log('SEED', seed, 'winner', sim.winner, 't', sim.time.toFixed(0), 'blue', Sim.strength(sim, 0), 'red', Sim.strength(sim, 1), (Date.now() - t0) + 'ms', 'lanes', sim.lanes.length, 'breaks', sim.breaks.length, 'works', sim.works.filter(w => w.reserve).length,
    'depots', sim.depots.map(d => d.owner + (d.pays ? 'P' : '-') + (d.wrecked ? 'W' : '')).join(' '), 'eng', sim.armies.filter(a => a.engineer).map(a => a.side + (a.alive ? '' : 'dead')).join(','));
}
