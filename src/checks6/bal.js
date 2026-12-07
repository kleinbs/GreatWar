// node bal.js dir mode seed secs : one match; prints a line. modes: aivai, turtle (player digs in where it starts), idle
const fs = require('fs'), vm = require('vm');
const [dir, mode, seedText, secsText] = process.argv.slice(2);
const src = fs.readFileSync(dir + '/sim.js', 'utf8') + '\n' + fs.readFileSync(dir + '/ai.js', 'utf8') + '\nthis.Sim=Sim;this.AI=AI;';
const ctx = {}; vm.createContext(ctx); vm.runInContext(src, ctx);
const { Sim, AI } = ctx, seed = Number(seedText), secs = Number(secsText || 900);
const sim = Sim.create(seed), ais = [AI.create(sim, 1)]; if (mode === 'aivai') ais.push(AI.create(sim, 0));
let dug = false;
while (sim.winner === null && sim.time < secs) {
  if (mode === 'turtle' && !dug && sim.time > 40) { dug = true; sim.armies.filter(a => a.side === 0).forEach(a => Sim.entrench(sim, a)); }
  for (const ai of ais) AI.update(ai, 1 / 30);
  Sim.step(sim, 1 / 30);
}
const own = side => sim.armies.filter(a => a.alive && a.side === side && !a.engineer).length;
console.log(JSON.stringify({ dir: dir.split('/').pop(), mode, seed, winner: sim.winner, t: Math.round(sim.time), blue: Sim.strength(sim, 0), red: Sim.strength(sim, 1), blueArmies: own(0), redArmies: own(1),
  depots: sim.depots.map(d => d.owner + (d.pays ? 'P' : '') + (d.wrecked ? 'W' : '')).join(' '), eng: sim.armies.filter(a => a.engineer).map(a => a.side + (a.alive ? 'a' : 'd')).join(','), lanes: (sim.lanes || []).filter(l => l.kind === 'engineer').length, breaks: (sim.breaks || []).length }));
