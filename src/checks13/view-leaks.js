// The fogged view (sim/view.js) must never tell a side what it may not know. Plays computer-against-computer battles
// and, every few seconds, builds Sim.viewFor for each side and fails if anything leaks, one check per channel:
//   units   - an enemy army, battery, aircraft, train, convoy, shell or wreck out of sight, or a field of one in sight
//             that cannot be seen (its orders, plans, ammunition, supply, notes...), or a reference to a hidden unit;
//   marks   - a crater, a fallen man, a ruin, stripped woods, a cart track, an old trench, a broken road, an engineer
//             road, a pontoon, a blown bridge or who holds a town, that the side has not seen;
//   events  - a log event of the enemy's the side did not witness, or an enemy report with its staff notes;
//   private - the enemy's points, plans, purchases, spending, reinforcements or best units, or any `ai` / `intel` notes.
// Also: the view survives JSON unchanged, viewFor changes nothing in the battle (hashed before and after, and a twin
// battle played without views must end the same), and applyView applied twice changes nothing and keeps every
// unit's object (and every kept order) the same object.
// Usage (from src/, after sh build.sh): node checks13/view-leaks.js [dir] [seconds] [seed ...]
//   e.g. node checks13/view-leaks.js . 600 1 2 3
const fs = require('fs'), vm = require('vm'), crypto = require('crypto');
const dir = process.argv[2] || __dirname + '/..', seconds = +process.argv[3] || 600, seeds = process.argv.slice(4).map(Number).filter(Boolean);
if (!seeds.length) seeds.push(1, 2, 3);
const load = () => { const ctx = {}; vm.createContext(ctx); vm.runInContext(fs.readFileSync(dir + '/sim.js', 'utf8') + '\n' + fs.readFileSync(dir + '/ai.js', 'utf8') + '\nthis.Sim=Sim;this.AI=AI;', ctx); return ctx; };
const { Sim, AI } = load(), C = Sim.C;
const EVERY = 3;                    // seconds of battle between checks
const FAR = 1e300;

