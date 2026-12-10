// (Brian 12-10) Your cut-off roads glow red. Checks: at the start of a battle no road is cut; with an enemy army
// put across a road behind your army, the stretch beyond it on your side counts as cut, and roads behind the
// enemy's own lines do not. Usage (from src/): node checks12/cut-roads.js . 1 2 3 4 5
const fs = require('fs'), vm = require('vm');
const dir = process.argv[2], seeds = process.argv.slice(3).map(Number);
const ctx = {}; vm.createContext(ctx); vm.runInContext(fs.readFileSync(dir + '/sim.js', 'utf8') + '\nthis.Sim=Sim;', ctx);
const { Sim } = ctx, C = Sim.C;
let failures = 0, tests = 0;
const fail = (seed, text) => { failures++; console.log('  FAIL seed', seed, text); };
for (const seed of seeds) {
  const sim = Sim.create(seed);
  for (let i = 0; i < 30; i++) Sim.step(sim, 1 / 30);
  const startCut = Sim.cutRoads(sim, 0); tests++;
  if (!startCut || startCut.includes(1)) { fail(seed, 'roads cut at the start: ' + (startCut ? startCut.reduce((a, b) => a + b, 0) : 'none worked out')); continue; }
  // Cut every main road at x = 500 with enemy armies (one per road, the rest parked far off), and put a player army at x = 1100.
  const enemies = sim.armies.filter(army => army.side === 1 && !army.engineer), own = sim.armies.find(army => army.side === 0 && !army.engineer);
  enemies.forEach((enemy, k) => {
    const road = sim.roads[k % sim.roads.length], y = Sim.roadY(road, 500);
    enemy.x = k < sim.roads.length ? 500 : C.W - 300; enemy.y = k < sim.roads.length ? y : C.H / 2;   // the rest hold the enemy's own rear
    enemy.facing = Math.PI; enemy.mode = 'line'; enemy.width = 900; enemy.order = null; enemy.bend = null;
  });
  own.x = 1100; own.y = Sim.roadY(sim.roads[0], 1100); own.mode = 'line'; own.facing = 0; own.width = 300; own.order = null;
  for (const army of sim.armies) { army.body.length = 0; }
  for (let i = 0; i < 30; i++) Sim.step(sim, 1 / 30);
  const cut = Sim.cutRoads(sim, 0), net = sim.net; tests++;
  const near = [], far = [];
  for (let i = 0; i < net.xs.length; i++) if (net.keys[i] === 'm0') { if (Math.abs(net.xs[i] - 1100) < 150) near.push(cut[i]); if (net.xs[i] > C.W - 300) far.push(cut[i]); }
  if (!near.length || near.some(value => !value)) fail(seed, 'road by the cut-off army not marked cut: ' + near.join(''));
  if (far.some(value => value)) fail(seed, 'roads at the enemy\'s edge marked cut: ' + far.join(''));
  const enemyView = Sim.cutRoads(sim, 1); tests++;
  if (enemyView.some((value, i) => value && net.keys[i] === 'm0' && net.xs[i] > 1000 && net.xs[i] < 1200)) fail(seed, 'the enemy sees the player\'s road as its own cut road');
}
console.log('cut roads:', tests - failures + '/' + tests, 'passed');
process.exitCode = failures ? 1 : 0;
