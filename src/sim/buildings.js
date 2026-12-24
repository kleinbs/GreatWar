  // FILE sim/buildings.js : the buildings of every town and city, shellfire bringing them down, and the cover their ruins give.
  /* ---------- buildings ---------- */
  // (Brian 12-09) Buildings live in the rules, not just the drawing: shellfire brings them down, and (Brian 12-10)
  // troops in the ruins take cover there. The layout is worked out once per map, when it is made.
  // Each town's plan is worked out once: a main street along its road, a few side streets, houses
  // fronting them, thinning out towards the edges; at a junction a street and a station along the track.
  // How far a point is from the railway's track (as good as endless on a map with no railway).
  const trackGap = (sim, x, y) => hasRail(sim) ? Math.abs(x - railX(sim, y)) : Infinity;
  function townLayout(sim, town) {
    if (sim.townPlans[town.id]) return sim.townPlans[town.id];
    let seed = (town.id + 1) * 7919 + Math.round(town.x) * 31 + Math.round(town.y);
    const nextRandom = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    let road = sim.roads[0];
    for (const candidate of sim.roads) if (Math.abs(roadY(candidate, town.x) - town.y) < Math.abs(roadY(road, town.x) - town.y)) road = candidate;
    const mainAngle = Math.atan2(roadY(road, town.x + 20) - roadY(road, town.x - 20), 40);
    const ROOFS = ['#8a5a44', '#7b6252', '#94705a', '#6f5546', '#857565'];
    const houseGap = town.city ? 8 : 13;              // city buildings stand shoulder to shoulder
    const streets = [], houses = [], reserved = [];      // reserved: spots kept for a big building, {x, y, r}
    const dryAround = (x, y) => { for (let k = 0; k < 8; k++) if (waterAt(sim, x + Math.cos(k * 0.785) * 11, y + Math.sin(k * 0.785) * 11)) return false; return !waterAt(sim, x, y); };
    // (12-10) Side roads too: lanes laid with the map (to depots, out of a city) run through some towns.
    const lanePoints = []; for (const lane of sim.lanes || []) for (const point of lane.pts) if (Math.hypot(point.x - town.x, point.y - town.y) < (town.city ? C.CITY_RADIUS * 1.6 : 320)) lanePoints.push(point);
    const nearRoad = (x, y, gap) => sim.roads.some(road => Math.abs(y - roadY(road, x)) < gap) || lanePoints.some(point => Math.hypot(point.x - x, point.y - y) < gap + 4);
    const clear = (x, y) => dryAround(x, y) && !nearRoad(x, y, 9) && trackGap(sim, x, y) > 13 && !houses.some(house => Math.hypot(house.x - x, house.y - y) < houseGap) && !reserved.some(spot => Math.hypot(spot.x - x, spot.y - y) < spot.r);
    // Houses down both sides of a street from (x, y) along angle a for len; `keep` thins them out.
    const row = (x, y, angle, length, keep, drawn) => {
      const dirX = Math.cos(angle), dirY = Math.sin(angle);
      if (drawn) streets.push([x, y, x + dirX * length, y + dirY * length]);
      for (let along = 8; along < length; ) {
        const width = 11 + nextRandom() * 10;
        for (const side of [-1, 1]) {
          if (nextRandom() > keep * (1 - 0.55 * along / length)) continue;
          const depth = 8 + nextRandom() * 6, offset = side * (6 + depth / 2 + nextRandom() * 2.5);
          const houseX = x + dirX * (along + width / 2) - dirY * offset, houseY = y + dirY * (along + width / 2) + dirX * offset;
          if (clear(houseX, houseY)) houses.push({ x: houseX, y: houseY, w: width, d: depth, a: angle + (nextRandom() - 0.5) * 0.08, c: ROOFS[Math.floor(nextRandom() * ROOFS.length)] });
        }
        along += width + 2 + nextRandom() * 5;
      }
    };
    const at = along => ({ x: town.x + along, y: roadY(road, town.x + along) });
    const city = town.city ? cityLayout(sim, town, road, mainAngle, nextRandom, row, clear, streets, houses, reserved, ROOFS, nearRoad) : null;
    if (!town.city) {
    // The main street is the road itself, built up for a different distance each way.
    const east = 85 + nextRandom() * 75, west = 85 + nextRandom() * 75;
    row(town.x, town.y, mainAngle, east, 0.95, false); row(town.x, town.y, mainAngle + Math.PI, west, 0.95, false);
    // Side streets leave the road at uneven intervals, to one side or the other, at slightly different angles.
    const sideStreetCount = 3 + Math.floor(nextRandom() * 3);
    for (let k = 0; k < sideStreetCount; k++) {
      const point = at(-west * 0.8 + (east + west) * 0.8 * (k + 0.2 + nextRandom() * 0.6) / sideStreetCount);
      row(point.x, point.y, mainAngle + (nextRandom() < 0.5 ? 1 : -1) * (Math.PI / 2 + (nextRandom() - 0.5) * 0.5), 40 + nextRandom() * 75, 0.85, true);
    }
    if (town.junction) {
      // Station road beside the track, and the station building itself.
      const railAngle = Math.atan2(40, railX(sim, town.y + 20) - railX(sim, town.y - 20)), stationSide = nextRandom() < 0.5 ? 1 : -1;
      const stationX = railX(sim, town.y + stationSide * 24) + 30, stationY = town.y + stationSide * 24;
      row(stationX, stationY, railAngle * 1 + (stationSide < 0 ? Math.PI : 0), 70 + nextRandom() * 50, 0.8, true);
      const buildingY = town.y + stationSide * 46;
      houses.push({ x: railX(sim, buildingY) - 19, y: buildingY, w: 34, d: 11, a: railAngle, c: '#5d5348' });
    }
    // A church a little back from the main street.
    let churchPoint = at((nextRandom() - 0.5) * 50); const churchSide = nextRandom() < 0.5 ? 1 : -1;
    if (trackGap(sim, churchPoint.x, churchPoint.y) < 45) churchPoint = at(churchPoint.x - town.x + (nextRandom() < 0.5 ? 60 : -60));     // not on the track
    const churchX = churchPoint.x - Math.sin(mainAngle) * churchSide * 34, churchY = churchPoint.y + Math.cos(mainAngle) * churchSide * 34;
    for (let i = houses.length - 1; i >= 0; i--) if (Math.hypot(houses[i].x - churchX, houses[i].y - churchY) < 20) houses.splice(i, 1);
    houses.push({ x: churchX, y: churchY, w: 24, d: 11, a: mainAngle, c: '#6a6a66' }, { x: churchX + Math.cos(mainAngle) * 14, y: churchY + Math.sin(mainAngle) * 14, w: 9, d: 9, a: mainAngle, c: '#4f4f4c' });
    }
    // (12-08) Rivers and streams through the town: no building stands in the water, and a street stops at the bank.
    for (let i = houses.length - 1; i >= 0; i--) if (!dryAround(houses[i].x, houses[i].y)) houses.splice(i, 1);
    for (const street of streets) {
      const length = Math.hypot(street[2] - street[0], street[3] - street[1]);
      for (let along = 0; along <= length; along += 4) { const x = street[0] + (street[2] - street[0]) * along / length, y = street[1] + (street[3] - street[1]) * along / length; if (waterAt(sim, x, y)) { street[2] = x; street[3] = y; break; } }
    }
    for (const house of houses) { house.hits = 0; house.ruined = false; }
    const plan = { streets, houses, square: city ? city.square : null, landmarks: city ? city.landmarks : [], parks: city ? city.parks : [], boulevards: city ? city.boulevards : [], outline: city ? city.outline : null };
    sim.townPlans[town.id] = plan; return plan;
  }
  // (Brian 12-10) A large city: a grid of streets squared to the main road, packed with buildings at the centre and
  // thinning out to a ragged edge; two wide boulevards; side roads fanning out from the square (laid by the sim, so
  // they are real roads); and the big buildings that make it a city (Brian, later on 12-10): a cathedral facing the
  // square, the town hall with its belfry, a prefecture round a courtyard, domed law courts, barracks round a parade
  // ground, a market hall, a second church, a park, a big station on the railway and works beside the track.
  // Each big building is a few rectangles, so shellfire brings it down piece by piece like any other.
  function cityLayout(sim, town, road, mainAngle, nextRandom, row, clear, streets, houses, reserved, ROOFS, nearRoad) {
    const radius = C.CITY_RADIUS, cos = Math.cos(mainAngle), sin = Math.sin(mainAngle);
    const toWorld = (u, v) => ({ x: town.x + cos * u - sin * v, y: town.y + sin * u + cos * v });   // u along the main road, v across it
    const wobble = [nextRandom() * 6.28, nextRandom() * 6.28, nextRandom() * 6.28];
    const edgeAt = angle => radius * (0.84 + 0.1 * Math.sin(3 * angle + wobble[0]) + 0.07 * Math.sin(5 * angle + wobble[1]) + 0.04 * Math.sin(2 * angle + wobble[2]));
    const reach = (u, v) => Math.hypot(u, v) / edgeAt(Math.atan2(v, u));        // 0 at the centre, 1 at the edge
    const SQUARE = 46, inSquare = (u, v) => Math.abs(u) < SQUARE + 4 && Math.abs(v) < SQUARE + 4;
    const STONE = '#8d887c', SLATE = '#5d6168', COPPER = '#6f9a88', BRICK = '#7a4f3e';
    const landmarks = [], parks = [], boulevards = [];
    // The street grid: long streets with the main road every LANE across it, cross streets at uneven gaps along it.
    // One of each, a block or two off the square, is a boulevard.
    const LANE = 46, laneCount = Math.floor(radius / LANE), boulevardLane = (nextRandom() < 0.5 ? 1 : -1) * 2;
    const crossings = []; for (let u = -radius * 1.2 + nextRandom() * 40; u < radius * 1.2; u += 85 + nextRandom() * 50) crossings.push(u);
    const boulevardCross = crossings.reduce((best, u) => Math.abs(Math.abs(u) - 120) < Math.abs(Math.abs(best) - 120) ? u : best, crossings[0]);
    // Does a building of this size, at (u, v) and turned by `turn` from the street grid, fit: on dry ground, off the
    // roads and the railway, and clear of the other big buildings?
    const fits = (u, v, width, depth, turn) => {
      const along = Math.cos(turn), across = Math.sin(turn);
      for (const [p, q] of [[0, 0], [-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5], [0, -0.5], [0, 0.5], [-0.5, 0], [0.5, 0]]) {
        const pu = u + p * width * along - q * depth * across, pv = v + p * width * across + q * depth * along, spot = toWorld(pu, pv);
        if (waterAt(sim, spot.x, spot.y) || nearRoad(spot.x, spot.y, 10) || Math.abs(pv - boulevardLane * LANE) < 8 || Math.abs(pu - boulevardCross) < 8 || trackGap(sim, spot.x, spot.y) < 16 || reach(pu, pv) > 0.95) return false;
        if (reserved.some(other => Math.hypot(other.x - spot.x, other.y - spot.y) < other.r)) return false;
      }
      return true;
    };
    // A building made of parts, each [u, v, width, depth, colour, dome] measured from its own centre and turned with it.
    const place = (u, v, turn, parts, name, size) => {
      const along = Math.cos(turn), across = Math.sin(turn);
      for (const [pu, pv, width, depth, colour, dome] of parts) {
        const spot = toWorld(u + pu * along - pv * across, v + pu * across + pv * along);
        houses.push({ x: spot.x, y: spot.y, w: width, d: depth, a: mainAngle + turn, c: colour, dome: !!dome });
      }
      const centre = toWorld(u, v); reserved.push({ x: centre.x, y: centre.y, r: size / 2 + 10 });
      if (name) landmarks.push({ x: centre.x, y: centre.y, name });
    };
    // Try spots from `near` outwards until the building fits.
    const site = (nearU, nearV, width, depth, turn, spread) => {
      for (let tryNo = 0; tryNo < 80; tryNo++) {
        const angle = nextRandom() * 6.28, out = spread * 1.8 * Math.sqrt(tryNo / 80), u = nearU + Math.cos(angle) * out, v = nearV + Math.sin(angle) * out;
        if (fits(u, v, width, depth, turn)) return { u, v };
      }
      return null;
    };
    // The square, and round it the cathedral and the town hall, on whichever sides are clear.
    const square = toWorld(0, 0);
    reserved.push({ x: square.x, y: square.y, r: SQUARE * 1.25 });
    const cathedral = [[0, 0, 60, 18, SLATE], [8, 0, 14, 42, SLATE], [33, 0, 10, 13, SLATE], [-33, -7, 11, 11, STONE], [-33, 7, 11, 11, STONE]];
    const townHall = [[0, 0, 52, 18, STONE], [0, -12, 11, 9, SLATE], [-22, 10, 9, 10, STONE], [22, 10, 9, 10, STONE]];
    const sides = [[0, -(SQUARE + 30)], [0, SQUARE + 30], [-(SQUARE + 40), 0], [SQUARE + 40, 0]].sort(() => nextRandom() - 0.5);
    const fronting = (parts, width, depth, name) => { for (const [u, v] of sides) { const turn = u ? Math.PI / 2 : 0; if (fits(u, v, width, depth, turn)) { sides.splice(sides.findIndex(spot => spot[0] === u && spot[1] === v), 1); place(u, v, turn, parts, name, Math.max(width, depth)); return true; } } return false; };
    if (!fronting(cathedral, 78, 42, 'Cathedral')) { const spot = site(0, 0, 78, 42, 0, radius * 0.5); if (spot) place(spot.u, spot.v, 0, cathedral, 'Cathedral', 80); }
    if (!fronting(townHall, 54, 30, 'Town hall')) { const spot = site(0, 0, 54, 30, 0, radius * 0.5); if (spot) place(spot.u, spot.v, 0, townHall, 'Town hall', 56); }
    // The government quarter, a little way off the square: a prefecture round its courtyard, and the domed law courts.
    const quarter = (nextRandom() < 0.5 ? 1 : -1) * radius * 0.38, quarterSide = (nextRandom() < 0.5 ? 1 : -1) * radius * 0.3;
    const prefecture = [[0, -24, 76, 12, STONE], [0, 24, 76, 12, STONE], [-32, 0, 12, 36, STONE], [32, 0, 12, 36, STONE], [0, -24, 16, 14, SLATE, true]];
    let spot = site(quarter, quarterSide, 80, 62, 0, radius * 0.3); if (spot) place(spot.u, spot.v, 0, prefecture, 'Prefecture', 80);
    const courts = [[0, 0, 46, 30, STONE], [0, 0, 18, 18, COPPER, true], [-27, 0, 6, 26, STONE]];
    spot = site(quarter * 0.9, -quarterSide * 0.6, 52, 34, 0, radius * 0.35); if (spot) place(spot.u, spot.v, 0, courts, 'Law courts', 54);
    // A park beside the government quarter: open grass with trees.
    spot = site(-quarter * 0.5, quarterSide, 70, 50, 0, radius * 0.4);
    if (spot) { const centre = toWorld(spot.u, spot.v), trees = []; for (let k = 0; k < 14; k++) trees.push({ x: (nextRandom() - 0.5) * 60, y: (nextRandom() - 0.5) * 40, r: 3.5 + nextRandom() * 3 }); parks.push({ x: centre.x, y: centre.y, a: mainAngle, w: 70, d: 50, trees }); reserved.push({ x: centre.x, y: centre.y, r: 42 }); landmarks.push({ x: centre.x, y: centre.y, name: 'Park' }); }
    // Barracks: three long blocks round a parade ground, out towards the edge.
    const barracks = [[0, -26, 64, 11, BRICK], [0, 26, 64, 11, BRICK], [-34, 0, 11, 40, BRICK]];
    spot = site(-quarter * 1.4, -quarterSide * 1.3, 76, 66, 0, radius * 0.3); if (spot) place(spot.u, spot.v, 0, barracks, 'Barracks', 76);
    // A market hall, and a second church with its tower.
    spot = site((nextRandom() - 0.5) * radius * 0.6, (nextRandom() - 0.5) * radius * 0.6, 44, 26, 0, radius * 0.4); if (spot) place(spot.u, spot.v, 0, [[0, 0, 42, 24, '#7d6a58'], [0, 0, 42, 4, '#5f5043']], 'Market hall', 46);
    spot = site((nextRandom() - 0.5) * radius * 1.0, (nextRandom() - 0.5) * radius * 1.0, 40, 14, 0, radius * 0.4); if (spot) place(spot.u, spot.v, 0, [[3, 0, 30, 13, SLATE], [-17, 0, 10, 10, STONE]], 'Church', 40);
    // The station, long and grey, beside the track, with its canopy over the platforms; works and their yards out by the railway.
    if (hasRail(sim)) {
      const railAngle = Math.atan2(40, railX(sim, town.y + 20) - railX(sim, town.y - 20)), stationSide = nextRandom() < 0.5 ? 1 : -1;
      const stationY = town.y + stationSide * (SQUARE + 60), stationX = railX(sim, stationY) - 26;
      houses.push({ x: stationX, y: stationY, w: 80, d: 16, a: railAngle, c: '#5d5348' }, { x: stationX - 12, y: stationY, w: 26, d: 20, a: railAngle, c: SLATE });
      reserved.push({ x: stationX, y: stationY, r: 46 }); landmarks.push({ x: stationX, y: stationY, name: 'Station' });
      const worksCount = 3 + Math.floor(nextRandom() * 3);
      for (let k = 0; k < worksCount; k++) {
        const y = town.y + (k % 2 ? 1 : -1) * radius * (0.5 + nextRandom() * 0.4), side = nextRandom() < 0.5 ? 1 : -1;
        const x = railX(sim, y) + side * (40 + nextRandom() * 40), width = 34 + nextRandom() * 18, depth = 20 + nextRandom() * 10;
        if (!clear(x, y)) continue;
        houses.push({ x, y, w: width, d: depth, a: railAngle + (nextRandom() - 0.5) * 0.1, c: '#5f5a55' }); reserved.push({ x, y, r: Math.max(width, depth) / 2 + 6 });
      }
    }
    // Lay a street from one end of the city to the other along a line, broken where it leaves the city or meets water,
    // with a terrace of buildings down each side: unbroken at the centre, gappy towards the edge.
    const STEP = 6;
    const street = (fromU, fromV, alongU, alongV, length, angle, wide, withHouses) => {
      let start = null;
      const finish = (u, v) => { if (start && Math.hypot(u - start.u, v - start.v) > 20) { const a = toWorld(start.u, start.v), b = toWorld(u, v); (wide ? boulevards : streets).push([a.x, a.y, b.x, b.y]); } start = null; };
      for (let along = 0; along <= length; along += STEP) {
        const u = fromU + alongU * along, v = fromV + alongV * along, spot = toWorld(u, v);
        const open = reach(u, v) < 1 && !inSquare(u, v) && !waterAt(sim, spot.x, spot.y);
        if (open && !start) start = { u, v }; else if (!open && start) finish(u - alongU * STEP, v - alongV * STEP);
      }
      finish(fromU + alongU * length, fromV + alongV * length);
      // The buildings: fronting the street on both sides, set back further from a boulevard, the terrace broken
      // where a cross street comes through.
      if (withHouses) for (let along = 4; along < length; ) {
        const width = 15 + nextRandom() * 10;
        for (const side of [-1, 1]) {
          const depth = 14 + nextRandom() * 4, offset = side * ((wide ? 8 : 4) + depth / 2 + nextRandom() * 1);
          const u = fromU + alongU * (along + width / 2) - alongV * offset, v = fromV + alongV * (along + width / 2) + alongU * offset;
          const howFar = reach(u, v);
          if (howFar >= 1 || inSquare(u, v) || crossings.some(cross => Math.abs(cross - u) < width / 2 + (cross === boulevardCross ? 7 : 3)) || nextRandom() > 1 - 1.5 * Math.max(0, howFar - 0.65)) continue;
          const spot = toWorld(u, v);
          if (clear(spot.x, spot.y)) houses.push({ x: spot.x, y: spot.y, w: width, d: depth, a: angle + (nextRandom() - 0.5) * 0.06, c: ROOFS[Math.floor(nextRandom() * ROOFS.length)] });
        }
        along += width + 0.8 + nextRandom() * 1.2;
      }
    };
    for (let lane = -laneCount; lane <= laneCount; lane++) street(-radius * 1.2, lane * LANE + (lane && lane !== boulevardLane ? (nextRandom() - 0.5) * 6 : 0), 1, 0, radius * 2.4, mainAngle, lane === boulevardLane, true);
    for (const u of crossings) street(u, -radius * 1.2, 0, 1, radius * 2.4, mainAngle + Math.PI / 2, u === boulevardCross, false);
    // Beyond the edge, houses strung out along the main road each way.
    for (const direction of [1, -1]) {
      let along = 0; while (along < radius * 1.3 && reach(along * direction, 0) < 1) along += 10;
      const x = town.x + direction * along;
      row(x, roadY(road, x), mainAngle + (direction < 0 ? Math.PI : 0), 90 + nextRandom() * 80, 0.8, false);
    }
    const outline = []; for (let k = 0; k < 48; k++) { const angle = k * 6.283 / 48, out = edgeAt(angle) * 1.02; outline.push(toWorld(Math.cos(angle) * out, Math.sin(angle) * out)); }
    return { square: { x: square.x, y: square.y, a: mainAngle, half: SQUARE }, landmarks, parks, boulevards, outline };
  }
  function makeBuildings(sim) {
    sim.townPlans = {};
    for (const town of sim.towns) townLayout(sim, town);
    if (sim.water && sim.water.rivers) placeFootBridges(sim);     // (Brian 12-19) a town built on both banks gets a footbridge
    const cols = Math.ceil(C.W / C.RUIN_ST), rows = Math.ceil(C.H / C.RUIN_ST);
    sim.ruins = { st: C.RUIN_ST, nx: cols, ny: rows, d: new Float32Array(cols * rows) };   // how much rubble covers each square, 0 to 1
  }
  // A shell (or a crashing aircraft) lands at x, y. One landing on a building brings it down at once; one landing
  // within RUBBLE_NEAR counts as a hit, and RUBBLE_HITS hits bring it down.
  function shellBuildings(sim, x, y) {
    for (const town of sim.towns) {
      if (Math.hypot(town.x - x, town.y - y) > (town.city ? C.CITY_RADIUS * 1.5 + 60 : 360)) continue;
      for (const house of townLayout(sim, town).houses) {
        if (house.ruined) continue;
        const dx = x - house.x, dy = y - house.y, cos = Math.cos(house.a), sin = Math.sin(house.a);
        const along = Math.abs(dx * cos + dy * sin) - house.w / 2, across = Math.abs(dy * cos - dx * sin) - house.d / 2;
        const gap = Math.hypot(Math.max(0, along), Math.max(0, across));
        if (gap <= 0 || (gap < C.RUBBLE_NEAR && ++house.hits >= C.RUBBLE_HITS)) { house.ruined = true; house.fellAt = sim.time; markRuin(sim, house); }
      }
    }
  }
  // A fallen building covers the squares under it and just round it with rubble that men can shelter in.
  function markRuin(sim, house) {
    const ruins = sim.ruins, reach = Math.max(house.w, house.d) / 2 + C.RUIN_REACH, area = house.w * house.d;
    const i0 = Math.max(0, Math.floor((house.x - reach) / ruins.st)), i1 = Math.min(ruins.nx - 1, Math.floor((house.x + reach) / ruins.st));
    const j0 = Math.max(0, Math.floor((house.y - reach) / ruins.st)), j1 = Math.min(ruins.ny - 1, Math.floor((house.y + reach) / ruins.st));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      if (dist(house.x, house.y, (i + 0.5) * ruins.st, (j + 0.5) * ruins.st) > reach) continue;
      const cell = j * ruins.nx + i; ruins.d[cell] = Math.min(1, ruins.d[cell] + area / C.RUIN_FULL);
    }
  }
  function ruinsAt(sim, x, y) {
    const ruins = sim.ruins; if (!ruins) return 0;
    const i = Math.floor(x / ruins.st), j = Math.floor(y / ruins.st);
    return i >= 0 && j >= 0 && i < ruins.nx && j < ruins.ny ? ruins.d[j * ruins.nx + i] : 0;
  }
  // How much of an army's line stands in rubble: the average along its line, 0 to 1.
  function armyRuins(sim, army) {
    if (!army.body.length || !sim.ruins) return 0;
    const body = army.body; if (body.length === 1) return ruinsAt(sim, body[0].x, body[0].y);
    let total = 0, count = 0;                                  // four samples a stretch: a line is wide, a ruined house is small
    for (let i = 0; i + 1 < body.length; i++) for (let k = 0; k < 4; k++) { const f = (k + 0.5) / 4; total += ruinsAt(sim, body[i].x + (body[i + 1].x - body[i].x) * f, body[i].y + (body[i + 1].y - body[i].y) * f); count++; }
    return total / count;
  }
  // Rifle losses are multiplied by this: rubble shelters men in a line, more when they dig into it (cellars, walls).
  function ruinCover(sim, army) {
    const rubble = army.rubble || 0; if (!rubble || army.mode !== 'line') return 1;
    return 1 - (army.entrenched ? C.RUIN_DUG : C.RUIN_COVER) * rubble;
  }
