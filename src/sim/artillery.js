  // FILE sim/artillery.js : batteries: buying, moving, deploying, aiming, firing, shell bursts and counter-battery.
  /* ---------- artillery ---------- */

  const GUN_NAMES = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th', '10th', '11th', '12th'];
  // Buy a battery with points earned from kills. It comes in from that side's supply base, at the head of a road.
  function buyGun(sim, side, seat) {
    if (pointsFor(sim, side, seat) < C.GUN_COST || sim.guns.filter(gun => gun.alive && gun.side === side).length >= C.GUN_MAX) return null;
    pay(sim, side, seat, C.GUN_COST);
    const x0 = side === 0 ? 30 : C.W - 30, x1 = side === 0 ? 220 : C.W - 220;
    // (12-08, playtest 13) Come in on a road whose head is clear of the enemy, taking them in turn as before.
    let road = sim.roads[sim.gunsBought[side] % sim.roads.length];
    for (let k = 0; k < sim.roads.length; k++) { const other = sim.roads[(sim.gunsBought[side] + k) % sim.roads.length]; if (enemyClear(sim, side, x1, roadY(other, x1)) > C.GUN_DANGER) { road = other; break; } }
    const gun = { id: sim.nextId++, gun: true, side, seat: firstSeat(sim, side), name: GUN_NAMES[sim.gunsBought[side]++ % 12] + ' Battery', x: x0, y: roadY(road, x0), heading: side === 0 ? 0 : Math.PI,
      hp: C.GUN_HP, state: 'limbered', t: 0, order: null, aim: null, target: null, reload: 2, alive: true, firing: false, underFire: 0, ai: {},
      ammo: C.GUN_AMMO, laid: 0, supply: 1 };
    sim.guns.push(gun);
    gunMove(sim, gun, x1, roadY(road, x1));
    sim.events.push({ t: sim.time, side, text: gun.name + ' has been bought and is coming up from the supply base' });
    return gun;
  }
  // March a limbered battery. With `deploy` it unlimbers on arrival.
  function gunMove(sim, gun, x, y, deploy) {
    if (!gun.alive) return false;
    if (gun.state !== 'limbered') {
      if (gun.state !== 'packing') gunPack(sim, gun);
      // Limbering up takes time: go once ready. (A battery that had not finished setting up is off at once.)
      if (gun.state !== 'limbered') { gun.next = { x, y, deploy: !!deploy }; return true; }
    }
    x = clamp(x, 30, C.W - 30); y = clamp(y, 30, C.H - 30);
    gun.order = { x, y, deploy: !!deploy, path: route(sim, gun.x, gun.y, x, y, true) }; marchEnd(gun.order);
    return true;
  }
  function gunDeploy(sim, gun) {
    if (!gun.alive || gun.state !== 'limbered') return false;
    gun.order = null; gun.next = null; gun.state = 'setup'; gun.t = C.GUN_SETUP; return true;
  }
  function gunPack(sim, gun) {
    if (!gun.alive || (gun.state !== 'deployed' && gun.state !== 'setup')) return false;
    gun.next = null;
    if (gun.state === 'setup') { gun.state = 'limbered'; gun.t = 0; return true; }   // never finished setting up: off at once
    gun.state = 'packing'; gun.t = C.GUN_TEARDOWN; gun.firing = false; gun.laid = 0; return true;
  }
  const gunToggle = (sim, gun) => gun.state === 'limbered' ? gunDeploy(sim, gun) : gunPack(sim, gun);
  // Give a battery something to shoot at: an enemy army or battery ({ army: id } / { gun: id }) or a spot ({ x, y }). null = its own choice.
  function gunTarget(sim, gun, aim) { if (!gun.alive) return false; gun.aim = aim; return true; }
  // Stop: drop the march and any march waiting for the battery to limber up.
  function gunHalt(sim, gun) { gun.order = null; gun.next = null; return true; }
  // (12-08, playtest 13) The nearest enemy infantry a battery is exposed to: within reach, seen, and with no friendly line in between.
  function gunThreat(sim, gun, reach) {
    let best = null, bestDist = reach;
    for (const army of sim.armies) if (army.alive && army.side !== gun.side && army.body.length && !army.rout && sees(sim, gun.side, army)) {
      for (const point of army.body) {
        const distance = dist(gun.x, gun.y, point.x, point.y); if (distance >= bestDist) continue;
        const screened = sim.armies.some(friend => friend.alive && friend.side === gun.side && !friend.rout && friend.body.some(f => distToSegment(f.x, f.y, gun, point) < 70 && dist(f.x, f.y, gun.x, gun.y) > 40));
        if (!screened) { bestDist = distance; best = { army, point, distance }; }
      }
    }
    return best;
  }
  // Storm of steel: fire as fast as the crews can load for a short time. Why it cannot start now, or '' if it can.
  function cantStorm(sim, gun) {
    if (!gun.alive) return 'destroyed';
    if (gun.state !== 'deployed') return 'deploy it first';
    if (storming(sim, gun)) return 'already firing a storm';
    if (sim.time < (gun.stormReady || 0)) return 'crews recovering: ' + Math.ceil(gun.stormReady - sim.time) + ' s';
    if (gun.ammo < C.STORM_MIN_AMMO) return 'needs at least ' + C.STORM_MIN_AMMO + ' shells';
    if (!gun.firing) return 'nothing in reach to fire at';   // (12-08, playtest 13) no storm, and no cooldown, at nothing
    return '';
  }
  function gunStorm(sim, gun) {
    if (cantStorm(sim, gun)) return false;
    gun.stormUntil = sim.time + C.STORM_TIME; gun.stormReady = gun.stormUntil + C.STORM_COOLDOWN; gun.reload = Math.min(gun.reload, 0.3);
    sim.events.push({ t: sim.time, side: gun.side, text: gun.name + ' opens a storm of steel (' + Math.floor(gun.ammo) + ' shells)', x: gun.x, y: gun.y });
    return true;
  }
  const storming = (sim, gun) => gun.stormUntil != null && sim.time < gun.stormUntil;
  // A storm ends early when the shells run out or the battery stops being deployed.
  function updateStorm(sim, gun) {
    if (gun.stormUntil == null || sim.time >= gun.stormUntil) return;
    if (gun.ammo < 1 || gun.state !== 'deployed') { gun.stormUntil = sim.time; gun.stormReady = sim.time + C.STORM_COOLDOWN; }
  }

  const gunById = (sim, id) => sim.guns.find(gun => gun.id === id && gun.alive);
  const armyById = (sim, id) => sim.armies.find(army => army.id === id && army.alive);
  // Where a battery would aim at what it has been told to hit, or null if that is gone or out of range.
  function aimAt(sim, gun, aim) {
    let point = null;
    if (aim.gun != null) { const enemyGun = gunById(sim, aim.gun); if (enemyGun && sees(sim, gun.side, enemyGun)) point = { x: enemyGun.x, y: enemyGun.y }; }
    else if (aim.train != null) { const train = trainById(sim, aim.train); if (train && sees(sim, gun.side, train)) point = trainAim(sim, gun, train); }
    else if (aim.army != null) {
      const army = armyById(sim, aim.army);
      if (army && army.dots.length && sees(sim, gun.side, army)) {                   // a target lost in the fog cannot be followed
        // The nearest stretch of the army in range: a random man there.
        let best = null, bestDist = Infinity;
        for (let k = 0; k < 6; k++) { const dot = army.dots[Math.floor(sim.rand() * army.dots.length)], range = dist(gun.x, gun.y, dot.x, dot.y); if (range >= C.GUN_MIN && range < bestDist) { bestDist = range; best = dot; } }
        if (best && bestDist <= gunRange(sim, gun, best.x, best.y)) point = { x: best.x, y: best.y };
      }
    } else point = { x: aim.x, y: aim.y };
    if (!point) return null;
    const range = dist(gun.x, gun.y, point.x, point.y);
    return range >= C.GUN_MIN && range <= gunRange(sim, gun, point.x, point.y) ? point : null;
  }
  // A battery left to itself shoots at whatever is worth most: troops caught in the open first, then
  // enemy batteries, and a trench only when nothing better is in reach.
  function pickTarget(sim, gun) {
    let best = null, bestScore = 0;
    for (const army of sim.armies) if (army.alive && army.side !== gun.side && army.body.length && sees(sim, gun.side, army)) {   // only what its side can see
      let range = Infinity; for (const point of army.body) { const distance = dist(gun.x, gun.y, point.x, point.y); if (distance >= C.GUN_MIN && distance <= gunRange(sim, gun, point.x, point.y) && distance < range) range = distance; }
      if (range === Infinity) continue;
      const value = army.dots.length * (army.entrenched ? 0.25 : army.digging ? 0.6 : army.mode === 'column' ? 1.3 : 1);
      const score = value / (1 + range / 800);
      if (score > bestScore) { bestScore = score; best = { army: army.id }; }
    }
    for (const enemyGun of sim.guns) if (enemyGun.alive && enemyGun.side !== gun.side && sees(sim, gun.side, enemyGun)) {
      const range = dist(gun.x, gun.y, enemyGun.x, enemyGun.y); if (range < C.GUN_MIN || range > gunRange(sim, gun, enemyGun.x, enemyGun.y)) continue;
      const score = (enemyGun.state === 'deployed' ? 200 : 120) / (1 + range / 800);
      if (score > bestScore) { bestScore = score; best = { gun: enemyGun.id }; }
    }
    // Trains on the line: a supply train coming in is worth a lot, an armoured train more.
    for (const train of sim.trains) if (train.alive && train.side !== gun.side && train.y > 0 && train.y < C.H && sees(sim, gun.side, train)) {
      const range = dist(gun.x, gun.y, train.x, train.y); if (range < C.GUN_MIN || range > gunRange(sim, gun, train.x, train.y)) continue;
      const score = (train.kind === 'armoured' ? 260 : train.arrived ? 60 : 160) / (1 + range / 800);
      if (score > bestScore) { bestScore = score; best = { train: train.id }; }
    }
    return best;
  }
  function gaussian(sim) { let sum = 0; for (let i = 0; i < 4; i++) sum += sim.rand(); return (sum - 2) * 1.73; }  // about normal, sd 1
  function fireGun(sim, gun, target) {
    gun.spotted = spotted(sim, gun.side, target.x, target.y) || peakSpots(sim, gun.side, target.x, target.y);   // a scout overhead, or (12-19) a summit of ours looking down
    const range = dist(gun.x, gun.y, target.x, target.y), scatter = (C.GUN_SCATTER + C.GUN_SCATTER_K * range) * 0.8 * gunSpread(gun) / (gun.spotted ? C.SPOT_GAIN : 1);
    const x = clamp(target.x + gaussian(sim) * scatter, 0, C.W), y = clamp(target.y + gaussian(sim) * scatter, 0, C.H);
    gun.heading = Math.atan2(target.y - gun.y, target.x - gun.x);
    gun.aimSpot = { x: target.x, y: target.y, scatter };
    sim.shells.push({ side: gun.side, from: gun.id, x0: gun.x, y0: gun.y, x, y, t0: sim.time, t1: sim.time + 0.6 + dist(gun.x, gun.y, x, y) / C.GUN_SHELL_SPEED });
    gun.shotAt = sim.time;
  }
  // A scout in the air over the target watches the fall of shot and corrects it.
  const spotted = (sim, side, x, y) => sim.planes.some(plane => plane.alive && plane.side === side && plane.kind === 'scout' && plane.state !== 'landed' && dist(plane.x, plane.y, x, y) < C.SPOT_RADIUS);
  // How far off a battery's shells land, as a share of normal: wider when it is shot up, tighter the longer it has been ranging in.
  const gunSpread = gun => (1 + 0.6 * (1 - gun.hp / C.GUN_HP)) * (1 - C.GUN_ZERO_GAIN * Math.min(1, gun.laid / C.GUN_ZERO_TIME)) * (gun.stormNow ? C.STORM_SCATTER : 1);
  // Seconds between shells: a damaged battery has lost guns and crews.
  const gunReload = gun => C.GUN_RELOAD / (C.GUN_WORN + (1 - C.GUN_WORN) * Math.max(0, gun.hp) / C.GUN_HP);
  function killDot(sim, army, index, shell) {
    const dot = army.dots[index];
    army.dots.splice(index, 1); army.lost++;
    sim.points[1 - army.side] += C.GUN_POINT; sim.gunKills[1 - army.side]++;
    const owner = shell && shellOwner(sim, shell.from);
    tallyDeath(sim, army, owner && owner.kind === 'train' ? 'train' : 'shells');
    if (owner) { credit(sim, owner.unit, owner.kind, 'men'); army.lastHitBy = owner; }
    sim.corpses.push({ x: dot.x, y: dot.y, side: army.side, t: sim.time });
  }
  function burst(sim, shell) {
    sim.impacts.push({ x: shell.x, y: shell.y, t: sim.time, r: C.GUN_BLAST });
    shellForest(sim, shell.x, shell.y, C.GUN_BLAST);   // shellfire slowly turns a wood to stumps
    shellBuildings(sim, shell.x, shell.y);             // ... and town buildings to rubble
    // A shell bursting by a rail depot shuts it for a while.
    for (const depot of sim.depots || []) if (depot.owner !== shell.side && dist(depot.x, depot.y, shell.x, shell.y) < C.DEPOT_SHELL) depot.shutUntil = sim.time + C.DEPOT_SHUT;
    shellTrains(sim, shell);
    const blastSq = C.GUN_BLAST * C.GUN_BLAST;
    for (const army of sim.armies) if (army.alive && army.side !== shell.side && army.dots.length) {
      let killChance;
      if (army.entrenched) {
        const intact = clamp((army.trench - C.TRENCH_FLOOR) / (1 - C.TRENCH_FLOOR), 0, 1);
        killChance = C.GUN_KILL_WRECKED - (C.GUN_KILL_WRECKED - C.GUN_KILL_DUG) * intact;
        if (army.bunker) killChance *= C.BUNKER_SHELL;
      } else if (army.mode === 'column') killChance = C.GUN_KILL_COLUMN * (army.rout ? C.ROUT_COVER : 1);
      else if (army.digging && !army.digAt) killChance = C.GUN_KILL_OPEN - (C.GUN_KILL_OPEN - C.GUN_KILL_DUG) * army.dig * 0.5;
      else killChance = C.GUN_KILL_OPEN;
      killChance *= 1 - C.FOREST_SHELL_COVER * (army.wood || 0);
      killChance *= 1 - C.RUIN_SHELL_COVER * (army.rubble || 0);   // men in the ruins shelter in cellars and behind walls
      // (12-19) Rock (sim/mountains.js): a trench cut into it shelters like a cavern, but men out in the open on it are cut by splinters.
      if (army.rock) killChance = Math.min(1, killChance * (army.entrenched ? 1 - (1 - C.ROCK_TRENCH_SHELL) * army.rock : 1 + (C.ROCK_SPLINTER - 1) * army.rock));
      let hit = false;
      for (let k = army.dots.length - 1; k >= 0; k--) {
        const d = army.dots[k], q = (d.x - shell.x) * (d.x - shell.x) + (d.y - shell.y) * (d.y - shell.y);
        if (q < blastSq) { hit = true; if (sim.rand() < killChance * (1 - 0.4 * q / blastSq)) killDot(sim, army, k, shell); }
      }
      if (hit) {
        // Surprise: a planned barrage pins men harder in its first seconds, if they had not been shelled for a while.
        const plan = shell.plan != null ? sim.plans.find(q => q.id === shell.plan) : null;
        const surprise = plan && plan.id === shell.plan && plan.surprise && plan.target === army.id && plan.phase === 'barrage' && sim.time - plan.barrageAt < C.PLAN_SURPRISE_TIME ? C.PLAN_SURPRISE : 1;
        (army.shellBy = army.shellBy || {})[shell.from] = sim.time;
        (army.shellHits = army.shellHits || []).push(sim.time, shell.from);
        army.shelled = sim.time; army.suppression = Math.min(1, (army.suppression || 0) + C.SUPP_HIT * surprise * (army.entrenched && army.bunker ? 0.5 : 1));
        if (army.entrenched) { army.trench = Math.max(C.TRENCH_FLOOR, army.trench - trenchWear(army, C.GUN_TRENCH * (1 - (1 - C.ROCK_TRENCH_WEAR) * (army.rock || 0)))); army.wire = Math.max(0, (army.wire || 0) - C.WIRE_SHELL); army.hitAt = Math.max(army.hitAt || -999, sim.time); }
        applyLosses(sim, army);                    // only to see whether it breaks
      }
    }
    for (const enemyGun of sim.guns) if (enemyGun.alive && enemyGun.side !== shell.side) {
      const d = dist(enemyGun.x, enemyGun.y, shell.x, shell.y);
      if (d < C.GUN_BLAST) { enemyGun.hp -= C.GUN_SHELL_DMG * (1 - 0.5 * d / C.GUN_BLAST) * gunHillShelter(sim, enemyGun, shell.x0, shell.y0); enemyGun.shelled = sim.time; const owner = shellOwner(sim, shell.from); if (owner) enemyGun.lastHitBy = owner; }
    }
  }
