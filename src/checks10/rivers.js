// Rivers, streams and bridges (12-08): headless checks of the rules.
// Usage: node checks10/rivers.js   (from src/, after sh build.sh)
const fs = require('fs'), vm = require('vm');
const src = fs.readFileSync(__dirname + '/../sim.js', 'utf8') + '\nthis.Sim=Sim;';
const ctx = {}; vm.createContext(ctx); vm.runInContext(src, ctx);
const { Sim } = ctx, C = Sim.C;
let failures = 0;
const check = (ok, text) => { console.log((ok ? 'ok   ' : 'FAIL ') + text); if (!ok) failures++; };
// Keep one enemy army, parked in a far corner, so the battle is not over; the rest go.
const clearEnemy = sim => {
  const enemies = sim.armies.filter(a => a.side === 1);
  enemies.slice(1).forEach(a => { a.alive = false; a.dots = []; });
  sim.armies = sim.armies.filter(a => a.alive);
  const keep = enemies[0]; keep.x = C.W - 60; keep.y = 40; keep.trail = []; keep.order = null; keep.dots.length = 80;
};
const run = (sim, seconds) => { for (let i = 0; i < seconds * 30 && sim.winner === null; i++) Sim.step(sim, 1 / 30); };

// 1. Map mix over 40 seeds: some dry, some streams only, some rivers only, some both. Every main road crosses a river on a bridge.
const mix = { dry: 0, streams: 0, rivers: 0, both: 0 }; let roadCrossingsWithoutBridge = 0, middleSeed = null, flankSeed = null;
for (let seed = 1; seed <= 40; seed++) {
  const sim = Sim.create(seed), rivers = sim.water.rivers, streams = sim.water.streams;
  mix[rivers && streams ? 'both' : rivers ? 'rivers' : streams ? 'streams' : 'dry']++;
  if (rivers && middleSeed === null && sim.waterways.some(w => w.middle)) middleSeed = seed;
  if (rivers && flankSeed === null && !sim.waterways.some(w => w.middle)) flankSeed = seed;
  for (const road of sim.roads) for (let x = 0; x <= C.W; x += 4) { const y = Sim.roadY(road, x); if (Sim.waterBlocked(sim, x, y)) roadCrossingsWithoutBridge++; }
}
console.log('map mix over 40 seeds', JSON.stringify(mix), 'middle-river seed', middleSeed, 'flank-river seed', flankSeed);
check(mix.dry && mix.streams && mix.rivers && mix.both, 'all four kinds of map occur');
check(roadCrossingsWithoutBridge === 0, 'every main road crosses rivers on a bridge (' + roadCrossingsWithoutBridge + ' wet road points)');

// 2. Marching across the middle river: the route goes over a bridge, never through the water.
{
  const sim = Sim.create(middleSeed);
  const army = sim.armies.find(a => a.side === 0);
  clearEnemy(sim);
  const goal = { x: C.W - 700, y: army.y };
  Sim.orderMove(sim, army, goal.x, goal.y);
  let wet = 0, crossedOn = null, steps = 0;
  for (let i = 0; i < 30 * 400 && army.order; i++) {
    Sim.step(sim, 1 / 30); steps++;
    if (Sim.waterBlocked(sim, army.x, army.y)) wet++;
    if (Sim.waterAt(sim, army.x, army.y) === 2 && !crossedOn) crossedOn = Sim.bridgeNear(sim, army.x, army.y, 40);
  }
  check(wet === 0, 'column never stands in the river (' + wet + ' wet ticks)');
  check(!!crossedOn, 'column crossed the river on a bridge' + (crossedOn ? ' (' + Sim.bridgeName(sim, crossedOn) + ')' : ''));
  check(Sim.dist(army.x, army.y, goal.x, goal.y) < 60, 'column reached the far bank goal (' + Math.round(Sim.dist(army.x, army.y, goal.x, goal.y)) + ' away, ' + Math.round(steps / 30) + ' s)');
}

