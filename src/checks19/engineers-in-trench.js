// (Brian 12-24) Engineers share an army's trench and put its works up fast. Headless check:
// node checks19/engineers-in-trench.js  (from src/)
const fs = require('fs'), vm = require('vm');
const src = fs.readFileSync(__dirname + '/../sim.js', 'utf8') + '\n' + fs.readFileSync(__dirname + '/../ai.js', 'utf8') + '\nthis.Sim=Sim;this.AI=AI;';
const ctx = {}; vm.createContext(ctx); vm.runInContext(src, ctx);
const { Sim, AI } = ctx, C = Sim.C;
const run = (sim, seconds, ais = []) => { const end = sim.time + seconds; while (sim.time < end && sim.winner === null) { for (const ai of ais) AI.update(ai, 1 / 30); Sim.step(sim, 1 / 30); } };
let failures = 0;
const check = (ok, text) => { console.log((ok ? 'ok   ' : 'FAIL ') + text); if (!ok) failures++; };

for (const seed of (process.argv[2] === 'ai' ? [] : [1, 2, 3])) {
  console.log('seed', seed);
  const sim = Sim.create(seed, {});
  const armies = sim.armies.filter(army => army.side === 0);
  armies.forEach(army => Sim.entrench(sim, army));
  sim.points[0] = 1000;
  const company = Sim.command(sim, 0, { type: 'buy', item: 'engineers' });
  run(sim, 30);
  const host = armies.find(army => army.entrenched) || armies[0];
  const plain = armies.find(army => army !== host && army.entrenched);
  check(host.entrenched, 'host army is dug in');
  check(!!Sim.command(sim, 0, { type: 'joinTrench', unit: company.id, host: host.id }), 'join order accepted');
  const menBefore = host.dots.length;
  let t = 0; while (company.alive && t < 120) { run(sim, 1); t++; }
  check(!company.alive && company.inTrench === host.id, 'company stepped into the trench after ' + t + ' s');
  check(host.dots.length === menBefore + C.ENG_DOTS, 'army line holds its men plus the 50 engineer dots (' + host.dots.length + ')');
  check(host.sappers && host.sappers.length === 1, 'army lists the company');
  check(Sim.command(sim, 0, { type: 'buy', item: 'engineers' }) && Sim.engineerCompanies(sim, 0).length === 2, 'second company can be bought');
  check(!Sim.command(sim, 0, { type: 'buy', item: 'engineers' }), 'third company refused (limit counts the one in the trench)');
  const ageHost = host.trenchAge, agePlain = plain ? plain.trenchAge : 0;
  run(sim, 20);
  const gainHost = host.trenchAge - ageHost, gainPlain = plain ? plain.trenchAge - agePlain : 20;
  check(gainHost > gainPlain * (C.ENG_WORKS_PACE - 0.5), 'works go up ' + (gainHost / gainPlain).toFixed(1) + 'x faster with engineers in (' + gainHost.toFixed(1) + ' vs ' + gainPlain.toFixed(1) + ' s of work)');
  run(sim, 60);
  check(Sim.trenchStage(host) === 4, 'trench has bunkers after ~110 s with engineers (stage ' + Sim.trenchStage(host) + ')');
  const ownMen = host.dots.filter(dot => dot.sapper == null).length;
  check(!!Sim.command(sim, 0, { type: 'releaseEngineers', unit: host.id }), 'release order accepted');
  check(company.alive && company.dots.length === C.ENG_DOTS && host.dots.length === ownMen && !host.sappers, 'company back out with its men (' + company.dots.length + '), army back to ' + host.dots.length);
  check(company.dots.every(dot => dot.sapper == null) && host.dots.every(dot => dot.sapper == null), 'no dot left marked');
  run(sim, 10);
  check(company.alive && isFinite(company.x) && company.dots.every(dot => isFinite(dot.x)), 'company stands and moves normally after');
  // Engineers in their own trench also build fast (at least twice an army's quiet pace: it may still be finishing its dig, or be shot at).
  Sim.entrench(sim, company); run(sim, 15);
  const ownAge = company.trenchAge || 0; run(sim, 10);
  check(company.entrenched && company.trenchAge - ownAge > 10 * 2, 'engineers dug in on their own upgrade their trench (' + (company.trenchAge - ownAge).toFixed(0) + ' s of work in 10 s)');
  // The army leaves its trench: the engineers come out.
  Sim.command(sim, 0, { type: 'joinTrench', unit: company.id, host: host.id });
  t = 0; while (company.alive && t < 120) { run(sim, 1); t++; }
  check(!company.alive, 'joined again from its own trench after ' + t + ' s');
  Sim.entrench(sim, host); run(sim, 1);
  check(company.alive && !host.sappers, 'army climbing out lets the engineers out');
  // Host destroyed with engineers in it.
  Sim.command(sim, 0, { type: 'joinTrench', unit: company.id, host: plain.id });
  t = 0; while (company.alive && t < 120) { run(sim, 1); t++; }
  const lostBefore = sim.stats.lost[0].engineers;
  plain.dots = []; run(sim, 1);
  check(!plain.alive && company.inTrench == null && sim.stats.lost[0].engineers === lostBefore + 1, 'engineers lost with the army they were in');
}
// The computer uses it.
let joined = 0, matches = 0;
for (const seed of (process.argv[2] === "ai" ? [1, 2] : [])) {
  const sim = Sim.create(seed, {});
  const ais = [AI.create(sim, 0), AI.create(sim, 1)];
  let seen = false;
  // The computer buys its engineers late (once it has two batteries), when its trenches are often finished already.
  // So each side is handed a company once the lines have met, while their trenches are young, and left to use it.
  run(sim, 150, ais);
  for (const side of [0, 1]) { sim.points[side] += 200; Sim.command(sim, side, { type: 'buy', item: 'engineers' }); }
  while (sim.time < 450 && sim.winner === null) { run(sim, 5, ais); if (sim.armies.some(army => army.alive && army.sappers && army.sappers.length)) seen = true; }
  matches++; if (seen) joined++;
}
if (matches) check(joined > 0, 'the computer put engineers into a trench in ' + joined + ' of ' + matches + ' matches');
console.log(failures ? failures + ' FAILED' : 'all passed');
