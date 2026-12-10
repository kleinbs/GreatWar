// (Playtest of PR 21) Lines crossing with a passive player: two of your armies march and dig in with a gap, one trench end is
// snapped onto the other, the other two armies are left idle, and the computer plays. Counts seconds in which one of your
// lines (not charging, not running) crosses an enemy line. Usage (from src/): node checks12/passive-cross.js . 6 15 16 18
const fs = require('fs'), vm = require('vm'), dir = process.argv[2];
const ctx = {}; vm.createContext(ctx); vm.runInContext(fs.readFileSync(dir + '/sim.js', 'utf8') + '\n' + fs.readFileSync(dir + '/ai.js', 'utf8') + '\nthis.Sim=Sim;this.AI=AI;', ctx);
const { Sim, AI } = ctx, C = Sim.C;
const seg = (a, b, c, d) => { const den = (b.x - a.x) * (d.y - c.y) - (b.y - a.y) * (d.x - c.x); if (Math.abs(den) < 1e-9) return false; const t = ((c.x - a.x) * (d.y - c.y) - (c.y - a.y) * (d.x - c.x)) / den, u = ((c.x - a.x) * (b.y - a.y) - (c.y - a.y) * (b.x - a.x)) / den; return t >= 0 && t <= 1 && u >= 0 && u <= 1; };
const out = [];
for (const seed of process.argv.slice(3).map(Number)) {
  const sim = Sim.create(seed), ai = AI.create(sim, 1); const own = sim.armies.filter(a => a.side === 0 && !a.engineer);
  Sim.orderMove(sim, own[0], C.W * 0.3, C.H * 0.36, true); Sim.orderMove(sim, own[1], C.W * 0.3, C.H * 0.64, true);
  let secs = 0; const names = new Set();
  let snapped = false;
  const ends = army => [-1, 1].map(sign => { const k = sign < 0 ? 0 : army.bend.length - 1, lateral = sign * army.width / 2; return { x: army.x - Math.sin(army.facing) * lateral + Math.cos(army.facing) * army.bend[k], y: army.y + Math.cos(army.facing) * lateral + Math.sin(army.facing) * army.bend[k] }; });
  const handles = army => army.bend.map((offset, k) => { const lateral = (k / (army.bend.length - 1) - 0.5) * army.width; return { x: army.x - Math.sin(army.facing) * lateral + Math.cos(army.facing) * offset, y: army.y + Math.cos(army.facing) * lateral + Math.sin(army.facing) * offset }; });
  for (let t = 0; t < 900 && sim.winner === null; t++) {
    if (!snapped && own[0].entrenched && own[1].entrenched && own[0].alive && own[1].alive) { snapped = true;
      let best = null; for (const [ia, pa] of ends(own[0]).entries()) for (const pb of ends(own[1])) { const d = Math.hypot(pa.x - pb.x, pa.y - pb.y); if (!best || d < best.d) best = { ia, pb, d }; }
      const pts = handles(own[0]); pts[best.ia ? pts.length - 1 : 0] = { x: best.pb.x + 40, y: best.pb.y + (best.ia ? -50 : 50) };
      const r = Sim.shapeTo(sim, own[0], pts); snapped = r ? 'joined ' + r.joins.length : 'refused'; }
    for (let i = 0; i < 30; i++) { AI.update(ai, 1 / 30); Sim.step(sim, 1 / 30); }
    const lines = sim.armies.filter(a => a.alive && a.mode === 'line' && !a.charge && !a.rout && a.body.length > 1); let any = false;
    for (const a of lines) for (const b of lines) if (a.side === 0 && b.side === 1) { let hit = false; for (let i = 1; i < a.body.length && !hit; i++) for (let j = 1; j < b.body.length && !hit; j++) if (seg(a.body[i - 1], a.body[i], b.body[j - 1], b.body[j])) hit = true; if (hit) { any = true; names.add(a.name + (a.entrenched ? '(dug)' : '') + ' x ' + b.name + (b.entrenched ? '(dug)' : '')); } }
    if (any) secs++;
  }
  console.log(dir, 'seed ' + seed + ' snap ' + snapped + ': ' + secs + ' s ' + [...names].join('; '));
}
console.log(dir, '\n ' + out.join('\n '));
