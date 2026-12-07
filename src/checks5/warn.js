// Warning lead time: for each zero hour, the last "attack may be coming" warning to the target before it. args: seeds T
const { Sim, AI } = require('./lib');
const seeds = (process.argv[2] || '1').split(',').map(Number), T = +process.argv[3] || 1200;
for (const seed of seeds) {
  const sim = Sim.create(seed * 7 + 3), ais = [AI.create(sim, 0), AI.create(sim, 1)];
  const zeros = [], warns = []; let ev = 0; const seenZero = new Set();
  while (sim.winner === null && sim.time < T) {
    for (const ai of ais) AI.update(ai, 1 / 30); Sim.step(sim, 1 / 30);
    for (const p of sim.plans) if (p.phase === 'assault' && !seenZero.has(p.id)) { seenZero.add(p.id); zeros.push({ t: sim.time, target: p.target, b: p.barrage }); }
    for (; ev < sim.events.length; ev++) { const e = sim.events[ev]; if (e.conc) warns.push({ t: e.t, name: e.text.split(' is under')[0] }); }
  }
  const nameOf = id => sim.armies.find(a => a.id === id).name;
  let warned = 0, leads = [];
  for (const z of zeros) {
    const w = warns.filter(w => w.name === nameOf(z.target) && w.t <= z.t && z.t - w.t < 330).pop();
    if (w) { warned++; leads.push(Math.round(z.t - w.t) + z.b[0]); } else leads.push('none' + z.b[0]);
  }
  const followed = warns.filter(w => zeros.some(z => nameOf(z.target) === w.name && z.t >= w.t && z.t - w.t < 200)).length;
  console.log('seed', seed, 'zero hours', zeros.length, 'warned', warned, 'leads', leads.join(','), '| warnings', warns.length, 'followed by an attack', followed, '| armies', [0, 1].map(s => sim.armies.filter(a => a.alive && a.side === s && !a.parent).length).join('/'));
}