let failures = 0, checks = 0;
const failed = new Map();           // channel -> count, so a flood of one kind does not drown the rest
function fail(channel, seed, side, time, text) {
  failures++; failed.set(channel, (failed.get(channel) || 0) + 1);
  if (failed.get(channel) <= 12) console.log('  FAIL [' + channel + '] seed ' + seed + ' side ' + side + ' t ' + time.toFixed(1) + ': ' + text);
}
// The same hash as fingerprint.js: every value in the battle, in order.
const SKIP = new Set(['seat', 'seats']);
function hash(sim) {
  const seen = new WeakSet(), out = [];
  const walk = value => {
    if (typeof value === 'function' || value === undefined) return;
    if (value === null || typeof value !== 'object') { out.push(typeof value === 'number' ? value.toPrecision(15) : String(value)); return; }
    if (seen.has(value)) { out.push('#'); return; }
    seen.add(value);
    if (value instanceof Map) { out.push('M'); for (const [key, item] of value) { walk(key); walk(item); } return; }
    if (value instanceof Set) { out.push('S'); for (const item of value) walk(item); return; }
    out.push(Array.isArray(value) || ArrayBuffer.isView(value) ? '[' : '{');
    for (const key of Object.keys(value)) if (!SKIP.has(key)) walk(value[key]);
    out.push(']');
  };
  walk(sim);
  return crypto.createHash('sha1').update(out.join(',')).digest('hex').slice(0, 12);
}
function deepEqual(a, b) {
  if (a === b) return true;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object') return Number.isNaN(a) && Number.isNaN(b);
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const keysA = Object.keys(a), keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  return keysA.every(key => Object.prototype.hasOwnProperty.call(b, key) && deepEqual(a[key], b[key]));
}
// Every key anywhere in a value, with its path.
function* allKeys(value, path) {
  if (value === null || typeof value !== 'object') return;
  for (const key of Object.keys(value)) { yield [key, path + '.' + key, value[key]]; yield* allKeys(value[key], path + '.' + key); }
}
const unpack = text => { const points = []; const bytes = Buffer.from(text || '', 'base64'); for (let i = 0; i + 3 < bytes.length; i += 4) points.push({ x: bytes.readUInt16LE(i) / 2 - 4096, y: bytes.readUInt16LE(i + 2) / 2 - 4096 }); return points; };
// A view leaves out what the viewer already has (view.same, a unit's `same`, dots sent as { moves } from the last copy).
// The checks below judge the whole view as the viewer ends up knowing it: this fills those parts back in from the
// watcher's own record of what it was sent before.
const KEPT_PARTS = ['sight', 'stats', 'wrecks', 'works', 'towns', 'depots'];
function fillIn(watcher, view) {
  const full = JSON.parse(JSON.stringify(view)), kept = watcher.kept;
  for (const key of full.same || []) full[key] = kept.parts[key];
  delete full.same;
  for (const key of KEPT_PARTS) if (full[key] !== undefined) kept.parts[key] = full[key];
  for (const [kind, list] of [['a', full.armies], ['g', full.guns], ['p', full.planes]]) for (const unit of list) {
    if (unit.alive === false) continue;
    const key = kind + unit.id, before = kept.units.get(key) || {};
    for (const field of unit.same || []) if (field in before) unit[field] = before[field];
    delete unit.same;
    for (const field of ['dots', 'ranks', 'body']) {
      const value = unit[field]; if (value === undefined) continue;
      let codes;
      if (typeof value === 'string') { const bytes = Buffer.from(value, 'base64'); codes = []; for (let i = 0; i + 1 < bytes.length; i += 2) codes.push(bytes.readUInt16LE(i)); }
      else {
        const old = kept.codes.get(key + field), steps = Buffer.from(value.moves, 'base64');
        if (!old || old.length !== steps.length) { fail('apply', 0, watcher.side, view.time, 'moves for ' + key + ' ' + field + ' without a list of the same length before'); codes = old || []; }
        else codes = old.map((code, i) => code + steps.readInt8(i));
      }
      kept.codes.set(key + field, codes);
      const bytes = Buffer.alloc(codes.length * 2); codes.forEach((code, i) => bytes.writeUInt16LE(code, i * 2));
      unit[field] = bytes.toString('base64');
    }
    kept.units.set(key, Object.assign({}, unit));
  }
  return full;
}

// What may be told of an enemy unit in sight (anything else is a leak).
const ENEMY_KEYS = {
  army: new Set(['id', 'side', 'seat', 'name', 'x', 'y', 'heading', 'facing', 'mode', 'width', 'depth', 'bend', 'alive', 'entrenched', 'digging', 'dig', 'digAt', 'leaving', 'trench', 'wire', 'bunker', 'reinforced',
    'firing', 'formed', 'suppression', 'hillHeight', 'wood', 'rubble', 'stream', 'rear', 'flanked', 'engineer', 'parent', 'near', 'targets', 'gunShots', 'shelled', 'dots', 'ranks', 'body', 'charge', 'rout', 'job', 'same']),
  gun: new Set(['id', 'gun', 'side', 'seat', 'name', 'x', 'y', 'heading', 'hp', 'state', 't', 'alive', 'firing', 'shotAt', 'underFire', 'shelled', 'stormUntil']),
  plane: new Set(['id', 'plane', 'side', 'seat', 'name', 'kind', 'x', 'y', 'heading', 'hp', 'state', 'alive', 'firing', 'firingAt', 'strafeAt', 'hit', 'target']),
  train: new Set(['id', 'kind', 'side', 'alive', 'x', 'y', 'dir', 'hp', 'state', 'arrived', 't1', 'aimAt', 'shotAt', 'target']),
  convoy: new Set(['id', 'side', 'x', 'y', 'heading']),
  dead: new Set(['id', 'side', 'name', 'alive', 'x', 'y', 'dots', 'engineer', 'parent', 'mergedInto', 'gun', 'plane', 'kind'])
};
const CHARGE_KEYS = new Set(['phase', 'morale', 'home', '$k']);
const ENEMY_REPORT_KEYS = new Set(['id', 'side', 'won', 'kind', 'result', 'target', 'mine', 'theirs', 'time', 'sent', 'x', 'y', 't', 'front', 'i']);
const ENEMY_FRONT_KEYS = new Set(['menMine', 'menTheirs', 'armiesMine', 'armiesTheirs', 'gunsMine', 'gunsTheirs', 'planesMine', 'planesTheirs', 'targetFate', 'assaultNames']);
const close = (a, b) => Math.abs(a - b) < 0.6;

