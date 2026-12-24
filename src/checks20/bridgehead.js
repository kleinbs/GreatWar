// (Brian 12-24) "No one is even contesting the crossing... the computer should at least be trying to get a foothold on
// the other side of the river." On the Isonzo, the opening over, both sides are dug in back from the river: the east up
// on its own ridge, giving no orders; the west (the computer) on its own bank, 450 short of the bridges. We run 400 s and ask: did the computer dig in at our end of a
// bridge, and did it get an army over and dug in at the far end (a bridgehead)?
//   node checks20/bridgehead.js [ai.js] [seeds]
const fs = require('fs'), vm = require('vm'), path = require('path');
const aiFile = process.argv[2] || path.join(__dirname, '..', 'ai.js'), seeds = +process.argv[3] || 4;
const ctx = {}; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'sim.js'), 'utf8') + '\nthis.Sim=Sim;', ctx);
const AI = vm.runInContext('(function(){' + fs.readFileSync(aiFile, 'utf8') + '\nreturn AI;})()', ctx);
const Sim = ctx.Sim;
const place = (unit, fields) => { Object.assign(unit, fields, { order: null, trail: [] }); for (const dot of unit.dots) { dot.x = unit.x; dot.y = unit.y; } };
const endsOf = bridge => bridge.ends.map((end, k) => { const sign = k === 0 ? -1 : 1; return { x: end.x + Math.cos(bridge.angle) * sign * 70, y: end.y + Math.sin(bridge.angle) * sign * 70 }; });
let nearCount = 0, farCount = 0, tries = 0;
for (let seed = 1; seed <= seeds; seed++) {
  const sim = Sim.create(seed, { front: 'italian' });
  const bridges = Sim.crossings(sim).filter(bridge => bridge.kind !== 'rail'); if (!bridges.length) continue;
  const east = sim.armies.filter(unit => unit.side === 1 && !unit.engineer);
  const ridge = Math.max(...bridges.map(bridge => bridge.x)) + 900;
  east.forEach((unit, k) => { place(unit, { x: ridge, y: 300 + k * 450, mode: 'line', facing: Math.PI, width: Sim.naturalWidth(unit.dots.length) }); Sim.entrench(sim, unit); unit.noAutoDig = true; });
  const west = sim.armies.filter(unit => unit.side === 0 && !unit.engineer), bank = Math.min(...bridges.map(bridge => bridge.x)) - 450;
  west.forEach((unit, k) => { place(unit, { x: bank, y: 250 + k * 400, mode: 'line', facing: 0, width: Sim.naturalWidth(unit.dots.length) }); Sim.entrench(sim, unit); });
  const ai = AI.create(sim, 0);
  while (sim.winner === null && sim.time < 400) { AI.update(ai, 1 / 30); Sim.step(sim, 1 / 30); }
  const dug = sim.armies.filter(unit => unit.alive && unit.side === 0 && !unit.engineer && (unit.entrenched || unit.digging));
  const at = spot => dug.some(unit => unit.body.some(point => Sim.dist(point.x, point.y, spot.x, spot.y) < 160));
  let near = 0, far = 0;
  for (const bridge of bridges) { const [west, eastEnd] = endsOf(bridge).sort((p, q) => p.x - q.x); if (at(west)) near++; if (at(eastEnd)) far++; }
  tries++; if (near) nearCount++; if (far) farCount++;
  console.log('seed', seed, 'bridges', bridges.length, '| our end held at', near, '| far end held at', far, '| west armies', dug.map(unit => `${unit.name} ${unit.x | 0},${unit.y | 0}`).join('; '));
}
console.log('matches with our end held', nearCount, 'of', tries, '| with a bridgehead over the river', farCount, 'of', tries);
