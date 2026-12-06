// Regression checks from the 2026-12-06 code review. Run: node review-checks.js   (all lines should say ok)
const fs = require('fs'), vm = require('vm');
const src = fs.readFileSync(__dirname + '/sim.js', 'utf8') + '\n' + fs.readFileSync(__dirname + '/ai.js', 'utf8') + '\nthis.Sim=Sim;this.AI=AI;';
const ctx = {}; vm.createContext(ctx); vm.runInContext(src, ctx);
const { Sim, AI } = ctx, C = Sim.C;
let fails = 0;
const check = (name, ok, extra) => { console.log(ok ? 'ok  ' : 'FAIL', name, extra === undefined ? '' : extra); if (!ok) fails++; };
const run = (sim, secs, each) => { for (let t = 0; t < secs * 30; t++) { if (each) each(); Sim.step(sim, 1 / 30); } };
// Two armies dug in facing each other across the middle of a flat stretch.
function faceOff(seed) {
  const sim = Sim.create(seed); sim.hills = []; 
  sim.armies = sim.armies.filter(a => a.id === 1 || a.id === 5);
  const [b, r] = sim.armies;
  for (const [a, x] of [[b, 1300], [r, 1750]]) { a.x = x; a.y = 1000; a.order = null; a.entering = false; a.trail = []; }
  Sim.step(sim, 1 / 30); Sim.entrench(sim, b); Sim.entrench(sim, r);
  run(sim, 40);
  return { sim, b, r };
}
{ // 1. a trench cannot be redrawn behind the enemy line
  const { sim, b, r } = faceOff(3);
  check('both dug in', b.entrenched && r.entrenched);
  const behind = [{ x: r.x + 300, y: 800 }, { x: r.x + 300, y: 1200 }];
  check('trench redrawn behind the enemy is refused', Sim.shapeTo(sim, b, behind, true) === null);
  const ownSide = [{ x: b.x - 150, y: 800 }, { x: b.x - 150, y: 1200 }];
  check('trench redrawn on its own side is allowed', Sim.shapeTo(sim, b, ownSide, true) !== null);
  // 2. a bend cannot be pushed out past the enemy
  const far = b.bend.map(() => 800);
  Sim.reshape(sim, b, far);
  const reach = Math.max(...b.bend.map(v => b.x + v));
  check('bend stops short of the enemy line', reach < r.x - 60, 'furthest x ' + (reach | 0) + ' enemy at ' + (r.x | 0));
}
{ // 3. a battery told to move while still setting up goes at once
  const sim = Sim.create(4); sim.points[0] = 500;
  const g = Sim.buyGun(sim, 0); run(sim, 30);
  Sim.gunDeploy(sim, g); run(sim, 3);
  Sim.gunMove(sim, g, g.x + 300, g.y);
  check('gun ordered off mid-setup has a march order', g.state === 'limbered' && !!g.order);
  const x0 = g.x; run(sim, 5);
  check('and moves', g.x > x0 + 20, (g.x - x0) | 0);
}
{ // 4. roads do not share a track
  let close = 0, pairs = 0;
  for (let seed = 1; seed <= 60; seed++) { const R = Sim.create(seed).roads;
    for (let i = 0; i < R.length; i++) for (let j = i + 1; j < R.length; j++) { pairs++; let runLen = 0, best = 0; for (let x = 0; x <= C.W; x += 20) { if (Math.abs(Sim.roadY(R[i], x) - Sim.roadY(R[j], x)) < 40) { runLen += 20; best = Math.max(best, runLen); } else runLen = 0; } if (best >= 300) close++; } }
  check('road pairs running together', close <= pairs * 0.03, close + ' of ' + pairs);
}
{ // 5. a trench dug on a summit keeps more of its height than its straight line would lose by bowing forward
  let kept = 0, n = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const sim = Sim.create(seed), a = sim.armies[0];
    const top = sim.hills.filter(h => h.x < C.W / 2).sort((p, q) => Sim.heightAt(sim, q.x, q.y) - Sim.heightAt(sim, p.x, p.y))[0];
    a.x = top.x; a.y = top.y; a.order = null; a.entering = false; a.trail = [];
    const e = sim.armies.find(o => o.side === 1); e.x = top.x + 420; e.y = top.y; e.order = null; e.trail = [];
    Sim.step(sim, 1 / 30); Sim.entrench(sim, a, true);
    if (!a.bend) continue;
    const K = a.bend.length; let fwd = 0, base = 0;
    for (let k = 0; k < K; k++) { const lat = (k / (K - 1) - 0.5) * a.width, bx = a.x - Math.sin(a.facing) * lat, by = a.y + Math.cos(a.facing) * lat;
      base += Sim.heightAt(sim, bx, by); fwd += Sim.heightAt(sim, bx + Math.cos(a.facing) * a.bend[k], by + Math.sin(a.facing) * a.bend[k]); }
    n++; if (fwd >= base * 0.8) kept++;
  }
  check('summit trenches hold their height', kept >= n - 1, kept + ' of ' + n);
}
process.exit(fails ? 1 : 0);
