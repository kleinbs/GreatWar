  // FILE sim/rail-towns.js : the north-south railway, its depots, who holds the line, and the towns.
  /* ---------- the railway and the towns ---------- */

  // One railway runs from the north edge to the south edge down the middle of the map, in a slow curve.
  // Towns stand where it crosses each road, and one more on a road in each side's half.
  const TOWN_NAMES = ['Vaucourt', 'Saint-Aubry', 'Kesselhof', 'Morlaix', 'Brunnweiler', 'Les Ormes', 'Altmuhl'];
  function makeRail(sim) {
    const centerX = C.W * (0.46 + sim.rand() * 0.08), swing = 60 + sim.rand() * 90, phase = sim.rand() * 6.28, points = [];
    sim.rail = { cx: centerX, amp: swing, ph: phase, pts: points, held: [null, null] };
    sim.depots = [];
    for (let y = 0; y <= C.H; y += 25) points.push({ x: railX(sim, y), y });
    sim.trains = []; sim.towns = []; sim.trainWrecks = []; sim.nextTrain = 1; sim.trainsLost = [0, 0];
    sim.armouredNext = [0, 1].map(() => C.ARMOURED_FIRST + sim.rand() * C.ARMOURED_EVERY_RAND);
    const names = TOWN_NAMES.slice(), pickName = () => names.splice(Math.floor(sim.rand() * names.length), 1)[0];
    const addTown = (x, y, junction) => { if (!sim.towns.some(t => dist(t.x, t.y, x, y) < 380)) sim.towns.push({ id: sim.towns.length, name: pickName(), x, y, owner: -1, junction: !!junction }); };
    for (const road of sim.roads) {
      // Where this road crosses the track.
      let y = C.H / 2; for (let k = 0; k < 8; k++) y = roadY(road, railX(sim, y));
      if (y > 120 && y < C.H - 120) addTown(railX(sim, y), y, true);
    }
    // A town well inside each side's half, on the road with the most room.
    const road = sim.roads[Math.floor(sim.rand() * sim.roads.length)], offset = C.W * (0.2 + sim.rand() * 0.05);
    addTown(centerX - offset - 250, roadY(road, centerX - offset - 250)); addTown(centerX + offset + 250, roadY(road, centerX + offset + 250));
    // Rail depots, spread along the line: at a junction town's station where one is near, else out in the country.
    const DEPOT_NAMES = ['North', 'Central', 'South', 'Upper', 'Lower'];
    for (let k = 0; k < C.DEPOTS; k++) {
      let y = C.H * (k + 0.5) / C.DEPOTS + (sim.rand() - 0.5) * 160;
      const town = sim.towns.find(candidate => candidate.junction && Math.abs(candidate.y - y) < C.H / C.DEPOTS / 2 && !sim.depots.some(depot => depot.town === candidate.id));
      if (town) y = town.y + 46;
      sim.depots.push({ id: k, name: (town ? town.name : DEPOT_NAMES[C.DEPOTS === 3 ? k : k % 5]) + ' depot', x: railX(sim, y), y, owner: -1, town: town ? town.id : null });
    }
  }
  function railX(sim, y) { const rail = sim.rail; return rail.cx + rail.amp * Math.sin(y / C.H * Math.PI * 1.5 + rail.ph); }
  // (Brian 12-07) The railway pays per depot: every depot that pays adds RAIL_PER_DEPOT to its holder's reinforcements
  // and shells, so losing one costs a third, not everything. A depot pays only while it is whole: not wrecked by
  // engineers or a retreating army, and not shut by shelling. (Brian, later on 12-07: a captured depot does not need
  // a road back to your line; he only wanted every depot to have a road to it, which the map lays.)
  // A depot, like a town, belongs to the side with an army beside it when the enemy has none there,
  // and stays theirs until it is taken.
  // Why a depot pays its holder nothing just now, or '' if it pays.
  function depotWhy(sim, depot) {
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
    // Towns change hands when one side has an army there and the other has none.
    for (const place of sim.towns) {
      const sideNear = [false, false];
      for (const army of sim.armies) if (army.alive && !sideNear[army.side]) for (const point of army.body) if (dist(point.x, point.y, place.x, place.y) < C.TOWN_HOLD) { sideNear[army.side] = true; break; }
      const newHolder = sideNear[0] && !sideNear[1] ? 0 : sideNear[1] && !sideNear[0] ? 1 : place.owner;
      if (newHolder !== place.owner) {
        if (place.owner >= 0) sim.events.push({ t: sim.time, side: place.owner, text: 'town of ' + place.name + ' has been lost to the enemy', big: true, x: place.x, y: place.y, town: place.id });
        place.owner = newHolder;
        sim.events.push({ t: sim.time, side: newHolder, text: 'troops have taken the town of ' + place.name, big: true, x: place.x, y: place.y, town: place.id });
      }
    }
    // A depot in a town goes with the town. One out on the line is held the same way as a town.
    for (const place of sim.depots) {
      const sideNear = [false, false];
      if (place.town == null) for (const army of sim.armies) if (army.alive && !sideNear[army.side]) for (const point of army.body) if (dist(point.x, point.y, place.x, place.y) < C.DEPOT_HOLD) { sideNear[army.side] = true; break; }
      let newHolder = sideNear[0] && !sideNear[1] ? 0 : sideNear[1] && !sideNear[0] ? 1 : place.owner;
      if (place.town != null) { newHolder = sim.towns.find(town => town.id === place.town).owner; if (newHolder !== place.owner) { place.owner = newHolder; } continue; }
      if (newHolder !== place.owner) {
        if (place.owner >= 0) sim.events.push({ t: sim.time, side: place.owner, text: place.name + ' has been lost to the enemy', big: true, x: place.x, y: place.y, town: place.id });
        place.owner = newHolder;
        sim.events.push({ t: sim.time, side: newHolder, text: 'troops have taken the ' + place.name, big: true, x: place.x, y: place.y, town: place.id });
      }
    }
  }
  // A supply train destroyed on its way in loses its depot's share until the next reinforcement.
  const railBonus = (sim, side) => sim.rail && sim.rail.held[side] ? 1 + C.RAIL_PER_DEPOT * Math.max(0, sim.rail.held[side].depots - ((sim.trainsLost && sim.trainsLost[side]) || 0)) : 1;

