const fs = require('fs'), vm = require('vm');
const src = fs.readFileSync(__dirname + '/sim.js', 'utf8') + '\nthis.Sim=Sim;';
const ctx = {}; vm.createContext(ctx); vm.runInContext(src, ctx);
const { Sim } = ctx;
const sim = Sim.create(3);
// keep one army a side, face to face
const W = process.argv[2] === 'win';
const bi = W ? 0 : 1, ri = W ? 7 : 4;
sim.armies.forEach((a, i) => { if (i !== bi && i !== ri && !(W && i === 5)) { a.alive = false; a.dots.length = 0; } });
const b = sim.armies[bi], r = sim.armies[ri];
r.y = b.y; Sim.orderMove(sim, b, 1500, b.y); Sim.orderMove(sim, r, 1600, b.y);
let st = 0, log = [];
for (let t = 0; t < 30 * 240 && sim.winner === null; t++) {
  Sim.step(sim, 1 / 30);
  if (st === 0 && b.mode === 'line' && r.mode === 'line' && b.firing) { Sim.entrench(sim, b); Sim.entrench(sim, r); st = 1; }
  if (st === 1 && b.entrenched && r.entrenched) { log.push(['charge', Sim.charge(sim, b), b.dots.length, r.dots.length, b.nearDist | 0]); st = 2; }
  const D = Sim.detOf(sim, b);
  if (st >= 2 && t % 60 === 0) log.push(D ? [D.charge.phase, +D.charge.morale.toFixed(2), 'party', D.dots.length, 'home', b.dots.length, 'red', r.dots.length, 'trench', r.trench.toFixed(2)] : ['home', b.entrenched, b.dots.length, r.dots.length, b.x | 0, r.x | 0, (b.facing % 6.283).toFixed(2), r.alive, 'trench', r.trench.toFixed(2)]);
  if (st === 2 && !D) st = 3;
  if (st === 3 && log.length > 40) break;
}
console.log('st', st, b.mode, r.mode, b.firing, b.alive, r.alive, b.nearDist|0, sim.winner, sim.time|0);
console.log(log.slice(0, 30).map(x => x.join(' ')).join('\n'));
