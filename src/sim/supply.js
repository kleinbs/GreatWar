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

  // Is this road blocked for this army? Yes when an enemy formation sits on the road
  // between the army and its side's map edge, where the off-map supply base is.
  function roadBlocked(sim, road, army) {
    for (const enemy of sim.armies) if (enemy.alive && enemy.side !== army.side && !enemy.charge) for (const point of enemy.body) {
      if (Math.abs(point.y - roadY(road, point.x)) < C.ROAD_BLOCK && (army.side === 0 ? point.x < army.x : point.x > army.x)) return true;
    }
    return false;
  }
  // Each army keeps its own list of open roads. A road shows as cut for the side when any army has lost it.
  function updateRoads(sim) {
    for (const road of sim.roads) { road.cut[0] = false; road.cut[1] = false; }
    for (const army of sim.armies) if (army.alive) {
      army.roads = sim.roads.filter(road => { const blocked = roadBlocked(sim, road, army); if (blocked) road.cut[army.side] = true; return !blocked; });
    }
    for (const side of [0, 1]) sim.roadsOpen[side] = sim.roads.filter(road => !road.cut[side]).length;
  }

  // Each convoy brings every army up to REINF_DOTS, scaled down by the share of its roads that are cut.
  function reinforce(sim, side) {
    let total = 0, cutArmies = 0;
    for (const army of sim.armies) if (army.alive && army.side === side && !army.parent) {
      const openRoads = army.roads || sim.roads;
      if (openRoads.length < sim.roads.length) cutArmies++;
      const quota = Math.round(C.REINF_DOTS * railBonus(sim, side) * openRoads.length / sim.roads.length);
      const detached = detOf(sim, army);
      const arriving = Math.min(quota, C.MAX_ARMY - army.dots.length - (detached ? detached.dots.length : 0));
      if (arriving <= 0) continue;
      let road = openRoads[0];
      for (const option of openRoads) if (Math.abs(roadY(option, army.x) - army.y) < Math.abs(roadY(road, army.x) - army.y)) road = option;
      for (let k = 0; k < arriving; k++) {
        const x = side === 0 ? 4 - k * 5 : C.W - 4 + k * 5;   // they come up the road in a file
        army.dots.push({ x, y: roadY(road, x), jitterX: sim.rand() - 0.5, jitterY: sim.rand() - 0.5, via: road, reinf: true });
      }
      total += arriving;
    }
    // Towns pay their holder with every convoy.
    const townsHeld = sim.towns.filter(t => t.owner === side).length;
    sim.points[side] += townsHeld * C.TOWN_POINTS;
    if (total || cutArmies) sim.events.push({ t: sim.time, side, text: 'reinforcements: +' + (total * C.MEN_PER_DOT) + ' troops' + (railBonus(sim, side) > 1 ? ' (doubled by the railway)' : '') + (cutArmies ? ' (' + cutArmies + (cutArmies === 1 ? ' army has' : ' armies have') + ' roads cut)' : '') });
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
          army.dots.splice(i, 1); lost++;
          sim.corpses.push({ x: dot.x, y: dot.y, side: army.side, t: sim.time });
        }
      }
      if (lost) {
        army.cutOff = (army.cutOff || 0) + lost;
        if (!army.cutOffAt || sim.time - army.cutOffAt > 8) { army.cutOffAt = sim.time; sim.events.push({ t: sim.time, side: army.side, text: 'reinforcements for ' + army.name + ' ran into the enemy and were destroyed' }); }
      }
    }
  }

