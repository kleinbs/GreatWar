  // FILE ui/rail-towns.js : drawing the railway, trains, depots and towns.
  /* ---------- the railway, its trains and the towns ---------- */
  function drawRail() {
    const points = sim.rail.pts, onePixel = 1 / cam.scale;
    ctx.lineCap = 'butt';
    ctx.beginPath(); points.forEach((point, i) => i ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y));
    ctx.strokeStyle = 'rgba(60,52,40,0.55)'; ctx.lineWidth = 11; ctx.stroke();                 // the bed
    ctx.strokeStyle = 'rgba(40,34,28,0.9)'; ctx.lineWidth = 9; ctx.setLineDash([3, 9]); ctx.stroke(); ctx.setLineDash([]);   // sleepers
    ctx.strokeStyle = 'rgba(210,205,195,0.85)'; ctx.lineWidth = Math.max(1, 0.8 * onePixel);
    for (const offset of [-2.6, 2.6]) { ctx.beginPath(); points.forEach((point, i) => i ? ctx.lineTo(point.x + offset, point.y) : ctx.moveTo(point.x + offset, point.y)); ctx.stroke(); }
    // The side that holds most of the depots runs the whole line, and it is picked out in that side's colour.
    for (const side of [0, 1]) {
      const held = sim.rail.held[side]; if (!held) continue;
      const y0 = 0, y1 = C.H;
      ctx.beginPath(); let first = true;
      for (let y = y0; y <= y1; y += 25) { const x = Sim.railX(sim, y) + (side === 0 ? -9 : 9); if (side !== 0 && !canSee(x, y)) { first = true; continue; } first ? ctx.moveTo(x, y) : ctx.lineTo(x, y); first = false; }
      ctx.strokeStyle = side === 0 ? 'rgba(45,105,190,0.75)' : 'rgba(190,60,48,0.75)'; ctx.lineWidth = Math.max(3, 2 * onePixel); ctx.stroke();
    }
    // Rail depots: a long goods shed and a platform beside the track, with a siding.
    for (const depot of sim.depots) {
      const angle = Math.atan2(40, Sim.railX(sim, depot.y + 20) - Sim.railX(sim, depot.y - 20));
      ctx.save(); ctx.translate(depot.x, depot.y); ctx.rotate(angle);
      ctx.strokeStyle = 'rgba(40,34,28,0.85)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-58, 0); ctx.quadraticCurveTo(-40, -12, -26, -12); ctx.lineTo(26, -12); ctx.quadraticCurveTo(40, -12, 58, 0); ctx.stroke();   // siding
      ctx.fillStyle = 'rgba(196,186,160,0.9)'; ctx.fillRect(-34, -22, 68, 7);                       // platform
      ctx.fillStyle = 'rgba(30,24,18,0.35)'; ctx.fillRect(-30, -40, 64, 20);                        // shadow
      ctx.fillStyle = '#4a4138'; ctx.fillRect(-32, -42, 64, 20);                                    // goods shed
      ctx.fillStyle = 'rgba(255,255,255,0.13)'; ctx.fillRect(-32, -42, 64, 10);
      ctx.fillStyle = '#2a2520'; for (const k of [-20, 0, 20]) ctx.fillRect(k - 4, -24, 8, 3);      // doors
      ctx.fillStyle = '#6b5a44'; ctx.fillRect(38, -38, 10, 10); ctx.fillRect(50, -36, 8, 8);        // stacked stores
      ctx.restore();
    }
    drawTrains();
  }
  // Is a train (or a car of it) where you can see it? Your own always.
  const trainShown = train => train.side === 0 || Sim.trainCars(sim, train).some(car => car.y > 0 && car.y < C.H && canSee(car.x, car.y));
  // The enemy train under a point on the map, for aiming guns at it.
  function trainAt(wx, wy, side) {
    let best = null, bestDist = 26 / cam.scale;
    for (const train of sim.trains) if (train.alive && train.side === side && (side === 0 || trainShown(train))) { const d = Sim.trainDist(sim, train, wx, wy); if (d < bestDist) { bestDist = d; best = train; } }
    return best;
  }
  // Trains: supply trains (an engine and four wagons) and armoured trains (an armoured engine between two gun wagons),
  // burnt-out wrecks, smoke from a damaged train, and the flash of an armoured train's gun.
  function drawTrains() {
    const size = 1 / cam.scale;
    for (const wreck of sim.trainWrecks) {
      if (wreck.side !== 0 && !canSee(wreck.x, wreck.y)) continue;
      const angle = Math.atan2(25, Sim.railX(sim, wreck.y + 25) - wreck.x) + wreck.angle, age = sim.time - wreck.t;
      ctx.save(); ctx.translate(wreck.x, wreck.y); ctx.rotate(angle);
      ctx.fillStyle = 'rgba(20,18,16,0.9)'; ctx.fillRect(-16, -8, 32, 16);
      ctx.fillStyle = 'rgba(120,60,30,0.7)'; ctx.fillRect(-12, -4, 10, 8); ctx.fillRect(4, -5, 8, 6);
      ctx.restore();
      if (age < 40 && !paused) { ctx.fillStyle = 'rgba(60,56,52,' + (0.45 * (1 - age / 40)) + ')'; for (let puff = 0; puff < 2; puff++) { ctx.beginPath(); ctx.arc(wreck.x + (Math.random() - 0.5) * 10, wreck.y - 14 - puff * 14 - Math.random() * 6, 7 + puff * 4, 0, 7); ctx.fill(); } }
    }
    for (const train of sim.trains) {
      if (!train.alive || !trainShown(train)) continue;
      const cars = Sim.trainCars(sim, train), armoured = train.kind === 'armoured';
      const moving = armoured ? !(train.target && train.state !== 'leaving') : sim.time < train.t1 || sim.time > train.t1 + 5;
      cars.forEach((car, k) => {
        if (car.y < 0 || car.y > C.H || (train.side !== 0 && !canSee(car.x, car.y))) return;
        const angle = Math.atan2(25, Sim.railX(sim, car.y + 25) - car.x);
        // The engine: the leading car coming in; going back a supply train is pushed, engine last.
        const isEngine = armoured ? k === 1 : (train.arrived ? k === cars.length - 1 : k === 0);
        ctx.save(); ctx.translate(car.x, car.y); ctx.rotate(angle);
        if (armoured) {
          ctx.fillStyle = '#3a3d3a'; ctx.fillRect(-17, -10, 34, 20);
          ctx.strokeStyle = '#1b1c1b'; ctx.lineWidth = 1.5; ctx.strokeRect(-17, -10, 34, 20);
          ctx.fillStyle = COLOURS.side[train.side]; ctx.fillRect(-17, -2.5, 34, 5);
          if (!isEngine) {
            // A turret: its barrel points at what it is shooting at.
            ctx.restore(); ctx.save(); ctx.translate(car.x, car.y);
            const aim = train.aimAt ? Math.atan2(train.aimAt.y - car.y, train.aimAt.x - car.x) : (train.side === 0 ? 0 : Math.PI);
            ctx.rotate(aim); ctx.fillStyle = '#262826'; ctx.beginPath(); ctx.arc(0, 0, 7, 0, 7); ctx.fill(); ctx.fillRect(0, -2, 17, 4);
            if (sim.time - (train.shotAt || -9) < 0.25) { ctx.fillStyle = 'rgba(255,214,120,0.95)'; ctx.beginPath(); ctx.arc(21, 0, 6, 0, 7); ctx.fill(); }
          } else { ctx.fillStyle = '#1d1e1d'; ctx.fillRect(-5, -6, 10, 12); }
        } else {
          ctx.fillStyle = isEngine ? '#1c1a18' : '#5a4630'; ctx.fillRect(-16, -8, 32, 16);
          ctx.fillStyle = COLOURS.side[train.side]; ctx.fillRect(-16, -2.5, 32, 5);
        }
        ctx.restore();
        if (isEngine && moving && !paused) { ctx.fillStyle = 'rgba(235,235,230,0.5)'; for (let puff = 0; puff < 3; puff++) { ctx.beginPath(); ctx.arc(car.x + (Math.random() - 0.5) * 14, car.y - train.dir * (14 + puff * 12) + (Math.random() - 0.5) * 8, 5 + puff * 2.5, 0, 7); ctx.fill(); } }
      });
      const full = armoured ? C.ARMOURED_HP : C.TRAIN_HP, middle = cars[Math.floor(cars.length / 2)];
      // Hurt: dark smoke, and a strength bar once it has been hit.
      if (train.hp < full * 0.6 && !paused) { ctx.fillStyle = 'rgba(40,38,36,0.45)'; for (let puff = 0; puff < 2; puff++) { ctx.beginPath(); ctx.arc(middle.x + (Math.random() - 0.5) * 16, middle.y - 16 - puff * 12, 6 + puff * 3, 0, 7); ctx.fill(); } }
      if (train.hp < full && middle.y > 0 && middle.y < C.H) {
        const width = 40 * size, x = middle.x + 24 * size, y = middle.y - 4 * size;
        ctx.fillStyle = 'rgba(20,20,20,0.7)'; ctx.fillRect(x, y, width, 5 * size);
        ctx.fillStyle = train.hp / full > 0.5 ? '#8fc46a' : train.hp / full > 0.25 ? '#e3b23c' : '#e0453a'; ctx.fillRect(x, y, width * Math.max(0, train.hp) / full, 5 * size);
      }
      if (armoured && cam.scale > 0.35 && middle.y > 0 && middle.y < C.H) {
        ctx.font = '600 ' + 11 * size + 'px "IBM Plex Sans", system-ui, sans-serif'; ctx.textAlign = 'center';
        const text = (train.side === 0 ? 'Your' : 'Enemy') + ' armoured train', width = ctx.measureText(text).width + 10 * size;
        ctx.fillStyle = 'rgba(22,27,23,0.75)'; ctx.fillRect(middle.x - width / 2, middle.y - 72 * size, width, 16 * size);
        ctx.fillStyle = train.side === 0 ? '#9cc3ff' : '#ffb0a6'; ctx.fillText(text, middle.x, middle.y - 60 * size); ctx.textAlign = 'start';
      }
    }
  }
  const townSeen = new Map();          // who you last saw holding each town
  // Each town's plan is worked out once: a main street along its road, a few side streets, houses
  // fronting them, thinning out towards the edges; at a junction a street and a station along the track.
  const townPlans = new Map();
  function townLayout(town) {
    if (townPlans.has(town.id)) return townPlans.get(town.id);
    let seed = (town.id + 1) * 7919 + Math.round(town.x) * 31 + Math.round(town.y);
    const nextRandom = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    let road = sim.roads[0];
    for (const candidate of sim.roads) if (Math.abs(Sim.roadY(candidate, town.x) - town.y) < Math.abs(Sim.roadY(road, town.x) - town.y)) road = candidate;
    const mainAngle = Math.atan2(Sim.roadY(road, town.x + 20) - Sim.roadY(road, town.x - 20), 40);
    const ROOFS = ['#8a5a44', '#7b6252', '#94705a', '#6f5546', '#857565'];
    const houseGap = town.city ? 8 : 13;              // city buildings stand shoulder to shoulder
    const streets = [], houses = [], reserved = [];      // reserved: spots kept for a big building, {x, y, r}
    const dryAround = (x, y) => { for (let k = 0; k < 8; k++) if (Sim.waterAt(sim, x + Math.cos(k * 0.785) * 11, y + Math.sin(k * 0.785) * 11)) return false; return !Sim.waterAt(sim, x, y); };
    // (12-10) Side roads too: lanes laid with the map (to depots, out of a city) run through some towns.
    const lanePoints = []; for (const lane of sim.lanes || []) for (const point of lane.pts) if (Math.hypot(point.x - town.x, point.y - town.y) < (town.city ? C.CITY_RADIUS * 1.6 : 320)) lanePoints.push(point);
    const nearRoad = (x, y, gap) => sim.roads.some(road => Math.abs(y - Sim.roadY(road, x)) < gap) || lanePoints.some(point => Math.hypot(point.x - x, point.y - y) < gap + 4);
    const clear = (x, y) => dryAround(x, y) && !nearRoad(x, y, 9) && Math.abs(x - Sim.railX(sim, y)) > 13 && !houses.some(house => Math.hypot(house.x - x, house.y - y) < houseGap) && !reserved.some(spot => Math.hypot(spot.x - x, spot.y - y) < spot.r);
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
    const at = along => ({ x: town.x + along, y: Sim.roadY(road, town.x + along) });
    const city = town.city ? cityLayout(town, road, mainAngle, nextRandom, row, clear, streets, houses, reserved, ROOFS, nearRoad) : null;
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
      const railAngle = Math.atan2(40, Sim.railX(sim, town.y + 20) - Sim.railX(sim, town.y - 20)), stationSide = nextRandom() < 0.5 ? 1 : -1;
      const stationX = Sim.railX(sim, town.y + stationSide * 24) + 30, stationY = town.y + stationSide * 24;
      row(stationX, stationY, railAngle * 1 + (stationSide < 0 ? Math.PI : 0), 70 + nextRandom() * 50, 0.8, true);
      const buildingY = town.y + stationSide * 46;
      houses.push({ x: Sim.railX(sim, buildingY) - 19, y: buildingY, w: 34, d: 11, a: railAngle, c: '#5d5348' });
    }
    // A church a little back from the main street.
    let churchPoint = at((nextRandom() - 0.5) * 50); const churchSide = nextRandom() < 0.5 ? 1 : -1;
    if (Math.abs(churchPoint.x - Sim.railX(sim, churchPoint.y)) < 45) churchPoint = at(churchPoint.x - town.x + (nextRandom() < 0.5 ? 60 : -60));     // not on the track
    const churchX = churchPoint.x - Math.sin(mainAngle) * churchSide * 34, churchY = churchPoint.y + Math.cos(mainAngle) * churchSide * 34;
    for (let i = houses.length - 1; i >= 0; i--) if (Math.hypot(houses[i].x - churchX, houses[i].y - churchY) < 20) houses.splice(i, 1);
    houses.push({ x: churchX, y: churchY, w: 24, d: 11, a: mainAngle, c: '#6a6a66' }, { x: churchX + Math.cos(mainAngle) * 14, y: churchY + Math.sin(mainAngle) * 14, w: 9, d: 9, a: mainAngle, c: '#4f4f4c' });
    }
    // (12-08) Rivers and streams through the town: no building stands in the water, and a street stops at the bank.
    for (let i = houses.length - 1; i >= 0; i--) if (!dryAround(houses[i].x, houses[i].y)) houses.splice(i, 1);
    for (const street of streets) {
      const length = Math.hypot(street[2] - street[0], street[3] - street[1]);
      for (let along = 0; along <= length; along += 4) { const x = street[0] + (street[2] - street[0]) * along / length, y = street[1] + (street[3] - street[1]) * along / length; if (Sim.waterAt(sim, x, y)) { street[2] = x; street[3] = y; break; } }
    }
    for (const house of houses) { house.hits = 0; house.ruined = false; house.ruinSeen = false; }
    const plan = { streets, houses, square: city ? city.square : null, landmarks: city ? city.landmarks : [], parks: city ? city.parks : [], boulevards: city ? city.boulevards : [], outline: city ? city.outline : null };
    townPlans.set(town.id, plan); return plan;
  }
  // (Brian 12-10) A large city: a grid of streets squared to the main road, packed with buildings at the centre and
  // thinning out to a ragged edge; two wide boulevards; side roads fanning out from the square (laid by the sim, so
  // they are real roads); and the big buildings that make it a city (Brian, later on 12-10): a cathedral facing the
  // square, the town hall with its belfry, a prefecture round a courtyard, domed law courts, barracks round a parade
  // ground, a market hall, a second church, a park, a big station on the railway and works beside the track.
  // Each big building is a few rectangles, so shellfire brings it down piece by piece like any other.
  function cityLayout(town, road, mainAngle, nextRandom, row, clear, streets, houses, reserved, ROOFS, nearRoad) {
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
        if (Sim.waterAt(sim, spot.x, spot.y) || nearRoad(spot.x, spot.y, 10) || Math.abs(pv - boulevardLane * LANE) < 8 || Math.abs(pu - boulevardCross) < 8 || Math.abs(spot.x - Sim.railX(sim, spot.y)) < 16 || reach(pu, pv) > 0.95) return false;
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
    const railAngle = Math.atan2(40, Sim.railX(sim, town.y + 20) - Sim.railX(sim, town.y - 20)), stationSide = nextRandom() < 0.5 ? 1 : -1;
    const stationY = town.y + stationSide * (SQUARE + 60), stationX = Sim.railX(sim, stationY) - 26;
    houses.push({ x: stationX, y: stationY, w: 80, d: 16, a: railAngle, c: '#5d5348' }, { x: stationX - 12, y: stationY, w: 26, d: 20, a: railAngle, c: SLATE });
    reserved.push({ x: stationX, y: stationY, r: 46 }); landmarks.push({ x: stationX, y: stationY, name: 'Station' });
    const worksCount = 3 + Math.floor(nextRandom() * 3);
    for (let k = 0; k < worksCount; k++) {
      const y = town.y + (k % 2 ? 1 : -1) * radius * (0.5 + nextRandom() * 0.4), side = nextRandom() < 0.5 ? 1 : -1;
      const x = Sim.railX(sim, y) + side * (40 + nextRandom() * 40), width = 34 + nextRandom() * 18, depth = 20 + nextRandom() * 10;
      if (!clear(x, y)) continue;
      houses.push({ x, y, w: width, d: depth, a: railAngle + (nextRandom() - 0.5) * 0.1, c: '#5f5a55' }); reserved.push({ x, y, r: Math.max(width, depth) / 2 + 6 });
    }
    // Lay a street from one end of the city to the other along a line, broken where it leaves the city or meets water,
    // with a terrace of buildings down each side: unbroken at the centre, gappy towards the edge.
    const STEP = 6;
    const street = (fromU, fromV, alongU, alongV, length, angle, wide, withHouses) => {
      let start = null;
      const finish = (u, v) => { if (start && Math.hypot(u - start.u, v - start.v) > 20) { const a = toWorld(start.u, start.v), b = toWorld(u, v); (wide ? boulevards : streets).push([a.x, a.y, b.x, b.y]); } start = null; };
      for (let along = 0; along <= length; along += STEP) {
        const u = fromU + alongU * along, v = fromV + alongV * along, spot = toWorld(u, v);
        const open = reach(u, v) < 1 && !inSquare(u, v) && !Sim.waterAt(sim, spot.x, spot.y);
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
      row(x, Sim.roadY(road, x), mainAngle + (direction < 0 ? Math.PI : 0), 90 + nextRandom() * 80, 0.8, false);
    }
    const outline = []; for (let k = 0; k < 48; k++) { const angle = k * 6.283 / 48, out = edgeAt(angle) * 1.02; outline.push(toWorld(Math.cos(angle) * out, Math.sin(angle) * out)); }
    return { square: { x: square.x, y: square.y, a: mainAngle, half: SQUARE }, landmarks, parks, boulevards, outline };
  }
  // (Brian 12-09) Shellfire knocks buildings down. A shell landing near a building counts as one hit and RUBBLE_HITS
  // hits bring it down; a shell landing on the building brings it down at once. The rubble keeps the building's own
  // footprint and stays for the rest of the battle. You see the ruin only once you have eyes on it: till then the
  // building stands as you last saw it.
  let rubbleCursor = 0;
  function noteRubble() {
    const impacts = sim.impacts || [];
    while (rubbleCursor < impacts.length) {
      const impact = impacts[rubbleCursor++];
      for (const town of sim.towns) {
        if (Math.hypot(town.x - impact.x, town.y - impact.y) > (town.city ? C.CITY_RADIUS * 1.5 + 60 : 360)) continue;
        for (const house of townLayout(town).houses) {
          if (house.ruined) continue;
          const dx = impact.x - house.x, dy = impact.y - house.y, cos = Math.cos(house.a), sin = Math.sin(house.a);
          const along = Math.abs(dx * cos + dy * sin) - house.w / 2, across = Math.abs(dy * cos - dx * sin) - house.d / 2;
          const gap = Math.hypot(Math.max(0, along), Math.max(0, across));
          if (gap <= 0) house.ruined = true;
          else if (gap < C.RUBBLE_NEAR && ++house.hits >= C.RUBBLE_HITS) house.ruined = true;
        }
      }
    }
  }
  // A fallen building, drawn in its own footprint (already moved and turned to it): a heap of dusty stone,
  // broken bits of its roof, and the stumps of its walls round the edge.
  function drawRubble(house) {
    if (!house.rubble) {
      let randomState = (Math.abs(house.x * 91.3 + house.y * 17.9) | 0) + 1;
      const nextRandom = () => (randomState = (randomState * 16807) % 2147483647) / 2147483647;
      const halfWidth = house.w / 2, halfDepth = house.d / 2, pieces = [], walls = [];
      const pieceCount = Math.round(house.w * house.d / 14);
      for (let i = 0; i < pieceCount; i++) {
        const size = 1.2 + nextRandom() * 2.6;
        pieces.push({ x: (nextRandom() * 2 - 1) * (halfWidth - size / 2), y: (nextRandom() * 2 - 1) * (halfDepth - size / 2), w: size, h: size * (0.5 + nextRandom() * 0.7), a: nextRandom() * 3.2, roof: nextRandom() < 0.4, shade: 0.75 + nextRandom() * 0.5 });
      }
      // Wall stumps: the outline, walked round, with gaps where the walls came down.
      const corners = [[-halfWidth, -halfDepth], [halfWidth, -halfDepth], [halfWidth, halfDepth], [-halfWidth, halfDepth]];
      for (let k = 0; k < 4; k++) {
        const [x1, y1] = corners[k], [x2, y2] = corners[(k + 1) % 4], length = Math.hypot(x2 - x1, y2 - y1);
        for (let along = 0; along < length; ) {
          const piece = 2 + nextRandom() * 5, end = Math.min(length, along + piece);
          if (nextRandom() < 0.55) walls.push([x1 + (x2 - x1) * along / length, y1 + (y2 - y1) * along / length, x1 + (x2 - x1) * end / length, y1 + (y2 - y1) * end / length]);
          along = end + 1 + nextRandom() * 4;
        }
      }
      house.rubble = { pieces, walls };
    }
    const halfWidth = house.w / 2, halfDepth = house.d / 2;
    ctx.fillStyle = '#6b6359'; ctx.fillRect(-halfWidth, -halfDepth, house.w, house.d);                  // the heap
    ctx.fillStyle = 'rgba(40,34,28,0.35)'; ctx.fillRect(-halfWidth * 0.55, -halfDepth * 0.5, house.w * 0.55, house.d * 0.5);   // the burnt-out middle
    for (const piece of house.rubble.pieces) {
      ctx.save(); ctx.translate(piece.x, piece.y); ctx.rotate(piece.a);
      ctx.globalAlpha = Math.min(1, piece.shade); ctx.fillStyle = piece.roof ? house.c : '#a59d90'; ctx.fillRect(-piece.w / 2, -piece.h / 2, piece.w, piece.h);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = '#3f3a34'; ctx.lineWidth = 1.6; ctx.lineCap = 'butt'; ctx.beginPath();
    for (const wall of house.rubble.walls) { ctx.moveTo(wall[0], wall[1]); ctx.lineTo(wall[2], wall[3]); }
    ctx.stroke();
  }
  // Drawn in two goes: the buildings with the ground, under the troops; the flag and name over them.
  function drawTowns(ground) {
    const onePixel = 1 / cam.scale;
    const loneDepots = ground ? [] : sim.depots.filter(depot => depot.town == null).map(depot => ({ id: 'd' + depot.id, name: depot.name.replace(' depot', ''), x: depot.x, y: depot.y, owner: depot.owner, contested: depot.contested, isDepot: true }));
    if (ground) noteRubble();
    for (const town of [...sim.towns, ...loneDepots]) {
      // Your own towns you always know about, losing one too (the log tells you), so a lost town under fog no longer says "yours".
      if (town.owner === 0 || townSeen.get(town.id) === 0 || canSee(town.x, town.y)) townSeen.set(town.id, town.contested ? -2 : town.owner);     // -2: contested
      const owner = townSeen.has(town.id) ? townSeen.get(town.id) : -1;
      // Streets and blocks of buildings, laid out along the road (and the railway, at a junction).
      const layout = ground ? townLayout(town) : null;
      if (ground) {
      for (const house of layout.houses) if (house.ruined && !house.ruinSeen && canSee(house.x, house.y)) house.ruinSeen = true;
      if (layout.outline) { ctx.beginPath(); layout.outline.forEach((point, k) => k ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y)); ctx.closePath(); ctx.fillStyle = 'rgba(176,164,132,0.28)'; ctx.fill(); }
      if (layout.square) { const square = layout.square; ctx.save(); ctx.translate(square.x, square.y); ctx.rotate(square.a); ctx.fillStyle = 'rgba(214,204,172,0.75)'; ctx.fillRect(-square.half, -square.half, square.half * 2, square.half * 2); ctx.restore(); }
      for (const park of layout.parks) {
        ctx.save(); ctx.translate(park.x, park.y); ctx.rotate(park.a);
        ctx.fillStyle = 'rgba(96,140,70,0.85)'; ctx.fillRect(-park.w / 2, -park.d / 2, park.w, park.d);
        ctx.strokeStyle = 'rgba(226,214,176,0.7)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-park.w / 2, 0); ctx.lineTo(park.w / 2, 0); ctx.moveTo(0, -park.d / 2); ctx.lineTo(0, park.d / 2); ctx.stroke();
        ctx.fillStyle = '#3f6a35'; for (const tree of park.trees) { ctx.beginPath(); ctx.arc(tree.x, tree.y, tree.r, 0, 7); ctx.fill(); }
        ctx.restore();
      }
      ctx.lineCap = 'round'; ctx.strokeStyle = 'rgba(226,214,176,0.8)'; ctx.lineWidth = 3;
      ctx.beginPath(); for (const street of layout.streets) { ctx.moveTo(street[0], street[1]); ctx.lineTo(street[2], street[3]); } ctx.stroke();
      if (layout.boulevards.length) {
        ctx.beginPath(); for (const street of layout.boulevards) { ctx.moveTo(street[0], street[1]); ctx.lineTo(street[2], street[3]); }
        ctx.strokeStyle = 'rgba(122,100,62,0.45)'; ctx.lineWidth = 9; ctx.stroke(); ctx.strokeStyle = 'rgba(232,222,188,0.9)'; ctx.lineWidth = 6; ctx.stroke();
      }
      ctx.lineCap = 'butt';
      // Buildings standing: shadows, then roofs a colour at a time, then the lit half of every roof, each as one path
      // (a city has well over a thousand buildings, so they are not drawn one by one).
      const outline = (path, house, shiftX, shiftY, half) => {
        const cos = Math.cos(house.a), sin = Math.sin(house.a), halfWidth = house.w / 2, top = -house.d / 2, bottom = half ? 0 : house.d / 2;
        const corner = (along, across) => [house.x + shiftX + along * cos - across * sin, house.y + shiftY + along * sin + across * cos];
        const corners = [corner(-halfWidth, top), corner(halfWidth, top), corner(halfWidth, bottom), corner(-halfWidth, bottom)];
        path.moveTo(corners[0][0], corners[0][1]); for (let k = 1; k < 4; k++) path.lineTo(corners[k][0], corners[k][1]); path.closePath();
      };
      // The paths are kept and made again only when another building is seen to have fallen.
      const ruinsSeen = layout.houses.reduce((count, house) => count + (house.ruinSeen ? 1 : 0), 0);
      if (!layout.paths || layout.paths.ruins !== ruinsSeen) {
        const standing = layout.houses.filter(house => !house.ruinSeen), byColour = new Map(), shadow = new Path2D(), lit = new Path2D();
        for (const house of standing) { outline(shadow, house, 1.8, 1.8, false); outline(lit, house, 0, 0, true); if (!byColour.has(house.c)) byColour.set(house.c, new Path2D()); outline(byColour.get(house.c), house, 0, 0, false); }
        layout.paths = { ruins: ruinsSeen, shadow, lit, byColour, standing };
      }
      ctx.fillStyle = 'rgba(30,24,18,0.35)'; ctx.fill(layout.paths.shadow);
      for (const [colour, path] of layout.paths.byColour) { ctx.fillStyle = colour; ctx.fill(path); }
      ctx.fillStyle = 'rgba(255,255,255,0.13)'; ctx.fill(layout.paths.lit);
      const standing = layout.paths.standing;
      for (const house of standing) if (house.dome) {
        const radius = Math.min(house.w, house.d) * 0.42;
        ctx.fillStyle = 'rgba(30,24,18,0.3)'; ctx.beginPath(); ctx.arc(house.x + 1.5, house.y + 1.5, radius, 0, 7); ctx.fill();
        ctx.fillStyle = house.c === '#6f9a88' ? '#7fb19c' : '#9a958a'; ctx.beginPath(); ctx.arc(house.x, house.y, radius, 0, 7); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.beginPath(); ctx.arc(house.x - radius * 0.3, house.y - radius * 0.3, radius * 0.45, 0, 7); ctx.fill();
      }
      for (const house of layout.houses) if (house.ruinSeen) { ctx.save(); ctx.translate(house.x, house.y); ctx.rotate(house.a); drawRubble(house); ctx.restore(); }
      continue; }
      // A city's big buildings are named once you are close enough to tell them apart.
      if (town.city && cam.scale > 0.9) {
        // Not where the city's own name label goes (just below the centre), nor under it.
        ctx.font = '600 ' + Math.max(11, 11 * onePixel) + 'px "IBM Plex Sans", system-ui, sans-serif';
        const nameHalf = ctx.measureText(town.name + ' · city · rail depot · contested').width / 2 + 30, nameTop = town.y + 44 - 14, nameBottom = town.y + 44 + Math.max(15, 15 * onePixel) + 14;
        ctx.font = 'italic 500 ' + Math.max(9, 10 * onePixel) + 'px "IBM Plex Sans", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(28,24,18,0.85)';
        for (const landmark of townLayout(town).landmarks) if (!(Math.abs(landmark.x - town.x) < nameHalf && landmark.y > nameTop && landmark.y < nameBottom)) ctx.fillText(landmark.name, landmark.x, landmark.y + 4);
        ctx.textAlign = 'start';
      }
      // With an army selected, a faint ring shows how close it must come to hold the town.
      if (selectedArmies().length) {
        ctx.strokeStyle = 'rgba(240,236,220,0.35)'; ctx.lineWidth = Math.max(1.5, 1.2 * onePixel); ctx.setLineDash([6 * onePixel, 9 * onePixel]); ctx.beginPath(); ctx.arc(town.x, town.y, Sim.holdRadius(town), 0, 7); ctx.stroke(); ctx.setLineDash([]);
      }
      const flagX = town.x, flagY = town.y - 44, flagHeight = Math.max(26, 20 * onePixel);
      ctx.strokeStyle = '#2a2520'; ctx.lineWidth = Math.max(1.5, 1.2 * onePixel); ctx.beginPath(); ctx.moveTo(flagX, flagY); ctx.lineTo(flagX, flagY - flagHeight); ctx.stroke();
      if (owner === -2) {
        // Contested: the flag split between both sides' colours, and a pulsing ring round the place.
        for (const side of [0, 1]) { ctx.fillStyle = COLOURS.side[side]; ctx.beginPath(); ctx.moveTo(flagX, flagY - flagHeight * (side ? 0.78 : 1)); ctx.lineTo(flagX + flagHeight * 0.7, flagY - flagHeight * 0.78); ctx.lineTo(flagX, flagY - flagHeight * (side ? 0.56 : 0.78)); ctx.closePath(); ctx.fill(); }
        ctx.strokeStyle = 'rgba(242,194,48,' + (0.35 + 0.25 * Math.sin(performance.now() / 300)) + ')'; ctx.lineWidth = Math.max(2, 2 * onePixel); ctx.setLineDash([10 * onePixel, 8 * onePixel]); ctx.beginPath(); ctx.arc(town.x, town.y, Sim.holdRadius(town), 0, 7); ctx.stroke(); ctx.setLineDash([]);
      } else { ctx.fillStyle = owner < 0 ? '#e9e4d0' : COLOURS.side[owner]; ctx.beginPath(); ctx.moveTo(flagX, flagY - flagHeight); ctx.lineTo(flagX + flagHeight * 0.7, flagY - flagHeight * 0.78); ctx.lineTo(flagX, flagY - flagHeight * 0.56); ctx.closePath(); ctx.fill(); }
      const text = town.name + (town.city ? ' · city' : '') + (town.isDepot ? ' · rail depot' : sim.depots.some(depot => depot.town === town.id) ? ' · rail depot' : '') + (owner === -2 ? ' · contested' : owner === 0 ? ' · yours' : owner === 1 ? ' · enemy' : '');
      ctx.font = '600 ' + Math.max(11, 11 * onePixel) + 'px "IBM Plex Sans", system-ui, sans-serif'; ctx.textAlign = 'center';
      const width = ctx.measureText(text).width + 10 * onePixel, labelHeight = Math.max(15, 15 * onePixel), labelY = town.y + 44;
      ctx.fillStyle = 'rgba(22,27,23,0.78)'; ctx.fillRect(town.x - width / 2, labelY, width, labelHeight);
      ctx.fillStyle = '#e9e4d0'; ctx.textBaseline = 'middle'; ctx.fillText(text, town.x, labelY + labelHeight / 2 + 0.5); ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'start';
    }
  }

