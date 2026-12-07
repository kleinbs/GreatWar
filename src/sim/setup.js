  // FILE sim/setup.js : random numbers, small maths helpers, making armies, and create() which lays out a new battle.
  const ordinal = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');

  function rng(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s + 0x6D2B79F5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Bigger armies march slower (logistics), smaller ones faster.
  const speedOf = n => 14 + 11000 / (n + 100);
  const naturalWidth = n => n * C.DOT_SP * C.DOT_SP / C.LINE_DEPTH;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);

  // Every field an army has, for a formation of n dots (the dots themselves are added by the caller).
  function blankArmy(sim, side, n, name, x, y, heading) {
    return {
      id: sim.nextId++, side, n0: n, name,
      x, y, heading, facing: heading, mode: 'column', width: naturalWidth(n), depth: C.LINE_DEPTH, bend: null, pin: null,
      order: null, withdraw: false, trail: [],
      dig: 0, digging: false, entrenched: false, leaving: 0,
      near: null, nearDist: Infinity, nearPt: null,
      charge: null, lost: 0, trench: 1, det: null, parent: null, grindAcc: 0,
      formed: 1, firing: false, flanked: false, pending: 0, dmgAcc: 0,
      alive: true, body: [], ranks: [], dots: [], ai: {}
    };
  }
  function makeArmy(sim, side, n, x, y, heading) {
    const a = blankArmy(sim, side, n, ordinal(++sim.armyCount[side]) + ' Army', x, y, heading);
    // Straight trail behind the head so the column starts fully formed.
    const len = Math.ceil(n / C.COL_ABREAST) * C.COL_RANK + 20;
    for (let d = len; d > 0; d -= 5) a.trail.push({ x: x - Math.cos(heading) * d, y: y - Math.sin(heading) * d });
    for (let i = 0; i < n; i++) a.dots.push({ x: 0, y: 0, jx: sim.rand() - 0.5, jy: sim.rand() - 0.5 });
    computeRanks(a);
    for (let i = 0; i < n; i++) { const s = columnSlot(a, i); a.dots[i].x = s.x; a.dots[i].y = s.y; }
    sim.armies.push(a);
    return a;
  }

  // Put a column on a road, its head `d` in from its own map edge and its tail strung out back along the road
  // (off the map if need be: it marches on). An army that starts off the map is given a short march in.
  function putOnRoad(sim, a, r, d) {
    const sg = a.side === 0 ? 1 : -1, X = v => a.side === 0 ? v : C.W - v;
    const hx = X(d), len = Math.ceil(a.dots.length / C.COL_ABREAST) * C.COL_RANK + 20;
    a.x = hx; a.y = roadY(r, hx);
    a.heading = a.facing = Math.atan2(roadY(r, hx + sg * 10) - roadY(r, hx), sg * 10);
    a.trail = [];
    for (let t = len; t > 0; t -= 5) { const x = hx - sg * t; a.trail.push({ x, y: roadY(r, x) }); }
    computeRanks(a);
    for (let i = 0; i < a.dots.length; i++) { const p = columnSlot(a, i); if (p) { a.dots[i].x = p.x; a.dots[i].y = p.y; } }
    if (d < 200) { a.entering = true; const x = X(320); a.order = { x, y: roadY(r, x), entrench: false, path: [{ x, y: roadY(r, x) }] }; }
  }

  function create(seed) {
    const sim = {
      C, time: 0, armies: [], corpses: [], events: [], nextId: 1, winner: null,
      roads: [], nextReinf: C.REINF_EVERY, roadsOpen: [C.ROADS, C.ROADS],
      rand: rng(seed || 1),
      guns: [], shells: [], impacts: [], points: [0, 0], gunsBought: [0, 0], gunKills: [0, 0],
      planes: [], planesBought: [0, 0], armyCount: [0, 0], armiesBought: [0, 0], works: [], nextWork: 1,
      plans: [], planEnd: [-999, -999], planWon: [false, false], reports: [], convoys: []
    };
    const sizes = [300, 300, 300, 300];       // every army starts at 3,000 troops
    const ys = [0.2, 0.42, 0.62, 0.82];
    const order = [0, 1, 2, 3];
    const shuffle = arr => { for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(sim.rand() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; };
    const py = shuffle(order.slice()), ey = shuffle(order.slice());
    sizes.forEach((n, i) => makeArmy(sim, 0, n, 620 + sim.rand() * 120, C.H * ys[py[i]], 0));
    sizes.forEach((n, i) => makeArmy(sim, 1, n, C.W - 620 - sim.rand() * 120, C.H * ys[ey[i]], Math.PI));
    makeHills(sim);
    // One to three supply roads a battle. Each comes on at a random point of the west edge and leaves
    // at a random point of the east edge, kept apart from the other roads at both ends.
    const nRoads = 1 + Math.floor(sim.rand() * C.ROADS);
    const spots = () => { for (;;) { const ys = []; for (let i = 0; i < nRoads; i++) ys.push(180 + sim.rand() * (C.H - 360)); ys.sort((p, q) => p - q); if (ys.every((y, i) => !i || y - ys[i - 1] >= 320)) return ys; } };
    const west = spots(), east = shuffle(spots());
    for (let i = 0; i < nRoads; i++) sim.roads.push({ y0: west[i], y1: east[i], cut: [false, false] });
    sim.roadsOpen = [nRoads, nRoads];
    for (const r of sim.roads) layRoad(sim, r);                // each one keeps clear of those laid before it
    buildNav(sim);
    sim.track = { st: C.NAV, nx: sim.nav.nx, ny: sim.nav.ny, w: new Float32Array(sim.nav.nx * sim.nav.ny), dx: new Float32Array(sim.nav.nx * sim.nav.ny), dy: new Float32Array(sim.nav.nx * sim.nav.ny), cells: [],
      px: new Float32Array(sim.nav.nx * sim.nav.ny), py: new Float32Array(sim.nav.nx * sim.nav.ny), next: new Int32Array(sim.nav.nx * sim.nav.ny).fill(-1) };
    makeRail(sim);
    makeForests(sim);
    // Every army starts on a road, in column, the first ones furthest forward.
    for (const side of [0, 1]) {
      const own = sim.armies.filter(a => a.side === side), per = sim.roads.map(() => 0);
      own.forEach((a, i) => { a.startRoad = i % sim.roads.length; per[a.startRoad]++; });
      const k = sim.roads.map(() => 0);
      for (const a of own) {
        const r = a.startRoad, n = per[r], base = clamp(360 + (n - 1) * 420, 780, 1200);
        putOnRoad(sim, a, sim.roads[r], base - k[r]++ * 420);
      }
    }
    return sim;
  }

