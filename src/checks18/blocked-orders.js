// (Playtest of the fronts, 12-19) A march-and-dig order to a spot on a cliff or out in a river must not leave the
// column standing at the edge for good: it stops at the bank or the cliff's foot and digs in there.
//   node checks18/blocked-orders.js [dir] [orders]
const fs = require('fs'), vm = require('vm');
const dir = process.argv[2] || '.', orders = +process.argv[3] || 40;
const ctx = {}; vm.createContext(ctx); vm.runInContext(fs.readFileSync(dir + '/sim.js', 'utf8') + '\nthis.Sim=Sim;', ctx);
const { Sim } = ctx, C = Sim.C;
let stuck = 0, tried = 0;
for (const front of ['italian', undefined]) for (let seed = 1; seed <= 4; seed++) {
  for (let k = 0; k < orders / 8; k++) {
    const sim = Sim.create(seed, { front }), army = sim.armies[(k * 3) % sim.armies.length];
    // a blocked spot somewhere ahead of the army, toward the middle of the map
    let spot = null;
    for (let tries = 0; tries < 4000 && !spot; tries++) { const x = 500 + sim.rand() * (C.W - 1000), y = 100 + sim.rand() * (C.H - 200); if (Sim.waterAt(sim, x, y) >= 2 && Sim.dist(x, y, army.x, army.y) < 600 && Sim.dist(x, y, army.x, army.y) > 150) spot = { x, y }; }
    if (!spot) continue;
    Sim.orderMove(sim, army, spot.x, spot.y, true); tried++;
    for (let i = 0; i < 30 * 300 && army.mode === 'column' && sim.winner === null; i++) Sim.step(sim, 1 / 30);
    if (army.mode === 'column') { stuck++; console.log('stuck:', front || 'standard', 'seed', seed, 'army at', army.x | 0, army.y | 0, 'sent to', spot.x | 0, spot.y | 0); }
  }
}
console.log('orders to a cliff or river', tried, 'still in column after 5 minutes', stuck);
console.log(stuck ? stuck + ' problem(s)' : 'no problems');
