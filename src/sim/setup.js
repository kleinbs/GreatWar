  // FILE sim/setup.js : random numbers, small maths helpers, making armies, and create() which lays out a new battle.
  const ordinal = number => number + (number % 100 >= 11 && number % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][number % 10] || 'th');

  function seededRandom(seed) {
    let state = seed >>> 0;
    return () => {
      state = (state + 0x6D2B79F5) >>> 0;
      let mixed = state;
      mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
      mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
      return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Bigger armies march slower (logistics), smaller ones faster.
  const speedOf = count => 14 + 11000 / (count + 100);
  const naturalWidth = count => count * C.DOT_SP * C.DOT_SP / C.LINE_DEPTH;
  const clamp = (value, low, high) => value < low ? low : value > high ? high : value;
  const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);

  // Every field an army has, for a formation of n dots (the dots themselves are added by the caller).
  function blankArmy(sim, side, count, name, x, y, heading) {
    return {
      id: sim.nextId++, side, seat: firstSeat(sim, side), startDots: count, name,
      x, y, heading, facing: heading, mode: 'column', width: naturalWidth(count), depth: C.LINE_DEPTH, bend: null, pin: null,
      order: null, withdraw: false, trail: [],
      dig: 0, digging: false, entrenched: false, leaving: 0,
      near: null, nearDist: Infinity, nearPt: null,
      charge: null, lost: 0, trench: 1, assaultPartyId: null, parent: null, pendingSupplyLoss: 0,
      formed: 1, firing: false, flanked: false, pending: 0, pendingLosses: 0,
      alive: true, body: [], ranks: [], dots: [], ai: {}
    };
  }
  function makeArmy(sim, side, count, x, y, heading, name) {
    const army = blankArmy(sim, side, count, name || ordinal(++sim.armyCount[side]) + ' Army', x, y, heading);
    // Straight trail behind the head so the column starts fully formed.
    const trailLength = Math.ceil(count / C.COL_ABREAST) * C.COL_RANK + 20;
    for (let back = trailLength; back > 0; back -= 5) army.trail.push({ x: x - Math.cos(heading) * back, y: y - Math.sin(heading) * back });
    for (let i = 0; i < count; i++) army.dots.push({ x: 0, y: 0, jitterX: sim.rand() - 0.5, jitterY: sim.rand() - 0.5 });
    computeRanks(army);
    for (let i = 0; i < count; i++) { const slot = columnSlot(army, i); army.dots[i].x = slot.x; army.dots[i].y = slot.y; }
    sim.armies.push(army);
    return army;
  }

  // Put a column on a road, its head `d` in from its own map edge and its tail strung out back along the road
  // (off the map if need be: it marches on). An army that starts off the map is given a short march in.
  function putOnRoad(sim, army, road, inset) {
    const forward = army.side === 0 ? 1 : -1, fromOwnEdge = offset => army.side === 0 ? offset : C.W - offset;
    const headX = fromOwnEdge(inset), trailLength = Math.ceil(army.dots.length / C.COL_ABREAST) * C.COL_RANK + 20;
    army.x = headX; army.y = roadY(road, headX);
    army.heading = army.facing = Math.atan2(roadY(road, headX + forward * 10) - roadY(road, headX), forward * 10);
    army.trail = [];
    for (let back = trailLength; back > 0; back -= 5) { const x = headX - forward * back; army.trail.push({ x, y: roadY(road, x) }); }
    computeRanks(army);
    for (let i = 0; i < army.dots.length; i++) { const slot = columnSlot(army, i); if (slot) { army.dots[i].x = slot.x; army.dots[i].y = slot.y; } }
    if (inset < 200) { army.entering = true; const x = fromOwnEdge(320); army.order = { x, y: roadY(road, x), entrench: false, path: [{ x, y: roadY(road, x) }] }; }
  }

  // The ground a battle grows: the front's FRONT_LAND (tuning.js), or the standard map for a battle made with no front. The standard values are the plain C numbers, so a
  // battle made without a front is exactly the map it always was.
  function landOf(front) {
    const standard = { hills: C.HILLS, hillHeight: 1, forests: C.FORESTS, forestSize: 1, roadsMin: 1, roadsMax: C.ROADS, extraTowns: 0, cityChance: C.CITY_CHANCE, marshes: 0, marshSize: 1, mountains: false };
    return Object.assign(standard, front && C.FRONT_LAND[front] || {}, { front: front && C.FRONT_LAND[front] ? front : null });
  }

  // options (all optional): seats, a list of { side } (the default is two seats, one a side; see sim/seats.js);
  // points, 'shared' (the default: one purse a side) or 'separate' (each seat its own);
  // front, 'western' | 'eastern' | 'italian' (sim/nations.js), the ground the map grows (none: the standard map);
  // month, 1 to 12, the time of year: from November to March it can bring snow (sim/snow.js).
  function create(seed, options) {
    options = options || {};
    const sim = {
      C, time: 0, armies: [], corpses: [], events: [], nextId: 1, winner: null, seats: seatsFrom(options.seats),
      roads: [], nextReinf: C.REINF_EVERY, roadsOpen: [C.ROADS, C.ROADS],
      rand: seededRandom(seed || 1),
      guns: [], shells: [], impacts: [], points: [0, 0], gunsBought: [0, 0], gunKills: [0, 0],
      planes: [], planesBought: [0, 0], armyCount: [0, 0], armiesBought: [0, 0], works: [], nextWork: 1,
      plans: [], planEnd: [-999, -999], planWon: [false, false], reports: [], convoys: [],
      lanes: [], breaks: [], nextLane: 1, nextBreak: 1, engCount: [0, 0], engBought: [0, 0], netDirty: true,
      front: frontFrom(options.front), month: monthFrom(options.month)
    };
    sim.land = landOf(sim.front);
    sim.stats = newStats(sim.points);
    const armySizes = [300, 300, 300, 300];       // every army starts at 3,000 troops
    const rowShares = [0.2, 0.42, 0.62, 0.82];
    const order = [0, 1, 2, 3];
    const shuffle = list => { for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(sim.rand() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; } return list; };
    const ourRows = shuffle(order.slice()), theirRows = shuffle(order.slice());
    armySizes.forEach((size, i) => makeArmy(sim, 0, size, 620 + sim.rand() * 120, C.H * rowShares[ourRows[i]], 0));
    armySizes.forEach((size, i) => makeArmy(sim, 1, size, C.W - 620 - sim.rand() * 120, C.H * rowShares[theirRows[i]], Math.PI));
    // One to three supply roads a battle. Each comes on at a random point of the west edge and leaves
    // at a random point of the east edge, kept apart from the other roads at both ends.
    const rollRoads = () => sim.land.roadsMin + Math.floor(sim.rand() * (sim.land.roadsMax - sim.land.roadsMin + 1));
    let roadCount;
    if (sim.land.mountains) {                                       // the Isonzo: ridges with a pass for every road
      roadCount = rollRoads(); makeRidges(sim, roadCount);
      // (12-19) Now and then a ridge has room for fewer passes than roads: then there are only as many roads as passes
      // (a road with no pass to come through was left with no course at all, and the map could not be made).
      roadCount = Math.min(roadCount, ...[0, 1].map(side => sim.passes.filter(pass => pass.side === side).length));
    }
    else { makeHills(sim); roadCount = rollRoads(); }
    const spots = () => { for (;;) { const roadYs = []; for (let i = 0; i < roadCount; i++) roadYs.push(180 + sim.rand() * (C.H - 360)); roadYs.sort((first, second) => first - second); if (roadYs.every((y, i) => !i || y - roadYs[i - 1] >= 320)) return roadYs; } };
    // In the mountains each road comes on level with a pass on its own ridge, so the road search takes it through.
    const passSpots = side => shuffle(sim.passes.filter(pass => pass.side === side)).slice(0, roadCount).map(pass => clamp(pass.y + (sim.rand() - 0.5) * 80, 180, C.H - 180));
    const west = sim.land.mountains ? passSpots(0).sort((first, second) => first - second) : spots(), east = sim.land.mountains ? shuffle(passSpots(1)) : shuffle(spots());
    for (let i = 0; i < roadCount; i++) sim.roads.push({ y0: west[i], y1: east[i], cut: [false, false] });
    sim.roadsOpen = [roadCount, roadCount];
    for (const road of sim.roads) layRoad(sim, road);                // each one keeps clear of those laid before it
    buildNav(sim);
    sim.track = { st: C.NAV, nx: sim.nav.nx, ny: sim.nav.ny, w: new Float32Array(sim.nav.nx * sim.nav.ny), dx: new Float32Array(sim.nav.nx * sim.nav.ny), dy: new Float32Array(sim.nav.nx * sim.nav.ny), cells: [],
      px: new Float32Array(sim.nav.nx * sim.nav.ny), py: new Float32Array(sim.nav.nx * sim.nav.ny), next: new Int32Array(sim.nav.nx * sim.nav.ny).fill(-1) };
    sim.cityRoll = seededRandom(((seed || 1) * 2246822519 + 31) >>> 0)();   // its own roll, so maps without a city are unchanged
    makeRail(sim, seed);                  // (Brian 12-24) not every battle has a railway, and it has one to three depots
    makeWater(sim, seed);                 // rivers and streams (some battles have none), and bridges where the roads cross
    sim.makingMap = true; makeLanes(sim); makeCityRoads(sim); sim.makingMap = false;
    if (sim.water.rivers) { placeLaneBridges(sim); sim.netDirty = true; }
    makeMarshes(sim);                     // only on fronts that have them (the Eastern Front)
    makeForests(sim);
    makeBuildings(sim);                   // every town's buildings, so shellfire can bring them down and their ruins give cover
    makePeaks(sim, seed);                 // (12-19) the Isonzo's named summits (none on other fronts)
    makeSnow(sim, seed);                  // (Brian 12-20) late fall to early spring only, and the high ground first
    // Every army starts on a road, in column, the first ones furthest forward.
    for (const side of [0, 1]) {
      const own = sim.armies.filter(army => army.side === side), perRoad = sim.roads.map(() => 0);
      own.forEach((army, i) => { army.startRoad = i % sim.roads.length; perRoad[army.startRoad]++; });
      const placed = sim.roads.map(() => 0);
      for (const army of own) {
        const road = army.startRoad, size = perRoad[road], firstInset = clamp(360 + (size - 1) * 420, 780, 1200);
        putOnRoad(sim, army, sim.roads[road], firstInset - placed[road]++ * 420);
      }
    }
    dealStartingArmies(sim);
    if (options.points === 'separate') sim.seatPoints = sim.seats.map(seat => sim.points[seat.side] / sideSeats(sim, seat.side).length);
    return sim;
  }

