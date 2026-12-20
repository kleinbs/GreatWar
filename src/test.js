const fs = require('fs'), vm = require('vm');
const src = fs.readFileSync(__dirname + '/sim.js', 'utf8') + '\n' + fs.readFileSync(__dirname + '/ai.js', 'utf8') + '\nthis.Sim=Sim;this.AI=AI;';
const ctx = {}; vm.createContext(ctx); vm.runInContext(src, ctx);
const { Sim, AI } = ctx;
const mode = process.argv[2] || 'aivai';
const front = process.argv[3] || undefined;     // optional: western, eastern or italian (the default is the standard map)
const month = +process.argv[4] || undefined;    // optional: 1 to 12 (November to March can bring snow)
for (let seed = 1; seed <= 5; seed++) {
  const sim = Sim.create(seed, { front, month });
  const ais = [AI.create(sim, 1)];
  if (mode === 'aivai') ais.push(AI.create(sim, 0));
  if (mode === 'turtle') sim.armies.filter(a => a.side === 0).forEach(a => Sim.entrench(sim, a));
  if (mode === 'rush') {}
  const t0 = Date.now();
  let bad = false;
  while (sim.winner === null && sim.time < 900) {
    if (mode === 'rush' && Math.floor(sim.time * 30) % 60 === 0) {
      const foes = sim.armies.filter(a => a.alive && a.side === 1);
      sim.armies.filter(a => a.alive && a.side === 0 && a.mode === 'column' && !a.order).forEach(a => { const f = foes[0]; if (f) Sim.orderMove(sim, a, f.x, f.y); });
    }
    for (const ai of ais) AI.update(ai, 1 / 30);
    Sim.step(sim, 1 / 30);
    for (const a of sim.armies) if (a.alive && !(isFinite(a.x) && isFinite(a.y) && isFinite(a.width) && a.dots.every(d => isFinite(d.x) && isFinite(d.y)))) bad = true;
    if (bad) break;
  }
  console.log(mode, 'seed', seed, 'winner', sim.winner, 't', sim.time.toFixed(0), 'blue', Sim.strength(sim, 0), 'red', Sim.strength(sim, 1), bad ? 'NaN!' : '', (Date.now() - t0) + 'ms',
    sim.armies.filter(a => a.alive).map(a => `${a.side}:${a.dots.length}${a.entrenched ? 'E' : a.mode[0]}`).join(' '));
}
