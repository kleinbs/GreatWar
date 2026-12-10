// (Brian 12-10) Roads snap onto roads: a road dropped near another road ends on it (snapRoadEnd), and a road laid
// across another road now meets it where they cross. For pairs of roads on each map, lay a road from one that runs
// 200 past the other and check the network links the two at the crossing. Usage (from src/): node checks12/road-cross.js . 1 2 3 4 5
const fs = require('fs'), vm = require('vm');
const dir = process.argv[2], seeds = process.argv.slice(3).map(Number);
const ctx = {}; vm.createContext(ctx); vm.runInContext(fs.readFileSync(dir + '/sim.js', 'utf8') + '\nthis.Sim=Sim;', ctx);
const { Sim } = ctx;
let tests = 0, linked = 0, dropTests = 0, dropSnaps = 0;
const cross = (a, b, c, d) => { const den = (b.x - a.x) * (d.y - c.y) - (b.y - a.y) * (d.x - c.x); if (Math.abs(den) < 1e-9) return false; const t = ((c.x - a.x) * (d.y - c.y) - (c.y - a.y) * (d.x - c.x)) / den, u = ((c.x - a.x) * (b.y - a.y) - (c.y - a.y) * (b.x - a.x)) / den; return t >= 0 && t <= 1 && u >= 0 && u <= 1; };
for (const seed of seeds) {
  const sim = Sim.create(seed); sim.points[0] = 2000; const engineer = Sim.buy(sim, 0, 'engineers');
  for (let i = 0; i < 30; i++) Sim.step(sim, 1 / 30);
  const net = sim.net, byKey = {};
  net.xs.forEach((x, i) => { (byKey[net.keys[i]] = byKey[net.keys[i]] || []).push(i); });
  const keys = Object.keys(byKey);
  for (const fromKey of keys) for (const toKey of keys) {
    if (fromKey === toKey) continue;
    let pair = null;
    for (const a of byKey[fromKey]) { for (const b of byKey[toKey]) { const d = Math.hypot(net.xs[a] - net.xs[b], net.ys[a] - net.ys[b]); if (d > 350 && d < 600 && !Sim.waterBetween(sim, net.xs[a], net.ys[a], net.xs[b], net.ys[b])) { pair = [a, b]; break; } } if (pair) break; }
    if (!pair) continue;
    const [a, b] = pair, dx = net.xs[b] - net.xs[a], dy = net.ys[b] - net.ys[a], length = Math.hypot(dx, dy);
    // Dropped 70 short of the other road: it snaps onto a road (or a bridge on it).
    const near = Sim.planJob(sim, engineer, 'road', net.xs[a], net.ys[a], net.xs[b] - dx / length * 70, net.ys[b] - dy / length * 70);
    if (near.job) { dropTests++; if (near.job.snap) dropSnaps++; }
    // Dropped 200 past it: the new road crosses it.
    const over = Sim.planJob(sim, engineer, 'road', net.xs[a], net.ys[a], net.xs[b] + dx / length * 200, net.ys[b] + dy / length * 200);
    if (!over.job || over.job.snap) continue;
    const points = over.job.points;
    // Only roads that really cross the other road away from any river.
    const other = byKey[toKey];
    if (!points.some((point, i) => i && other.some(j => net.links[j].some(m => net.keys[m] === toKey && cross(points[i - 1], point, { x: net.xs[j], y: net.ys[j] }, { x: net.xs[m], y: net.ys[m] }))))) continue;
    if (points.some(point => Sim.waterAt(sim, point.x, point.y))) continue;
    const lastPoint = points[points.length - 1]; if (lastPoint.x < 60 || lastPoint.y < 60 || lastPoint.x > Sim.C.W - 60 || lastPoint.y > Sim.C.H - 60) continue;   // clamped at the map edge
    const saved = { lanes: sim.lanes.slice(), nextLane: sim.nextLane };
    const lane = { id: sim.nextLane++, kind: 'engineer', side: 0, pts: points, built: points.length, joinEnd: true };
    sim.lanes.push(lane); sim.netDirty = true; Sim.step(sim, 1 / 30);
    tests++;
    const laneKey = 'l' + lane.id, net2 = sim.net;
    let ok = false;
    for (let i = 0; i < net2.xs.length && !ok; i++) if (net2.keys[i] === laneKey) for (const j of net2.links[i]) if (net2.keys[j] === toKey && Math.hypot(net2.xs[i] - net2.xs[j], net2.ys[i] - net2.ys[j]) < 60 && Math.hypot(net2.xs[i] - points[points.length - 1].x, net2.ys[i] - points[points.length - 1].y) > 60) ok = true;
    if (ok) linked++; else console.log('  FAIL seed', seed, fromKey, '->', toKey, 'crossing not joined', points.length, JSON.stringify(points.slice(-3).map(p=>[Math.round(p.x),Math.round(p.y)])), 'bridge', !!Sim.bridgeNear(sim, net.xs[b], net.ys[b], 150), 'broken', net2.broken.some((v,i)=>v&&net2.keys[i]===toKey));
    sim.lanes = saved.lanes; sim.nextLane = saved.nextLane; sim.netDirty = true; Sim.step(sim, 1 / 30);
  }
}
console.log('roads dropped near a road snap:', dropSnaps + '/' + dropTests, '· roads laid across a road join it:', linked + '/' + tests);
process.exitCode = linked === tests ? 0 : 1;