// One viewer: its memory for viewFor, its copy of the map for applyView, and what the check itself has seen.
function viewer(seed, side) {
  return { side, memory: {}, kept: { parts: {}, units: new Map(), codes: new Map() }, target: Sim.create(seed), shownBefore: new Set(), lastSeen: new Map(), worksSeen: new Set(), breaksSeen: new Set(), laneSeen: new Map(), places: new Map(), depotState: new Map(), pontoons: new Set() };
}

function checkView(sim, watcher, view, seed, sight) {
  const side = watcher.side, enemy = 1 - side, time = sim.time, canSee = (x, y) => Sim.seen(sight, x, y);
  const leak = (channel, text) => fail(channel, seed, side, time, text);
  checks++;
  // --- units ---
  const spotted = new Set();
  for (const army of sim.armies) if (army.alive && army.side === enemy) { for (let i = 0; i < army.dots.length; i += 4) if (canSee(army.dots[i].x, army.dots[i].y)) { spotted.add(army.id); break; } }
  for (const gun of sim.guns) if (gun.alive && gun.side === enemy && canSee(gun.x, gun.y)) spotted.add(gun.id);
  for (const plane of sim.planes) if (plane.alive && plane.side === enemy && plane.state !== 'landed' && canSee(plane.x, plane.y)) spotted.add(plane.id);
  for (const id of spotted) watcher.lastSeen.set(id, time);
  const inView = new Set();
  for (const [kind, list, battleList] of [['army', view.armies, sim.armies], ['gun', view.guns, sim.guns], ['plane', view.planes, sim.planes]]) {
    for (const unit of list) {
      if (unit.side !== enemy) continue;
      if (unit.alive === false) {
        for (const key of Object.keys(unit)) if (!ENEMY_KEYS.dead.has(key)) leak('units', 'dead enemy ' + kind + ' ' + unit.id + ' carries ' + key);
        if (!watcher.shownBefore.has(unit.id)) leak('units', 'dead enemy ' + kind + ' ' + unit.id + ' sent though not in the last view');
        continue;
      }
      inView.add(unit.id);
      if (!spotted.has(unit.id)) leak('units', 'enemy ' + kind + ' ' + unit.id + ' (' + unit.name + ') sent while out of sight');
      for (const key of Object.keys(unit)) if (!ENEMY_KEYS[kind].has(key)) leak('units', 'enemy ' + kind + ' ' + unit.id + ' carries ' + key);
      if (kind === 'army') {
        // (dots travel to half a unit: one right on the edge of a square may round across it)
        for (const dot of unpack(unit.dots)) if (![[0, 0], [-0.26, -0.26], [0.26, -0.26], [-0.26, 0.26], [0.26, 0.26]].some(([dx, dy]) => canSee(dot.x + dx, dot.y + dy))) { leak('units', 'enemy army ' + unit.id + ' sends a dot out of sight at ' + dot.x.toFixed(0) + ',' + dot.y.toFixed(0)); break; }
        if (unit.charge) for (const key of Object.keys(unit.charge)) if (!CHARGE_KEYS.has(key)) leak('units', 'enemy charge carries ' + key);
        if (unit.rout && Object.keys(unit.rout).length) leak('units', 'enemy rout carries ' + Object.keys(unit.rout));
        if (unit.job && Object.keys(unit.job).join() !== 'state') leak('units', 'enemy job carries ' + Object.keys(unit.job));
      }
    }
  }
  for (const id of spotted) if (!inView.has(id)) leak('units', 'enemy unit ' + id + ' in sight but missing from the view');
  watcher.shownBefore = inView;
  // References to units: only own ones or enemy ones in the view.
  for (const [key, path, value] of allKeys(view, 'view')) if (key === '$u') {
    const unit = [...sim.armies, ...sim.guns, ...sim.planes].find(other => other.id === value);
    if (unit && unit.side === enemy && !inView.has(value)) leak('units', 'reference to hidden enemy unit ' + value + ' at ' + path);
  }
  for (const army of view.armies) if (army.side === side && army.alive && army.near === null && army.nearDist !== FAR) leak('units', 'own army ' + army.id + ' tells the distance to a hidden enemy');
  for (const train of view.trains) if (train.side === enemy) {
    const real = sim.trains.find(other => other.id === train.id);
    if (!real || !Sim.trainCars(sim, real).some(car => car.y > 0 && car.y < C.H && canSee(car.x, car.y))) leak('units', 'enemy train ' + train.id + ' sent while out of sight');
    for (const key of Object.keys(train)) if (!ENEMY_KEYS.train.has(key)) leak('units', 'enemy train carries ' + key);
  }
  for (const convoy of view.convoys) if (convoy.side === enemy) {
    if (!canSee(convoy.x, convoy.y)) leak('units', 'enemy convoy ' + convoy.id + ' out of sight');
    for (const key of Object.keys(convoy)) if (!ENEMY_KEYS.convoy.has(key)) leak('units', 'enemy convoy carries ' + key);
  }
  for (const shell of view.shells) if (shell.side === enemy) {
    if (Object.keys(shell).sort().join() !== 'side,x,y') leak('units', 'enemy shell carries ' + Object.keys(shell));
    const match = sim.shells.some(real => { if (real.side !== enemy) return false; const progress = Math.min(1, (time - real.t0) / (real.t1 - real.t0)), x = real.x0 + (real.x - real.x0) * progress, y = real.y0 + (real.y - real.y0) * progress; return canSee(x, y) && close(x, shell.x); });
    if (!match) leak('units', 'enemy shell at ' + shell.x + ',' + shell.y + ' not in sight');
  }
  for (const wreck of view.wrecks) if (wreck.side === enemy && !canSee(wreck.x, wreck.y)) leak('units', 'enemy train wreck out of sight');

  // --- marks ---
  for (const [i, x, y] of view.marks.impacts) { const real = sim.impacts[i]; if (!real || !close(real.x, x) || !canSee(real.x, real.y)) leak('marks', 'crater ' + i + ' sent while its spot is out of sight'); }
  for (const [, x, y, corpseSide] of view.marks.corpses) if (corpseSide === enemy && ![[0, 0], [-0.01, -0.01], [0.01, -0.01], [-0.01, 0.01], [0.01, 0.01]].some(([dx, dy]) => canSee(x + dx, y + dy))) leak('marks', 'an enemy fallen man out of sight at ' + x + ',' + y);
  for (const [townId, index] of view.marks.ruins) { const house = sim.townPlans[townId].houses[index]; if (!house.ruined || !canSee(house.x, house.y)) leak('marks', 'ruin ' + townId + ':' + index + ' out of sight'); }
  const forest = view.marks.forest; for (let k = 0; k < forest.length; k += 2) { const cell = forest[k], f = sim.forest; if (!canSee((cell % f.nx + 0.5) * f.st, (Math.floor(cell / f.nx) + 0.5) * f.st)) leak('marks', 'stripped wood ' + cell + ' out of sight'); }
  const track = view.marks.track; for (let k = 0; k < track.length; k += 5) { const cell = track[k], t = sim.track; if (!canSee((cell % t.nx + 0.5) * t.st, Math.floor(cell / t.nx) * t.st + t.st / 2)) leak('marks', 'cart track ' + cell + ' out of sight'); }
  const seesWork = work => canSee(work.x, work.y) || [-0.4, 0.4].some(fraction => { const point = Sim.closestOnLine(work, work.x - Math.sin(work.facing) * work.width * fraction, work.y + Math.cos(work.facing) * work.width * fraction); return canSee(point.x, point.y); });
  for (const work of sim.works) if (work.side !== side && seesWork(work)) watcher.worksSeen.add(work.id);
  for (const work of view.works) if (work.side !== side && !watcher.worksSeen.has(work.id)) leak('marks', 'enemy old trench ' + work.id + ' never seen');
  for (const roadBreak of sim.breaks) if (roadBreak.side !== side && canSee(roadBreak.x, roadBreak.y)) watcher.breaksSeen.add(roadBreak.id);
  for (const roadBreak of view.breaks) if (roadBreak.side !== side && !watcher.breaksSeen.has(roadBreak.id)) leak('marks', 'enemy broken road ' + roadBreak.id + ' never seen');
  for (const lane of sim.lanes) if (lane.kind === 'engineer' && lane.side !== side) {
    const seenPoints = watcher.laneSeen.get(lane.id) || new Set(); watcher.laneSeen.set(lane.id, seenPoints);
    const built = Math.min(lane.pts.length, Math.floor(lane.built + 1e-6));
    for (let i = 0; i < built; i++) if (canSee(lane.pts[i].x, lane.pts[i].y)) seenPoints.add(Math.round(lane.pts[i].x * 2) + ',' + Math.round(lane.pts[i].y * 2));
  }
  for (const lane of view.lanes) if (lane.side !== side) {
    if (lane.pts) leak('marks', 'enemy engineer road ' + lane.id + ' sent whole');
    const seenPoints = watcher.laneSeen.get(lane.id) || new Set();
    for (const piece of lane.pieces || []) for (const point of unpack(piece)) if (!seenPoints.has(Math.round(point.x * 2) + ',' + Math.round(point.y * 2))) { leak('marks', 'enemy engineer road ' + lane.id + ' point never seen'); break; }
  }
  for (const bridge of sim.bridges || []) if (bridge.kind === 'pontoon' && bridge.side !== side && canSee(bridge.x, bridge.y)) watcher.pontoons.add(bridge.id);
  for (const data of view.bridges) {
    const bridge = sim.bridges.find(other => other.id === data.id);
    if (data.intact !== bridge.known[side]) leak('marks', 'bridge ' + bridge.id + ' sent as ' + (data.intact ? 'standing' : 'down') + ', not as last seen');
    if (data.owner !== -1 && data.owner !== side && !canSee(bridge.x, bridge.y)) leak('marks', 'bridge ' + bridge.id + ' holder told out of sight');
    if (bridge.kind === 'pontoon' && bridge.side !== side && !watcher.pontoons.has(bridge.id)) leak('marks', 'enemy pontoon ' + bridge.id + ' never seen');
  }
  // Who holds a town: the map's old rule, worked out here on its own.
  const placeRule = (key, place) => {
    const before = watcher.places.get(key);
    if (place.owner === side || before === side || canSee(place.x, place.y)) watcher.places.set(key, place.contested ? -2 : place.owner);
    return watcher.places.has(key) ? watcher.places.get(key) : -1;
  };
  for (const town of sim.towns) { const want = placeRule('t' + town.id, town), got = view.towns.find(other => other.id === town.id).held; if (got !== want) leak('marks', 'town ' + town.name + ' sent as held by ' + got + ', the side knows ' + want); }
  for (const depot of sim.depots) {
    const data = view.depots.find(other => other.id === depot.id), want = depot.town != null ? watcher.places.get('t' + depot.town) : placeRule('d' + depot.id, depot);
    if (data.held !== (want == null ? -1 : want)) leak('marks', 'depot ' + depot.name + ' holder ' + data.held + ', the side knows ' + want);
    if (depot.owner === side || canSee(depot.x, depot.y)) watcher.depotState.set(depot.id, !!depot.wrecked + ':' + (depot.why || ''));
    const known = watcher.depotState.get(depot.id) || 'false:';
    if (known !== data.wrecked + ':' + data.why) leak('marks', 'depot ' + depot.name + ' state ' + data.wrecked + ':' + data.why + ', the side knows ' + known);
  }
  let railSeen = false; for (let y = 0; y <= C.H; y += 25) if (canSee(Sim.railX(sim, y) + (enemy === 0 ? -9 : 9), y)) railSeen = true;
  if (view.rail.held[enemy] && (!railSeen || Object.keys(view.rail.held[enemy]).length)) leak('marks', 'the enemy\'s railway told out of sight, or with its depot count');

  // --- events ---
  for (const event of view.events) {
    const real = sim.events[event.i];
    if (!real || real.text !== event.text) { leak('events', 'event ' + event.i + ' does not match the battle'); continue; }
    if (real.side === side) continue;
    if (real.secret) { leak('events', 'a secret enemy event: ' + real.text); continue; }
    if (real.town != null) { if (!canSee(real.x, real.y)) leak('events', 'enemy town event out of sight: ' + real.text); continue; }
    let unit = null; for (const list of [sim.armies, sim.guns, sim.planes]) for (const candidate of list) if (candidate.side === real.side && candidate.name && real.text.includes(candidate.name) && (!unit || candidate.name.length > unit.name.length)) unit = candidate;
    if (!unit || time - (watcher.lastSeen.has(unit.id) ? watcher.lastSeen.get(unit.id) : -99) >= 2.5) leak('events', 'enemy event not witnessed: ' + real.text);
  }
  for (const report of view.reports) if (report.side === enemy) {
    for (const key of Object.keys(report)) if (!ENEMY_REPORT_KEYS.has(key)) leak('events', 'enemy report carries ' + key);
    for (const key of Object.keys(report.front || {})) if (!ENEMY_FRONT_KEYS.has(key)) leak('events', 'enemy report front carries ' + key);
    if (report.kind === 'ended' || (/^called off/.test(report.result) && !report.sent)) leak('events', 'enemy report the defender would not have had');
  }

  // --- private: points, plans, purchases, stats, notes ---
  if (view.points[enemy] !== null) leak('private', 'enemy points sent: ' + view.points[enemy]);
  if (view.planEnd[enemy] !== -999 || view.planWon[enemy] !== false) leak('private', 'enemy offensive timing sent');
  for (const plan of view.plans) if (plan.side !== side) leak('private', 'enemy plan ' + plan.id + ' sent');
  for (const key of ['gunsBought', 'planesBought', 'armiesBought', 'engBought', 'armyCount', 'engCount', 'roadsOpen', 'trainsLost', 'gunKills']) if (view[key] && view[key][enemy] !== null) leak('private', 'enemy ' + key + ' sent');
  if (view.rail.owner !== -1 && view.rail.owner !== side) leak('private', 'who runs the railway sent while it is the enemy');
  const enemyTally = view.stats.lost[enemy];
  if (enemyTally.spent || enemyTally.reinforced) leak('private', 'enemy spending or reinforcements sent');
  if (view.stats.startPoints[enemy]) leak('private', 'enemy starting points sent');
  for (const key in view.stats.units) if (view.stats.units[key].side !== side) leak('private', 'enemy unit record ' + key + ' sent');
  for (const [key, path] of allKeys(view, 'view')) if (key === 'ai' || key === 'intel' || key === 'statsAt' || (key === 'lost0' && path.includes('.plans.'))) leak('private', 'notes sent at ' + path);
  for (const plan of sim.plans) if (plan.side === enemy && JSON.stringify(view).includes('"targetName":' + JSON.stringify(plan.targetName))) leak('private', 'an enemy plan\'s target is in the view');
}

