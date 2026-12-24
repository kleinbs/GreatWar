  // FILE sim/trains.js : trains on the railway: supply trains that can be shot up, and armoured trains with a cannon.
  /* ---------- trains ---------- */
  // (Brian 12-08) Armies and artillery can destroy trains, and every once in a while an armoured train comes onto the
  // line and fires a short-range cannon. All numbers here are guesses.
  //
  // A supply train runs in from the nearer map edge to each paying depot ahead of every reinforcement, waits, and runs
  // back. Rifles within range and shells bursting by it wear it down. One destroyed on its way in never arrives: its
  // depot's share of the railway bonus is lost for that reinforcement.
  // An armoured train comes onto the line from one end now and then, for either side. It runs along the track, stops to
  // shoot at enemies it can see within its cannon's short range, and after a while (or when badly hurt) goes back the
  // way it came. It cannot pass enemy troops standing on the track. It is tough but not proof against massed rifles.

  const TRAIN_CARS = 5, CAR_GAP = 37, ARMOURED_CARS = 3;
  const trainById = (sim, id) => sim.trains.find(train => train.id === id && train.alive);
  // The cars of a train, leading car first, as points on the track.
  function trainCars(sim, train) {
    const count = train.kind === 'armoured' ? ARMOURED_CARS : TRAIN_CARS, cars = [];
    for (let k = 0; k < count; k++) { const y = train.y - train.dir * k * CAR_GAP; cars.push({ x: railX(sim, y), y }); }
    return cars;
  }
  const onMap = y => y > -10 && y < C.H + 10;
  // Distance from a point to the nearest car of a train that is on the map.
  function trainDist(sim, train, x, y) {
    let best = Infinity;
    for (const car of trainCars(sim, train)) if (onMap(car.y)) { const d = dist(car.x, car.y, x, y); if (d < best) best = d; }
    return best;
  }
  // Supply trains: one to each paying depot of a side that holds the railway, ahead of the next reinforcement.
  function sendSupplyTrains(sim) {
    for (const side of [0, 1]) {
      if (!sim.rail.held[side] || sim.nextReinf - sim.time > C.TRAIN_TIME || sim.trains.some(train => train.kind === 'supply' && train.side === side && train.due === sim.nextReinf)) continue;
      for (const depot of sim.depots) if (depot.owner === side && depot.pays) {
        // From whichever end of the line has fewer enemy troops beside the track on the way in (the nearer, on a tie).
        const danger = end => { let men = 0; for (const army of sim.armies) if (army.alive && army.side !== side && army.body.some(point => Math.min(point.y, depot.y) < Math.max(end, depot.y) + C.FIRE && point.y > Math.min(end, depot.y) - C.FIRE && Math.abs(point.x - railX(sim, point.y)) < C.FIRE && (end === 0 ? point.y < depot.y : point.y > depot.y))) men += army.dots.length; return men; };
        const near = depot.y < C.H / 2 ? 0 : C.H, far = C.H - near;
        // Never from an end cut off by a blown railway bridge.
        const end = railCutBetween(sim, near, depot.y) ? far : railCutBetween(sim, far, depot.y) ? near : danger(far) < danger(near) ? far : near;
        sim.trains.push({ id: sim.nextTrain++, kind: 'supply', side, end, destY: depot.y, depot: depot.id, t0: sim.time, t1: sim.nextReinf, due: sim.nextReinf,
          hp: C.TRAIN_HP, alive: true, y: end, x: railX(sim, end), dir: end === 0 ? 1 : -1 });
      }
    }
  }
  function moveSupplyTrain(sim, train) {
    const inbound = sim.time <= train.t1, waiting = !inbound && sim.time < train.t1 + 5;
    let progress = inbound ? (sim.time - train.t0) / Math.max(1, train.t1 - train.t0) : waiting ? 1 : 1 - (sim.time - train.t1 - 5) / C.TRAIN_TIME;
    progress = clamp(progress, 0, 1);
    let headY = train.end + (train.destY - train.end) * progress; const outward = train.end === 0 ? 1 : -1;
    // A railway bridge blown in front of it: it pulls up on the near bank and goes back when its time is up.
    const cut = (sim.bridges || []).filter(bridge => bridge.kind === 'rail' && !bridge.intact && (bridge.y - train.end) * outward > 0 && (bridge.y - train.destY) * outward < 0)
      .sort((first, second) => Math.abs(first.y - train.end) - Math.abs(second.y - train.end))[0];
    if (cut && (headY - (cut.y - outward * 40)) * outward > 0) { headY = cut.y - outward * 40; train.halted = true; }
    // Coming in, the engine leads towards the depot; going back, the last wagon leads back to the edge.
    train.dir = inbound || waiting ? outward : -outward;
    train.y = inbound || waiting ? headY : headY - outward * CAR_GAP * (TRAIN_CARS - 1);
    train.x = railX(sim, train.y);
    if (!inbound && !train.arrived && !train.halted) train.arrived = true;
    if (sim.time > train.t1 + 5 + C.TRAIN_TIME + 2) train.gone = true;
  }
  // Every so often each side gets an armoured train, from the end of the line nearer its own depots (or its armies).
  function sendArmouredTrains(sim) {
    if (!hasRail(sim)) return;                          // (Brian 12-24) no railway on this map
    for (const side of [0, 1]) {
      if (sim.time < sim.armouredNext[side] || sim.trains.some(train => train.kind === 'armoured' && train.side === side && train.alive)) continue;
      sim.armouredNext[side] = sim.time + C.ARMOURED_EVERY + sim.rand() * C.ARMOURED_EVERY_RAND;
      let sum = 0, count = 0;
      for (const depot of sim.depots) if (depot.owner === side) { sum += depot.y; count++; }
      if (!count) for (const army of sim.armies) if (army.alive && army.side === side && !army.engineer) { sum += army.y; count++; }
      const end = count ? (sum / count < C.H / 2 ? 0 : C.H) : (sim.rand() < 0.5 ? 0 : C.H), dir = end === 0 ? 1 : -1;
      const train = { id: sim.nextTrain++, kind: 'armoured', side, end, dir, y: end, x: railX(sim, end), hp: C.ARMOURED_HP, alive: true, state: 'moving', stopped: 0, reload: 2, born: sim.time };
      sim.trains.push(train);
      sim.events.push({ t: sim.time, side, text: 'armoured train is coming down the line from the ' + (end === 0 ? 'north' : 'south'), x: train.x, y: end === 0 ? 60 : C.H - 60, big: true, train: train.id });
    }
  }
  // The nearest enemy it can see in cannon range: a man of an army, or a battery.
  function armouredTarget(sim, train) {
    let best = null, bestDist = C.ARMOURED_RANGE;
    for (const army of sim.armies) if (army.alive && army.side !== train.side && army.dots.length && sees(sim, train.side, army)) {
      for (let i = 0; i < army.dots.length; i += 3) { const dot = army.dots[i], d = dist(train.x, train.y, dot.x, dot.y); if (d < bestDist && d > C.ARMOURED_MIN) { bestDist = d; best = { x: dot.x, y: dot.y }; } }
    }
    for (const gun of sim.guns) if (gun.alive && gun.side !== train.side && sees(sim, train.side, gun)) { const d = dist(train.x, train.y, gun.x, gun.y); if (d < bestDist && d > C.ARMOURED_MIN) { bestDist = d; best = { x: gun.x, y: gun.y }; } }
    return best;
  }
  // Enemy troops standing on the track just ahead stop it, and so does a blown railway bridge.
  function trackBlocked(sim, train) {
    const aheadY = train.y + train.dir * 45, aheadX = railX(sim, aheadY);
    if (railCutBetween(sim, train.y, aheadY + train.dir * 20)) return true;
    for (const army of sim.armies) if (army.alive && army.side !== train.side) for (const point of army.body) if (dist(point.x, point.y, aheadX, aheadY) < 45) return true;
    return false;
  }
  // (Brian 12-23) A train fires only from a gun wagon you can see: it does not stop to fight, or shoot, until all of
  // it has run onto the map, and going back it stops shooting as each gun wagon leaves the map.
  const wellOnMap = y => y > C.ARMOURED_EDGE && y < C.H - C.ARMOURED_EDGE;
  function moveArmouredTrain(sim, train, dt) {
    const allOn = trainCars(sim, train).every(car => wellOnMap(car.y));
    const target = train.state === 'leaving' || allOn ? armouredTarget(sim, train) : null;
    train.target = target;
    if (train.state !== 'leaving' && (train.stopped >= C.ARMOURED_STAY || train.hp < C.ARMOURED_HP * C.ARMOURED_FLEE)) {
      train.state = 'leaving'; train.dir = -train.dir; train.y += train.dir * CAR_GAP * (ARMOURED_CARS - 1);     // the rear car now leads
      sim.events.push({ t: sim.time, side: train.side, text: 'armoured train is pulling back down the line', x: train.x, y: train.y, train: train.id });
    }
    // Leaving, and a railway bridge behind it has been blown: it can only run on and out by the other end.
    if (train.state === 'leaving' && !train.turnedBack && railCutBetween(sim, train.y, train.y + train.dir * 65)) { train.turnedBack = true; train.dir = -train.dir; train.y += train.dir * CAR_GAP * (ARMOURED_CARS - 1); }
    const blocked = trackBlocked(sim, train), stop = train.state !== 'leaving' && !!target;
    if (stop) train.stopped += dt;
    if (!stop && !blocked) train.y += train.dir * C.ARMOURED_SPEED * dt;
    else if (blocked && train.state !== 'leaving') train.stopped += dt;
    train.firing = !!target;
    train.x = railX(sim, train.y);
    // Off the far end, or back off the end it came from.
    const rearY = train.y - train.dir * CAR_GAP * (ARMOURED_CARS - 1);
    if ((train.dir > 0 && rearY > C.H + 20) || (train.dir < 0 && rearY < -20)) train.gone = true;
    // The cannon: quick, short-ranged and fairly accurate.
    train.reload -= dt;
    // The shot leaves from the nearer of its two gun wagons (the first and last cars) that is on the map.
    const wagon = target && trainCars(sim, train).filter((car, k) => k !== 1 && wellOnMap(car.y))
      .sort((first, second) => dist(first.x, first.y, target.x, target.y) - dist(second.x, second.y, target.x, target.y))[0];
    if (wagon && train.reload <= 0) {
      const range = dist(wagon.x, wagon.y, target.x, target.y), scatter = C.ARMOURED_SCATTER + C.ARMOURED_SCATTER_K * range;
      const x = clamp(target.x + gaussian(sim) * scatter, 0, C.W), y = clamp(target.y + gaussian(sim) * scatter, 0, C.H);
      sim.shells.push({ side: train.side, from: 'train' + train.id, x0: wagon.x, y0: wagon.y, x, y, t0: sim.time, t1: sim.time + 0.3 + range / C.GUN_SHELL_SPEED });
      train.reload = C.ARMOURED_RELOAD; train.shotAt = sim.time; train.aimAt = { x: target.x, y: target.y };
    }
  }
  // Rifle fire at trains: every enemy army with men in range of a car wears it down, in proportion to its numbers.
  function rifleTrains(sim, dt) {
    for (const train of sim.trains) if (train.alive) {
      let damage = 0; train.shotBy = null;
      for (const army of sim.armies) if (army.alive && army.side !== train.side && army.dots.length && !army.rout && !army.charge) {
        let close = Infinity; for (const point of army.body) { const d = trainDist(sim, train, point.x, point.y); if (d < close) close = d; }
        if (close > C.FIRE) continue;
        damage += C.TRAIN_RIFLE * army.dots.length / 100 * (1 - C.SUPP_FIRE * (army.suppression || 0)) * dt;
        (train.shotBy = train.shotBy || []).push(army.id); army.trainTarget = train.id; army.trainAt = sim.time;
      }
      if (damage) { const shooter = armyById(sim, train.shotBy[0]); hurtTrain(sim, train, damage * (train.kind === 'armoured' ? C.ARMOURED_RIFLE : 1), 1 - train.side, shooter ? { unit: shooter, kind: 'army' } : null); }
    }
  }
  // A shell bursting by a train.
  function shellTrains(sim, shell) {
    for (const train of sim.trains) if (train.alive && train.side !== shell.side) {
      const d = trainDist(sim, train, shell.x, shell.y);
      if (d < C.GUN_BLAST + 12) hurtTrain(sim, train, C.TRAIN_SHELL * (1 - 0.5 * Math.min(1, d / C.GUN_BLAST)) * (train.kind === 'armoured' ? C.ARMOURED_SHELL : 1), shell.side, shellOwner(sim, shell.from));
    }
  }
  function hurtTrain(sim, train, amount, bySide, by) {
    train.hp -= amount; train.hitAt = sim.time;
    if (train.hp > 0) return;
    train.alive = false;
    tallyLoss(sim, train.side, train.kind === 'armoured' ? 'armoured' : 'supplyTrains');
    const armoured = train.kind === 'armoured', depot = sim.depots.find(other => other.id === train.depot);
    if (by && armoured) credit(sim, by.unit, by.kind, 'trains');   // only armoured trains count toward a unit's record
    if (armoured) sim.points[bySide] += C.ARMOURED_POINTS;   // (12-08 Brian: no train farming) a supply train pays no points
    for (const car of trainCars(sim, train)) if (onMap(car.y)) sim.trainWrecks.push({ x: car.x, y: car.y, t: sim.time, side: train.side, armoured, angle: (sim.rand() - 0.5) * 0.9 });
    if (!armoured && !train.arrived) sim.trainsLost[train.side]++;
    const text = armoured ? 'armoured train has been destroyed' : (train.arrived ? 'empty supply train has been destroyed on its way back' : 'supply train to the ' + (depot ? depot.name : 'depot') + ' has been destroyed: that depot\'s share of the next reinforcements is lost');
    sim.events.push({ t: sim.time, side: train.side, text, x: train.x, y: train.y, big: armoured || !train.arrived });
  }
  function updateTrains(sim, dt) {
    sendSupplyTrains(sim);
    sendArmouredTrains(sim);
    for (const train of sim.trains) if (train.alive) { if (train.kind === 'armoured') moveArmouredTrain(sim, train, dt); else moveSupplyTrain(sim, train); }
    rifleTrains(sim, dt);
    for (let i = sim.trains.length - 1; i >= 0; i--) { const train = sim.trains[i]; if (train.gone || (!train.alive && sim.time - (train.hitAt || 0) > 1)) sim.trains.splice(i, 1); }
    for (let i = sim.trainWrecks.length - 1; i >= 0; i--) if (sim.time - sim.trainWrecks[i].t > C.TRAIN_WRECK_TIME) sim.trainWrecks.splice(i, 1);
  }
  // Where a battery should aim to hit a train: where it will be when the shell lands.
  function trainAim(sim, gun, train) {
    let x = train.x, y = train.y;
    const flight = 0.6 + dist(gun.x, gun.y, x, y) / C.GUN_SHELL_SPEED;
    if (train.kind === 'armoured') { if (train.state === 'leaving' || !train.target) y += train.dir * C.ARMOURED_SPEED * flight; }
    else if (sim.time < train.t1) y = Math.abs(train.destY - y) < 1 ? y : y + (train.destY - y) * Math.min(1, flight / Math.max(0.1, train.t1 - sim.time));
    // Aim at the middle of the train, not its leading car.
    y -= train.dir * CAR_GAP * ((train.kind === 'armoured' ? ARMOURED_CARS : TRAIN_CARS) - 1) / 2;
    return { x: railX(sim, y), y };
  }