// 3. With every bridge down, an order across the river stops at the bank, and the army is cut off from supply on the far side.
{
  const sim = Sim.create(middleSeed);
  clearEnemy(sim);
  const army = sim.armies.find(a => a.side === 0);
  for (const bridge of Sim.crossings(sim)) bridge.intact = false;
  sim.netDirty = true;
  Sim.orderMove(sim, army, C.W - 700, army.y);
  run(sim, 400);
  check(!Sim.waterBlocked(sim, army.x, army.y) && army.x < C.W / 2 + 300, 'with the bridges blown the army stops on its own bank (x ' + Math.round(army.x) + ')');
  // Put a second army on the far bank (in reach of an enemy road, not ours): it is cut off.
  const far = sim.armies.find(a => a.side === 0 && a !== army);
  far.x = C.W - 900; far.y = army.y; far.trail = []; far.order = null; Sim.halt(sim, far);
  for (let i = 0; i < 30; i++) Sim.step(sim, 1 / 30);
  const supply = Sim.supplyAt(sim, 0, far.x, far.y);
  check(supply.share === 0, 'an army across the river with every bridge down gets no supply (share ' + supply.share.toFixed(2) + ')');
  for (const bridge of Sim.crossings(sim)) bridge.intact = true;
  sim.netDirty = true; for (let i = 0; i < 30; i++) Sim.step(sim, 1 / 30);
  const again = Sim.supplyAt(sim, 0, far.x, far.y);
  check(again.share > 0, 'with the bridges repaired it is supplied again (share ' + again.share.toFixed(2) + ')');
}

// 4. Engineers blow a bridge, repair it, and float a pontoon bridge.
{
  const sim = Sim.create(middleSeed);
  clearEnemy(sim);
  sim.points[0] = 1000; const engineers = Sim.buy(sim, 0, 'engineers');
  const bridge = Sim.crossings(sim).slice().sort((p, q) => p.x - q.x)[0];
  check(Sim.engineerJob(sim, engineers, 'roadwork', bridge.x, bridge.y), 'engineers take a job to blow ' + Sim.bridgeName(sim, bridge));
  for (let i = 0; i < 30 * 300 && engineers.job; i++) Sim.step(sim, 1 / 30);
  check(!bridge.intact, 'the bridge is blown (t ' + Math.round(sim.time) + ' s)');
  const blownAt = sim.time;
  check(Sim.engineerJob(sim, engineers, 'roadwork', bridge.x, bridge.y) && engineers.job.kind === 'fixBridge', 'engineers take a job to repair it');
  for (let i = 0; i < 30 * 300 && engineers.job; i++) Sim.step(sim, 1 / 30);
  check(bridge.intact, 'the bridge is repaired (' + Math.round(sim.time - blownAt) + ' s)');
  // A pontoon: the river point furthest from any bridge, level with the engineers.
  const river = sim.waterways.find(w => w.kind === 'river');
  let spot = null, best = 0;
  for (const point of river.pts) if (point.y > 200 && point.y < C.H - 200) { const near = Sim.bridgeNear(sim, point.x, point.y, 2000, true); const d = near ? Sim.dist(near.x, near.y, point.x, point.y) : 2000; if (d > best) { best = d; spot = point; } }
  const before = sim.bridges.length, started = sim.time;
  check(Sim.engineerJob(sim, engineers, 'roadwork', spot.x, spot.y) && engineers.job.kind === 'pontoon', 'engineers take a job to float a pontoon at ' + Math.round(spot.x) + ',' + Math.round(spot.y));
  for (let i = 0; i < 30 * 600 && engineers.job; i++) Sim.step(sim, 1 / 30);
  const pontoon = sim.bridges.find(b => b.kind === 'pontoon');
  check(sim.bridges.length === before + 1 && pontoon, 'a pontoon bridge stands (' + Math.round(sim.time - started) + ' s including the march)');
  if (pontoon) check(!Sim.waterBlocked(sim, pontoon.x, pontoon.y), 'men can cross on the pontoon');
}

