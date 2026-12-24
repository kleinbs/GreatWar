// (Brian 12-23) "Trenches now seem to default to being perpendicular to the enemy." A new trench fronted whichever enemy
// formation came nearest, so an enemy column passing beside or behind the army turned the trench side-on to the enemy
// line in front of it. Here each army stands 350 from an enemy line and digs in with, to one side (north, south or a
// little behind), either an enemy column marching past 330 off its line, or an enemy line it cannot see (hidden by a
// hill or the fog) 220 off. The trench must front the line it can see.
//   node checks18/trench-front.js [dir]
const fs = require('fs'), vm = require('vm');
const dir = process.argv[2] || '.';
const ctx = {}; vm.createContext(ctx); vm.runInContext(fs.readFileSync(dir + '/sim.js', 'utf8') + '\nthis.Sim=Sim;', ctx);
const { Sim } = ctx, C = Sim.C;
const angleOff = (a, b) => Math.abs(((a - b) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI) * 180 / Math.PI;
let tried = 0, sideOn = 0, lineOnly = 0, lineOnlyBad = 0;
for (let seed = 1; seed <= 6; seed++) for (const [aside, behind] of [[-1, 0], [1, 0], [-0.8, -120], [1, -60]]) for (const flank of ['column', 'hidden', 'none']) {
  const withColumn = flank !== 'none';
  const sim = Sim.create(seed, {});
  const army = sim.armies.find(unit => unit.side === 0), line = sim.armies.find(unit => unit.side === 1), column = sim.armies.filter(unit => unit.side === 1)[1];
  for (const unit of sim.armies) if (unit !== army && unit !== line && unit !== column) { unit.alive = false; unit.dots.length = 0; }
  if (!withColumn) { column.alive = false; column.dots.length = 0; }
  const x = C.W / 2 - 200, y = C.H / 2;
  Object.assign(army, { x, y, mode: 'line', facing: 0, width: Sim.naturalWidth(army.dots.length), order: null });
  Object.assign(line, { x: x + 350, y, mode: 'line', facing: Math.PI, width: Sim.naturalWidth(line.dots.length), order: null });
  const flankDistance = army.width / 2 + (flank === 'column' ? 330 : 220);
  if (withColumn) Object.assign(column, { x: x + behind, y: y + aside * flankDistance, mode: flank === 'column' ? 'column' : 'line', heading: Math.PI / 2 * Math.sign(-aside), facing: -Math.PI / 2 * Math.sign(aside), width: 300, order: null });
  for (const unit of sim.armies) if (unit.alive) { unit.trail = []; for (const dot of unit.dots) { dot.x = unit.x; dot.y = unit.y; } }
  sim.sight = null;      // everyone in plain sight
  Sim.step(sim, 1 / 30);
  if (!army.alive || army.charge || army.rout) continue;
  army.digging = false; army.entrenched = false;
  if (flank === 'hidden') {      // side 0 sees everything but the ground round the flanking line
    const st = 40, nx = Math.ceil(C.W / st), ny = Math.ceil(C.H / st), v = new Uint8Array(nx * ny).fill(2);
    for (const dot of column.dots) { const i = Math.floor(dot.x / st), j = Math.floor(dot.y / st); for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) if (i + di >= 0 && j + dj >= 0 && i + di < nx && j + dj < ny) v[(j + dj) * nx + i + di] = 0; }
    sim.sight = [{ st, nx, ny, v, forest: null }, { st, nx, ny, v: new Uint8Array(nx * ny).fill(2), forest: null }]; sim.sightAt = sim.time;
  }
  Sim.entrench(sim, army);
  if (flank !== 'none' && column.mode !== (flank === 'column' ? 'column' : 'line')) { console.log('setup failed: seed', seed, flank, 'became', column.mode); continue; }
  const point = Sim.closestOnLine(line, army.x, army.y), off = angleOff(army.facing, Math.atan2(point.y - army.y, point.x - army.x));
  if (withColumn) { tried++; if (off > 45) { sideOn++; console.log('side-on: seed', seed, flank, 'at', aside, behind, 'off the line by', off | 0, 'deg'); } }
  else { lineOnly++; if (off > 45) lineOnlyBad++; }
}
console.log('dig-ins with a column passing or a hidden line to one side', tried, 'side-on to the enemy line', sideOn, '| with no column', lineOnly, 'side-on', lineOnlyBad);
console.log(sideOn + lineOnlyBad ? (sideOn + lineOnlyBad) + ' problem(s)' : 'no problems');
