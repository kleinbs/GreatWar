// A battle made with no front must play exactly as before fronts existed. fingerprint.js hashes the tuning block too,
// so any new tuning number changes its hash; this hashes the battle without the tuning block (C) and without the
// settings a map is made from (front, month, land, and the summit list, which is empty off the mountains), so two builds can be compared when only tuning was added.
//   node checks16/same-play.js <dir of the old sim.js and ai.js> <dir of the new ones> [seeds] [seconds]
const fs = require('fs'), vm = require('vm'), crypto = require('crypto');
const [oldDir, newDir] = [process.argv[2], process.argv[3]], seeds = +process.argv[4] || 3, secs = +process.argv[5] || 600;
const load = dir => { const ctx = {}; vm.createContext(ctx); vm.runInContext(fs.readFileSync(dir + '/sim.js', 'utf8') + '\n' + fs.readFileSync(dir + '/ai.js', 'utf8') + '\nthis.Sim=Sim;this.AI=AI;', ctx); return ctx; };
const SKIP = new Set(['C', 'seat', 'seats', 'front', 'month', 'land', 'peaks']); // peaks: the summit list, empty off the mountains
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
const run = ({ Sim, AI }, seed) => {
  const sim = Sim.create(seed), ais = [AI.create(sim, 0), AI.create(sim, 1)], line = [];
  for (let tick = 1; sim.winner === null && tick <= secs * 30; tick++) { for (const ai of ais) AI.update(ai, 1 / 30); Sim.step(sim, 1 / 30); if (tick % (60 * 30) === 0) line.push(hash(sim)); }
  return line.join(' ') + ' final ' + hash(sim);
};
const before = load(oldDir), after = load(newDir);
let differ = 0;
for (let seed = 1; seed <= seeds; seed++) {
  const a = run(before, seed), b = run(after, seed);
  console.log('seed', seed, a === b ? 'same' : 'DIFFERENT', b);
  if (a !== b) differ++;
}
console.log(differ ? differ + ' seed(s) differ' : 'the standard map plays exactly as before');