// 5. Streams: wading costs 70% of the pace; a trench line is cut at a river bank.
{
  let seed = 1, sim; for (; seed < 80; seed++) { sim = Sim.create(seed); if (sim.water.streams) break; }
  const stream = sim.waterways.find(w => w.kind === 'stream'), point = stream.pts.find((p, i) => i > 3 && Sim.inStream(sim, p.x, p.y) && Sim.inStream(sim, p.x - 8, p.y)) || stream.pts[2];
  const dry = Sim.paceAt(sim, point.x + 200, point.y + 200, 1, 0, false), wetPace = Sim.paceAt(sim, point.x - 8, point.y, 1, 0, false);
  check(Sim.inStream(sim, point.x, point.y), 'a stream point is a stream');
  console.log('     pace in stream', wetPace.toFixed(2), 'on dry ground nearby', dry.toFixed(2));
}
{
  const sim = Sim.create(middleSeed);
  const army = sim.armies.find(a => a.side === 0);
  const river = sim.waterways.find(w => w.kind === 'river'), point = river.pts[Math.floor(river.pts.length * 0.3)];
  // Stand a wide line right across the river, facing along it, and dig in.
  army.mode = 'line'; army.trail = []; army.order = null; army.x = point.x - 40; army.y = point.y; army.facing = Math.PI / 2; army.width = 600; army.depth = C.LINE_DEPTH;
  clearEnemy(sim);
  for (let i = 0; i < 60; i++) Sim.step(sim, 1 / 30);
  const wetPoints = army.body.filter(p => Sim.waterBlocked(sim, p.x, p.y)).length;
  check(wetPoints === 0, 'a line laid across a river is cut back to the bank (width now ' + Math.round(army.width) + ', ' + wetPoints + ' points in the water)');
}
// 7. (Brian 12-08) Troops cross on a railway bridge, and engineers can blow it: then no train passes it.
{
  let seed = null;
  for (let s = 1; s <= 40 && seed === null; s++) { const test = Sim.create(s); if (test.bridges.some(b => b.kind === 'rail')) seed = s; }
  const sim = Sim.create(seed);
  clearEnemy(sim);
  const rail = sim.bridges.find(b => b.kind === 'rail');
  check(Sim.crossings(sim).includes(rail) && Sim.bridgeOpen(rail), 'a railway bridge is a crossing men can use (seed ' + seed + ', ' + Sim.bridgeName(sim, rail) + ')');
  for (const bridge of sim.bridges) if (bridge !== rail) bridge.intact = false;
  sim.netDirty = true;
  const army = sim.armies.find(a => a.side === 0 && !a.engineer);
  const [nearEnd, farEnd] = rail.ends.slice().sort((p, q) => p.x - q.x);
  const away = { x: farEnd.x - nearEnd.x, y: farEnd.y - nearEnd.y }, length = Math.hypot(away.x, away.y);
  army.x = nearEnd.x - away.x / length * 120; army.y = nearEnd.y - away.y / length * 120; army.trail = []; army.order = null; Sim.halt(sim, army);
  const goal = { x: farEnd.x + away.x / length * 160, y: farEnd.y + away.y / length * 160 };
  Sim.orderMove(sim, army, goal.x, goal.y);
  let wet = 0; for (let i = 0; i < 150 * 30; i++) { Sim.step(sim, 1 / 30); if (Sim.waterBlocked(sim, army.x, army.y)) wet++; }
  check(Sim.dist(army.x, army.y, goal.x, goal.y) < 80 && wet === 0, 'with only the railway bridge standing, an army marches over it (' + Math.round(Sim.dist(army.x, army.y, goal.x, goal.y)) + ' from the far-bank goal, ' + wet + ' wet ticks)');
  const plan = Sim.planJob(sim, { alive: true, engineer: true, side: 0 }, 'roadwork', rail.x, rail.y);
  check(plan.job && plan.job.kind === 'blowBridge', 'engineers can be ordered to blow the railway bridge (' + (plan.job ? plan.job.kind : plan.why) + ')');
  rail.intact = false; rail.known = [false, false]; sim.netDirty = true;
  check(Sim.waterBlocked(sim, rail.x, rail.y), 'a blown railway bridge no longer carries men');
  // An armoured train sent down the line stops short of the blown bridge.
  const end = rail.y < C.H / 2 ? 0 : C.H, dir = end === 0 ? 1 : -1;
  const train = { id: 999, kind: 'armoured', side: 1, end, dir, y: end, x: 0, hp: C.ARMOURED_HP, alive: true, state: 'moving', stopped: 0, reload: 2, born: sim.time };
  sim.trains.push(train);
  let passed = false; for (let i = 0; i < 200 * 30 && train.alive && !train.gone; i++) { Sim.step(sim, 1 / 30); if ((train.y - rail.y) * dir > 0) passed = true; }
  check(!passed, 'an armoured train never runs over the blown railway bridge');
}

console.log(failures ? failures + ' FAILED' : 'all passed');
