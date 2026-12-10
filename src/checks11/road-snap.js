// Engineer roads snap onto bridges and roads (Brian 12-10: "It's hard to connect roads to bridges").
// For each river map: (1) a road dragged to near a road bridge ends on the bridge's end and joins the network across it;
// (2) a road dragged to near a pontoon ends on the pontoon and joins it; (3) a road dragged onto open river with no
// bridge stops on the bank instead of jumping the water. Usage (from src/): node checks11/road-snap.js . 1 2 3 7 22
const fs = require('fs'), vm = require('vm');
const dir = process.argv[2], seeds = process.argv.slice(3).map(Number);
const ctx = {}; vm.createContext(ctx); vm.runInContext(fs.readFileSync(dir + '/sim.js', 'utf8') + '\nthis.Sim=Sim;', ctx);
const { Sim } = ctx, C = Sim.C;
let failures = 0;
const fail = (seed, text) => { failures++; console.log('  FAIL seed', seed, text); };
// Is there a route along the road network from node a to node b?
const joined = (net, a, b) => { const seen = new Set([a]), todo = [a]; while (todo.length) { const n = todo.pop(); if (n === b) return true; for (const m of net.links[n]) if (!seen.has(m)) { seen.add(m); todo.push(m); } } return false; };
const nodeAt = (net, x, y) => { let best = -1, bestDist = 3; for (let i = 0; i < net.xs.length; i++) { const d = Math.hypot(net.xs[i] - x, net.ys[i] - y); if (d < bestDist) { bestDist = d; best = i; } } return best; };
// A stretch of road over a river away from any standing bridge (a road smoothed round a bridge may brush the water beside its deck).
const wetJump = points => points.some((point, i) => { if (!i) return false; const from = points[i - 1]; for (let t = 0; t <= 1; t += 0.25) { const x = from.x + (point.x - from.x) * t, y = from.y + (point.y - from.y) * t; if (Sim.waterBlocked(sim, x, y) && !Sim.crossings(sim).some(bridge => bridge.intact && Math.hypot(bridge.x - x, bridge.y - y) < bridge.length / 2 + 50)) return true; } return false; });
let sim;
for (const seed of seeds) {
  sim = Sim.create(seed); if (!sim.water.rivers) { console.log('seed', seed, 'no river'); continue; }
  sim.points[0] = 1000; let engineer = Sim.buy(sim, 0, 'engineers');
  // No computer player: the enemy stands still. A company lost to its fire is replaced.
  const fresh = () => { if (!engineer.alive) { sim.points[0] = 1000; engineer = Sim.buy(sim, 0, 'engineers'); for (let i = 0; i < 30; i++) Sim.step(sim, 1 / 30); } return engineer; };
  if (!engineer) { fail(seed, 'could not get engineers'); continue; }
  for (let i = 0; i < 30; i++) Sim.step(sim, 1 / 30);
  let bridgeTests = 0, bridgeSnaps = 0;
  // (1) Road bridges: start on a dry road point 250-500 from the bridge on one bank, drop 60-110 off the end of the deck.
  for (const bridge of Sim.crossings(sim).filter(other => other.kind === 'road')) for (const end of bridge.ends) {
    const outX = (end.x - bridge.x), outY = (end.y - bridge.y), length = Math.hypot(outX, outY) || 1;
    const drop = { x: end.x + outX / length * 50 + outY / length * 50, y: end.y + outY / length * 50 - outX / length * 50 };
    if (Sim.waterAt(sim, drop.x, drop.y) || Sim.bridgeNear(sim, drop.x, drop.y, 200) !== bridge) continue;
    let start = null;
    for (let i = 0; i < sim.net.xs.length && !start; i++) { const d = Math.hypot(sim.net.xs[i] - drop.x, sim.net.ys[i] - drop.y); if (d > 260 && d < 500 && !Sim.waterBetween(sim, sim.net.xs[i], sim.net.ys[i], drop.x, drop.y) && Math.hypot(sim.net.xs[i] - bridge.x, sim.net.ys[i] - bridge.y) > 300) start = { x: sim.net.xs[i], y: sim.net.ys[i] }; }
    if (!start) continue;
    const plan = Sim.planJob(sim, fresh(), 'road', start.x, start.y, drop.x, drop.y);
    if (!plan.job) continue;
    bridgeTests++;
    const last = plan.job.points[plan.job.points.length - 1];
    if (plan.job.snap && plan.job.snap.bridgeId === bridge.id && Math.hypot(last.x - end.x, last.y - end.y) < 5) bridgeSnaps++;
    else fail(seed, 'road dropped beside ' + bridge.name + ' end did not snap to it (snap ' + JSON.stringify(plan.job.snap) + ' last ' + Math.round(last.x) + ',' + Math.round(last.y) + ' end ' + Math.round(end.x) + ',' + Math.round(end.y) + ' short ' + plan.job.short + ' blocked ' + Sim.waterBlocked(sim, end.x, end.y) + ')');
    if (wetJump(plan.job.points)) fail(seed, 'snapped road crosses water: ' + plan.job.points.filter((point, i) => i && wetJump([plan.job.points[i - 1], point])).map(point => Math.round(point.x) + ',' + Math.round(point.y)).join(' ') + ' bridge ' + bridge.name + ' at ' + Math.round(bridge.x) + ',' + Math.round(bridge.y) + ' intact ' + bridge.intact);
  }
  // (2) A pontoon: float one well away from other bridges, then drag a road to near its far end.
  let pontoonResult = 'no spot';
  for (let k = 0; k < 400 && pontoonResult === 'no spot'; k++) {
    const x = 200 + (k * 397) % (C.W - 400), y = 200 + (k * 613) % (C.H - 400);
    if (Sim.waterAt(sim, x, y) !== 2 || x > C.W * 0.45) continue;
    const plan = Sim.planJob(sim, fresh(), 'roadwork', x, y);
    if (!plan.job || plan.job.kind !== 'pontoon') continue;
    const bridgesBefore = sim.bridges.length;
    Sim.engineerJob(sim, engineer, 'roadwork', x, y);
    for (let i = 0; i < 30 * 900 && sim.bridges.length === bridgesBefore && engineer.alive; i++) Sim.step(sim, 1 / 30);
    const pontoon = sim.bridges[sim.bridges.length - 1];
    if (!pontoon || pontoon.kind !== 'pontoon') { pontoonResult = 'not built'; fail(seed, 'pontoon not built'); break; }
    for (let i = 0; i < 30; i++) Sim.step(sim, 1 / 30);
    // Drop near each end in turn, starting from a road point on that end's bank.
    let ok = 0, tried = 0;
    for (const end of pontoon.ends) {
      const outX = end.x - pontoon.x, outY = end.y - pontoon.y, length = Math.hypot(outX, outY) || 1;
      const drop = { x: end.x + outX / length * 70, y: end.y + outY / length * 70 };
      if (Sim.waterAt(sim, drop.x, drop.y)) continue;
      let start = null;
      for (let i = 0; i < sim.net.xs.length && !start; i++) { const d = Math.hypot(sim.net.xs[i] - drop.x, sim.net.ys[i] - drop.y); if (d > 260 && d < 700 && !Sim.waterBetween(sim, sim.net.xs[i], sim.net.ys[i], drop.x, drop.y) && Math.hypot(sim.net.xs[i] - pontoon.x, sim.net.ys[i] - pontoon.y) > 250) start = { x: sim.net.xs[i], y: sim.net.ys[i] }; }
      if (!start) continue;
      tried++;
      const startNode = nodeAt(sim.net, start.x, start.y);
      if (!Sim.engineerJob(sim, fresh(), 'road', start.x, start.y, drop.x, drop.y)) { fail(seed, 'road to pontoon refused: ' + Sim.cantJob(sim, engineer, 'road', start.x, start.y, drop.x, drop.y)); continue; }
      const job = engineer.job;
      if (!job.snap || job.snap.bridgeId !== pontoon.id) { fail(seed, 'road to pontoon did not snap'); continue; }
      for (let i = 0; i < 30 * 600 && engineer.job === job && engineer.alive; i++) Sim.step(sim, 1 / 30);
      if (!engineer.alive) { tried--; console.log('  seed', seed, 'engineers lost to enemy fire while building; not counted'); continue; }
      for (let i = 0; i < 30; i++) Sim.step(sim, 1 / 30);
      const otherEnd = pontoon.ends[pontoon.ends[0] === end ? 1 : 0];
      const farNode = nodeAt(sim.net, otherEnd.x, otherEnd.y);
      if (startNode >= 0 && farNode >= 0 && joined(sim.net, startNode, farNode)) ok++;
      else fail(seed, 'road built to pontoon end does not reach across it (start ' + startNode + ', far ' + farNode + ')');
    }
    pontoonResult = ok + '/' + tried + ' joined';
  }
  // (3) Open river, no bridge near: the road stops at the bank.
  let riverResult = 'no spot';
  for (let k = 0; k < 400 && riverResult === 'no spot'; k++) {
    const x = 150 + (k * 211) % (C.W - 300), y = 150 + (k * 331) % (C.H - 300);
    if (Sim.waterAt(sim, x, y) !== 2 || Sim.bridgeNear(sim, x, y, 400, true)) continue;
    let start = null;
    for (let i = 0; i < sim.net.xs.length && !start; i++) { const d = Math.hypot(sim.net.xs[i] - x, sim.net.ys[i] - y); if (d > 300 && d < 600 && !Sim.waterAt(sim, sim.net.xs[i], sim.net.ys[i])) start = { x: sim.net.xs[i], y: sim.net.ys[i] }; }
    if (!start) continue;
    const plan = Sim.planJob(sim, fresh(), 'road', start.x, start.y, x, y);
    if (!plan.job) { riverResult = 'refused: ' + plan.why; continue; }
    if (wetJump(plan.job.points)) fail(seed, 'road to open river jumps the water');
    const last = plan.job.points[plan.job.points.length - 1];
    if (Sim.waterBlocked(sim, last.x, last.y)) fail(seed, 'road to open river ends in the water');
    riverResult = (plan.job.short ? 'stops short' : 'reaches') + ' ' + Math.round(Math.hypot(last.x - x, last.y - y)) + ' from the drop';
  }
  console.log('seed', seed, '| road bridges', bridgeSnaps + '/' + bridgeTests, 'snapped | pontoon', pontoonResult, '| open river', riverResult);
}
console.log(failures ? failures + ' FAILURES' : 'all passed');