// applyView: JSON round trip, idempotent, and objects kept by id.
function checkApply(watcher, view, seed, time) {
  const wire = JSON.parse(JSON.stringify(view));
  if (!deepEqual(wire, view)) fail('wire', seed, watcher.side, time, 'the view does not survive JSON unchanged');
  const target = watcher.target, before = new Map();
  for (const list of [target.armies, target.guns, target.planes]) for (const unit of list) before.set(unit.id, unit);
  Sim.applyView(target, wire);
  const units = new Map(); for (const list of [target.armies, target.guns, target.planes]) for (const unit of list) units.set(unit.id, unit);
  if (watcher.applied) for (const [id, unit] of units) if (before.has(id) && before.get(id) !== unit) fail('apply', seed, watcher.side, time, 'unit ' + id + ' changed object between views');
  // The copy as text, units met inside other units written as their id.
  const units0 = new Set([...target.armies, ...target.guns, ...target.planes]);
  const asText = value => JSON.stringify(value, function (key, item) { if (item === Infinity) return 'Inf'; if (key !== '' && item && typeof item === 'object' && units0.has(item) && !Array.isArray(this)) return '@' + item.id; return item; });
  const snapshot = () => asText({ armies: target.armies, guns: target.guns, planes: target.planes, trains: target.trains, convoys: target.convoys, shells: target.shells, plans: target.plans, works: target.works, breaks: target.breaks,
    lanes: target.lanes.map(lane => [lane.id, lane.pts.length, lane.built]), impacts: target.impacts.length, corpses: target.corpses.length, events: target.events.length, reports: target.reports.length, points: target.points, towns: target.towns.map(town => [town.owner, town.contested]),
    bridges: target.bridges.map(bridge => [bridge.id, bridge.intact, bridge.owner]), forest: target.forest.ver, sight: Array.from(target.viewSight.v.subarray(0, 4000)).join('') });
  watcher.applied = true;
  const first = snapshot(), orders = target.armies.map(army => army.order);
  Sim.applyView(target, JSON.parse(JSON.stringify(view)));
  const second = snapshot();
  if (second !== first) {
    let at = 0; while (first[at] === second[at]) at++;
    fail('apply', seed, watcher.side, time, 'applying the same view twice changed the copy near ' + first.slice(Math.max(0, at - 90), at + 30) + ' / ' + second.slice(at, at + 30));
  }
  target.armies.forEach((army, i) => { if (army.order !== orders[i]) fail('apply', seed, watcher.side, time, 'army ' + army.id + ' order object changed on the same view'); });
  // Sim helpers the page calls must work on the copy.
  for (const army of target.armies) if (army.alive && army.side === watcher.side) { Sim.trenchHold(army); Sim.stamina(target, army); Sim.closestOnLine(army, army.x, army.y); if (army.mode === 'line') Sim.previewDig(target, army, army.x + 50, army.y); }
  Sim.battleStats(target); Sim.cantBuy(target, watcher.side, 'gun');
}

