// (Brian 12-24) "This trench at the bottom doesn't make much sense": a computer army fell back in column and dug in
// facing an enemy far off to one side, side-on to the enemy line in front of it. A column that has just stopped still
// has its column's shape, strung out back along its road; the new trench fronted the enemy nearest any part of that
// column, so an enemy near the tail beat the enemy line in front of the head, where the trench is dug.
// Here a column's head stops 420 west of an enemy line; its column trails 500 back to the north, where a second enemy
// line stands 330 off the tail (and further than the line in front from the head). It digs in: the trench must front the
// line in front of the head, not the one beside its tail. Run once with the column trailing north, once south.
//   node checks20/column-tail-front.js [dir] [seeds]
const fs = require('fs'), vm = require('vm'), path = require('path');
const dir = process.argv[2] || path.join(__dirname, '..'), seeds = +process.argv[3] || 6;
const ctx = {}; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(dir, 'sim.js'), 'utf8') + '\nthis.Sim=Sim;', ctx);
const Sim = ctx.Sim, C = Sim.C;
const degrees = angle => Math.round(Math.atan2(Math.sin(angle), Math.cos(angle)) * 180 / Math.PI);
let tries = 0, sideOn = 0;
for (let seed = 1; seed <= seeds; seed++) for (const trailSign of [-1, 1]) {
  const sim = Sim.create(seed, {});
  const west = sim.armies.filter(unit => unit.side === 0 && !unit.engineer), east = sim.armies.filter(unit => unit.side === 1 && !unit.engineer);
  const army = west[0], front = east[0], beside = east[1];
  for (const unit of sim.armies) if (unit !== army && unit !== front && unit !== beside) { unit.alive = false; unit.dots.length = 0; }
  sim.guns.length = 0; sim.planes && (sim.planes.length = 0);
  sim.sight = null;
  const x = C.W / 2 - 200, y = C.H / 2;
  const stand = (unit, fields) => { Object.assign(unit, fields, { order: null, trail: [] }); for (const dot of unit.dots) { dot.x = unit.x; dot.y = unit.y; } };
  stand(front, { x: x + 420, y, mode: 'line', facing: Math.PI, width: Sim.naturalWidth(front.dots.length) });
  // the tail end of the column, 500 back to the north (or south), and an enemy line 330 east of it
  const tailX = x - 60, tailY = y + trailSign * 500;
  stand(beside, { x: tailX + 330, y: tailY + trailSign * 40, mode: 'line', facing: Math.PI, width: Math.min(Sim.naturalWidth(beside.dots.length), 300) });
  stand(army, { x, y, mode: 'column', facing: -trailSign * Math.PI / 2 });
  for (let k = 0; k <= 10; k++) army.trail.push({ x: tailX + (x - tailX) * k / 10, y: tailY + (y - tailY) * k / 10 });
  front.noAutoDig = true; beside.noAutoDig = true; army.noAutoDig = true;
  Sim.step(sim, 1 / 30);
  // only a fair test if, from the head, the line in front is the nearer one
  const fromHead = unit => Math.min(...unit.body.map(point => Math.hypot(point.x - army.x, point.y - army.y)));
  if (!(fromHead(front) < fromHead(beside))) { console.log('setup: seed', seed, 'the line beside is nearer the head'); continue; }
  if (army.mode !== 'column') { console.log('setup: seed', seed, 'not a column any more'); continue; }
  Sim.entrench(sim, army);
  tries++;
  const turnedFrom = Math.abs(degrees(army.facing - 0));
  if (turnedFrom > 45) sideOn++;
  console.log('seed', seed, trailSign < 0 ? 'tail north' : 'tail south', '| trench faces', degrees(army.facing), 'degrees (the line in front is at 0)', turnedFrom > 45 ? 'SIDE-ON' : '');
}
console.log('dig-ins', tries, '| side-on to the line in front', sideOn);
console.log(tries && !sideOn ? 'no problems' : 'PROBLEM');
