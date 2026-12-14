  // FILE sim/store.js : the store: prices, what can be bought, buying armies.
  /* ---------- the store ---------- */

  const COSTS = { gun: C.GUN_COST, army: C.COST_ARMY, scout: C.COST_SCOUT, fighter: C.COST_FIGHTER, engineers: C.ENG_COST };
  // Why an item cannot be bought now, or '' if it can.
  function cantBuy(sim, side, item, seat) {
    if (item === 'gun' && sim.guns.filter(gun => gun.alive && gun.side === side).length >= C.GUN_MAX) return 'You have ' + C.GUN_MAX + ' batteries, the most allowed';
    if (item === 'engineers' && sim.armies.filter(army => army.alive && army.side === side && army.engineer).length >= C.ENG_LIMIT) return 'You have ' + C.ENG_LIMIT + ' engineering companies, the most allowed';
    if (item === 'army' && sim.armies.filter(army => army.alive && army.side === side && !army.parent && !army.engineer).length >= C.ARMY_LIMIT) return 'You have ' + C.ARMY_LIMIT + ' armies, the most allowed';
    if ((item === 'scout' || item === 'fighter') && sim.planes.filter(plane => plane.alive && plane.side === side).length >= C.PLANE_MAX) return 'You have ' + C.PLANE_MAX + ' aircraft, the most allowed';
    if (pointsFor(sim, side, seat) < COSTS[item]) return 'Needs ' + COSTS[item] + ' points';
    return '';
  }
  // seat: who pays, when each commander has their own points (left out: the side's first seat).
  function buy(sim, side, item, seat) {
    if (cantBuy(sim, side, item, seat)) return null;
    if (item === 'gun') return buyGun(sim, side, seat);
    pay(sim, side, seat, COSTS[item]);
    if (item === 'army') return buyArmy(sim, side);
    if (item === 'engineers') return buyEngineers(sim, side);
    return buyPlane(sim, side, item);
  }
  // A replacement army comes on from the supply base along the road with the fewest columns on it.
  function buyArmy(sim, side) {
    const army = makeArmy(sim, side, 300, side === 0 ? 0 : C.W, C.H / 2, side === 0 ? 0 : Math.PI);
    putOnRoad(sim, army, entryRoad(sim, side, army), -60);
    sim.armiesBought[side]++;
    sim.events.push({ t: sim.time, side, text: army.name + ' (3,000 troops) is coming up the road from the supply base' });
    return army;
  }
  // New units come on from the supply base along the road with the fewest columns on it.
  function entryRoad(sim, side, army) {
    let bestRoad = sim.roads[0], fewest = Infinity;
    for (const road of sim.roads) {
      const count = sim.armies.filter(other => other.alive && other !== army && other.side === side && Math.abs(other.y - roadY(road, other.x)) < 60 && (side === 0 ? other.x < 700 : other.x > C.W - 700)).length;
      if (count < fewest) { fewest = count; bestRoad = road; }
    }
    return bestRoad;
  }
