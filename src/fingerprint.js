// Same-seed fingerprint: plays computer-vs-computer battles headlessly and prints a hash of
// the whole battle state every 60 s of game time. Run it before and after a change that should
// not alter play (a refactor, a rename): the two outputs must be identical.
//   node fingerprint.js [dir] [seeds] [seconds]     e.g. node fingerprint.js . 3 600
const fs = require('fs'), vm = require('vm'), crypto = require('crypto');
const dir = process.argv[2] || __dirname, seeds = +process.argv[3] || 3, secs = +process.argv[4] || 600;
const src = fs.readFileSync(dir + '/sim.js', 'utf8') + '\n' + fs.readFileSync(dir + '/ai.js', 'utf8') + '\nthis.Sim=Sim;this.AI=AI;';
const ctx = {}; vm.createContext(ctx); vm.runInContext(src, ctx);
const { Sim, AI } = ctx;
// Hashes values only, in creation order, so renaming a field or variable keeps the same hash.
// Who commands what (seats) is bookkeeping, not play, so it is left out: adding it kept the hash.
const SKIP = new Set(['seat', 'seats']);
const hash = sim => {
  const seen = new WeakSet(), out = [];
  const walk = v => {
    if (typeof v === 'function' || v === undefined) return;
    if (v === null || typeof v !== 'object') { out.push(typeof v === 'number' ? v.toPrecision(15) : String(v)); return; }
    if (seen.has(v)) { out.push('#'); return; }
    seen.add(v);
    if (v instanceof Map) { out.push('M'); for (const [k, x] of v) { walk(k); walk(x); } return; }
    if (v instanceof Set) { out.push('S'); for (const x of v) walk(x); return; }
    out.push(Array.isArray(v) || ArrayBuffer.isView(v) ? '[' : '{');
    for (const k of Object.keys(v)) if (!SKIP.has(k)) walk(v[k]);
    out.push(']');
  };
  walk(sim);
  return crypto.createHash('sha1').update(out.join(',')).digest('hex').slice(0, 12);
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
