// Computer flanking and gap plugging (12-17): plays one headless battle and measures how well each side
// keeps its front closed and how often it hits the other side in the flank or rear.
//   node checks14/front.js <west> <east> <seed> [seconds]
// <west>/<east>: a path to an ai.js (that computer plays the side), or 'turtle' (that side's armies dig in where
// they start and are never given another order: a player who never moves).
// Prints one JSON line. gap = average stretch of front (world units, map height 2000) left open by gaps over 350
// wide, counting the map edges, while the enemy is within 900; flankHit/rearHit = army-seconds the side's armies
// spent being fired on from the flank / from behind.
const fs = require('fs'), vm = require('vm'), path = require('path');
const [westSpec, eastSpec, seedArg, secsArg] = process.argv.slice(2);
const seed = +seedArg || 1, secs = +secsArg || 900;
const ctx = {}; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'sim.js'), 'utf8') + '\nthis.Sim=Sim;', ctx);
const loadAI = file => vm.runInContext('(function(){' + fs.readFileSync(file, 'utf8') + '\nreturn AI;})()', ctx);
const Sim = ctx.Sim, C = Sim.C;
const sim = Sim.create(seed);
const players = [westSpec, eastSpec].map((spec, side) => spec === 'turtle' ? null : { AI: loadAI(spec), ai: null, side });
players.forEach(player => { if (player) player.ai = player.AI.create(sim, player.side); });
const stats = [0, 1].map(() => ({ gap: 0, samples: 0, flankHit: 0, rearHit: 0 }));
const openFront = side => {
  const enemies = sim.armies.filter(army => army.alive && army.side !== side && !army.engineer);
  const front = sim.armies.filter(army => army.alive && army.side === side && !army.engineer && army.body.length && (army.mode === 'line' || army.entrenched || army.digging)
    && enemies.some(enemy => Sim.dist(enemy.x, enemy.y, army.x, army.y) < 900 + army.width / 2 + enemy.width / 2));
  if (!front.length) return null;
  const spans = front.map(army => { let top = Infinity, bottom = -Infinity; for (const point of army.body) { top = Math.min(top, point.y); bottom = Math.max(bottom, point.y); } return [top, bottom]; }).sort((p, q) => p[0] - q[0]);
  let open = 0, reach = 0;
  for (const [top, bottom] of spans) { if (top - reach > 350) open += top - reach; reach = Math.max(reach, bottom); }
  if (C.H - reach > 350) open += C.H - reach;
  return open;
};
let turtled = false;
for (let tick = 1; sim.winner === null && tick <= secs * 30; tick++) {
  for (const player of players) if (player) player.AI.update(player.ai, 1 / 30);
  if (!turtled && sim.time > 1) { turtled = true; players.forEach((player, side) => { if (!player) sim.armies.filter(army => army.side === side).forEach(army => Sim.entrench(sim, army)); }); }
  Sim.step(sim, 1 / 30);
  if (tick % 30 === 0) for (const side of [0, 1]) for (const army of sim.armies) if (army.alive && army.side === side) { if (army.rear) stats[side].rearHit++; else if (army.flanked) stats[side].flankHit++; }
  if (tick % 150 === 0) for (const side of [0, 1]) { const open = openFront(side); if (open != null) { stats[side].gap += open; stats[side].samples++; } }
}
const out = { seed, west: westSpec, east: eastSpec, winner: sim.winner, t: Math.round(sim.time), strength: [Sim.strength(sim, 0), Sim.strength(sim, 1)] };
for (const side of [0, 1]) { const s = stats[side]; out[side ? 'eastStats' : 'westStats'] = { gap: Math.round(s.samples ? s.gap / s.samples : 0), flankHit: s.flankHit, rearHit: s.rearHit, armies: sim.armies.filter(a => a.alive && a.side === side && !a.engineer).length }; }
console.log(JSON.stringify(out));