const started = Date.now();
for (const seed of seeds) {
  const sim = Sim.create(seed), ais = [AI.create(sim, 0), AI.create(sim, 1)];
  // A twin played the same way without any views: both must end alike.
  const twinCtx = seed === seeds[0] ? load() : null, twin = twinCtx ? twinCtx.Sim.create(seed) : null, twinAis = twin ? [twinCtx.AI.create(twin, 0), twinCtx.AI.create(twin, 1)] : null;
  const watchers = [viewer(seed, 0), viewer(seed, 1)];
  let sizes = [], costs = [];
  for (let tick = 1; tick <= seconds * 30 && sim.winner === null; tick++) {
    for (const ai of ais) AI.update(ai, 1 / 30);
    Sim.step(sim, 1 / 30);
    if (twin) { for (const ai of twinAis) twinCtx.AI.update(ai, 1 / 30); twinCtx.Sim.step(twin, 1 / 30); }
    if (tick % (EVERY * 30)) continue;
    for (const watcher of watchers) {
      const before = hash(sim), sight = Sim.vision(sim, watcher.side, null, true);
      const clock = process.hrtime.bigint(), view = Sim.viewFor(sim, watcher.side, watcher.memory), cost = Number(process.hrtime.bigint() - clock) / 1e6;
      if (hash(sim) !== before) fail('pure', seed, watcher.side, sim.time, 'viewFor changed the battle');
      if (view.over) continue;
      checkView(sim, watcher, fillIn(watcher, view), seed, sight);
      checkApply(watcher, view, seed, sim.time);
      sizes.push(JSON.stringify(view).length); costs.push(cost);
      // Now and then a viewer that joins afresh (no memory) must be just as clean.
      if (tick % (30 * 30) === 0) { const fresh = Sim.viewFor(sim, watcher.side); const probe = Object.assign(viewer(seed, watcher.side), { worksSeen: watcher.worksSeen, breaksSeen: watcher.breaksSeen, laneSeen: watcher.laneSeen, pontoons: watcher.pontoons, lastSeen: watcher.lastSeen });
        probe.shownBefore = new Set(); checkFresh(sim, probe, fresh, seed, sight); }
    }
  }
  if (twin && hash(twin) !== hash(sim)) fail('pure', seed, -1, sim.time, 'the battle with views ended differently from its twin without (' + hash(sim) + ' vs ' + hash(twin) + ')');
  const late = sizes.slice(-20), lateCost = costs.slice(-20);
  console.log('seed ' + seed + ': ' + sim.time.toFixed(0) + ' s' + (sim.winner !== null ? ' (won by side ' + sim.winner + ')' : '') + ', view late in the match ' + Math.round(late.reduce((a, b) => a + b, 0) / (late.length || 1)) + ' bytes, ' +
    (lateCost.reduce((a, b) => a + b, 0) / (lateCost.length || 1)).toFixed(2) + ' ms to build' + (twin ? ', twin without views ended the same' : ''));
}
// A first view (no memory) carries only what is known now: the same unit, mark and private checks, and nothing
// remembered from before (an enemy old trench, broken road or engineer road must be in sight now).
function checkFresh(sim, probe, view, seed, sight) {
  const canSee = (x, y) => Sim.seen(sight, x, y);
  probe.worksSeen = new Set(sim.works.filter(work => work.side === probe.side || canSee(work.x, work.y) || [-0.4, 0.4].some(fraction => { const point = Sim.closestOnLine(work, work.x - Math.sin(work.facing) * work.width * fraction, work.y + Math.cos(work.facing) * work.width * fraction); return canSee(point.x, point.y); })).map(work => work.id));
  probe.breaksSeen = new Set(sim.breaks.filter(roadBreak => canSee(roadBreak.x, roadBreak.y)).map(roadBreak => roadBreak.id));
  probe.laneSeen = new Map(); probe.pontoons = new Set();
  view = fillIn(probe, view);
  const savedEvents = view.events; view.events = [];        // a fresh viewer's backlog of events is judged by what it sees now, which the main check does not model
  checkView(sim, probe, view, seed, sight);
  view.events = savedEvents;
  for (const event of view.events) { const real = sim.events[event.i]; if (real.side !== probe.side && real.secret) fail('events', seed, probe.side, sim.time, 'a fresh view carries a secret enemy event'); }
}
console.log((failures ? 'FAILED: ' + failures + ' leaks or faults (' + [...failed].map(([channel, count]) => channel + ' ' + count).join(', ') + ')' : 'OK: no leaks') + ' in ' + checks + ' views, ' + Math.round((Date.now() - started) / 1000) + ' s');
process.exit(failures ? 1 : 0);
