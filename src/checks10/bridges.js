// River battles, computer v computer (or a passive player): who holds the bridges, what the engineers do, and rule breaks.
const fs = require('fs'), vm = require('vm');
// Usage (from the repo root): node src/checks10/bridges.js src aivai 900 1 2 3
const dir = process.argv[2], mode = process.argv[3], secs = +process.argv[4], seeds = process.argv.slice(5).map(Number);
const ctx = {}; vm.createContext(ctx); vm.runInContext(fs.readFileSync(dir + '/sim.js', 'utf8') + '\n' + fs.readFileSync(dir + '/ai.js', 'utf8') + '\nthis.Sim=Sim;this.AI=AI;', ctx);
const { Sim, AI } = ctx;
for (const seed of seeds) {
  const sim = Sim.create(seed); if (!sim.water.rivers) { console.log(seed, 'no river'); continue; }
  const ais = [AI.create(sim, 1)]; if (mode === 'aivai') ais.push(AI.create(sim, 0));
  if (mode === 'turtle') sim.armies.filter(a => a.side === 0).forEach(a => Sim.entrench(sim, a));
  let wet = 0, wetLine = 0, nan = false; const snaps = []; const t0 = Date.now();
  for (let i = 0; i < secs * 30 && sim.winner === null; i++) {
    for (const ai of ais) AI.update(ai, 1 / 30);
    Sim.step(sim, 1 / 30);
    if (i % 30 === 0) for (const a of sim.armies) if (a.alive) {
      if (!isFinite(a.x) || !isFinite(a.y)) nan = true;
      if (Sim.waterBlocked(sim, a.x, a.y)) wet++;
      if (a.mode === 'line' && a.body.some(p => Sim.waterBlocked(sim, p.x, p.y))) wetLine++;
    }
    if (i % (300 * 30) === 0 && i) snaps.push(Math.round(sim.time) + 's:' + Sim.crossings(sim).map(b => (b.intact ? '' : 'x') + (b.owner < 0 ? '-' : b.owner)).join(''));
  }
  const ev = sim.events.map(e => e.text);
  const count = re => ev.filter(t => re.test(t)).length;
  console.log(mode, 'seed', seed, sim.waterways.some(w => w.middle) ? 'middle' : 'flank', 'bridges', Sim.crossings(sim).length, 'winner', sim.winner, 't', Math.round(sim.time), 'blue', Sim.strength(sim, 0), 'red', Sim.strength(sim, 1),
    '| taken', count(/side has taken /), 'blown', count(/has blown/), 'repaired', count(/has repaired the/), 'pontoons', count(/pontoon bridge across/),
    '| end owners', Sim.crossings(sim).map(b => (b.intact ? '' : 'x') + (b.owner < 0 ? '-' : b.owner)).join(''), '| snaps', snaps.join(' '), '| wet ticks', wet, 'wet lines', wetLine, nan ? 'NaN!' : '', (Date.now() - t0) + 'ms');
}
