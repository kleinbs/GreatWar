// The Italian Front's mountains (sim/mountains.js): checks that every map is sound, and that the round-one rules hold.
//   node checks17/mountains.js [dir] [seeds]
// For each seed: a river down the valley; a pass over each ridge for every road; cliffs 7 to 16% of the mountain ground;
// no road, the railway, a town or a depot on a cliff; every road keeps to passes (never higher than a saddle); and every
// patch of open ground can be walked to from the roads (no pocket walled in by cliffs). Then the rules: a battery's
// route keeps to roads off the valley floor, supply reach shrinks with height, and a ridge hides what is behind it.
const fs = require('fs'), vm = require('vm');
const dir = process.argv[2] || '.', seeds = +process.argv[3] || 20;
const ctx = {}; vm.createContext(ctx); vm.runInContext(fs.readFileSync(dir + '/sim.js', 'utf8') + '\nthis.Sim=Sim;', ctx);
const { Sim } = ctx, C = Sim.C;
let problems = 0;
const fail = text => { problems++; console.log('PROBLEM: ' + text); };
const totals = { cliff: 0, passes: 0, roads: 0, top: 0, routes: 0 };
for (let seed = 1; seed <= seeds; seed++) {
  const sim = Sim.create(seed, { front: 'italian' }), water = sim.water, where = 'seed ' + seed + ': ';
  if (!sim.heightGrid || !sim.passes) { fail(where + 'no mountains'); continue; }
  if (!water.rivers) fail(where + 'no river in the valley');
  for (const side of [0, 1]) if (sim.passes.filter(pass => pass.side === side).length < sim.roads.length) fail(where + 'fewer passes than roads on side ' + side);
  let mountain = 0;
  for (let j = 0; j < water.ny; j++) for (let i = 0; i < water.nx; i++) if (Sim.heightAt(sim, (i + 0.5) * water.st, (j + 0.5) * water.st) > C.MOUNTAIN_GROUND) mountain++;
  const share = water.cliffs / mountain;
  if (share < 0.07 || share > 0.16) fail(where + 'cliffs are ' + (share * 100).toFixed(1) + '% of the mountain ground');
  const cliffAt = (x, y) => Sim.waterAt(sim, x, y) === 3;
  for (const road of sim.roads) {
    let top = 0;
    for (let x = 0; x < C.W; x += 10) { const y = Sim.roadY(road, x); top = Math.max(top, Sim.heightAt(sim, x, y)); if (cliffAt(x, y)) { fail(where + 'a cliff on a road at x ' + x); break; } }
    if (top > 0.65) fail(where + 'a road climbs to ' + top.toFixed(2) + ' (above a pass)');
    totals.top = Math.max(totals.top, top);
  }
  for (let y = 0; y < C.H; y += 10) if (cliffAt(Sim.railX(sim, y), y)) { fail(where + 'a cliff on the railway at y ' + y); break; }
  for (const place of sim.towns.concat(sim.depots)) if (cliffAt(place.x, place.y)) fail(where + place.name + ' stands on a cliff');
  // Reachability over the route squares, joined side to side.
  const nav = sim.nav, cols = nav.nx, rows = nav.ny, blocked = square => nav.water[square] === 3 || (nav.water[square] === 2 && !nav.bridgeOf[square]);
  const reached = new Uint8Array(cols * rows), queue = [];
  for (const road of sim.roads) { const square = Math.floor(Sim.roadY(road, 10) / nav.st) * cols; if (!blocked(square)) { reached[square] = 1; queue.push(square); } }
  for (let k = 0; k < queue.length; k++) { const square = queue[k], i = square % cols, j = (square / cols) | 0; for (const next of [i > 0 ? square - 1 : -1, i < cols - 1 ? square + 1 : -1, j > 0 ? square - cols : -1, j < rows - 1 ? square + cols : -1]) if (next >= 0 && !reached[next] && !blocked(next)) { reached[next] = 1; queue.push(next); } }
  let walledIn = 0; for (let square = 0; square < cols * rows; square++) if (!reached[square] && !blocked(square)) walledIn++;
  if (walledIn) fail(where + walledIn + ' route squares of open ground cannot be reached');
  // A battery sent from the valley up onto bare rock keeps to the valley floor and the roads on the way.
  const rock = []; for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const x = (i + 0.5) * nav.st, y = (j + 0.5) * nav.st; if (Sim.heightAt(sim, x, y) > C.ROCK_LINE && x < C.W / 2) rock.push({ x, y }); }
  const from = { x: Sim.railX(sim, C.H / 2) - 120, y: C.H / 2 };
  for (let k = 0; k < 3 && rock.length; k++) {
    const goal = rock[Math.floor(rock.length * (k + 0.5) / 3)], path = Sim.route(sim, from.x, from.y, goal.x, goal.y, true);
    let last = from; totals.routes++;
    for (const point of path) {
      const span = Sim.dist(last.x, last.y, point.x, point.y); if (span < 1) continue;
      for (let along = 0; along <= span; along += 10) { const x = last.x + (point.x - last.x) * along / span, y = last.y + (point.y - last.y) * along / span; if (!Sim.gunGround(sim, x, y) && Sim.gunGround(sim, last.x, last.y)) { fail(where + 'a battery route leaves the road at ' + (x | 0) + ',' + (y | 0) + ' (height ' + Sim.heightAt(sim, x, y).toFixed(2) + ')'); along = span + 1; path.length = 0; } }
      last = point;
    }
  }
  totals.cliff += share; totals.passes += sim.passes.length / 2; totals.roads += sim.roads.length;
}
// Supply reach by height.
const sim = Sim.create(1, { front: 'italian' });
const sample = height => { for (let y = 40; y < C.H; y += 20) for (let x = 40; x < C.W; x += 20) { const h = Sim.heightAt(sim, x, y); if (Math.abs(h - height) < 0.05) return { x, y }; } return null; };
const reachOf = height => { const spot = sample(height); return spot ? Sim.supplyReachAt(sim, spot.x, spot.y) : null; };
if (reachOf(0.1) !== Infinity || reachOf(0.6) !== C.SUPPLY_REACH_SLOPE || reachOf(1.2) !== C.SUPPLY_REACH_ROCK) fail('supply reach by height: ' + [reachOf(0.1), reachOf(0.6), reachOf(1.2)]);
// Ridge sight: from the valley floor, the ground just behind the far crest of our own ridge is out of sight.
const spineAt = y => { let best = null; for (let x = 400; x < C.W / 2; x += 10) { const h = Sim.heightAt(sim, x, y); if (!best || h > best.h) best = { x, h }; } return best; };
let hidden = 0, tried = 0;
for (let y = 200; y < C.H - 200; y += 100) {
  const crest = spineAt(y); if (crest.h < 1) continue;
  tried++;
  const viewer = { x: crest.x + 330, y }, target = { x: crest.x - 250, y };
  const one = Object.assign({}, sim, { armies: [{ alive: true, side: 0, body: [viewer], x: viewer.x, y: viewer.y, dots: [] }], guns: [], planes: [], towns: [], peaks: [], depots: [], roads: [], trains: [] });
  const sight = Sim.vision(one, 0, null, true);
  if (Sim.dist(viewer.x, viewer.y, target.x, target.y) < C.VIS_ARMY && Sim.heightAt(sim, target.x, target.y) < crest.h - 0.2 && !Sim.seen(sight, target.x, target.y)) hidden++;
}
if (tried && hidden / tried < 0.6) fail('ridge sight: only ' + hidden + ' of ' + tried + ' spots behind a crest were hidden from the valley');
console.log('maps', seeds, 'cliffs', (totals.cliff / seeds * 100).toFixed(1) + '% of mountain ground', 'passes a ridge', (totals.passes / seeds).toFixed(1), 'roads', (totals.roads / seeds).toFixed(1), 'highest road', totals.top.toFixed(2), 'battery routes', totals.routes, 'behind-crest spots hidden', hidden + '/' + tried);
console.log(problems ? problems + ' problem(s)' : 'no problems');
