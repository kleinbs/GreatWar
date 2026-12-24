  // FILE sim/supply.js : supply roads, cutting them, reinforcement convoys and intercepting them.
  /* ---------- supply ---------- */

  // A road runs straight from edge to edge and only bends to go round a hill. It is laid as a row of
  // points: each one that lands on a slope slides downhill, sideways, until the road is back on low ground.
  function layRoad(sim, road) {
    // Cheapest way across, column by column: climbing costs dearly, straying from the straight line a little.
    const colCount = Math.round(C.W / 40) + 1, rowCount = Math.round(C.H / 20) + 1, startRow = Math.round(road.y0 / 20), endRow = Math.round(road.y1 / 20);
    let cost = new Array(rowCount).fill(Infinity); cost[startRow] = 0;
    const backLinks = [];
    for (let i = 1; i < colCount; i++) {
      const nextCost = new Array(rowCount).fill(Infinity), back = new Array(rowCount).fill(-1);
      for (let j = 3; j < rowCount - 3; j++) {
        const climb = Math.max(0, heightAt(sim, i * 40, j * 20) - C.ROAD_HILL);
        let stepCost = 1 + climb * 25 + Math.abs(j - (startRow + (endRow - startRow) * i / (colCount - 1))) * 0.03;
        // Two roads may cross, but they do not run side by side as one track.
        for (const other of sim.roads) if (other !== road && other.pointYs) { const offset = Math.abs(j * 20 - other.pointYs[i]); if (offset < C.ROAD_APART) stepCost += 4 * (1 - offset / C.ROAD_APART); }
        for (let offset = -3; offset <= 3; offset++) {
          const fromRow = j + offset; if (fromRow < 0 || fromRow >= rowCount || cost[fromRow] === Infinity) continue;
          const viaCost = cost[fromRow] + Math.hypot(40, offset * 20) / 40 * stepCost;
          if (viaCost < nextCost[j]) { nextCost[j] = viaCost; back[j] = fromRow; }
        }
      }
      backLinks.push(back); cost = nextCost;
    }
    const ys = new Array(colCount); let j = endRow;
    for (let i = colCount - 1; i >= 0; i--) { ys[i] = j * 20; if (i > 0) j = backLinks[i - 1][j]; }
    for (let pass = 0; pass < 6; pass++) for (let i = 1; i < colCount - 1; i++) ys[i] = ys[i] * 0.5 + (ys[i - 1] + ys[i + 1]) * 0.25;
    road.pointYs = ys;
  }
  function roadY(road, x) {
    if (!road.pointYs) return road.y0;
    const along = clamp(x / 40, 0, road.pointYs.length - 1), i = Math.min(road.pointYs.length - 2, Math.floor(along));
    return road.pointYs[i] + (road.pointYs[i + 1] - road.pointYs[i]) * (along - i);
  }

  // Each army keeps its own list of the main roads that supply it (army.roads), how well it is supplied (army.supplyShare,
  // 0 to 1: the share of main roads that reach it, a road that comes over a broken stretch counting BREAK_SUPPLY), and the
  // way its reinforcements come up (army.supplyBest). A road shows as cut for the side when any army has lost it.
  function updateRoads(sim) {
    updateNetSupply(sim);
    if (sim.roadsAt === sim.supplyAt) return;
    sim.roadsAt = sim.supplyAt;
    for (const road of sim.roads) { road.cut[0] = false; road.cut[1] = false; }
    for (const army of sim.armies) if (army.alive && !army.parent) {
      const supply = supplyAt(sim, army.side, army.x, army.y);
      army.roads = supply.open.map(r => sim.roads[r]); army.supplyShare = supply.share; army.supplyBest = supply.best;
      sim.roads.forEach((road, r) => { if (!supply.open.includes(r)) road.cut[army.side] = true; });
    }
    for (const side of [0, 1]) sim.roadsOpen[side] = sim.roads.filter(road => !road.cut[side]).length;
  }
  // How many men an army can hold: an engineering company is far smaller than an army.
  const capOf = army => army.engineer ? C.ENG_DOTS : C.MAX_ARMY;

  // Each convoy brings every army up to REINF_DOTS, scaled by how well it is supplied and by the railway.
  // The men come up along the roads that reach it, side roads included.
  function reinforce(sim, side) {
    let total = 0, cutArmies = 0;
    for (const army of sim.armies) if (army.alive && army.side === side && !army.parent) {
      const share = army.supplyShare == null ? 1 : army.supplyShare;
      if (share < 0.999) cutArmies++;
      const quota = Math.round(C.REINF_DOTS * (army.engineer ? C.ENG_DOTS / 300 : 1) * railBonus(sim, side) * share);
      const detached = detOf(sim, army);
      const sappers = army.sappers ? army.dots.filter(dot => dot.sapper != null).length : 0;     // engineers in its trench do not take up its places
      const arriving = Math.min(quota, capOf(army) - (army.dots.length - sappers) - (detached ? detached.dots.length : 0));
      if (arriving <= 0 || !army.supplyBest) continue;
      const path = supplyPath(sim, side, army.supplyBest);
      if (!path.length) continue;
      const back = side === 0 ? -1 : 1;
      for (let k = 0; k < arriving; k++) {
        const x = path[0].x + back * (4 + k * 5);   // they come up the road in a file
        army.dots.push({ x, y: path[0].y, jitterX: sim.rand() - 0.5, jitterY: sim.rand() - 0.5, path, leg: 0, reinf: true }); sim.stats.lost[army.side].reinforced++;
      }
      total += arriving;
    }
    // Towns pay their holder with every convoy.
    for (const town of sim.towns) if (holderOf(town) === side) sim.points[side] += townPoints(town);
    for (const peak of sim.peaks || []) if (holderOf(peak) === side) sim.points[side] += C.SUMMIT_POINTS;   // (12-19) summits pay too
    const bonus = railBonus(sim, side);
    if (total || cutArmies) sim.events.push({ t: sim.time, side, text: 'reinforcements: +' + (total * C.MEN_PER_DOT) + ' troops' + (bonus > 1 ? ' (+' + Math.round((bonus - 1) * 100) + '% from the railway)' : '') + (cutArmies ? ' (' + cutArmies + (cutArmies === 1 ? ' army is' : ' armies are') + ' short of supply)' : '') });
  }

  function nearOwnLine(army, x, y) {
    const body = army.body;
    for (let i = 0; i < body.length; i++) if (distToSegment(x, y, body[i], body[Math.min(i + 1, body.length - 1)]) < C.OWN_LINE) return true;
    return false;
  }
  // Reinforcements still on their way are helpless: any that run into an enemy formation are destroyed.
  function interceptReinforcements(sim) {
    for (const army of sim.armies) if (army.alive) {
      let lost = 0;
      for (let i = army.dots.length - 1; i >= 0; i--) {
        const dot = army.dots[i];
        if (dot.reinf && enemyClear(sim, army.side, dot.x, dot.y, true) < C.INTERCEPT && !nearOwnLine(army, dot.x, dot.y)) {
          army.dots.splice(i, 1); lost++; tallyDeath(sim, army, 'caught');
          sim.corpses.push({ x: dot.x, y: dot.y, side: army.side, t: sim.time });
        }
      }
      if (lost) {
        army.cutOff = (army.cutOff || 0) + lost;
        if (!army.cutOffAt || sim.time - army.cutOffAt > 8) { army.cutOffAt = sim.time; sim.events.push({ t: sim.time, side: army.side, text: 'reinforcements for ' + army.name + ' ran into the enemy and were destroyed' }); }
      }
    }
  }

