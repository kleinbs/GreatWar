// Machine gun crews (0.15.0): two trenches face to face, the red one with or without machine guns.
// Measures (1) losses in 120 s of quiet trench-to-trench fire, (2) what a blue over-the-top charge costs and whether it takes the trench.
// node checks15/machine-guns.js [seeds]
const fs = require('fs'), vm = require('vm');
const src = fs.readFileSync(__dirname + '/../sim.js', 'utf8') + '\nthis.Sim=Sim;';
const seeds = +process.argv[2] || 6;
function run(seed, guns) {
  const ctx = {}; vm.createContext(ctx); vm.runInContext(src, ctx);
  const { Sim } = ctx, sim = Sim.create(seed);
  const blueIndex = sim.armies.findIndex(army => army.side === 0), redIndex = sim.armies.findIndex(army => army.side === 1);
  sim.armies.forEach((army, i) => { if (i !== blueIndex && i !== redIndex) { army.alive = false; army.dots.length = 0; } });
  const blue = sim.armies[blueIndex], red = sim.armies[redIndex];
  red.y = blue.y; Sim.orderMove(sim, blue, 1500, blue.y); Sim.orderMove(sim, red, 1600, blue.y);
  if (guns) { sim.points[1] += 500; if (!Sim.fortify(sim, red, 'mg')) throw new Error('could not buy machine guns'); }
  let stage = 0, quietFrom = null, result = { seed };
  for (let t = 0; t < 30 * 600 && sim.winner === null; t++) {
    Sim.step(sim, 1 / 30);
    if (stage === 0 && blue.mode === 'line' && red.mode === 'line' && blue.firing) { Sim.entrench(sim, blue); Sim.entrench(sim, red); stage = 1; }
    if (stage === 1 && blue.entrenched && red.entrenched) { quietFrom = { time: sim.time, blue: blue.lost, red: red.lost }; stage = 2; }
    if (stage === 2 && sim.time - quietFrom.time > 120) {
      result.quietBlueLost = blue.lost - quietFrom.blue; result.quietRedLost = red.lost - quietFrom.red;
      result.before = { blue: blue.lost, red: red.lost };
      Sim.charge(sim, blue); stage = 3;
    }
    if (stage === 3 && Sim.detOf(sim, blue) && Sim.detOf(sim, blue).charge.phase === 'melee') result.reached = true;
    if (stage === 3 && !Sim.detOf(sim, blue)) { stage = 4; break; }
  }
  const taken = !red.alive || !red.entrenched;
  const parties = sim.armies.filter(army => army.parent === blue.id);
  result.chargeBlueLost = result.before ? blue.lost - result.before.blue + parties.reduce((sum, party) => sum + party.lost, 0) : null;
  result.chargeRedLost = result.before ? red.lost - result.before.red : null;
  result.taken = taken;
  return result;
}
for (const guns of [false, true]) {
  const rows = []; for (let seed = 1; seed <= seeds; seed++) rows.push(run(seed, guns));
  const mean = key => (rows.reduce((sum, row) => sum + (row[key] || 0), 0) / rows.length).toFixed(1);
  console.log(guns ? 'red WITH machine guns' : 'red without         ', '| quiet 120 s: blue lost', mean('quietBlueLost'), 'red lost', mean('quietRedLost'),
    '| charge: blue lost', mean('chargeBlueLost'), 'red lost', mean('chargeRedLost'), '| reached the trench', rows.filter(row => row.reached).length + '/' + rows.length, '| trench taken', rows.filter(row => row.taken).length + '/' + rows.length);
}
