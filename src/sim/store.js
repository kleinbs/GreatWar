  // FILE sim/store.js : the store: prices, what can be bought, buying armies.
  /* ---------- the store ---------- */

  const COSTS = { gun: C.GUN_COST, army: C.COST_ARMY, scout: C.COST_SCOUT, fighter: C.COST_FIGHTER };
  // Why an item cannot be bought now, or '' if it can.
  function cantBuy(sim, side, item) {
    if (item === 'gun' && sim.guns.filter(g => g.alive && g.side === side).length >= C.GUN_MAX) return 'You have ' + C.GUN_MAX + ' batteries, the most allowed';
    if (item === 'army' && sim.armies.filter(a => a.alive && a.side === side && !a.parent).length >= C.ARMY_LIMIT) return 'You have ' + C.ARMY_LIMIT + ' armies, the most allowed';
    if ((item === 'scout' || item === 'fighter') && sim.planes.filter(p => p.alive && p.side === side).length >= C.PLANE_MAX) return 'You have ' + C.PLANE_MAX + ' aircraft, the most allowed';
    if (sim.points[side] < COSTS[item]) return 'Needs ' + COSTS[item] + ' points';
    return '';
  }
  function buy(sim, side, item) {
    if (cantBuy(sim, side, item)) return null;
    if (item === 'gun') return buyGun(sim, side);
    sim.points[side] -= COSTS[item];
    if (item === 'army') return buyArmy(sim, side);
    return buyPlane(sim, side, item);
  }
  // A replacement army comes on from the supply base along the road with the fewest columns on it.
  function buyArmy(sim, side) {
    const a = makeArmy(sim, side, 300, side === 0 ? 0 : C.W, C.H / 2, side === 0 ? 0 : Math.PI);
    let best = sim.roads[0], bn = Infinity;
    for (const r of sim.roads) {
      const n = sim.armies.filter(o => o.alive && o !== a && o.side === side && Math.abs(o.y - roadY(r, o.x)) < 60 && (side === 0 ? o.x < 700 : o.x > C.W - 700)).length;
      if (n < bn) { bn = n; best = r; }
    }
    putOnRoad(sim, a, best, -60);
    sim.armiesBought[side]++;
    sim.events.push({ t: sim.time, side, text: a.name + ' (3,000 troops) is coming up the road from the supply base' });
    return a;
  }

