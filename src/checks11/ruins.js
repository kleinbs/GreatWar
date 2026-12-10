// Ruined towns give cover (Brian 12-10): headless checks of the rules.
// Usage: node checks11/ruins.js   (from src/, after sh build.sh)
const fs = require('fs'), vm = require('vm');
const src = fs.readFileSync(__dirname + '/../sim.js', 'utf8') + '\nthis.Sim=Sim;';
const ctx = {}; vm.createContext(ctx); vm.runInContext(src, ctx);
const { Sim } = ctx, C = Sim.C;
let failures = 0;
const check = (ok, text) => { console.log((ok ? 'ok   ' : 'FAIL ') + text); if (!ok) failures++; };
const run = (sim, seconds) => { for (let i = 0; i < seconds * 30 && sim.winner === null; i++) Sim.step(sim, 1 / 30); };

// 1. Buildings are in the rules from the start, and a shell brings one down.
{
  const sim = Sim.create(7), town = sim.towns[0], houses = Sim.townLayout(sim, town).houses;
  check(houses.length > 10 && houses.every(house => !house.ruined), 'town has ' + houses.length + ' standing buildings at the start');
  const target = houses[0];
  Sim.shellBuildings(sim, target.x, target.y);
  check(target.ruined && Sim.ruinsAt(sim, target.x, target.y) > 0, 'a shell on a building brings it down and leaves rubble (' + Sim.ruinsAt(sim, target.x, target.y).toFixed(2) + ')');
  const other = houses.find(house => !house.ruined && house !== target), nearX = other.x + Math.cos(other.a) * (other.w / 2 + C.RUBBLE_NEAR - 4), nearY = other.y + Math.sin(other.a) * (other.w / 2 + C.RUBBLE_NEAR - 4);
  const hitsBefore = other.hits; Sim.shellBuildings(sim, nearX, nearY);
  check(other.hits === hitsBefore + 1 || other.ruined, 'a near miss counts as one hit');
}

// 2. Two lines trade fire, one standing in a town. With the town in ruins it loses fewer men than with the town standing.
function duel(ruined, dig) {
  const sim = Sim.create(7), town = sim.towns.slice().sort((p, q) => Sim.townLayout(sim, q).houses.length - Sim.townLayout(sim, p).houses.length)[0];
  const blue = sim.armies.find(a => a.side === 0), red = sim.armies.find(a => a.side === 1);
  sim.armies = [blue, red]; sim.guns = []; sim.planes = [];
  blue.dots.length = 120; red.dots.length = 120;           // small armies: a line about as wide as the town
  for (const [army, x] of [[blue, town.x], [red, town.x + 220]]) { army.x = x; army.y = town.y; army.order = null; army.entering = false; army.trail = []; for (const dot of army.dots) { dot.x = x; dot.y = town.y; } }
  run(sim, 8);
  if (ruined) for (const house of Sim.townLayout(sim, town).houses) Sim.shellBuildings(sim, house.x, house.y);
  if (dig) { Sim.entrench(sim, blue); Sim.entrench(sim, red); run(sim, 25); }
  run(sim, 5);
  const start = sim.stats.lost[0].men, redStart = sim.stats.lost[1].men;
  run(sim, 60);
  return { lost: sim.stats.lost[0].men - start, redLost: sim.stats.lost[1].men - redStart, rubble: blue.rubble || 0, width: Math.round(blue.width), mode: blue.mode + (blue.entrenched ? ' dug in' : '') };
}
for (const dig of [false, true]) {
  const open = duel(false, dig), ruins = duel(true, dig);
  console.log(dig ? 'dug in:' : 'in the open:', 'standing town', JSON.stringify(open), 'ruined town', JSON.stringify(ruins));
  check(open.rubble === 0 && ruins.rubble > 0.4, 'the line in the ruined town stands in rubble (' + ruins.rubble.toFixed(2) + ')');
  check(ruins.lost < open.lost * 0.9, (dig ? 'dug in' : 'in the open') + ': fewer losses among the ruins (' + ruins.lost + ' vs ' + open.lost + ')');
}
console.log(failures ? failures + ' failed' : 'all passed');
