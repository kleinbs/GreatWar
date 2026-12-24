  // FILE ui/rail-towns.js : drawing the railway, trains, depots and towns.
  /* ---------- the railway, its trains and the towns ---------- */
  function drawRail() {
    if (!Sim.hasRail(sim)) return;                       // (Brian 12-24) not every map has a railway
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
      for (let y = y0; y <= y1; y += 25) { const x = Sim.railX(sim, y) + (side === 0 ? -9 : 9); if (side !== mySide && !canSee(x, y)) { first = true; continue; } first ? ctx.moveTo(x, y) : ctx.lineTo(x, y); first = false; }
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
  const trainShown = train => train.side === mySide || Sim.trainCars(sim, train).some(car => car.y > 0 && car.y < C.H && canSee(car.x, car.y));
  // The enemy train under a point on the map, for aiming guns at it.
  function trainAt(wx, wy, side) {
    let best = null, bestDist = 26 / cam.scale;
    for (const train of sim.trains) if (train.alive && train.side === side && (side === mySide || trainShown(train))) { const d = Sim.trainDist(sim, train, wx, wy); if (d < bestDist) { bestDist = d; best = train; } }
    return best;
  }
  // Trains: supply trains (an engine and four wagons) and armoured trains (an armoured engine between two gun wagons),
  // burnt-out wrecks, smoke from a damaged train, and the flash of an armoured train's gun.
  function drawTrains() {
    const size = 1 / cam.scale;
    for (const wreck of sim.trainWrecks) {
      if (wreck.side !== mySide && !canSee(wreck.x, wreck.y)) continue;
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
        if (car.y < 0 || car.y > C.H || (train.side !== mySide && !canSee(car.x, car.y))) return;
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
        const text = (train.side === mySide ? 'Your' : 'Enemy') + ' armoured train', width = ctx.measureText(text).width + 10 * size;
        ctx.fillStyle = 'rgba(22,27,23,0.75)'; ctx.fillRect(middle.x - width / 2, middle.y - 72 * size, width, 16 * size);
        ctx.fillStyle = train.side === 0 ? '#9cc3ff' : '#ffb0a6'; ctx.fillText(text, middle.x, middle.y - 60 * size); ctx.textAlign = 'start';
      }
    }
  }
  // (Brian 12-09) Shellfire knocks buildings down (the rules keep the buildings: sim/buildings.js). You see a ruin
  // only once you have eyes on it: till then the building stands as you last saw it.
  const ruinsSeen = new Set();          // fallen buildings you have seen
  const townPaths = new Map();          // town id -> the drawing paths of its standing buildings
  const rubbleShapes = new WeakMap();   // building -> the heap, broken roof and wall stumps it is drawn with
  // A fallen building, drawn in its own footprint (already moved and turned to it): a heap of dusty stone,
  // broken bits of its roof, and the stumps of its walls round the edge.
  function drawRubble(house) {
    if (!rubbleShapes.has(house)) {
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
      rubbleShapes.set(house, { pieces, walls });
    }
    const halfWidth = house.w / 2, halfDepth = house.d / 2;
    ctx.fillStyle = '#6b6359'; ctx.fillRect(-halfWidth, -halfDepth, house.w, house.d);                  // the heap
    ctx.fillStyle = 'rgba(40,34,28,0.35)'; ctx.fillRect(-halfWidth * 0.55, -halfDepth * 0.5, house.w * 0.55, house.d * 0.5);   // the burnt-out middle
    const rubble = rubbleShapes.get(house);
    for (const piece of rubble.pieces) {
      ctx.save(); ctx.translate(piece.x, piece.y); ctx.rotate(piece.a);
      ctx.globalAlpha = Math.min(1, piece.shade); ctx.fillStyle = piece.roof ? house.c : '#a59d90'; ctx.fillRect(-piece.w / 2, -piece.h / 2, piece.w, piece.h);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = '#3f3a34'; ctx.lineWidth = 1.6; ctx.lineCap = 'butt'; ctx.beginPath();
    for (const wall of rubble.walls) { ctx.moveTo(wall[0], wall[1]); ctx.lineTo(wall[2], wall[3]); }
    ctx.stroke();
  }
  // Drawn in two goes: the buildings with the ground, under the troops; the flag and name over them.
  function drawTowns(ground) {
    const onePixel = 1 / cam.scale;
    const loneDepots = ground ? [] : sim.depots.filter(depot => depot.town == null).map(depot => ({ id: 'd' + depot.id, name: depot.name.replace(' depot', ''), x: depot.x, y: depot.y, owner: depot.owner, contested: depot.contested, isDepot: true }));
    // (12-19) The Isonzo's named summits, flagged and labelled like towns (sim/peaks.js).
    const peaks = ground ? [] : (sim.peaks || []).map(peak => ({ id: 'p' + peak.id, name: peak.name, x: peak.x, y: peak.y, owner: peak.owner, contested: peak.contested, isPeak: true }));
    for (const town of [...sim.towns, ...loneDepots, ...peaks]) {
      // Who holds it as you know it (sim/view.js): your own towns always, losing one too (the log tells you), so a lost
      // town under fog no longer says "yours"; the enemy's as you last saw them.
      const owner = town.contested ? -2 : town.owner;     // -2: contested
      // Streets and blocks of buildings, laid out along the road (and the railway, at a junction).
      const layout = ground && !town.isDepot ? Sim.townLayout(sim, town) : null;
      if (ground) {
      for (const house of layout.houses) if (house.ruined && !ruinsSeen.has(house) && canSee(house.x, house.y)) ruinsSeen.add(house);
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
      const ruinCount = layout.houses.reduce((count, house) => count + (ruinsSeen.has(house) ? 1 : 0), 0);
      if (!townPaths.has(town.id) || townPaths.get(town.id).ruins !== ruinCount) {
        const standing = layout.houses.filter(house => !ruinsSeen.has(house)), byColour = new Map(), shadow = new Path2D(), lit = new Path2D();
        for (const house of standing) { outline(shadow, house, 1.8, 1.8, false); outline(lit, house, 0, 0, true); if (!byColour.has(house.c)) byColour.set(house.c, new Path2D()); outline(byColour.get(house.c), house, 0, 0, false); }
        townPaths.set(town.id, { ruins: ruinCount, shadow, lit, byColour, standing });
      }
      const paths = townPaths.get(town.id);
      ctx.fillStyle = 'rgba(30,24,18,0.35)'; ctx.fill(paths.shadow);
      for (const [colour, path] of paths.byColour) { ctx.fillStyle = colour; ctx.fill(path); }
      ctx.fillStyle = 'rgba(255,255,255,0.13)'; ctx.fill(paths.lit);
      const standing = paths.standing;
      for (const house of standing) if (house.dome) {
        const radius = Math.min(house.w, house.d) * 0.42;
        ctx.fillStyle = 'rgba(30,24,18,0.3)'; ctx.beginPath(); ctx.arc(house.x + 1.5, house.y + 1.5, radius, 0, 7); ctx.fill();
        ctx.fillStyle = house.c === '#6f9a88' ? '#7fb19c' : '#9a958a'; ctx.beginPath(); ctx.arc(house.x, house.y, radius, 0, 7); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.beginPath(); ctx.arc(house.x - radius * 0.3, house.y - radius * 0.3, radius * 0.45, 0, 7); ctx.fill();
      }
      for (const house of layout.houses) if (ruinsSeen.has(house)) { ctx.save(); ctx.translate(house.x, house.y); ctx.rotate(house.a); drawRubble(house); ctx.restore(); }
      continue; }
      // A city's big buildings are named once you are close enough to tell them apart.
      if (town.city && cam.scale > 0.9) {
        // Not where the city's own name label goes (just below the centre), nor under it.
        ctx.font = '600 ' + Math.max(11, 11 * onePixel) + 'px "IBM Plex Sans", system-ui, sans-serif';
        const nameHalf = ctx.measureText(town.name + ' · city · rail depot · contested').width / 2 + 30, nameTop = town.y + 44 - 14, nameBottom = town.y + 44 + Math.max(15, 15 * onePixel) + 14;
        ctx.font = 'italic 500 ' + Math.max(9, 10 * onePixel) + 'px "IBM Plex Sans", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(28,24,18,0.85)';
        for (const landmark of Sim.townLayout(sim, town).landmarks) if (!(Math.abs(landmark.x - town.x) < nameHalf && landmark.y > nameTop && landmark.y < nameBottom)) ctx.fillText(landmark.name, landmark.x, landmark.y + 4);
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
      const text = town.name + (town.city ? ' · city' : '') + (town.isPeak ? ' · summit' : '') + (town.isDepot ? ' · rail depot' : sim.depots.some(depot => depot.town === town.id) ? ' · rail depot' : '') + (owner === -2 ? ' · contested' : owner === mySide ? (watching ? ' · ' + sideWord(mySide) : ' · yours') : owner === enemySide() ? (watching ? ' · ' + sideWord(enemySide()) : ' · enemy') : '');
      ctx.font = '600 ' + Math.max(11, 11 * onePixel) + 'px "IBM Plex Sans", system-ui, sans-serif'; ctx.textAlign = 'center';
      const width = ctx.measureText(text).width + 10 * onePixel, labelHeight = Math.max(15, 15 * onePixel), labelY = town.y + 44;
      ctx.fillStyle = 'rgba(22,27,23,0.78)'; ctx.fillRect(town.x - width / 2, labelY, width, labelHeight);
      ctx.fillStyle = '#e9e4d0'; ctx.textBaseline = 'middle'; ctx.fillText(text, town.x, labelY + labelHeight / 2 + 0.5); ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'start';
    }
  }

