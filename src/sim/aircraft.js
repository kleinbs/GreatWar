  // FILE sim/aircraft.js : scouts and fighters: launching, orders, circling, dogfights, repair.
  /* ---------- aircraft ---------- */

  // Aircraft are based off the map, behind each side's own edge. They fly on from there and leave that way for repairs.
  const airfield = (sim, side) => ({ x: side === 0 ? -70 : C.W + 70, y: C.H / 2 });
  function buyPlane(sim, side, kind) {
    const specs = kind === 'scout' ? C.SCOUT : C.FIGHTER, base = airfield(sim, side);
    const number = sim.planes.filter(plane => plane.side === side && plane.kind === kind).length + 1;
    const plane = { id: sim.nextId++, plane: true, kind, side, seat: firstSeat(sim, side), name: ordinal(number) + (kind === 'scout' ? ' Scout' : ' Fighter'), x: base.x, y: base.y, heading: side === 0 ? 0 : Math.PI,
      hp: specs.hp, state: 'landed', order: null, next: null, target: null, alive: true, firing: false, ai: {} };
    sim.planes.push(plane);
    sim.planesBought[side]++;
    sim.events.push({ t: sim.time, side, text: plane.name + ' is ready to fly' });
    return plane;
  }
  // Send an aircraft somewhere. It circles there until told otherwise. One still under repair goes when repaired.
  function planeTo(sim, plane, x, y) {
    if (!plane.alive) return false;
    x = clamp(x, 60, C.W - 60); y = clamp(y, 60, C.H - 60);
    const specs = plane.kind === 'scout' ? C.SCOUT : C.FIGHTER;
    if (plane.state === 'landed' && plane.hp < specs.hp) { plane.next = { x, y }; return true; }
    plane.state = 'air'; plane.order = { x, y }; plane.next = null; return true;
  }
  function planeHome(sim, plane) { if (!plane.alive || plane.state === 'landed') return false; plane.state = 'returning'; plane.target = null; return true; }
  // Supply columns of each side that aircraft can strafe: shell convoys, reinforcement dots still marching up, supply trains.
  function supplyColumns(sim) {
    const columns = [[], []];
    for (const convoy of sim.convoys) columns[convoy.side].push({ x: convoy.x, y: convoy.y, convoy });
    for (const army of sim.armies) if (army.alive) army.dots.forEach((dot, i) => { if (dot.reinf && i % 3 === 0) columns[army.side].push({ x: dot.x, y: dot.y, army }); });
    for (const train of sim.trains) if (train.alive && train.kind === 'supply') for (const car of trainCars(sim, train)) if (car.y > 0 && car.y < C.H) columns[train.side].push({ x: car.x, y: car.y, train });
    return columns;
  }
  // The enemy column it can see nearest to it, within reach of the spot it was sent to circle.
  function strafeTarget(sim, plane, columns) {
    if (plane.state !== 'air') return null;
    let best = null, bestDist = Infinity;
    for (const column of columns[1 - plane.side]) {
      if (dist(column.x, column.y, plane.order.x, plane.order.y) > C.ORBIT * (column.convoy && column.convoy.open ? C.STRAFE_OPEN_HUNT : C.STRAFE_HUNT)) continue;   // (Brian 12-24) a convoy crawling over open ground is spotted from farther
      const sight = sim.sight && sim.sight[plane.side]; if (sight && !seen(sight, column.x, column.y)) continue;
      const d = dist(plane.x, plane.y, column.x, column.y); if (d < bestDist) { bestDist = d; best = column; }
    }
    return best;
  }
  // Strafing: passing low over enemy columns, it shoots up whatever is under its guns.
  function strafe(sim, plane, columns, dt) {
    if (plane.state !== 'air' || plane.firing) return;
    const rates = plane.kind === 'scout' ? C.STRAFE_SCOUT : C.STRAFE_FIGHTER;
    let hitColumn = null;
    for (const column of columns[1 - plane.side]) {
      if (dist(plane.x, plane.y, column.x, column.y) > C.STRAFE_RANGE) continue;
      if (Math.cos(Math.atan2(column.y - plane.y, column.x - plane.x) - plane.heading) < 0.3) continue;   // only what is ahead of it
      hitColumn = column; break;
    }
    if (!hitColumn) return;
    plane.firing = true; plane.firingAt = null; plane.strafing = sim.time; plane.strafeAt = { x: hitColumn.x, y: hitColumn.y };
    if (hitColumn.convoy) {
      const convoy = hitColumn.convoy; convoy.load -= rates.shells * (convoy.open ? C.CONVOY_OPEN_STRAFE : 1) * dt; convoy.strafed = sim.time;
      if (convoy.load < 1 && sim.convoys.includes(convoy)) { sim.convoys.splice(sim.convoys.indexOf(convoy), 1); tallyLoss(sim, convoy.side, 'convoys'); sim.events.push({ t: sim.time, side: convoy.side, text: 'shell convoy for ' + convoy.gunName + ' has been shot up from the air and lost', x: convoy.x, y: convoy.y }); }
    } else if (hitColumn.train) { if (hitColumn.train.alive) hurtTrain(sim, hitColumn.train, rates.train * dt, plane.side, { unit: plane, kind: 'plane' }); }
    else {
      const army = hitColumn.army;
      plane.strafeKills = (plane.strafeKills || 0) + rates.men * dt;
      while (plane.strafeKills >= 1) {
        plane.strafeKills -= 1;
        let index = -1, best = C.STRAFE_RANGE * 1.5;
        army.dots.forEach((dot, i) => { if (dot.reinf) { const d = dist(dot.x, dot.y, hitColumn.x, hitColumn.y); if (d < best) { best = d; index = i; } } });
        if (index < 0 || army.dots.length <= 1) break;
        const dot = army.dots.splice(index, 1)[0]; army.lost++; sim.points[plane.side] += C.GUN_POINT; tallyDeath(sim, army, 'air'); credit(sim, plane, 'plane', 'men');
        sim.corpses.push({ x: dot.x, y: dot.y, side: army.side, t: sim.time });
      }
    }
    if (sim.time - (plane.toldStrafe || -99) > 30) { plane.toldStrafe = sim.time; sim.events.push({ t: sim.time, side: plane.side, text: plane.name + ' is strafing an enemy ' + (hitColumn.convoy ? 'shell convoy' : hitColumn.train ? 'supply train' : 'column of reinforcements'), x: hitColumn.x, y: hitColumn.y }); }
  }
  function updatePlanes(sim, dt) {
    const columns = supplyColumns(sim);
    for (const plane of sim.planes) if (plane.alive) { plane.firing = false; plane.hit = false; }
    for (const plane of sim.planes) if (plane.alive) {
      const specs = plane.kind === 'scout' ? C.SCOUT : C.FIGHTER, home = airfield(sim, plane.side);
      if (plane.state === 'landed') {
        plane.x = home.x; plane.y = home.y; plane.target = null;
        plane.hp = Math.min(specs.hp, plane.hp + specs.hp * dt / C.PLANE_REPAIR);
        if (plane.hp >= specs.hp && plane.next) { const nextMove = plane.next; plane.next = null; planeTo(sim, plane, nextMove.x, nextMove.y); }
        continue;
      }
      if (plane.state === 'air' && plane.hp < specs.hp * C.PLANE_LOW) { plane.state = 'returning'; plane.target = null; sim.events.push({ t: sim.time, side: plane.side, text: plane.name + ' is badly hit and heading home' }); }
      // Enemy aircraft in sight: a fighter goes after the nearest; a scout only takes pot shots at anything close.
      let foe = null, foeDist = Infinity;
      for (const other of sim.planes) if (other.alive && other.side !== plane.side && other.state !== 'landed' && other.x > 0 && other.y > 0 && other.x < C.W && other.y < C.H) { const distance = dist(plane.x, plane.y, other.x, other.y); if (distance < foeDist) { foeDist = distance; foe = other; } }
      const sight = plane.kind === 'scout' ? C.VIS_SCOUT : C.VIS_FIGHTER;
      plane.target = plane.kind === 'fighter' && plane.state === 'air' && foe && foeDist < sight ? foe.id : null;
      let wantHeading, column = null;
      if (plane.state === 'returning') {
        wantHeading = Math.atan2(home.y - plane.y, home.x - plane.x);
        if (dist(plane.x, plane.y, home.x, home.y) < 30) { plane.state = 'landed'; plane.order = null; sim.events.push({ t: sim.time, side: plane.side, text: plane.name + ' has landed for repairs' }); continue; }
      } else if (plane.target) {
        // Lead the target a little.
        const lead = foeDist / specs.speed * 0.5 * (foe.kind === 'scout' ? C.SCOUT : C.FIGHTER).speed, leadX = foe.x + Math.cos(foe.heading) * lead, leadY = foe.y + Math.sin(foe.heading) * lead;
        wantHeading = Math.atan2(leadY - plane.y, leadX - plane.x);
      } else if (plane.order && (column = strafeTarget(sim, plane, columns))) {
        wantHeading = Math.atan2(column.y - plane.y, column.x - plane.x);          // dive on a supply column near where it was sent
      } else if (plane.order) {
        const order = plane.order, distance = dist(plane.x, plane.y, order.x, order.y), toCentre = Math.atan2(order.y - plane.y, order.x - plane.x);
        // Far off: fly straight there. Near: fly round the circle, steering in or out to hold its radius.
        wantHeading = distance > C.ORBIT * 1.6 ? toCentre : toCentre - Math.PI / 2 + clamp((distance - C.ORBIT) / C.ORBIT, -0.6, 0.6) * 1.2;
      } else wantHeading = plane.heading;
      // Near the edge of the map an aircraft turns back in, whatever it is chasing, so a dogfight cannot
      // pin it in a corner. (One going home for repairs is let out.)
      if (plane.state !== 'returning') {
        const margin = 70, out = plane.x < margin || plane.y < margin || plane.x > C.W - margin || plane.y > C.H - margin;
        if (out) { plane.edge = sim.time; }
        if (sim.time - (plane.edge === undefined ? -99 : plane.edge) < 1.2) wantHeading = Math.atan2(clamp(plane.y, 300, C.H - 300) - plane.y, clamp(plane.x, 300, C.W - 300) - plane.x);
      }
      // Aircraft of one side keep out of each other's way instead of flying stacked on top of one another.
      for (const other of sim.planes) if (other !== plane && other.alive && other.side === plane.side && other.state !== 'landed') {
        const distance = dist(plane.x, plane.y, other.x, other.y);
        if (distance < 55) { const away = distance > 0.5 ? Math.atan2(plane.y - other.y, plane.x - other.x) : plane.heading + (plane.id > other.id ? 1.5 : -1.5); wantHeading += clamp(Math.atan2(Math.sin(away - wantHeading), Math.cos(away - wantHeading)), -0.9, 0.9) * (1 - distance / 55); }
      }
      plane.heading = turnToward(plane.heading, wantHeading, specs.turn * dt);
      const speed = specs.speed * (plane.state === 'returning' ? 1.2 : 1) * (1 - 0.06 * (plane.id % 3));   // a damaged aircraft heading home dives for it at full throttle; no two fly at quite the same speed
      plane.x = clamp(plane.x + Math.cos(plane.heading) * speed * dt, -90, C.W + 90); plane.y = clamp(plane.y + Math.sin(plane.heading) * speed * dt, 10, C.H - 10);
      // Shooting.
      if (foe && foeDist < specs.range && (plane.state === 'air' || plane.kind === 'scout')) {
        const aimCos = Math.cos(Math.atan2(foe.y - plane.y, foe.x - plane.x) - plane.heading);
        if (aimCos >= specs.arc) { foe.hp -= specs.dps * dt; foe.hit = true; foe.shotBy = plane.id; plane.firing = true; plane.firingAt = foe.id; }
      }
      strafe(sim, plane, columns, dt);
    }
    for (const plane of sim.planes) if (plane.alive && plane.hp <= 0) {
      plane.alive = false; plane.hp = 0; tallyLoss(sim, plane.side, 'planes');
      const killer = plane.shotBy != null && sim.planes.find(other => other.id === plane.shotBy); if (killer) credit(sim, killer, 'plane', 'planes');
      sim.events.push({ t: sim.time, side: plane.side, text: plane.name + ' has been shot down', big: true });
      sim.impacts.push({ x: plane.x, y: plane.y, t: sim.time, r: 20, crash: true }); shellBuildings(sim, plane.x, plane.y);
    }
  }

