// Isolated trench: a planned offensive against the same attack run by hand (guns shell the trench, then charge).
// args none. Each case 6 seeds. case: [attackers, defenders, trench, wire, bunker, guns, barrage, two attacking armies]
const { Sim } = require('./lib'); const C = Sim.C;
function setup(seed, nb, nr, tr, wire, bunker, guns, two) {
  const sim = Sim.create(seed);
  const keepB = two ? [0, 1] : [1], bs = sim.armies.filter(a => a.side === 0), rs = sim.armies.filter(a => a.side === 1);
  sim.armies.forEach(a => { if (!(keepB.map(i => bs[i]).includes(a) || a === rs[0])) { a.alive = false; a.dots.length = 0; } });
  sim.hills = []; if (sim.forest) sim.forest.d.fill(0);
  const B = keepB.map(i => bs[i]), r = rs[0]; sim.armies = sim.armies.filter(a => a.alive);
  const place = (a, x, y, f, n) => { a.x = x; a.y = y; a.mode = 'line'; a.facing = f; a.heading = f; a.order = null; a.entering = false; a.trail.length = 0; a.dots.length = n; a.startDots = 300; a.width = Sim.naturalWidth(n); };
  place(r, 1700, 1000, Math.PI, nr);
  B.forEach((b, i) => place(b, 1500, 1000 + (two ? (i ? 260 : -260) : 0), 0, nb));
  sim.nextReinf = 1e9;
  for (let i = 0; i < 60; i++) Sim.step(sim, 1 / 30);
  [r, ...B].forEach(a => { if (!a.entrenched && !a.digging) Sim.entrench(sim, a); });
  let t0 = sim.time; while (!(r.entrenched && B.every(b => b.entrenched)) && sim.time < t0 + 60) Sim.step(sim, 1 / 30);
  r.dots.length = Math.min(r.dots.length, nr); B.forEach(b => b.dots.length = Math.min(b.dots.length, nb)); r.trench = tr; r.wire = wire; r.bunker = bunker; r.hitAt = sim.time; r.shelled = -999;
  sim.points[0] = 1e5;
  for (let i = 0; i < guns; i++) { const g = Sim.buyGun(sim, 0); g.x = 900; g.y = 700 + i * 200; g.order = null; g.state = 'deployed'; g.laid = C.GUN_ZERO_TIME; Sim.gunTarget(sim, g, null); g.ai = {}; }
  for (const a of sim.armies) a.stamina = 1;
  // nobody but these: keep the guns from free-firing until the attack starts
  return { sim, B, r };
}
function run(seed, nb, nr, tr, wire, bunker, guns, barrage, two, how) {
  const { sim, B, r } = setup(seed, nb, nr, tr, wire, bunker, guns, two);
  const G = sim.guns.filter(g => g.alive && g.side === 0);
  const len = Sim.BARRAGES[barrage].len, b0 = B.reduce((s, b) => s + b.dots.length, 0), r0 = r.dots.length;
  let res = 'held', fc = null;
  if (how === 'plan') {
    const o = Sim.planOffensive(sim, 0, { target: r.id, assault: B.map(b => b.id), guns: G.map(g => g.id), barrage });
    if (!o.ok) return { res: 'refused ' + o.why };
    fc = o.plan.forecast;
    const end = sim.time + len + 200;
    while (sim.time < end && Sim.plansOf(sim, 0).length) { Sim.step(sim, 1 / 30); if (r.routed != null) res = 'driven out'; if (!r.alive) res = 'broke'; }
  } else {
    G.forEach(g => Sim.gunTarget(sim, g, { army: r.id }));
    const T = sim.time + len; while (sim.time < T) Sim.step(sim, 1 / 30);
    B.forEach(b => { b.chargedAt = undefined; Sim.charge(sim, b); });
    const end = sim.time + 120;
    while (sim.time < end) { Sim.step(sim, 1 / 30); if (r.routed != null) res = 'driven out'; if (!r.alive) { res = 'broke'; break; } if (!sim.armies.some(a => a.alive && a.charge)) break; }
  }
  const b1 = sim.armies.filter(a => a.alive && a.side === 0).reduce((s, b) => s + b.dots.length, 0);
  return { res, bl: b0 - b1, rl: r0 - (r.alive ? r.dots.length : 0), fc };
}
const cases = [
  [300, 300, 0.7, 0, false, 4, 'standard', false],
  [300, 300, 0.7, 0, false, 4, 'hurricane', false],
  [300, 300, 1, 0, false, 4, 'standard', false],
  [300, 300, 1, 1, true, 4, 'standard', false],
  [300, 300, 1, 1, true, 4, 'long', false],
  [300, 300, 1, 0, false, 4, 'standard', true],
  [300, 300, 1, 1, true, 4, 'long', true],
];
const which = process.argv[2] ? process.argv[2].split(',').map(Number) : cases.map((c, i) => i);
for (const i of which) {
  const c = cases[i];
  for (const how of ['hand', 'plan']) {
    const o = [1, 2, 3, 4, 5, 6].map(s => run(s, ...c, how));
    const w = o.filter(x => x.res === 'driven out' || x.res === 'broke').length;
    const fw = o.filter(x => x.fc).map(x => x.fc.word + ':' + x.fc.score.toFixed(2));
    console.log(`${c[7] ? '2x' : '1x'}${c[0]} v ${c[1]} trench ${c[2]} wire ${c[3]} bunker ${c[4] ? 'y' : 'n'} guns ${c[5]} ${c[6]} ${how}: taken ${w}/6 lossB ${(o.reduce((s, x) => s + (x.bl || 0), 0) / 6) | 0} lossR ${(o.reduce((s, x) => s + (x.rl || 0), 0) / 6) | 0} ${fw.slice(0, 2).join(' ')} ${o.filter(x => /refused/.test(x.res)).map(x => x.res)[0] || ''}`);
  }
}
