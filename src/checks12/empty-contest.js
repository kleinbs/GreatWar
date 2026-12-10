// (Playtest 18) A contested town or depot that both sides walk out of goes back to its last holder after CONTEST_DELAY
// instead of staying contested, paying nobody, for ever. Usage (from src/): node checks12/empty-contest.js . 1 2 3 4 5
const fs = require('fs'), vm = require('vm');
const dir = process.argv[2], seeds = process.argv.slice(3).map(Number);
const ctx = {}; vm.createContext(ctx); vm.runInContext(fs.readFileSync(dir + '/sim.js', 'utf8') + '\nthis.Sim=Sim;', ctx);
const { Sim, C } = { Sim: ctx.Sim, C: ctx.Sim.C };
let tests = 0, passed = 0;
for (const seed of seeds) {
  const sim = Sim.create(seed);
  for (const place of sim.towns.concat(sim.depots.filter(depot => depot.town == null))) {
    const empty = !sim.armies.some(army => army.alive && army.dots.some(dot => Math.hypot(dot.x - place.x, dot.y - place.y) < 700));
    if (!empty) continue;
    const holder = place.owner; place.contested = true; tests++;
    for (let i = 0; i < 30 * (C.CONTEST_DELAY + 3); i++) Sim.step(sim, 1 / 30);
    if (!place.contested && place.owner === holder) passed++; else console.log('  FAIL seed', seed, place.name, 'still contested', place.contested, 'owner', place.owner, 'was', holder);
  }
}
console.log('empty contested places handed back:', passed + '/' + tests);
process.exitCode = passed === tests ? 0 : 1;
