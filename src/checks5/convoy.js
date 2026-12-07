// Computer v computer: shell convoys sent, delivered, lost; tracks worn; time with batteries out of shells.
const { Sim, AI } = require('./lib'); const C = Sim.C;
const seed = +process.argv[2] || 1, T = +process.argv[3] || 900;
const sim = Sim.create(seed), ais = [AI.create(sim, 0), AI.create(sim, 1)];
let sent = 0, empty = 0, gunT = 0, fired = 0; const seen = new Set(); const t0 = Date.now();
while (sim.winner === null && sim.time < T) {
  for (const ai of ais) AI.update(ai, 1 / 30); Sim.step(sim, 1 / 30);
  for (const c of sim.convoys) if (!seen.has(c.id)) { seen.add(c.id); sent++; }
  for (const g of sim.guns) if (g.alive && g.state === 'deployed') { gunT += 1 / 30; if (g.ammo < 1) empty += 1 / 30; }
}
const Tr = sim.track, lost = sim.events.filter(e => /shell convoy/.test(e.text)).length;
console.log('seed', seed, 't', sim.time | 0, 'convoys sent', sent, 'lost', lost, 'tracks', Tr.cells.filter(k => Tr.w[k] >= C.TRACK_WEAR).length, 'well-worn', Tr.cells.filter(k => Tr.w[k] >= C.TRACK_FULL).length, 'deployed gun-min', (gunT / 60).toFixed(1), 'out of shells', (100 * empty / Math.max(1, gunT)).toFixed(1) + '%', 'ms', Date.now() - t0);
