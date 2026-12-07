// A blue army out on a wide flank behind the red line is cut off; an engineer road out to it restores its supply.
const fs = require('fs'), vm = require('vm');
const dir = process.argv[2] || require('path').join(__dirname, '..');
const ctx = {}; vm.createContext(ctx); vm.runInContext(fs.readFileSync(dir + '/sim.js', 'utf8') + '\nthis.Sim=Sim;', ctx);
const { Sim } = ctx, C = Sim.C;
const sim = Sim.create(Number(process.argv[3] || 5));
const step = secs => { for (let i = 0; i < secs * 30; i++) Sim.step(sim, 1 / 30); };
const put = (army, x, y) => { const dx = x - army.x, dy = y - army.y; army.x = x; army.y = y; army.order = null; army.entering = false; army.trail = army.trail.map(p => ({ x: p.x + dx, y: p.y + dy })); army.dots.forEach(d => { d.x += dx; d.y += dy; }); };
const reds = sim.armies.filter(a => a.side === 1), blues = sim.armies.filter(a => a.side === 0);
// Red sits across every main road at x 1800; the rest of red stays out of the way in the south-east corner.
sim.roads.forEach((road, i) => { put(reds[i], 1800, Sim.roadY(road, 1800)); });
for (let i = sim.roads.length; i < reds.length; i++) put(reds[i], 3000, 1850 - i * 30);
blues.forEach((a, i) => put(a, 200, 300 + i * 400));
const flank = blues[0]; put(flank, 2500, 120);
step(3);
console.log('roads', sim.roads.map(r => Math.round(Sim.roadY(r, 1800))), 'flank share before', flank.supplyShare);
sim.points[0] = 1000;
const eng = Sim.buy(sim, 0, 'engineers'); put(eng, 900, 150);
step(1);
let near = null, best = 1e9; for (let i = 0; i < sim.net.xs.length; i++) { if (sim.net.xs[i] > 1300) continue; const d = Math.hypot(sim.net.xs[i] - 1000, sim.net.ys[i] - 120); if (d < best) { best = d; near = { x: sim.net.xs[i], y: sim.net.ys[i] }; } }
const why = Sim.cantJob(sim, eng, 'road', near.x, near.y, 2350, 100);
console.log('start', Math.round(near.x), Math.round(near.y), 'why', why);
const t0 = sim.time;
console.log('leg 1', Sim.engineerJob(sim, eng, 'road', near.x, near.y, 1250, 90));
for (let k = 0; k < 60 && eng.alive && eng.job; k++) step(5);
const head = sim.lanes.find(l => l.kind === 'engineer').pts.slice(-1)[0];
console.log('leg 2', Sim.cantJob(sim, eng, 'road', head.x, head.y, 2350, 90), Sim.engineerJob(sim, eng, 'road', head.x, head.y, 2350, 90));
for (let k = 0; k < 80 && eng.alive && eng.job; k++) step(5);
console.log('road took', Math.round(sim.time - t0), 's, eng alive', eng.alive, 'lane', sim.lanes.filter(l => l.kind === 'engineer').map(l => Math.floor(l.built) + '/' + l.pts.length));
step(1);
console.log('flank share after', flank.supplyShare, 'roads', flank.roads.length);
const before = flank.dots.length; flank.dots.splice(0, 60);
const t1 = sim.nextReinf; step(t1 - sim.time + 25);
console.log('dots after one convoy', flank.dots.length, '(was', before - 60, ')');
// Red engineers break the new road: supply drops to half.
const lane = sim.lanes.find(l => l.kind === 'engineer'), mid = lane.pts[Math.floor(lane.pts.length / 2)];
sim.points[1] = 1000; const redEng = Sim.buy(sim, 1, 'engineers'); put(redEng, mid.x + 100, mid.y + 60);
console.log('red break', Sim.engineerJob(sim, redEng, 'roadwork', mid.x, mid.y));
for (let k = 0; k < 20 && redEng.job; k++) step(5);
step(1);
console.log('breaks', sim.breaks.length, 'flank share after break', flank.supplyShare);
put(redEng, 3100, 1900); step(2);
console.log('red engineers gone: flank share', flank.supplyShare);
