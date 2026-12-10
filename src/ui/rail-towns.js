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
    const streets = [], houses = [];
    const dryAround = (x, y) => { for (let k = 0; k < 8; k++) if (Sim.waterAt(sim, x + Math.cos(k * 0.785) * 11, y + Math.sin(k * 0.785) * 11)) return false; return !Sim.waterAt(sim, x, y); };
    const clear = (x, y) => dryAround(x, y) && sim.roads.every(road => Math.abs(y - Sim.roadY(road, x)) > 9) && Math.abs(x - Sim.railX(sim, y)) > 13 && !houses.some(house => Math.hypot(house.x - x, house.y - y) < 13);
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
    // (12-08) Rivers and streams through the town: no building stands in the water, and a street stops at the bank.
    for (let i = houses.length - 1; i >= 0; i--) if (!dryAround(houses[i].x, houses[i].y)) houses.splice(i, 1);
    for (const street of streets) {
      const length = Math.hypot(street[2] - street[0], street[3] - street[1]);
      for (let along = 0; along <= length; along += 4) { const x = street[0] + (street[2] - street[0]) * along / length, y = street[1] + (street[3] - street[1]) * along / length; if (Sim.waterAt(sim, x, y)) { street[2] = x; street[3] = y; break; } }
    }
    for (const house of houses) { house.hits = 0; house.ruined = false; house.ruinSeen = false; }
    const plan = { streets, houses };
    townPlans.set(town.id, plan); return plan;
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
        if (Math.hypot(town.x - impact.x, town.y - impact.y) > 360) continue;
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
    const loneDepots = ground ? [] : sim.depots.filter(depot => depot.town == null).map(depot => ({ id: 'd' + depot.id, name: depot.name.replace(' depot', ''), x: depot.x, y: depot.y, owner: depot.owner, isDepot: true }));
    if (ground) noteRubble();
    for (const town of [...sim.towns, ...loneDepots]) {
      // Your own towns you always know about, losing one too (the log tells you), so a lost town under fog no longer says "yours".
      if (town.owner === 0 || townSeen.get(town.id) === 0 || canSee(town.x, town.y)) townSeen.set(town.id, town.owner);
      const owner = townSeen.has(town.id) ? townSeen.get(town.id) : -1;
      // Streets and blocks of buildings, laid out along the road (and the railway, at a junction).
      const layout = ground ? townLayout(town) : null;
      if (ground) {
      for (const house of layout.houses) if (house.ruined && !house.ruinSeen && canSee(house.x, house.y)) house.ruinSeen = true;
      ctx.lineCap = 'round'; ctx.strokeStyle = 'rgba(226,214,176,0.8)'; ctx.lineWidth = 3;
      ctx.beginPath(); for (const street of layout.streets) { ctx.moveTo(street[0], street[1]); ctx.lineTo(street[2], street[3]); } ctx.stroke(); ctx.lineCap = 'butt';
      for (const pass of [0, 1]) for (const house of layout.houses) {
        ctx.save(); ctx.translate(house.x + (pass ? 0 : 1.8), house.y + (pass ? 0 : 1.8)); ctx.rotate(house.a);
        if (pass && house.ruinSeen) { drawRubble(house); ctx.restore(); continue; }
        if (!pass && house.ruinSeen) { ctx.restore(); continue; }                       // a heap casts next to no shadow
        ctx.fillStyle = pass ? house.c : 'rgba(30,24,18,0.35)'; ctx.fillRect(-house.w / 2, -house.d / 2, house.w, house.d);
        if (pass) { ctx.fillStyle = 'rgba(255,255,255,0.13)'; ctx.fillRect(-house.w / 2, -house.d / 2, house.w, house.d / 2); }   // the lit side of the roof
        ctx.restore();
      }
      continue; }
      // With an army selected, a faint ring shows how close it must come to hold the town.
      if (selectedArmies().length) {
        ctx.strokeStyle = 'rgba(240,236,220,0.35)'; ctx.lineWidth = Math.max(1.5, 1.2 * onePixel); ctx.setLineDash([6 * onePixel, 9 * onePixel]); ctx.beginPath(); ctx.arc(town.x, town.y, town.isDepot ? C.DEPOT_HOLD : C.TOWN_HOLD, 0, 7); ctx.stroke(); ctx.setLineDash([]);
      }
      const flagX = town.x, flagY = town.y - 44, flagHeight = Math.max(26, 20 * onePixel);
      ctx.strokeStyle = '#2a2520'; ctx.lineWidth = Math.max(1.5, 1.2 * onePixel); ctx.beginPath(); ctx.moveTo(flagX, flagY); ctx.lineTo(flagX, flagY - flagHeight); ctx.stroke();
      ctx.fillStyle = owner < 0 ? '#e9e4d0' : COLOURS.side[owner]; ctx.beginPath(); ctx.moveTo(flagX, flagY - flagHeight); ctx.lineTo(flagX + flagHeight * 0.7, flagY - flagHeight * 0.78); ctx.lineTo(flagX, flagY - flagHeight * 0.56); ctx.closePath(); ctx.fill();
      const text = town.name + (town.isDepot ? ' · rail depot' : sim.depots.some(depot => depot.town === town.id) ? ' · rail depot' : '') + (owner === 0 ? ' · yours' : owner === 1 ? ' · enemy' : '');
      ctx.font = '600 ' + Math.max(11, 11 * onePixel) + 'px "IBM Plex Sans", system-ui, sans-serif'; ctx.textAlign = 'center';
      const width = ctx.measureText(text).width + 10 * onePixel, labelHeight = Math.max(15, 15 * onePixel), labelY = town.y + 44;
      ctx.fillStyle = 'rgba(22,27,23,0.78)'; ctx.fillRect(town.x - width / 2, labelY, width, labelHeight);
      ctx.fillStyle = '#e9e4d0'; ctx.textBaseline = 'middle'; ctx.fillText(text, town.x, labelY + labelHeight / 2 + 0.5); ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'start';
    }
  }

