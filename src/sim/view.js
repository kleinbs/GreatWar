  // FILE sim/view.js : the fogged view. Sim.viewFor(sim, side, memory) is everything one side may know of the battle,
  // as plain data that survives JSON; Sim.applyView(target, view) lays a view over a copy of the map made with
  // Sim.create(seed), so the drawing code reads a sim-shaped object that holds only what that side may know.
  /* ---------- the fogged view ---------- */

  // The view holds, for one side:
  //   its own units in full (orders, plans, points, supply, engineer jobs, fall-back lines...), never their `ai` notes;
  //   enemy units only while that side sees them, and then only what can be seen (where, how many dots in sight,
  //   formation, trench, firing, charging); never their orders, plans, points, supply or notes;
  //   marks on the ground (craters, the fallen, ruins, stripped woods, cart tracks, old trenches, broken roads, enemy
  //   engineer roads, blown bridges, who holds each town) once that side has seen them;
  //   the battle log's events that side may know of.
  // `memory` is a plain object the caller keeps for one viewer (pass {} the first time, and a new {} on a reconnect):
  // viewFor writes into it what that viewer has already been told, so marks and events are sent once and what the
  // viewer saw of the enemy's works is remembered as it was seen. Without it a view tells everything known just now.
  const VIEW_FORMAT = 2;
  const FAR = 1e300;                                        // Infinity does not survive JSON: sent as FAR
  const viewKeys = new WeakMap(); let nextViewKey = 1;      // a key for battle objects (orders, charges, corpses), kept outside the battle
  const keyOf = object => { let key = viewKeys.get(object); if (!key) { key = nextViewKey++; viewKeys.set(object, key); } return key; };
  const cutCache = new WeakMap();                           // battle -> each side's cut roads, worked out without touching the battle

  function roundNumber(value) {
    if (!Number.isFinite(value)) return value > 0 ? FAR : value < 0 ? -FAR : null;
    if (Number.isInteger(value)) return value;
    return Math.abs(value) < 100 ? Math.round(value * 1000) / 1000 : Math.round(value * 100) / 100;
  }
  // A deep copy as plain data. Units met on the way (armies, batteries, aircraft) become { $u: id }, or null when
  // this side may not know them (refs says which).
  function plainCopy(value, refs, depth) {
    if (typeof value === 'number') return roundNumber(value);
    if (value === null || typeof value !== 'object') return typeof value === 'function' ? undefined : value;
    if (refs && refs.has(value)) return refs.get(value);
    if ((depth || 0) > 8 || value instanceof Map || value instanceof Set) return undefined;
    if (ArrayBuffer.isView(value)) return Array.from(value, roundNumber);
    if (Array.isArray(value)) return value.map(item => { const copy = plainCopy(item, refs, (depth || 0) + 1); return copy === undefined ? null : copy; });
    const out = {};
    for (const key in value) { const copy = plainCopy(value[key], refs, (depth || 0) + 1); if (copy !== undefined) out[key] = copy; }
    return out;
  }
  const copyKeys = (object, keys, refs) => { const out = {}; for (const key of keys) if (object[key] !== undefined) { const copy = plainCopy(object[key], refs, 1); if (copy !== undefined) out[key] = copy; } return out; };
  // Nested objects that keep their identity on the client as long as they do in the battle (the UI keeps a WeakSet of orders).
  const keepKeys = (out, object, fields) => { for (const field of fields) if (out[field] && object[field] && typeof object[field] === 'object') out[field].$k = keyOf(object[field]); };

  // Points packed two 16-bit numbers each, to half a unit, as base64 text: a battle has thousands of dots. (Half a
  // unit is far finer than a pixel at any zoom; a coarser grid also lets most men stand still from one view to the next.)
  const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/', PACK_OFFSET = 4096, PACK_SCALE = 2;
  const BASE64_INDEX = new Uint8Array(128), BASE64_CODE = new Uint8Array(64);
  for (let i = 0; i < 64; i++) { BASE64_INDEX[BASE64.charCodeAt(i)] = i; BASE64_CODE[i] = BASE64.charCodeAt(i); }
  // Each point as two whole numbers (x, y), the grid steps the text carries.
  function pointCodes(points) {
    const count = points.length, codes = new Uint16Array(count * 2);
    for (let i = 0; i < count; i++) {
      const point = points[i];
      let x = (point.x + PACK_OFFSET) * PACK_SCALE + 0.5, y = (point.y + PACK_OFFSET) * PACK_SCALE + 0.5;
      codes[i * 2] = x > 0 ? (x < 65535 ? x | 0 : 65535) : 0; codes[i * 2 + 1] = y > 0 ? (y < 65535 ? y | 0 : 65535) : 0;
    }
    return codes;
  }
  function codeBytes(codes) {
    const bytes = new Uint8Array(codes.length * 2);
    for (let i = 0; i < codes.length; i++) { bytes[i * 2] = codes[i] & 255; bytes[i * 2 + 1] = codes[i] >> 8; }
    return bytes;
  }
  const packPoints = points => base64Text(codeBytes(pointCodes(points)));
  function base64Text(bytes) {
    const chars = new Uint16Array(Math.ceil(bytes.length / 3) * 4);
    for (let i = 0, j = 0; i < bytes.length; i += 3, j += 4) {
      const triple = (bytes[i] << 16) | ((bytes[i + 1] || 0) << 8) | (bytes[i + 2] || 0), left = bytes.length - i;
      chars[j] = BASE64_CODE[(triple >> 18) & 63]; chars[j + 1] = BASE64_CODE[(triple >> 12) & 63];
      chars[j + 2] = left > 1 ? BASE64_CODE[(triple >> 6) & 63] : 61; chars[j + 3] = left > 2 ? BASE64_CODE[triple & 63] : 61;   // 61 is '='
    }
    let text = '';
    for (let i = 0; i < chars.length; i += 8192) text += String.fromCharCode.apply(null, chars.subarray(i, i + 8192));
    return text;
  }
  // Points that moved only a little since the viewer's last copy: each point's step on the grid from there, x then y,
  // as signed bytes in base64 (most men stand still or take a step, which the socket's deflate packs well).
  // Returns null when some point moved too far (then the whole list goes again).
  function packMoves(codes, before) {
    const steps = new Int8Array(codes.length);
    for (let i = 0; i < codes.length; i++) { const step = codes[i] - before[i]; if (step < -127 || step > 127) return null; steps[i] = step; }
    return base64Text(new Uint8Array(steps.buffer));
  }
  function base64Bytes(text) {
    let padding = 0; while (padding < 2 && text[text.length - 1 - padding] === '=') padding++;
    const byteCount = text.length / 4 * 3 - padding, bytes = new Uint8Array(byteCount);
    for (let i = 0, j = 0; i < text.length; i += 4) {
      const triple = (BASE64_INDEX[text.charCodeAt(i)] << 18) | (BASE64_INDEX[text.charCodeAt(i + 1)] << 12) | (BASE64_INDEX[text.charCodeAt(i + 2)] << 6) | BASE64_INDEX[text.charCodeAt(i + 3)];
      if (j < byteCount) bytes[j++] = (triple >> 16) & 255; if (j < byteCount) bytes[j++] = (triple >> 8) & 255; if (j < byteCount) bytes[j++] = triple & 255;
    }
    return bytes;
  }
  // The client half of packMoves: each point of `points` (the viewer's copy) moved by its steps.
  function applyMoves(text, points) {
    const steps = new Int8Array(base64Bytes(text).buffer);
    if (steps.length !== points.length * 2) return points;          // not the list these moves were made from: keep it
    for (let i = 0; i < points.length; i++) {
      const point = points[i];
      point.x = (Math.round((point.x + PACK_OFFSET) * PACK_SCALE) + steps[i * 2]) / PACK_SCALE - PACK_OFFSET;
      point.y = (Math.round((point.y + PACK_OFFSET) * PACK_SCALE) + steps[i * 2 + 1]) / PACK_SCALE - PACK_OFFSET;
    }
    return points;
  }
  // Back to points, reusing the objects already in `into` so a dot keeps its object from one view to the next.
  function unpackPoints(text, into) {
    const out = into || [];
    const bytes = base64Bytes(text), byteCount = bytes.length;
    const count = Math.floor(byteCount / 4);
    out.length = count;
    for (let i = 0; i < count; i++) {
      const x = (bytes[i * 4] | (bytes[i * 4 + 1] << 8)) / PACK_SCALE - PACK_OFFSET, y = (bytes[i * 4 + 2] | (bytes[i * 4 + 3] << 8)) / PACK_SCALE - PACK_OFFSET;
      const point = out[i] && typeof out[i] === 'object' ? out[i] : (out[i] = {});
      point.x = x; point.y = y;
    }
    return out;
  }

  // The sight grid as runs: [value, count, value, count, ...] over the squares row by row.
  function packGrid(grid) {
    const runs = []; let value = grid[0], count = 0;
    for (let i = 0; i < grid.length; i++) { if (grid[i] === value) count++; else { runs.push(value, count); value = grid[i]; count = 1; } }
    if (count) runs.push(value, count);
    return runs;
  }
  function unpackGrid(runs, into) {
    let i = 0;
    for (let k = 0; k + 1 < runs.length; k += 2) { into.fill(runs[k], i, i + runs[k + 1]); i += runs[k + 1]; }
    return into;
  }

  // Which enemy unit an event is about: the one whose name is in its text (the longest name, so "11th" beats "1st").
  function eventUnit(sim, event) {
    let best = null;
    for (const list of [sim.armies, sim.guns, sim.planes]) for (const unit of list) if (unit.side === event.side && unit.name && event.text.includes(unit.name) && (!best || unit.name.length > best.name.length)) best = unit;
    return best;
  }
  // What one viewer has already been told, kept by the caller (see the top of this file).
  function viewMemory(memory, sim, side) {
    if (memory.sim === sim && memory.side === side) return memory;
    Object.assign(memory, {
      sim, side, views: 0, lastSeen: new Map(), packed: new Map(), sentText: new Map(), sentFields: new Map(), shownEnemies: new Set(), deadSince: new Map(), eventCursor: 0, reportCursor: 0,
      impactCursor: 0, impactsWaiting: [], corpsesSent: new WeakSet(), ruinsSent: new Set(),
      forest: sim.forest ? Float32Array.from(sim.forest.startDensity) : null, forestVer: -1, forestWaiting: false,
      track: sim.track ? new Float32Array(sim.track.w.length) : null, works: new Map(), breaks: new Map(), lanes: new Map(), pontoons: new Map(),
      places: new Map()
    });
    return memory;
  }

  // Own armies in full, but not the computer's notes, nor the trail and road bookkeeping the picture does not need.
  const OWN_ARMY_SKIP = new Set(['ai', 'intel', 'trail', 'laidBody', 'supplyBest', 'dots', 'body', 'ranks', 'roads', 'lastHitBy', 'shellBy', 'shellHits',
    // the battle's own working state from one tick to the next, which nothing on screen reads
    'px', 'py', 'flankedNow', 'rearNow', 'rearFor', 'how', 'vsTrench', 'pending', 'pendingLosses', 'pendingSupplyLoss', 'startRoad', 'outOfArc', 'tiring',
    'lostFacing', 'lostWidth', 'rerouteAt', 'trainTarget', 'trainAt', 'widenUntil', 'reoccupied', 'concSince', 'concWarn']);
  // What can be seen of an enemy army in sight: where it stands, its formation and trench, firing and charging.
  const SEEN_ARMY_KEYS = ['id', 'side', 'seat', 'name', 'x', 'y', 'heading', 'facing', 'mode', 'width', 'depth', 'bend', 'alive', 'entrenched', 'digging', 'dig', 'digAt', 'leaving',
    'trench', 'wire', 'bunker', 'reinforced', 'firing', 'formed', 'suppression', 'hillHeight', 'wood', 'rubble', 'stream', 'rear', 'flanked', 'engineer', 'parent', 'near', 'targets', 'gunShots', 'shelled', 'machineGuns', 'mgHeavy'];
  const SEEN_GUN_KEYS = ['id', 'gun', 'side', 'seat', 'name', 'x', 'y', 'heading', 'hp', 'state', 't', 'alive', 'firing', 'shotAt', 'underFire', 'shelled'];
  const SEEN_PLANE_KEYS = ['id', 'plane', 'side', 'seat', 'name', 'kind', 'x', 'y', 'heading', 'hp', 'state', 'alive', 'firing', 'firingAt', 'strafeAt', 'hit', 'target'];
  const SEEN_TRAIN_KEYS = ['id', 'kind', 'side', 'alive', 'x', 'y', 'dir', 'hp', 'state', 'arrived', 't1', 'aimAt', 'shotAt', 'target'];
  const OWN_PLAN_SKIP = new Set(['statsAt', 'lost0', 'ai']);
  // What the defender learns of an enemy offensive's report.
  const SEEN_REPORT_KEYS = ['id', 'side', 'won', 'kind', 'result', 'target', 'mine', 'theirs', 'time', 'sent', 'x', 'y', 't'];
  const SEEN_FRONT_KEYS = ['menMine', 'menTheirs', 'armiesMine', 'armiesTheirs', 'gunsMine', 'gunsTheirs', 'planesMine', 'planesTheirs', 'targetFate', 'assaultNames'];

  function ownUnit(unit, refs, skip) {
    const out = {};
    for (const key in unit) if (!skip.has(key)) { const copy = plainCopy(unit[key], refs, 1); if (copy !== undefined) out[key] = copy; }
    return out;
  }
  function ownArmy(sim, army, refs) {
    const out = ownUnit(army, refs, OWN_ARMY_SKIP);
    // How near the nearest enemy army or battery is, only when that one is in sight.
    if (!out.near) { out.nearDist = FAR; out.nearPt = null; }
    if (!out.gunNear) out.gunDist = FAR;
    out.dots = pointCodes(army.dots); out.ranks = pointCodes(army.ranks); out.body = pointCodes(army.body);     // packed by sendPoints
    if (army.roads) out.roads = army.roads.map(road => sim.roads.indexOf(road));
    keepKeys(out, army, ['order', 'charge', 'job', 'rout', 'fallback']);
    return out;
  }
  // Dots, ranks and line shape (as grid codes from pointCodes) go to the viewer as little as they can: not at all when
  // the viewer already has them (a trench line barely moves; the unit lists them under `same` and applyView keeps what
  // it had), as each point's small step from the viewer's copy when the count is the same ({ moves }), else in full.
  const sameCodes = (first, second) => { if (first.length !== second.length) return false; for (let i = 0; i < first.length; i++) if (first[i] !== second[i]) return false; return true; };
  function sendPoints(memory, out) {
    const before = memory.packed.get(out.id) || {}, now = {}, same = [];
    for (const key of ['dots', 'ranks', 'body']) {
      const codes = out[key]; if (!(codes instanceof Uint16Array)) continue;
      now[key] = codes;
      const old = before[key];
      if (old && sameCodes(old, codes)) { same.push(key); delete out[key]; continue; }
      const moves = old && old.length === codes.length && codes.length ? packMoves(codes, old) : null;
      out[key] = moves !== null ? { moves } : base64Text(codeBytes(codes));
    }
    memory.packed.set(out.id, Object.assign(before, now));
    if (same.length) out.same = same;
  }
  // A unit's fields the viewer already has from the last time it was sent are left out and listed under `same` (merge
  // keeps them). Always sent: what tells units apart and what any reader of a lone view needs (id, side, alive, seat, x, y).
  const ALWAYS_SENT = new Set(['id', 'side', 'alive', 'seat', 'x', 'y', 'same', 'dots', 'ranks', 'body']);
  function leaveOutSameFields(memory, key, out) {
    let before = memory.sentFields.get(key);
    if (!before) memory.sentFields.set(key, before = new Map());
    const same = out.same || [];
    for (const field of before.keys()) if (!(field in out)) before.delete(field);     // gone from the unit: the viewer's copy drops it too
    for (const field in out) {
      if (ALWAYS_SENT.has(field)) continue;
      const value = out[field], text = value !== null && typeof value === 'object' ? JSON.stringify(value) : value;
      if (before.has(field) && before.get(field) === text) { same.push(field); delete out[field]; } else before.set(field, text);
    }
    if (same.length) out.same = same;
  }
  // Parts of the view that are often the same as last time (the sight grid, the tally, wrecks, old trenches): left out
  // then, and listed under view.same; applyView keeps what it had. The tally (only read by the stats card) goes at most
  // once a second of battle time.
  const SEND_EVERY = { stats: 1 };
  function leaveOutSame(memory, view, keys) {
    const same = [];
    for (const key of keys) {
      if (view[key] === undefined) continue;
      const sent = memory.sentText.get(key);
      if (sent && SEND_EVERY[key] && !view.over && view.time - sent.time < SEND_EVERY[key]) { same.push(key); delete view[key]; continue; }
      const text = JSON.stringify(view[key]);
      if (sent && sent.text === text) { same.push(key); delete view[key]; } else memory.sentText.set(key, { text, time: view.time });
    }
    if (same.length) view.same = same;
  }
  const OWN_GUN_SKIP = new Set(['ai', 'lastHitBy']), OWN_PLANE_SKIP = new Set(['ai']);

  // Everything `side` may know of the battle just now, as plain data. Changes nothing in the battle.
  function viewFor(sim, side, memory) {
    memory = viewMemory(memory || {}, sim, side);
    const over = sim.winner !== null, enemy = 1 - side;
    // memory.seeAll (a spectator of a computer-vs-computer battle who lifted the fog): the whole map counts as in
    // sight, so every unit and mark is sent as if seen. Plans, points and reports stay the side's own.
    const seeAll = !!memory.seeAll, sideSight = vision(sim, side, null, true);
    const sight = seeAll ? { st: sideSight.st, nx: sideSight.nx, ny: sideSight.ny, v: new Uint8Array(sideSight.v.length).fill(2), forest: sideSight.forest } : sideSight;
    const canSee = (x, y) => seen(sight, x, y);
    // seq numbers the views to one viewer, so applyView can tell the same view laid twice (its moves must not move twice).
    const view = { format: VIEW_FORMAT, seq: ++memory.views, side, time: sim.time, winner: sim.winner, over };
    view.sight = { st: sight.st, nx: sight.nx, ny: sight.ny, runs: packGrid(sight.v) };

    // Which enemy units are in sight, by the same tests the map uses.
    const spotted = new Set();
    for (const army of sim.armies) if (army.alive && army.side === enemy) { for (let i = 0; i < army.dots.length; i += 4) if (canSee(army.dots[i].x, army.dots[i].y)) { spotted.add(army); break; } }
    for (const gun of sim.guns) if (gun.alive && gun.side === enemy && canSee(gun.x, gun.y)) spotted.add(gun);
    for (const plane of sim.planes) if (plane.alive && plane.side === enemy && plane.state !== 'landed' && canSee(plane.x, plane.y)) spotted.add(plane);
    for (const unit of spotted) memory.lastSeen.set(unit.id, sim.time);
    const knows = unit => unit.side === side || over || spotted.has(unit);
    const refs = new Map();
    for (const list of [sim.armies, sim.guns, sim.planes]) for (const unit of list) refs.set(unit, knows(unit) ? { $u: unit.id } : null);

    // Units. Own dead ones are kept a little while (an assault party that rejoined its army hands on the selection);
    // an enemy one seen last time and now dead is sent once more as dead, so it leaves no "last seen" ghost.
    const shownNow = new Set(), deadUnit = unit => {
      const stub = { id: unit.id, side: unit.side, name: unit.name, alive: false, x: roundNumber(unit.x), y: roundNumber(unit.y) };
      for (const key of ['mergedInto', 'inTrench', 'parent', 'seat', 'engineer', 'gun', 'plane', 'kind']) if (unit[key] != null) stub[key] = unit[key];
      if (unit.dots) stub.dots = '';
      return stub;
    };
    const listUnits = (list, own, seenKeys, packDots) => {
      const out = [];
      for (const unit of list) {
        if (!unit.alive) {
          if (unit.side === side) { if (!memory.deadSince.has(unit.id)) memory.deadSince.set(unit.id, sim.time); if (sim.time - memory.deadSince.get(unit.id) < 30) out.push(deadUnit(unit)); }
          else if (memory.shownEnemies.has(unit.id)) out.push(deadUnit(unit));
          continue;
        }
        if (unit.side === side || over) { memory.deadSince.delete(unit.id); out.push(own(unit)); continue; }   // (a company out of a trench again is alive again)
        if (!spotted.has(unit)) continue;
        const copy = copyKeys(unit, seenKeys, refs);
        if (packDots) {
          copy.dots = pointCodes(unit.dots.filter(dot => canSee(dot.x, dot.y)));
          copy.ranks = pointCodes(unit.ranks); copy.body = pointCodes(unit.body);
          if (unit.charge) copy.charge = { phase: unit.charge.phase, morale: roundNumber(unit.charge.morale), home: plainCopy(unit.charge.home), fight: unit.charge.fight ? { control: roundNumber(unit.charge.fight.control), trench: unit.charge.fight.trench } : null, $k: keyOf(unit.charge) };
          if (unit.rout) copy.rout = {};
          if (unit.job && /^working/.test(unit.job.state)) copy.job = { state: 'working' };
        }
        out.push(copy); shownNow.add(unit.id);
      }
      return out;
    };
    view.armies = listUnits(sim.armies, army => ownArmy(sim, army, refs), SEEN_ARMY_KEYS, true);
    // A unit sent as dead (engineers gone into a trench) may come back: then all of it is sent again, nothing left out as unchanged.
    for (const army of view.armies) if (!army.alive) { memory.sentFields.delete('a' + army.id); if (memory.packed) memory.packed.delete(army.id); }
    for (const army of view.armies) if (army.alive) sendPoints(memory, army);
    view.guns = listUnits(sim.guns, gun => ownUnit(gun, refs, OWN_GUN_SKIP), SEEN_GUN_KEYS, false);
    for (const gun of view.guns) { const battleGun = sim.guns.find(other => other.id === gun.id); if (battleGun && battleGun.side !== side && !over && storming(sim, battleGun)) gun.stormUntil = roundNumber(sim.time + 1); }
    for (const gun of view.guns) if (gun.order) gun.order.$k = keyOf(sim.guns.find(other => other.id === gun.id).order);
    view.planes = listUnits(sim.planes, plane => ownUnit(plane, refs, OWN_PLANE_SKIP), SEEN_PLANE_KEYS, false);
    for (const [kind, list] of [['a', view.armies], ['g', view.guns], ['p', view.planes]]) for (const unit of list) if (unit.alive) leaveOutSameFields(memory, kind + unit.id, unit);
    memory.shownEnemies = shownNow;

    // Trains: an enemy one while any car of it is in sight; wrecks, convoys and shells in flight, the enemy's only in sight.
    const trainSeen = train => trainCars(sim, train).some(car => car.y > 0 && car.y < C.H && canSee(car.x, car.y));
    view.trains = sim.trains.filter(train => train.alive && (train.side === side || over || trainSeen(train))).map(train => train.side === side || over ? plainCopy(train, refs) : copyKeys(train, SEEN_TRAIN_KEYS, refs));
    view.wrecks = sim.trainWrecks.filter(wreck => wreck.side === side || over || canSee(wreck.x, wreck.y)).map(wreck => plainCopy(wreck));
    view.convoys = sim.convoys.filter(convoy => convoy.side === side || over || canSee(convoy.x, convoy.y)).map(convoy => convoy.side === side || over ? plainCopy(convoy, refs) : copyKeys(convoy, ['id', 'side', 'x', 'y', 'heading'], refs));
    view.shells = [];
    for (const shell of sim.shells) {
      if (shell.side === side || over) { view.shells.push(plainCopy(shell)); continue; }
      // An enemy shell: only where it is now, never where it came from or is going.
      const progress = Math.min(1, (sim.time - shell.t0) / (shell.t1 - shell.t0)), groundX = shell.x0 + (shell.x - shell.x0) * progress, groundY = shell.y0 + (shell.y - shell.y0) * progress;
      if (!canSee(groundX, groundY)) continue;
      view.shells.push({ side: shell.side, x: roundNumber(groundX), y: roundNumber(groundY - Math.sin(Math.PI * progress) * Math.hypot(shell.x - shell.x0, shell.y - shell.y0) * 0.18) });
    }

    // Own offensives, points, purchases and supply; never the enemy's (all of it at the end of the battle).
    view.plans = sim.plans.filter(plan => plan.side === side || over).map(plan => { const out = ownUnit(plan, refs, OWN_PLAN_SKIP); out.$k = keyOf(plan); return out; });
    const ownOnly = list => list.map((value, i) => i === side || over ? plainCopy(value) : null);
    view.points = ownOnly(sim.points);
    // Separate points: the purse of each commander of this side (teammates see each other's); none of the enemy's.
    if (sim.seatPoints) view.seatPoints = sim.seatPoints.map((value, seat) => sim.seats[seat].side === side || over ? roundNumber(value) : null);
    view.planEnd = sim.planEnd.map((value, i) => i === side || over ? roundNumber(value) : -999);
    view.planWon = sim.planWon.map((value, i) => i === side || over ? value : false);
    for (const key of ['gunsBought', 'planesBought', 'armiesBought', 'engBought', 'armyCount', 'engCount', 'roadsOpen', 'trainsLost', 'gunKills']) if (sim[key]) view[key] = ownOnly(sim[key]);
    view.nextReinf = roundNumber(sim.nextReinf);
    // The railway: who holds most of it, the enemy's share shown only where some of the line is in sight.
    let railSeen = false; for (let y = 0; y <= C.H && !railSeen; y += 25) if (canSee(railX(sim, y) + (enemy === 0 ? -9 : 9), y)) railSeen = true;
    view.rail = { held: sim.rail.held.map((held, i) => i === side || over ? plainCopy(held) : held && railSeen ? {} : null), owner: over || sim.rail.owner === side ? sim.rail.owner : -1 };
    view.stats = viewStats(sim, side, over);
    view.cut = cutSegments(sim, side);

    // Marks on the ground and the places that change hands.
    viewPlaces(sim, side, memory, view, canSee, over);
    viewMarks(sim, side, memory, view, canSee, over);

    // The battle log: own events, the enemy's only where the side saw what happened (as the log always went).
    view.events = [];
    for (; memory.eventCursor < sim.events.length; memory.eventCursor++) {
      const event = sim.events[memory.eventCursor];
      let known = event.side === side;
      if (!known && !event.secret) {
        if (event.town != null) known = canSee(event.x, event.y);
        else { const unit = eventUnit(sim, event); known = !!unit && sim.time - (memory.lastSeen.has(unit.id) ? memory.lastSeen.get(unit.id) : -99) < 2.5; }
      }
      if (known) { const copy = plainCopy(event, refs); copy.i = memory.eventCursor; view.events.push(copy); }
    }
    // Offensive reports: your own in full; the enemy's when aimed at you and pressed to zero hour, without their staff notes.
    view.reports = [];
    for (; memory.reportCursor < sim.reports.length; memory.reportCursor++) {
      const report = sim.reports[memory.reportCursor];
      if (report.side === side || over) { const copy = plainCopy(report, refs); copy.i = memory.reportCursor; view.reports.push(copy); continue; }
      if (report.kind === 'ended' || (/^called off/.test(report.result) && !report.sent)) continue;
      const copy = copyKeys(report, SEEN_REPORT_KEYS);
      if (report.front) copy.front = copyKeys(report.front, SEEN_FRONT_KEYS);
      copy.i = memory.reportCursor; view.reports.push(copy);
    }
    leaveOutSame(memory, view, ['sight', 'stats', 'wrecks', 'works', 'towns', 'depots', 'peaks']);
    return view;
  }

  // The tally: your own in full; of the enemy's, the losses you can count (men, units, charges), never what they
  // received or spent, nor their best units, until the battle is over.
  function viewStats(sim, side, over) {
    const stats = sim.stats;
    const lost = stats.lost.map((tally, i) => { const copy = plainCopy(tally); if (i !== side && !over) { copy.spent = 0; copy.reinforced = 0; } return copy; });
    const units = {}; for (const key in stats.units) if (stats.units[key].side === side || over) units[key] = plainCopy(stats.units[key]);
    return { lost, units, startPoints: stats.startPoints.map((value, i) => i === side || over ? value : 0) };
  }
  // Your roads cut off from your supply, as segments to draw: [x1, y1, x2, y2, ...].
  function cutSegments(sim, side) {
    const net = sim.net; if (!net || !sim.netSupply || !sim.netSupply[side]) return [];
    let cache = cutCache.get(sim);
    if (!cache || cache.at !== sim.supplyAt || cache.net !== net) { cache = { at: sim.supplyAt, net, cut: [null, null] }; cutCache.set(sim, cache); }
    const cut = cache.cut[side] || (cache.cut[side] = workOutCutRoads(sim, side)), segments = [];
    for (let i = 0; i < cut.length; i++) if (cut[i]) for (const next of net.links[i]) if (next > i && cut[next] && net.keys[next] === net.keys[i]) segments.push(roundNumber(net.xs[i]), roundNumber(net.ys[i]), roundNumber(net.xs[next]), roundNumber(net.ys[next]));
    return segments;
  }

  // Towns, depots and bridges: who holds them as this side knows it. Your own you always know, and one you lose
  // you learn of at once (the log tells you); the enemy's only from what you see.
  function viewPlaces(sim, side, memory, view, canSee, over) {
    // held: -2 contested, -1 nobody (or not known), else the side holding it.
    const placeKnown = (key, place) => {
      const before = memory.places.get(key);
      if (over || place.owner === side || (before && before.held === side) || canSee(place.x, place.y)) memory.places.set(key, { held: place.contested ? -2 : place.owner });
      else if (!before) memory.places.set(key, { held: -1 });
      return memory.places.get(key).held;
    };
    view.towns = sim.towns.map(town => ({ id: town.id, held: placeKnown('t' + town.id, town) }));
    view.peaks = (sim.peaks || []).map(peak => ({ id: peak.id, held: placeKnown('p' + peak.id, peak) }));   // (12-19) summits, like towns
    // A depot in a town goes with the town. Whether a depot is wrecked or shut you know only of your own, or one in sight.
    view.depots = sim.depots.map(depot => {
      const held = depot.town != null ? memory.places.get('t' + depot.town).held : placeKnown('d' + depot.id, depot);
      if (over || depot.owner === side || canSee(depot.x, depot.y) || !memory.places.has('s' + depot.id)) memory.places.set('s' + depot.id, over || depot.owner === side || canSee(depot.x, depot.y) ? { wrecked: !!depot.wrecked, why: depot.why || '' } : { wrecked: false, why: '' });
      const known = memory.places.get('s' + depot.id);
      return { id: depot.id, held, wrecked: known.wrecked, why: known.why };
    });
    // Bridges: whether each still stands as this side last saw it (the battle keeps that: bridge.known), who holds it
    // (yours, or the enemy's where you can see it), and the enemy's pontoon bridges once seen.
    view.bridges = [];
    for (const bridge of sim.bridges || []) {
      const ownBridge = bridge.side === side, seenNow = over || canSee(bridge.x, bridge.y);
      if (bridge.kind === 'pontoon' && !ownBridge && !over) {
        if (!memory.pontoons.has(bridge.id) && !seenNow) continue;
        memory.pontoons.set(bridge.id, true);
      }
      const out = { id: bridge.id, intact: over || memory.seeAll ? bridge.intact : bridge.known[side], owner: bridge.owner === side || seenNow ? bridge.owner : -1 };
      if (bridge.kind === 'pontoon') Object.assign(out, copyKeys(bridge, ['kind', 'x', 'y', 'angle', 'ends', 'length', 'side', 'builtAt']));
      view.bridges.push(out);
    }
  }

  // Marks on the ground, each kind with its own test of whether this side has seen it.
  function viewMarks(sim, side, memory, view, canSee, over) {
    const fresh = view.marks = { impacts: [], corpses: [], ruins: [], forest: [], track: [] };
    // Craters: once their spot is in sight, your own shells' too (you know where you aimed, not what they hit).
    for (; memory.impactCursor < sim.impacts.length; memory.impactCursor++) memory.impactsWaiting.push(memory.impactCursor);
    memory.impactsWaiting = memory.impactsWaiting.filter(i => {
      const impact = sim.impacts[i]; if (!over && !canSee(impact.x, impact.y)) return true;
      fresh.impacts.push([i, roundNumber(impact.x), roundNumber(impact.y), roundNumber(impact.t), roundNumber(impact.r || 0), impact.crash ? 1 : 0]); return false;
    });
    // The fallen: your own always, the enemy's once you see where they lie.
    for (const corpse of sim.corpses) if (!memory.corpsesSent.has(corpse) && (corpse.side === side || over || canSee(corpse.x, corpse.y))) {
      memory.corpsesSent.add(corpse); fresh.corpses.push([keyOf(corpse), roundNumber(corpse.x), roundNumber(corpse.y), corpse.side, roundNumber(corpse.t)]);
    }
    // Ruins: a building brought down is seen to have fallen only once it is in sight.
    for (const town of sim.towns) { const plan = sim.townPlans && sim.townPlans[town.id]; if (plan) plan.houses.forEach((house, i) => { if (house.ruined && !memory.ruinsSent.has(town.id + ':' + i) && (over || canSee(house.x, house.y))) { memory.ruinsSent.add(town.id + ':' + i); fresh.ruins.push([town.id, i]); } }); }
    // Woods stripped by shellfire, square by square, once in sight.
    const forest = sim.forest;
    if (forest && (forest.ver !== memory.forestVer || memory.forestWaiting)) {
      memory.forestVer = forest.ver; memory.forestWaiting = false;
      for (let cell = 0; cell < forest.d.length; cell++) if (forest.d[cell] !== memory.forest[cell]) {
        if (over || canSee((cell % forest.nx + 0.5) * forest.st, (Math.floor(cell / forest.nx) + 0.5) * forest.st)) { memory.forest[cell] = forest.d[cell]; fresh.forest.push(cell, roundNumber(forest.d[cell])); }
        else memory.forestWaiting = true;
      }
    }
    // Cart tracks worn by shell convoys: a square's wear as it was when last in sight.
    const track = sim.track;
    if (track) for (const cell of track.cells) {
      if (track.w[cell] < C.TRACK_WEAR * 0.5 || track.w[cell] === memory.track[cell]) continue;
      if (!over && !canSee((cell % track.nx + 0.5) * track.st, Math.floor(cell / track.nx) * track.st + track.st / 2)) continue;
      memory.track[cell] = track.w[cell];
      fresh.track.push(cell, roundNumber(track.w[cell]), roundNumber(track.px[cell]), roundNumber(track.py[cell]), track.next[cell]);
    }
    // Old trenches: your own as they are; the enemy's once seen, as last seen (one you saw go stays gone).
    const seesWork = work => canSee(work.x, work.y) || [-0.4, 0.4].some(fraction => { const point = closestOnLine(work, work.x - Math.sin(work.facing) * work.width * fraction, work.y + Math.cos(work.facing) * work.width * fraction); return canSee(point.x, point.y); });
    const WORK_KEYS = ['id', 'x', 'y', 'facing', 'width', 'bend', 'depth', 'trench', 'wire', 'bunker', 'reinforced', 'side', 't', 'from', 'reserve'];
    const remembered = (store, list, ownTest, seesIt, keys) => {
      const ids = new Set();
      for (const item of list) { ids.add(item.id); if (over || ownTest(item) || seesIt(item)) store.set(item.id, copyKeys(item, keys)); }
      for (const [id, copy] of store) if (!ids.has(id) && seesIt(copy)) store.delete(id);
      return [...store.values()];
    };
    view.works = remembered(memory.works, sim.works, work => work.side === side, seesWork, WORK_KEYS);
    // Broken stretches of road: your own work always, the enemy's once seen.
    view.breaks = remembered(memory.breaks, sim.breaks, roadBreak => roadBreak.side === side, roadBreak => canSee(roadBreak.x, roadBreak.y), ['id', 'x', 'y', 'key', 'side', 't', 'done']);
    // Engineer roads: yours in full (the rest of the way dashed); the enemy's only the stretches you have seen.
    view.lanes = [];
    for (const lane of sim.lanes) {
      if (lane.kind !== 'engineer') continue;
      if (lane.side === side || over) { view.lanes.push({ id: lane.id, kind: lane.kind, side: lane.side, pts: packPoints(lane.pts), built: roundNumber(lane.built), joinEnd: !!lane.joinEnd }); continue; }
      const built = Math.min(lane.pts.length, Math.floor(lane.built + 1e-6));
      let mask = memory.lanes.get(lane.id); if (!mask || mask.length !== lane.pts.length) { const bigger = new Uint8Array(lane.pts.length); if (mask) bigger.set(mask.subarray(0, Math.min(mask.length, bigger.length))); mask = bigger; memory.lanes.set(lane.id, mask); }
      for (let i = 0; i < built; i++) if (!mask[i] && canSee(lane.pts[i].x, lane.pts[i].y)) mask[i] = 1;
      const pieces = [];
      for (let i = 0; i < built; i++) { if (!mask[i]) continue; let j = i; while (j + 1 < built && mask[j + 1]) j++; if (j > i) pieces.push(packPoints(lane.pts.slice(i, j + 1))); i = j; }
      if (pieces.length) view.lanes.push({ id: lane.id, kind: lane.kind, side: lane.side, pieces });
    }
  }

  /* ---------- the client half: laying a view over a copy of the map ---------- */
  const viewStates = new WeakMap();      // target -> what applyView keeps between views
  function applyView(target, view) {
    let state = viewStates.get(target);
    if (!state) {
      state = { units: new Map(), keys: new WeakMap(), impacts: new Set(), corpses: new Set(), lastEvent: -1, reports: new Set(), trackCells: new Set(target.track ? target.track.cells : []),
        mapLanes: target.lanes.filter(lane => lane.kind !== 'engineer'), laneSign: '', breakSign: '', bridgeSign: '' };
      viewStates.set(target, state);
      target.impacts = []; target.corpses = []; target.events = []; target.reports = [];
    }
    const fixups = [];
    // The same view laid again (seq unchanged) must leave the copy as it was: its moves are not made twice.
    const repeat = view.seq != null && state.lastSeq === view.seq; state.lastSeq = view.seq;
    const kept = new Set(view.same || []);         // parts left out because they had not changed
    // A value from the view as it goes on the target: FAR back to Infinity, { $u: id } to that unit (after all are in),
    // and nested objects that kept their key ($k) kept as the same object.
    const decode = (value, old, holder, key) => {
      if (typeof value === 'number') return value >= FAR ? Infinity : value <= -FAR ? -Infinity : value;
      if (value === null || typeof value !== 'object') return value;
      if (Array.isArray(value)) { const list = new Array(value.length); for (let i = 0; i < value.length; i++) list[i] = decode(value[i], null, list, i); return list; }
      if (value.$u !== undefined) { if (holder) fixups.push([holder, key, value.$u]); return null; }
      const object = old && typeof old === 'object' && !Array.isArray(old) && old.$k !== undefined && old.$k === value.$k ? old : {};
      merge(object, value);
      return object;
    };
    const merge = (object, data, special) => {
      const before = state.keys.get(object), same = data.same || [], keys = [];
      for (const key in data) {
        if (key === 'same') continue;
        keys.push(key);
        if (special && special[key]) object[key] = special[key](data[key], object[key]);
        else object[key] = decode(data[key], object[key], object, key);
      }
      for (const key of same) if (key in object) keys.push(key);
      if (before) for (const key of before) if (!(key in data) && !same.includes(key)) delete object[key];
      state.keys.set(object, keys);
    };
    const pointsField = (value, old) => typeof value === 'string' ? unpackPoints(value, Array.isArray(old) ? old : [])
      : value && typeof value.moves === 'string' ? (repeat ? old : applyMoves(value.moves, Array.isArray(old) ? old : [])) : value;
    const ARMY_FIELDS = { dots: pointsField, ranks: pointsField, body: pointsField, roads: value => (value || []).map(index => target.roads[index]).filter(Boolean) };
    // Units keep their objects by id from one view to the next; those not in this view leave the lists.
    const sync = (kind, list, special) => (list || []).map(data => {
      const key = kind + data.id; let object = state.units.get(key);
      if (!object) { object = {}; state.units.set(key, object); }
      merge(object, data, special);
      return object;
    });
    target.time = view.time; target.winner = view.winner; target.viewSide = view.side;
    target.armies = sync('a', view.armies, ARMY_FIELDS);
    target.guns = sync('g', view.guns);
    target.planes = sync('p', view.planes);
    target.trains = sync('t', view.trains);
    target.convoys = sync('c', view.convoys);
    target.plans = sync('o', view.plans);
    if (!kept.has('works')) target.works = sync('w', view.works);
    target.breaks = sync('b', view.breaks);
    if (!kept.has('wrecks')) target.trainWrecks = (view.wrecks || []).map(wreck => decode(wreck));
    target.shells = (view.shells || []).map(shell => decode(shell));
    // References between units, now that every unit is in.
    const byId = new Map(); for (const list of [target.armies, target.guns, target.planes]) for (const unit of list) byId.set(unit.id, unit);
    for (const [holder, key, id] of fixups.splice(0)) holder[key] = byId.get(id) || null;

    for (const key of ['points', 'planEnd', 'planWon', 'gunsBought', 'planesBought', 'armiesBought', 'engBought', 'armyCount', 'engCount', 'roadsOpen', 'trainsLost', 'gunKills']) if (view[key]) target[key] = view[key].slice();
    if (view.seatPoints) target.seatPoints = view.seatPoints.slice();
    target.nextReinf = view.nextReinf;
    target.rail.held = decode(view.rail.held); target.rail.owner = view.rail.owner;
    if (!kept.has('stats')) target.stats = decode(view.stats);
    target.cutSegments = (view.cut || []).slice();

    // Who holds the towns, depots and bridges, as this side knows it.
    for (const place of view.towns || []) { const town = target.towns.find(other => other.id === place.id); if (town) { town.contested = place.held === -2; town.owner = place.held === -2 ? -1 : place.held; } }
    for (const place of view.peaks || []) { const peak = (target.peaks || []).find(other => other.id === place.id); if (peak) { peak.contested = place.held === -2; peak.owner = place.held === -2 ? -1 : place.held; } }
    for (const place of view.depots || []) { const depot = target.depots.find(other => other.id === place.id); if (depot) { depot.contested = place.held === -2; depot.owner = place.held === -2 ? -1 : place.held; depot.wrecked = place.wrecked; depot.why = place.why; } }
    let bridgeSign = '';
    for (const data of view.bridges || []) {
      let bridge = target.bridges.find(other => other.id === data.id);
      if (!bridge && data.ends) {
        bridge = { id: data.id, kind: data.kind, x: data.x, y: data.y, angle: data.angle, ends: data.ends.map(end => ({ x: end.x, y: end.y })), length: data.length, intact: true, owner: -1, ref: null, side: data.side, known: [true, true], builtAt: data.builtAt };
        target.bridges.push(bridge); paintBridge(target, bridge); markNavWater(target);
        target.nextBridge = Math.max(target.nextBridge || 1, data.id + 1);
      }
      if (!bridge) continue;
      bridge.intact = data.intact; bridge.known = [data.intact, data.intact]; bridge.owner = data.owner;
      bridgeSign += data.id + (data.intact ? '+' : '-') + ',';
    }

    // Engineer roads and broken stretches: when they change, the road network is laid again from what this side knows.
    const lanes = state.mapLanes.slice();
    for (const data of view.lanes || []) {
      if (data.pieces) data.pieces.forEach((piece, k) => { const points = unpackPoints(piece); lanes.push({ id: data.id + '.' + k, kind: data.kind, side: data.side, pts: points, built: points.length, joinEnd: false, piece: true }); });
      else { const points = unpackPoints(data.pts); lanes.push({ id: data.id, kind: data.kind, side: data.side, pts: points, built: data.built, joinEnd: data.joinEnd }); }
    }
    const laneSign = lanes.map(lane => lane.id + ':' + lane.pts.length + ':' + Math.floor(lane.built + 1e-6)).join(','), breakSign = target.breaks.map(roadBreak => roadBreak.id).join(',');
    target.lanes = laneSign === state.laneSign ? target.lanes : lanes;
    if (laneSign !== state.laneSign || breakSign !== state.breakSign || bridgeSign !== state.bridgeSign) {
      state.laneSign = laneSign; state.breakSign = breakSign; state.bridgeSign = bridgeSign;
      buildNet(target); target.netDirty = false;
    }

    // Marks, added once each.
    const marks = view.marks || {};
    for (const [i, x, y, t, r, crash] of marks.impacts || []) if (!state.impacts.has(i)) { state.impacts.add(i); const impact = { x, y, t, r }; if (crash) impact.crash = true; target.impacts.push(impact); }
    for (const [key, x, y, side, t] of marks.corpses || []) if (!state.corpses.has(key)) { state.corpses.add(key); target.corpses.push({ x, y, side, t }); }
    if (target.corpses.length > C.MAX_CORPSES) target.corpses.splice(0, target.corpses.length - C.MAX_CORPSES);
    for (const [townId, index] of marks.ruins || []) {
      const town = target.towns.find(other => other.id === townId), house = town && townLayout(target, town).houses[index];
      if (house && !house.ruined) { house.ruined = true; house.fellAt = view.time; markRuin(target, house); }
    }
    const forestCells = marks.forest || [];
    if (forestCells.length && target.forest) { let changed = false; for (let k = 0; k + 1 < forestCells.length; k += 2) if (target.forest.d[forestCells[k]] !== Math.fround(forestCells[k + 1])) { target.forest.d[forestCells[k]] = forestCells[k + 1]; changed = true; } if (changed) target.forest.ver++; }
    const trackCells = marks.track || [];
    for (let k = 0; k + 4 < trackCells.length; k += 5) {
      const cell = trackCells[k], track = target.track; if (!track) break;
      track.w[cell] = trackCells[k + 1]; track.px[cell] = trackCells[k + 2]; track.py[cell] = trackCells[k + 3]; track.next[cell] = trackCells[k + 4];
      if (!state.trackCells.has(cell)) { state.trackCells.add(cell); track.cells.push(cell); }
    }
    for (const event of view.events || []) if (event.i > state.lastEvent) { state.lastEvent = event.i; target.events.push(decode(event)); }
    for (const report of view.reports || []) if (!state.reports.has(report.i)) { state.reports.add(report.i); target.reports.push(decode(report)); }
    for (const fix of fixups.splice(0)) fix[0][fix[1]] = byId.get(fix[2]) || null;

    // What this side sees: the fog is drawn from it, and Sim.sees / Sim.seen on the target judge by it alone.
    if (!kept.has('sight') || !target.viewSight) {
      const sight = view.sight, cells = sight.nx * sight.ny;
      if (!target.viewSight || target.viewSight.v.length !== cells) target.viewSight = { st: sight.st, nx: sight.nx, ny: sight.ny, v: new Uint8Array(cells), forest: target.forest };
      unpackGrid(sight.runs, target.viewSight.v);
      if (!state.blind || state.blind.v.length !== cells) state.blind = { st: sight.st, nx: sight.nx, ny: sight.ny, v: new Uint8Array(cells), forest: target.forest };
    }
    target.sight = view.side === 0 ? [target.viewSight, state.blind] : [state.blind, target.viewSight];
    target.sightAt = view.time;
    return target;
  }
