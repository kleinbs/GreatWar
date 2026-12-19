// What each front's maps hold, for a few seeds: roads, towns, hills, forest and marsh. Also checks that a battle made
// with no front is the standard map, that the Italian Front still uses it, and that the nations and sides rules hold.
// node checks16/fronts-map.js [dir] [seeds]
const fs = require('fs'), vm = require('vm');
const dir = process.argv[2] || '.', seeds = +process.argv[3] || 8;
const ctx = {}; vm.createContext(ctx); vm.runInContext(fs.readFileSync(dir + '/sim.js', 'utf8') + '\nthis.Sim=Sim;', ctx);
const { Sim } = ctx;
let problems = 0;
const fail = text => { problems++; console.log('PROBLEM: ' + text); };
for (const front of [undefined, 'western', 'eastern', 'italian']) {
  const totals = { roads: 0, towns: 0, cities: 0, hills: 0, top: 0, forest: 0, marsh: 0 };
  for (let seed = 1; seed <= seeds; seed++) {
    const sim = Sim.create(seed, { front, month: 1 + seed % 12 });
    totals.roads += sim.roads.length; totals.towns += sim.towns.length; totals.cities += sim.towns.filter(town => town.city).length;
    totals.hills += sim.hills.length; totals.top += Math.max(0, ...sim.hills.map(hill => Sim.heightAt(sim, hill.x, hill.y)));
    for (const value of sim.forest.d) if (value > 0) totals.forest++;
    if (sim.marsh) for (const value of sim.marsh.d) if (value > 0) totals.marsh++;
    if (sim.towns.some(town => !town.name)) fail((front || 'standard') + ' seed ' + seed + ': a town with no name');
    if (front && sim.month !== 1 + seed % 12) fail('month not kept');
    // Marsh never under a main road.
    if (sim.marsh) for (const road of sim.roads) for (let x = 0; x < Sim.C.W; x += 40) if (Sim.marshAt(sim, x, Sim.roadY(road, x)) > 0) { fail(front + ' seed ' + seed + ': marsh on a road at x ' + x); break; }
  }
  const per = key => (totals[key] / seeds).toFixed(key === 'top' ? 2 : 1);
  console.log((front || 'standard').padEnd(8), 'roads', per('roads'), 'towns', per('towns'), 'cities', per('cities'), 'hills', per('hills'), 'highest hill', per('top'), 'forest squares', per('forest'), 'marsh squares', per('marsh'));
}
for (let seed = 1; seed <= 3; seed++) {
  const plain = Sim.create(seed), italian = Sim.create(seed, { front: 'italian' });
  const shape = sim => JSON.stringify([sim.hills, sim.roads.map(road => [road.y0, road.y1]), sim.towns.map(town => [town.x, town.y, town.name]), Array.from(sim.forest.d).reduce((a, b) => a + b, 0)]);
  if (shape(plain) !== shape(italian)) fail('Italian Front map differs from the standard map on seed ' + seed);
  if (plain.marsh) fail('standard map has marsh');
}
const expect = (got, want, what) => { if (JSON.stringify(got) !== JSON.stringify(want)) fail(what + ': got ' + JSON.stringify(got) + ', want ' + JSON.stringify(want)); };
expect(Sim.sideOnFront('western', 'germany'), 1, 'Germany on the Western Front');
expect(Sim.sideOnFront('western', 'france'), 0, 'France on the Western Front');
expect(Sim.sideOnFront('eastern', 'russia'), 1, 'Russia on the Eastern Front');
expect(Sim.sideOnFront('eastern', 'austria'), 0, 'Austria-Hungary on the Eastern Front');
expect(Sim.sideOnFront('western', 'russia'), -1, 'Russia on the Western Front');
expect(Sim.nationsFrom(['germany', 'britain'], 'western'), null, 'Germany west of Britain');
expect(Sim.nationsFrom(['germany', 'russia'], 'eastern'), ['germany', 'russia'], 'Germany against Russia');
expect(Sim.nationsFrom(['russia', 'germany']), null, 'Russia west of Germany');
expect(Sim.foesOf('germany', 'eastern'), ['russia'], 'Germany\'s foes in the east');
expect(Sim.foesOf('britain', 'western'), ['germany'], 'Britain\'s foes in the west');
expect(Sim.battleFrom({ front: 'eastern', nations: ['britain', 'germany'], month: 13 }), { front: 'eastern', nations: ['germany', 'russia'], month: 7 }, 'a bad setup put right');
expect(Sim.battleFrom({ nations: ['germany', 'russia'], month: '2' }), { front: 'eastern', nations: ['germany', 'russia'], month: 2 }, 'front from nations');
for (const front of Sim.FRONT_ORDER) for (const nation of Sim.nationsOnFront(front)) for (const foe of Sim.foesOf(nation, front)) {
  const pair = Sim.sideOnFront(front, nation) === 0 ? [nation, foe] : [foe, nation];
  if (!Sim.nationsFrom(pair, front)) fail('refused ' + pair + ' on ' + front);
}
console.log(problems ? problems + ' problem(s)' : 'no problems');
