// Same-seed fingerprint: plays computer-vs-computer battles headlessly and prints a hash of
// the whole battle state every 60 s of game time. Run it before and after a change that should
// not alter play (a refactor, a rename): the two outputs must be identical.
//   node fingerprint.js [dir] [seeds] [seconds]     e.g. node fingerprint.js . 3 600
const fs = require('fs'), vm = require('vm'), crypto = require('crypto');
const dir = process.argv[2] || __dirname, seeds = +process.argv[3] || 3, secs = +process.argv[4] || 600;
const src = fs.readFileSync(dir + '/sim.js', 'utf8') + '\n' + fs.readFileSync(dir + '/ai.js', 'utf8') + '\nthis.Sim=Sim;this.AI=AI;';
const ctx = {}; vm.createContext(ctx); vm.runInContext(src, ctx);
const { Sim, AI } = ctx;
const hash = sim => {
  const seen = new WeakSet();
  const json = JSON.stringify(sim, (k, v) => {
    if (typeof v === 'function') return undefined;
    if (v && typeof v === 'object') { if (seen.has(v)) return '#'; seen.add(v); }
    return v;
  });
  return crypto.createHash('sha1').update(json).digest('hex').slice(0, 12);
};
for (let seed = 1; seed <= seeds; seed++) {
  const sim = Sim.create(seed), ais = [AI.create(sim, 0), AI.create(sim, 1)];
  const line = [];
  for (let tick = 1; sim.winner === null && tick <= secs * 30; tick++) {
    for (const ai of ais) AI.update(ai, 1 / 30);
    Sim.step(sim, 1 / 30);
    if (tick % (60 * 30) === 0) line.push(hash(sim));
  }
  console.log('seed', seed, 'winner', sim.winner, 't', sim.time.toFixed(1), 'blue', Sim.strength(sim, 0), 'red', Sim.strength(sim, 1), line.join(' '), 'final', hash(sim));
}
