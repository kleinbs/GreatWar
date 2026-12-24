  // FILE sim/rail-towns.js : the north-south railway, its depots, who holds the line, and the towns.
  /* ---------- the railway and the towns ---------- */

  // One railway runs from the north edge to the south edge down the middle of the map, in a slow curve.
  // Towns stand where it crosses each road, and one more on a road in each side's half.
  const TOWN_NAMES = ['Vaucourt', 'Saint-Aubry', 'Kesselhof', 'Morlaix', 'Brunnweiler', 'Les Ormes', 'Altmuhl'];
  // (12-19) Each front names its towns and cities after its own country; the standard map keeps the names above.
  const FRONT_TOWN_NAMES = {
    western: ['Vaucourt', 'Saint-Aubry', 'Morlaix', 'Les Ormes', 'Hamel', 'Bécourt', 'Fricourt', 'Mametz', 'Courcelette', 'Festubert', 'Givenchy', 'Zonnebeke', 'Passendale', 'Wytschaete'],
    eastern: ['Gorlice', 'Tarnów', 'Bolimów', 'Łowicz', 'Kraśnik', 'Zamość', 'Kowel', 'Stryj', 'Brzeziny', 'Rawa', 'Sochaczew', 'Baranowicze'],
    italian: ['Caporetto', 'Tolmino', 'Plava', 'Canale', 'Plezzo', 'Sagrado', 'Gradisca', 'Cormons', 'Doberdò', 'Monfalcone', 'Salcano', 'Selo', 'Ternova', 'Aidussina'],
  };
  const FRONT_CITY_NAMES = { western: ['Saint-Rémy-sur-Lys', 'Hautmont-la-Ville', 'Valenbourg', 'Mardeville'], eastern: ['Przemyśl', 'Lemberg', 'Brest-Litovsk', 'Łódź'], italian: ['Gorizia', 'Udine', 'Cividale'] };
  // (Brian 12-24) "Every map doesn't have to have a railroad, and there doesn't always have to be 3 depots. 3 is just
  // the max." RAIL_CHANCE of battles have a railway, with DEPOTS_MIN to DEPOTS depots along it. Both are rolled apart
  // from the map's own random numbers (as the city is), so a map that still has a railway with three depots is the
  // map it always was. A map with no railway still has its towns in the middle, where the line would have crossed
  // the roads, only with no station, no depots and no trains.
  function makeRail(sim, seed) {
    const centerX = C.W * (0.46 + sim.rand() * 0.08), swing = 60 + sim.rand() * 90, phase = sim.rand() * 6.28, points = [];
    const railRoll = seededRandom(((seed || 1) * 2654435761 + 97) >>> 0), present = railRoll() < C.RAIL_CHANCE;
    const depotCount = present ? C.DEPOTS_MIN + Math.floor(railRoll() * (C.DEPOTS - C.DEPOTS_MIN + 1)) : 0;
    sim.rail = { cx: centerX, amp: swing, ph: phase, pts: points, held: [null, null], none: !present };
    sim.depots = [];
    if (present) for (let y = 0; y <= C.H; y += 25) points.push({ x: railX(sim, y), y });
    sim.trains = []; sim.towns = []; sim.trainWrecks = []; sim.nextTrain = 1; sim.trainsLost = [0, 0];
    sim.armouredNext = [0, 1].map(() => C.ARMOURED_FIRST + sim.rand() * C.ARMOURED_EVERY_RAND);
    const names = (FRONT_TOWN_NAMES[sim.land.front] || TOWN_NAMES).slice(), pickName = () => names.splice(Math.floor(sim.rand() * names.length), 1)[0];
    const addTown = (x, y, junction) => { if (!sim.towns.some(t => dist(t.x, t.y, x, y) < 380)) sim.towns.push({ id: sim.towns.length, name: pickName(), x, y, owner: -1, junction: !!junction && present, crossing: !!junction }); };
    for (const road of sim.roads) {
      // Where this road crosses the track.
      let y = C.H / 2; for (let k = 0; k < 8; k++) y = roadY(road, railX(sim, y));
      if (y > 120 && y < C.H - 120) addTown(railX(sim, y), y, true);
    }
    // A town well inside each side's half, on the road with the most room.
    const road = sim.roads[Math.floor(sim.rand() * sim.roads.length)], offset = C.W * (0.2 + sim.rand() * 0.05);
    addTown(centerX - offset - 250, roadY(road, centerX - offset - 250)); addTown(centerX + offset + 250, roadY(road, centerX + offset + 250));
    // (12-19) A front of many villages (the Western Front) adds towns on the roads in pairs, one in each half, at
    // mirrored distances from the middle so neither side gets more.
    for (let pair = 0; pair < sim.land.extraTowns; pair++) {
      const reach = C.W * (0.08 + sim.rand() * 0.3), westRoad = sim.roads[Math.floor(sim.rand() * sim.roads.length)], eastRoad = sim.roads[Math.floor(sim.rand() * sim.roads.length)];
      addTown(centerX - reach, roadY(westRoad, centerX - reach)); addTown(centerX + reach, roadY(eastRoad, centerX + reach));
    }
    if (sim.cityRoll < sim.land.cityChance) makeCity(sim);
    // Rail depots, spread along the line: at a junction town's station where one is near, else out in the country.
    const DEPOT_NAMES = ['North', 'Central', 'South', 'Upper', 'Lower'];
    // One depot sits near the middle of the line, two split it north and south, three take a third each.
    const LONE_NAMES = { 1: ['Central'], 2: ['North', 'South'], 3: ['North', 'Central', 'South'] };
    for (let k = 0; k < depotCount; k++) {
      let y = C.H * (k + 0.5) / depotCount + (sim.rand() - 0.5) * 160;
      const town = sim.towns.find(candidate => candidate.junction && Math.abs(candidate.y - y) < C.H / depotCount / 2 && !sim.depots.some(depot => depot.town === candidate.id));
      if (town) y = town.y + 46;
      sim.depots.push({ id: k, name: (town ? town.name : (LONE_NAMES[depotCount] || DEPOT_NAMES)[k % 5]) + ' depot', x: railX(sim, y), y, owner: -1, town: town ? town.id : null });
    }
  }
  // (Brian 12-10) "Randomly make large cities on some maps." Where the railway crosses a road nearest the middle of
  // the map, the junction town grows into a city: a grid of streets and blocks CITY_RADIUS across, swallowing any
  // town too close to it. It is held, sees and pays like a town, only over a wider ring and for more points.
  // Rivers and streams are laid later and may run straight through it.
  const CITY_NAMES = ['Saint-Rémy-sur-Lys', 'Hautmont-la-Ville', 'Valenbourg', 'Mardeville'];
  function makeCity(sim) {
    const middleOf = town => Math.abs(town.y - C.H / 2);
    const site = sim.towns.filter(town => town.crossing && town.y > C.CITY_RADIUS * 0.8 && town.y < C.H - C.CITY_RADIUS * 0.8).sort((first, second) => middleOf(first) - middleOf(second))[0];
    if (!site) return;
    sim.towns = sim.towns.filter(town => town === site || dist(town.x, town.y, site.x, site.y) > C.CITY_RADIUS + 320);
    const cityNames = FRONT_CITY_NAMES[sim.land.front] || CITY_NAMES;
    site.city = true; site.name = cityNames[Math.floor(sim.rand() * cityNames.length)];
  }
  // (Brian 12-10) "More roads leading in and out": side roads fan out from the square in every direction but along the
  // main road (which already runs through), each to a main road, side road or town out in the country where one is
  // near its far end, else to a crossroads of its own. They are ordinary side roads: quick to march on, they carry
  // supply, and engineers can break them.
  function makeCityRoads(sim) {
    const city = sim.towns.find(town => town.city); if (!city) return;
    const mainAngle = Math.atan2(roadY(nearestRoad(sim, city), city.x + 20) - roadY(nearestRoad(sim, city), city.x - 20), 40);
    const count = C.CITY_ROADS + Math.floor(sim.rand() * 3), turn = sim.rand() * 6.28;
    for (let k = 0; k < count; k++) {
      let angle = turn + k * 6.283 / count + (sim.rand() - 0.5) * 0.4;
      // Not back along the main road.
      const offRoad = Math.abs(Math.sin(angle - mainAngle));
      if (offRoad < 0.45) angle += (Math.sin(angle - mainAngle) >= 0 ? 1 : -1) * (0.5 - offRoad);
      const reach = C.CITY_RADIUS + C.CITY_ROAD_REACH * (1 + sim.rand());
      let toX = clamp(city.x + Math.cos(angle) * reach, 60, C.W - 60), toY = clamp(city.y + Math.sin(angle) * reach, 40, C.H - 40), joins = false;
      // Bend the end onto a road or a town close by.
      let best = null, bestDist = 260;
      for (const road of sim.roads) for (let x = 0; x <= C.W; x += 20) { const y = roadY(road, x), d = dist(x, y, toX, toY); if (d < bestDist && dist(x, y, city.x, city.y) > C.CITY_RADIUS) { bestDist = d; best = { x, y }; } }
      for (const lane of sim.lanes) for (const point of lane.pts) { const d = dist(point.x, point.y, toX, toY); if (d < bestDist && dist(point.x, point.y, city.x, city.y) > C.CITY_RADIUS) { bestDist = d; best = point; } }
      for (const town of sim.towns) if (town !== city) { const d = dist(town.x, town.y, toX, toY); if (d < bestDist + 60) { bestDist = d; best = { x: town.x, y: roadY(nearestRoad(sim, town), town.x) }; } }
      if (best) { toX = best.x; toY = best.y; joins = true; }
      addLane(sim, 'lane', -1, layLane(sim, city.x, city.y, toX, toY), joins);
    }
  }
  const nearestRoad = (sim, place) => sim.roads.reduce((best, road) => Math.abs(roadY(road, place.x) - place.y) < Math.abs(roadY(best, place.x) - place.y) ? road : best, sim.roads[0]);
  // How close an army must come to a town (or the city, or a depot) to hold it, and how far a held one sees.
  const holdRadius = place => place.city ? C.CITY_HOLD : place.isDepot ? C.DEPOT_HOLD : place.isPeak ? C.SUMMIT_HOLD : C.TOWN_HOLD;
  const townSight = place => place.city ? C.VIS_CITY : C.VIS_TOWN;
  const townPoints = place => place.city ? C.CITY_POINTS : C.TOWN_POINTS;
  // Whether this battle has a railway at all (sim.rail is always there, so the map can still be laid out round its course).
  const hasRail = sim => !!(sim.rail && !sim.rail.none);
  function railX(sim, y) { const rail = sim.rail; return rail.cx + rail.amp * Math.sin(y / C.H * Math.PI * 1.5 + rail.ph); }
  // (Brian 12-07) The railway pays per depot: every depot that pays adds RAIL_PER_DEPOT to its holder's reinforcements
  // and shells, so losing one costs a third, not everything. A depot pays only while it is whole: not wrecked by
  // engineers or a retreating army, and not shut by shelling. (Brian, later on 12-07: a captured depot does not need
  // a road back to your line; he only wanted every depot to have a road to it, which the map lays.)
  // A depot, like a town, belongs to the side with an army beside it when the enemy has none there,
  // and stays theirs until it is taken.
  // Why a depot pays its holder nothing just now, or '' if it pays.
  function depotWhy(sim, depot) {
    if (depot.contested) return 'contested';
    if (depot.owner < 0) return 'nobody holds it';
    if (depot.wrecked) return 'wrecked';
    if (sim.time < (depot.shutUntil || 0)) return 'shut by shelling';
    // (Brian 12-08) A blown railway bridge on both ways in from the map edges stops the trains reaching it.
    if (railCutBetween(sim, 0, depot.y) && railCutBetween(sim, C.H, depot.y)) return 'the railway bridges to it are blown';
    return '';
  }
  function updateRail(sim) {
    const paying = [0, 0];
    for (const depot of sim.depots) {
      const why = depotWhy(sim, depot), pays = !why;
      if (depot.owner >= 0 && depot.paysOwner === depot.owner && pays !== depot.pays && sim.time - (depot.toldAt || -99) > 12 && (depot.toldAt = sim.time)) sim.events.push({ t: sim.time, side: depot.owner, text: depot.name + (pays ? ' is paying again' : ' has stopped paying: ' + why), x: depot.x, y: depot.y, rail: true });
      depot.pays = pays; depot.why = why; depot.paysOwner = depot.owner;
      if (pays) paying[depot.owner]++;
    }
    const oldOwner = sim.rail.owner === undefined ? -1 : sim.rail.owner;
    const newOwner = paying[0] > paying[1] ? 0 : paying[1] > paying[0] ? 1 : -1;
    for (const side of [0, 1]) sim.rail.held[side] = paying[side] ? { depots: paying[side] } : null;
    sim.rail.owner = newOwner;
    if (newOwner !== oldOwner && newOwner >= 0) sim.events.push({ t: sim.time, side: newOwner, text: 'side now has the most paying rail depots', rail: true });
    // Towns change hands when one side has an army there and the other has none. (Brian 12-10) When both sides have
    // an army inside the ring it is contested and belongs to neither: no points, no depot pay, no sight from it.
    // (Playtest 17) Only while the weaker side has at least CONTEST_SHARE as many men inside; otherwise the stronger
    // side holds it. Going into or out of a contest takes CONTEST_DELAY seconds, so a line tip brushing the ring
    // does not flip it back and forth. Once only one side is left it is theirs; if both leave, it goes back to the
    // side that held it before.
    const menNear = (place, radius) => {
      const men = [0, 0];
      for (const army of sim.armies) {
        if (!army.alive || !army.body.some(point => dist(point.x, point.y, place.x, place.y) < radius)) continue;
        for (const dot of army.dots) if (dist(dot.x, dot.y, place.x, place.y) < radius) men[army.side]++;
        if (!men[army.side]) men[army.side] = 1;          // its line reaches in, even if no dot is quite inside
      }
      return men;
    };
    const settle = (place, men, name) => {
      const stronger = men[0] >= men[1] ? 0 : 1, weaker = 1 - stronger;
      const contestNow = men[weaker] > 0 && men[weaker] >= men[stronger] * C.CONTEST_SHARE;
      // What the place should become: contested, held by a side, or (nobody there) left as it is.
      let target = contestNow ? 'contested' : men[stronger] > 0 ? stronger : null;
      // (Playtest 18) A contest that both sides have walked away from ends after CONTEST_DELAY: the place goes back to
      // the side that held it before (it used to stay contested, paying nobody, for ever).
      if (target === null && place.contested) target = place.owner;
      const current = place.contested ? 'contested' : place.owner;
      if (target === null || target === current) { place.pendingTarget = null; return; }
      // A plain capture with no contest either side of it happens at once; into or out of a contest waits.
      if (target === 'contested' || place.contested) {
        if (place.pendingTarget !== target) { place.pendingTarget = target; place.pendingSince = sim.time; }
        if (sim.time - place.pendingSince < C.CONTEST_DELAY) return;
      }
      place.pendingTarget = null;
      if (target === 'contested') {
        place.contested = true;
        if (sim.time - (place.contestToldAt == null ? -1e9 : place.contestToldAt) >= C.CONTEST_TELL) {
          place.contestToldAt = sim.time;
          sim.events.push({ t: sim.time, side: 0, plain: true, text: 'the ' + name + ' is contested: both sides have troops there', big: place.owner === 0, x: place.x, y: place.y, town: place.id });   // one message, not "your" or "enemy"
        }
        return;
      }
      place.contested = false;
      if (target !== place.owner) {
        if (place.owner >= 0) sim.events.push({ t: sim.time, side: place.owner, text: name + ' has been lost to the enemy', big: true, x: place.x, y: place.y, town: place.id });
        place.owner = target;
        sim.events.push({ t: sim.time, side: target, text: 'troops have taken the ' + name, big: true, x: place.x, y: place.y, town: place.id });
      }
    };
    for (const place of sim.towns) settle(place, menNear(place, holdRadius(place)), (place.city ? 'city of ' : 'town of ') + place.name);
    for (const place of sim.peaks || []) settle(place, menNear(place, C.SUMMIT_HOLD), 'summit of ' + place.name);   // (12-19) sim/peaks.js
    // A depot in a town goes with the town. One out on the line is held the same way as a town.
    for (const place of sim.depots) {
      if (place.town != null) { const town = sim.towns.find(candidate => candidate.id === place.town); place.owner = town.owner; place.contested = !!town.contested; continue; }
      settle(place, menNear(place, C.DEPOT_HOLD), place.name);
    }
  }
  // Who a town, the city or a depot belongs to just now: nobody (-1) while it is contested.
  const holderOf = place => place.contested ? -1 : place.owner;
  // A supply train destroyed on its way in loses its depot's share until the next reinforcement.
  const railBonus = (sim, side) => sim.rail && sim.rail.held[side] ? 1 + C.RAIL_PER_DEPOT * Math.max(0, sim.rail.held[side].depots - ((sim.trainsLost && sim.trainsLost[side]) || 0)) : 1;

