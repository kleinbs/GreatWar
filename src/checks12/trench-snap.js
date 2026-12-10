// (Brian 12-10) Trench ends snap together. Two of your armies dig in side by side with a gap between them; one trench's
// end is dragged to somewhere near the other's end. Checks: the end lands exactly on the other trench's end, the join is
// reported, neither trench is cut back, the trench does not run through the other one, and dragging the middle of a
// trench never makes its end jump. Usage (from src/): node checks12/trench-snap.js . 1 2 3 4 5 6 7 8
const fs = require('fs'), vm = require('vm');
const dir = process.argv[2], seeds = process.argv.slice(3).map(Number);
const ctx = {}; vm.createContext(ctx); vm.runInContext(fs.readFileSync(dir + '/sim.js', 'utf8') + '\nthis.Sim=Sim;', ctx);
const { Sim } = ctx, C = Sim.C;
let tests = 0, joined = 0, failures = 0;
const fail = (seed, text) => { failures++; console.log('  FAIL seed', seed, text); };
const ends = army => [-1, 1].map(sign => { const k = sign < 0 ? 0 : army.bend.length - 1, lateral = sign * army.width / 2; return { x: army.x - Math.sin(army.facing) * lateral + Math.cos(army.facing) * army.bend[k], y: army.y + Math.cos(army.facing) * lateral + Math.sin(army.facing) * army.bend[k] }; });
const handles = army => army.bend.map((offset, k) => { const lateral = (k / (army.bend.length - 1) - 0.5) * army.width; return { x: army.x - Math.sin(army.facing) * lateral + Math.cos(army.facing) * offset, y: army.y + Math.cos(army.facing) * lateral + Math.sin(army.facing) * offset }; });
const cross = (a, b, c, d) => { const den = (b.x - a.x) * (d.y - c.y) - (b.y - a.y) * (d.x - c.x); if (Math.abs(den) < 1e-9) return false; const t = ((c.x - a.x) * (d.y - c.y) - (c.y - a.y) * (d.x - c.x)) / den, u = ((c.x - a.x) * (b.y - a.y) - (c.y - a.y) * (b.x - a.x)) / den; return t > 0.02 && t < 0.98 && u > 0.02 && u < 0.98; };
for (const seed of seeds) {
  const sim = Sim.create(seed);
  const [first, second] = sim.armies.filter(army => army.side === 0 && !army.engineer);
  // Put both in line, well back from the enemy, one above the other with a gap, and dig them in.
  for (const [army, y] of [[first, C.H / 2 - 420], [second, C.H / 2 + 420]]) {
    army.x = 700; army.y = y; army.facing = 0; army.order = null; army.mode = 'line'; army.width = 600;
    for (const dot of army.dots) { dot.x = army.x + (Math.random() - 0.5) * 40; dot.y = army.y + (Math.random() - 0.5) * 500; }
    Sim.entrench(sim, army);
  }
  for (let i = 0; i < 30 * 40; i++) Sim.step(sim, 1 / 30);
  if (!(first.entrenched && second.entrenched)) { fail(seed, 'could not dig both in'); continue; }
  for (const offset of [[40, 30], [-60, 50], [80, -70], [0, 100]]) {
    const snapshot = JSON.stringify([first.x, first.y, first.width, first.bend, first.facing]);
    const [low, high] = [ends(first)[1], ends(second)[0]].sort((p, q) => p.y - q.y);   // first's lower end, second's upper end
    const target = ends(second).reduce((best, end) => Math.hypot(end.x - ends(first)[1].x, end.y - ends(first)[1].y) < Math.hypot(best.x - ends(first)[1].x, best.y - ends(first)[1].y) ? end : best);
    const points = handles(first); points[points.length - 1] = { x: target.x + offset[0], y: target.y + offset[1] };
    const result = Sim.shapeTo(sim, first, points, true);
    tests++;
    if (!result) { fail(seed, 'drag to near the other trench refused, offset ' + offset); continue; }
    const shaped = Object.assign({}, first, result), end = ends(shaped)[1];
    if (result.joins.length === 1 && Math.hypot(end.x - target.x, end.y - target.y) < 3) joined++;
    else fail(seed, 'end did not snap: joins ' + JSON.stringify(result.joins) + ' end ' + Math.round(end.x) + ',' + Math.round(end.y) + ' target ' + Math.round(target.x) + ',' + Math.round(target.y));
    const lineA = handles(shaped), lineB = handles(second);
    if (lineA.some((p, i) => i && lineB.some((q, j) => j && cross(lineA[i - 1], p, lineB[j - 1], q)))) fail(seed, 'joined trench runs through the other one');
    if (JSON.stringify([first.x, first.y, first.width, first.bend, first.facing]) !== snapshot) fail(seed, 'a dry run changed the trench');
  }
  // Join for real, then drag a middle handle: the joined end stays where it is.
  const target = ends(second)[0];
  const points = handles(first); points[points.length - 1] = { x: target.x + 30, y: target.y - 40 };
  if (Sim.shapeTo(sim, first, points)) {
    for (let i = 0; i < 30 * 5; i++) Sim.step(sim, 1 / 30);
    if (Math.hypot(ends(first)[1].x - target.x, ends(first)[1].y - target.y) > 3) fail(seed, 'joined end moved off the join after 5 s');
    const joinedEnd = ends(first)[1], middle = handles(first), k = Math.floor(middle.length / 2);
    middle[k] = { x: middle[k].x + 60, y: middle[k].y };
    const result = Sim.shapeTo(sim, first, middle, true); tests++;
    if (!result) fail(seed, 'middle drag refused');
    else { const end = ends(Object.assign({}, first, result))[1]; if (Math.hypot(end.x - joinedEnd.x, end.y - joinedEnd.y) > 3) fail(seed, 'middle drag moved the joined end'); else joined++; }
    if (Math.hypot(ends(second)[0].x - target.x, ends(second)[0].y - target.y) > 3) fail(seed, 'the other trench was cut back after the join');
  } else fail(seed, 'real join refused');
}
console.log('trench snap:', joined + '/' + tests, 'joined as expected,', failures, 'failures');
process.exitCode = failures ? 1 : 0;
