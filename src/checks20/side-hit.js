// (Brian 12-24) "When a computer army is getting attacked from the rear of the flank, it should try to reposition its
// trench to mitigate the danger, or it should leave and find a more tenable spot even if that means giving up ground."
// A computer army (east) sits dug in facing a dug-in player line 350 to its west. Then a player army in line turns up
// beside its north end, beside and a little behind it, or straight behind it, and opens fire. The player gives no
// orders. After the flanker arrives the battle runs for 150 s: we count the computer army's losses and how many
// seconds it was hit from the side or behind, and what it did (swung its trench, fell back, nothing).
//   node checks20/side-hit.js [ai.js] [seeds]
const fs = require('fs'), vm = require('vm'), path = require('path');
const aiFile = process.argv[2] || path.join(__dirname, '..', 'ai.js'), seeds = +process.argv[3] || 6;
const ctx = {}; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'sim.js'), 'utf8') + '\nthis.Sim=Sim;', ctx);
const AI = vm.runInContext('(function(){' + fs.readFileSync(aiFile, 'utf8') + '\nreturn AI;})()', ctx);
const Sim = ctx.Sim, C = Sim.C;
const place = (unit, fields) => { Object.assign(unit, fields, { order: null, trail: [] }); for (const dot of unit.dots) { dot.x = unit.x; dot.y = unit.y; } };
const totals = {};
for (const where of ['beside', 'rear-flank', 'rear', 'none']) {
  const sum = totals[where] = { tries: 0, lost: 0, side: 0, swing: 0, fall: 0, retreat: 0, nothing: 0, flankerLost: 0 };
  for (let seed = 1; seed <= seeds; seed++) {
    const sim = Sim.create(seed, {});
    const east = sim.armies.filter(unit => unit.side === 1 && !unit.engineer), west = sim.armies.filter(unit => unit.side === 0 && !unit.engineer);
    const army = east[0], front = west[0], flanker = west[1];
    for (const unit of sim.armies) if (unit !== army && unit !== front && unit !== flanker) { unit.alive = false; unit.dots.length = 0; }
    sim.guns.length = 0; sim.planes && (sim.planes.length = 0);
    const x = C.W / 2 + 200, y = C.H / 2;
    place(army, { x, y, mode: 'line', facing: Math.PI, width: Sim.naturalWidth(army.dots.length) });
    place(front, { x: x - 350, y, mode: 'line', facing: 0, width: Sim.naturalWidth(front.dots.length) });
    place(flanker, { x: 200, y: 150, mode: 'column' });
    sim.sight = null;
    Sim.step(sim, 1 / 30);
    Sim.entrench(sim, army); Sim.entrench(sim, front); front.noAutoDig = true;
    for (let tick = 0; tick < 30 * 20; tick++) Sim.step(sim, 1 / 30);
    if (!army.entrenched || !front.entrenched) { console.log('setup failed', where, seed); continue; }
    if (where === 'none') { flanker.alive = false; flanker.dots.length = 0; }
    else {
      const half = army.width / 2;
      const spot = where === 'beside' ? { x: x, y: y - half - 230, facing: Math.PI / 2 }
        : where === 'rear-flank' ? { x: x + 180, y: y - half - 160, facing: Math.PI * 0.75 }
        : { x: x + 260, y, facing: Math.PI };
      place(flanker, { x: spot.x, y: spot.y, mode: 'line', facing: spot.facing, width: Math.min(Sim.naturalWidth(flanker.dots.length), 500), formed: 1 });
      flanker.noAutoDig = true;
    }
    const ai = AI.create(sim, 1);
    const startMen = army.dots.length, flankerMen = flanker.dots.length;
    let side = 0;
    for (let tick = 0; tick < 30 * 150 && sim.winner === null; tick++) {
      AI.update(ai, 1 / 30); Sim.step(sim, 1 / 30);
      if (tick % 30 === 0 && army.alive && (army.flanked || army.rear)) side++;
    }
    const done = army.ai && army.ai.sideDone;
    sum.tries++; sum.lost += startMen - army.dots.length; sum.side += side; sum.flankerLost += flankerMen - flanker.dots.length;
    if (!done) sum.nothing++; else if (done.what === 'swing') sum.swing++; else if (done.what === 'retreat') sum.retreat++; else sum.fall++;
    console.log(where, 'seed', seed, 'lost', startMen - army.dots.length, 'of', startMen, '| hit from side/behind', side, 's | did', done ? done.what + ' at ' + Math.round(done.t) : 'nothing', '| flanker lost', flankerMen - flanker.dots.length, army.alive ? '' : '(wiped out)');
  }
}
for (const where in totals) { const sum = totals[where]; console.log('TOTAL', where, JSON.stringify(sum)); }
