  // FILE sim/convoys.js : shell convoys that keep the guns supplied, and per-tick gun updates.
  /* ---------- shell convoys ---------- */
  // A battery's shells come up from its side's base by wagon: one convoy every CONVOY_EVERY s while it has room,
  // along an open road and then across country to wherever the battery stands. A convoy that runs into the
  // enemy is lost. Where convoys keep passing they wear a dirt track into the ground.
  function sendConvoy(sim, gun) {
    if (sim.time < (gun.convoyAt || 0)) return;
    const coming = sim.convoys.filter(convoy => convoy.gun === gun.id).reduce((total, convoy) => total + convoy.load, 0);
    if (gun.ammo + coming >= C.GUN_AMMO - 1) return;
    gun.convoyAt = sim.time + C.CONVOY_EVERY;
    const supply = supplyAt(sim, gun.side, gun.x, gun.y);
    if (!supply.share || !supply.best) return;                    // every road cut: nothing gets through
    const load = Math.max(1, Math.round(C.CONVOY_LOAD * supply.share * railBonus(sim, gun.side)));
    // Up the roads that reach the battery, side roads included, then across country to it.
    const roadPath = supplyPath(sim, gun.side, supply.best), start = roadPath[0], end = roadPath[roadPath.length - 1];
    const path = roadPath.slice(1).concat(route(sim, end.x, end.y, gun.x, gun.y));
    // (Brian 12-24) The slower the last stretch, the longer the wagons take to come and go, so the next convoy leaves later.
    const trip = convoyTrip(sim, [start].concat(path, [{ x: gun.x, y: gun.y }]));
    const gap = Math.min(C.CONVOY_GAP_MAX, C.CONVOY_EVERY + C.CONVOY_SLOW_WAIT * Math.max(0, trip.time - trip.roadTime));
    gun.convoyAt = sim.time + gap; gun.convoyGap = gap; gun.convoyOpen = trip.open; gun.convoyTrack = trip.track;
    sim.convoys.push({ id: sim.nextId++, side: gun.side, gun: gun.id, gunName: gun.name, x: start.x, y: start.y, heading: gun.side === 0 ? 0 : Math.PI, load, to: { x: gun.x, y: gun.y }, path, cell: -1, t0: sim.time });
  }
  // (Brian 12-24) How fast wagons go here, as a share of CONVOY_SPEED: a road is quickest, a worn dirt track next, and open ground
  // slowest of all (hills, forest, marsh and streams slow them further, as they slow everything).
  function trackWorn(sim, x, y) { const wear = trackWear(sim, x, y); return wear < C.TRACK_WEAR ? 0 : Math.min(1, 0.5 + 0.5 * (wear - C.TRACK_WEAR) / (C.TRACK_FULL - C.TRACK_WEAR)); }
  function convoyPace(sim, x, y, dirX, dirY) {
    if (onRoad(sim, x, y)) return C.ROAD_SPEED;
    const ground = paceAt(sim, x, y, dirX, dirY, true) / trackPace(sim, x, y);
    return ground * (C.CONVOY_OPEN_PACE + (C.CONVOY_TRACK_PACE - C.CONVOY_OPEN_PACE) * trackWorn(sim, x, y));
  }
  // A convoy's trip along a path: seconds it takes, seconds it would take all by road, and how far it goes over open ground and along tracks.
  function convoyTrip(sim, points) {
    let time = 0, roadTime = 0, open = 0, track = 0;
    for (let k = 1; k < points.length; k++) {
      const from = points[k - 1], to = points[k], length = dist(from.x, from.y, to.x, to.y); if (length < 1) continue;
      const dirX = (to.x - from.x) / length, dirY = (to.y - from.y) / length, steps = Math.ceil(length / 30), piece = length / steps;
      for (let s = 0; s < steps; s++) {
        const x = from.x + dirX * piece * (s + 0.5), y = from.y + dirY * piece * (s + 0.5), pace = convoyPace(sim, x, y, dirX, dirY);
        time += piece / (C.CONVOY_SPEED * pace); roadTime += piece / (C.CONVOY_SPEED * C.ROAD_SPEED);
        if (!onRoad(sim, x, y)) { if (trackWorn(sim, x, y) > 0) track += piece; else open += piece; }
      }
    }
    return { time, roadTime, open, track };
  }
  function updateConvoys(sim, dt) {
    const track = sim.track;
    for (let i = sim.convoys.length - 1; i >= 0; i--) {
      const convoy = sim.convoys[i], gun = gunById(sim, convoy.gun);
      if (!gun) { sim.convoys.splice(i, 1); continue; }           // its battery is gone: the wagons turn back
      // The battery has moved: find the way to where it is now.
      if (dist(gun.x, gun.y, convoy.to.x, convoy.to.y) > 120 && (!convoy.rerouteAt || sim.time - convoy.rerouteAt > 3)) { convoy.rerouteAt = sim.time; convoy.to = { x: gun.x, y: gun.y }; convoy.path = route(sim, convoy.x, convoy.y, gun.x, gun.y); }
      if (enemyClear(sim, convoy.side, convoy.x, convoy.y, true) < C.INTERCEPT) {
        sim.convoys.splice(i, 1);
        sim.corpses.push({ x: convoy.x, y: convoy.y, side: convoy.side, t: sim.time });
        sim.events.push({ t: sim.time, side: convoy.side, x: convoy.x, y: convoy.y, text: 'a shell convoy for ' + convoy.gunName + ' ran into the enemy and was destroyed' });
        continue;
      }
      let waypoint = convoy.path && convoy.path.length ? convoy.path[0] : gun, dx = waypoint.x - convoy.x, dy = waypoint.y - convoy.y, length = Math.hypot(dx, dy);
      if (length < 8 && convoy.path && convoy.path.length) { convoy.path.shift(); waypoint = convoy.path.length ? convoy.path[0] : gun; dx = waypoint.x - convoy.x; dy = waypoint.y - convoy.y; length = Math.hypot(dx, dy); }
      if (dist(convoy.x, convoy.y, gun.x, gun.y) < 22) { gun.ammo = Math.min(C.GUN_AMMO, gun.ammo + convoy.load); gun.lastConvoy = sim.time; sim.convoys.splice(i, 1); continue; }
      if (length < 1) { convoy.path = []; continue; }
      const dirX = dx / length, dirY = dy / length, pace = convoyPace(sim, convoy.x, convoy.y, dirX, dirY), step = C.CONVOY_SPEED * pace * dt;
      convoy.open = !onRoad(sim, convoy.x, convoy.y) && !trackWorn(sim, convoy.x, convoy.y);   // crawling over open ground: easy prey from the air
      convoy.x += dirX * Math.min(step, length); convoy.y += dirY * Math.min(step, length); convoy.heading = Math.atan2(dirY, dirX);
      // Wear the ground: every square entered off the roads gets a little more worn.
      const col = Math.floor(convoy.x / track.st), row = Math.floor(convoy.y / track.st), squareHere = row * track.nx + col;
      let cell = squareHere;
      if (cell !== convoy.cell && col >= 0 && row >= 0 && col < track.nx && row < track.ny) {
        const prevCell = convoy.offCell; convoy.cell = squareHere; convoy.offCell = -1;
        if (!onRoad(sim, convoy.x, convoy.y)) {
          // (12-08, playtest 11) Wagons passing beside a worn track keep to it: the wear goes on the track next door rather than
          // starting a new one alongside, so the web of tracks stops spreading every time a battery shifts a little.
          if (track.w[cell] < C.TRACK_WEAR) {
            let bestCell = -1, bestWear = C.TRACK_WEAR - 1;
            for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
              const nc = col + di, nr = row + dj; if ((!di && !dj) || nc < 0 || nr < 0 || nc >= track.nx || nr >= track.ny) continue;
              const other = nr * track.nx + nc; if (other !== prevCell && track.w[other] > bestWear) { bestWear = track.w[other]; bestCell = other; }
            }
            if (bestCell >= 0) cell = bestCell;
          }
          if (track.w[cell] === 0) track.cells.push(cell);
          track.w[cell] += 1; track.dx[cell] += dirX; track.dy[cell] += dirY; track.px[cell] += cell === squareHere ? convoy.x : (cell % track.nx + 0.5) * track.st; track.py[cell] += cell === squareHere ? convoy.y : ((cell / track.nx | 0) + 0.5) * track.st;   // where the wagons really went through it
          if (prevCell != null && prevCell >= 0 && prevCell !== cell) track.next[prevCell] = cell;                     // the track runs on from the square before
          convoy.offCell = cell;
        }
      }
    }
  }
  // Repairs: a battery left alone (not shelled or shot at for a while) with supplies getting through is mended by its
  // crews, slowly, and more slowly still while it keeps firing. Engineers of its side standing by speed it up a lot.
  // gun.repair says what is happening, for the panel: 'resting', 'firing', 'engineers', or why not.
  function repairGun(sim, gun, dt) {
    if (gun.hp >= C.GUN_HP) { gun.repair = null; return; }
    const quiet = sim.time - Math.max(gun.shelled || -999, gun.rifled || -999);
    if (quiet < C.GUN_REPAIR_QUIET) { gun.repair = 'under fire'; return; }
    const supply = gun.supply == null ? 1 : gun.supply;
    if (supply <= 0) { gun.repair = 'no supply'; return; }
    const engineers = sim.armies.some(army => army.alive && army.engineer && army.side === gun.side && !army.firing && !army.rout && dist(army.x, army.y, gun.x, gun.y) < C.GUN_REPAIR_ENG_RANGE);
    const firing = gun.firing && gun.state === 'deployed';
    gun.repair = engineers ? 'engineers' : firing ? 'firing' : 'resting';
    gun.hp = Math.min(C.GUN_HP, gun.hp + C.GUN_HP / C.GUN_REPAIR_TIME * dt * Math.min(1, supply) * (firing ? C.GUN_REPAIR_FIRING : 1) * (engineers ? C.GUN_REPAIR_ENG : 1));
  }
  function updateGuns(sim, dt) {
    for (let i = sim.shells.length - 1; i >= 0; i--) if (sim.shells[i].t1 <= sim.time) { const shell = sim.shells[i]; sim.shells.splice(i, 1); burst(sim, shell); }
    for (const gun of sim.guns) if (gun.alive) repairGun(sim, gun, dt);
    for (const army of sim.armies) army.gunShots = [];
    for (const gun of sim.guns) if (gun.alive) {
      // (12-08, playtest 13) Enemy infantry closing with nothing between: the battery limbers up and pulls back on its own.
      if ((gun.state === 'deployed' || gun.state === 'setup' || (gun.state === 'limbered' && !gun.order)) && sim.time - (gun.threatAt || -99) > 0.5) {
        gun.threatAt = sim.time;
        const threat = gunThreat(sim, gun, C.GUN_DANGER);
        if (threat) {
          let dx = gun.x - threat.point.x, dy = gun.y - threat.point.y; const length = Math.hypot(dx, dy) || 1; dx /= length; dy /= length;
          const home = gun.side === 0 ? -1 : 1; if (dx * home < 0.3) { dx = dx * 0.5 + home * 0.7; dy *= 0.7; }
          const x = clamp(gun.x + dx * C.GUN_PULLBACK, 60, C.W - 60), y = clamp(gun.y + dy * C.GUN_PULLBACK, 60, C.H - 60);
          planDrop(sim, gun.id); gun.aim = null;
          gunMove(sim, gun, x, y, true);
          if (sim.time - (gun.toldPullback || -99) > 20) { gun.toldPullback = sim.time; sim.events.push({ t: sim.time, side: gun.side, big: true, x: gun.x, y: gun.y, text: 'enemy infantry within ' + Math.round(threat.distance) + ' of ' + gun.name + ': it is limbering up and pulling back' }); }
        }
      }
      // Enemy troops within rifle range shoot the gun crews down.
      gun.underFire = 0; let overrun = null;
      for (const army of sim.armies) if (army.alive && army.side !== gun.side && army.body.length && !(army.charge && army.charge.phase === 'retreat')) {
        let r = Infinity, fromPoint = null; for (const point of army.body) { const distance = dist(gun.x, gun.y, point.x, point.y); if (distance < r) { r = distance; fromPoint = point; } }
        if (r > C.FIRE) continue;
        const firepower = (army.mode === 'line' ? 0.25 + 0.75 * army.formed : C.COLUMN_FIRE) * (1 - C.SUPP_FIRE * (army.suppression || 0));
        gun.hp -= C.GUN_RIFLE * army.dots.length * firepower * gunHillShelter(sim, gun, fromPoint.x, fromPoint.y) * dt; gun.underFire++; gun.rifled = sim.time; gun.lastHitBy = { unit: army, kind: 'army' };
        army.gunShots.push({ id: gun.id, s: fromPoint, t: { x: gun.x, y: gun.y } });      // for the picture: who is shooting at which battery
        if (r < C.GUN_OVERRUN) overrun = army;
      }
      // Infantry in among the guns takes them: no battery survives being walked over.
      if (overrun && gun.hp > 0) {
        gun.alive = false; gun.hp = 0; gun.order = null; tallyLoss(sim, gun.side, 'guns'); credit(sim, overrun, 'army', 'guns');
        sim.events.push({ t: sim.time, side: gun.side, text: gun.name + ' has been overrun by enemy infantry', big: true });
        continue;
      }
      if (gun.hp <= 0) {
        gun.alive = false; gun.hp = 0; gun.order = null; tallyLoss(sim, gun.side, 'guns'); if (gun.lastHitBy) credit(sim, gun.lastHitBy.unit, gun.lastHitBy.kind, 'guns');
        sim.events.push({ t: sim.time, side: gun.side, text: gun.name + ' has been destroyed', big: true });
        continue;
      }
      // Shells come up the supply roads like reinforcements: a road an enemy army sits on brings none.
      if (!gun.supplyAt || sim.time - gun.supplyAt > 1) { gun.supplyAt = sim.time; gun.supply = supplyAt(sim, gun.side, gun.x, gun.y).share; }
      sendConvoy(sim, gun);
      if (gun.state === 'setup' || gun.state === 'packing') {
        gun.t -= dt;
        if (gun.t <= 0) {
          gun.state = gun.state === 'setup' ? 'deployed' : 'limbered'; gun.t = 0; gun.reload = Math.max(gun.reload, 1.5);
          if (gun.state === 'limbered' && gun.next) { const nextMove = gun.next; gun.next = null; gunMove(sim, gun, nextMove.x, nextMove.y, nextMove.deploy); }
        }
      } else if (gun.state === 'limbered' && gun.order) {
        const order = gun.order;
        let waypoint = order.path && order.path.length ? order.path[0] : order;
        let dx = waypoint.x - gun.x, dy = waypoint.y - gun.y, length = Math.hypot(dx, dy);
        if (length < 6 && order.path && order.path.length) { order.path.shift(); waypoint = order.path.length ? order.path[0] : order; dx = waypoint.x - gun.x; dy = waypoint.y - gun.y; length = Math.hypot(dx, dy); }
        if (length < 6) { gun.order = null; if (order.deploy) gunDeploy(sim, gun); }
        else {
          const dirX = dx / length, dirY = dy / length, step = C.GUN_SPEED * paceAt(sim, gun.x, gun.y, dirX, dirY, true) * dt;
          const newX = gun.x + dirX * Math.min(step, length), newY = gun.y + dirY * Math.min(step, length);
          const clearNow = enemyClear(sim, gun.side, gun.x, gun.y), clearNext = enemyClear(sim, gun.side, newX, newY);
          // A battery never pushes into or through the enemy's line: it stops short and waits for orders.
          const threat = clearNext < clearNow && clearNext < C.GUN_DANGER ? gunThreat(sim, { x: newX, y: newY, side: gun.side }, C.GUN_DANGER) : null;
          if (threat) { gun.order = null; gun.blocked = sim.time; sim.events.push({ t: sim.time, side: gun.side, big: gun.side === 0, x: gun.x, y: gun.y, text: gun.name + ' halted short of enemy infantry (' + threat.army.name + ' ahead)' }); }
          else if (clearNext < C.GUN_CLEAR && clearNext < clearNow) { gun.order = null; gun.blocked = sim.time; sim.events.push({ t: sim.time, side: gun.side, text: gun.name + ' halted: the enemy line is in the way' }); }
          else if (!gunGround(sim, newX, newY) && gunGround(sim, gun.x, gun.y)) {
            // (12-19) Off the road on a mountain slope (sim/mountains.js): guns go only by road or mule track.
            if (sim.time - (gun.rerouteAt || -99) > 3) { gun.rerouteAt = sim.time; order.path = route(sim, gun.x, gun.y, order.x, order.y, true); } else gun.order = null;
          }
          else if (waterBlocked(sim, newX, newY)) {
            // A river in the way (a bridge went down): find another way, or stop at the bank.
            if (sim.time - (gun.rerouteAt || -99) > 3) { gun.rerouteAt = sim.time; order.path = route(sim, gun.x, gun.y, order.x, order.y, true); } else gun.order = null;
          }
          else { gun.x = newX; gun.y = newY; gun.heading = Math.atan2(dirY, dirX); }
        }
      } else if (gun.state === 'deployed') {
        gun.reload -= dt;
        updateStorm(sim, gun); gun.stormNow = storming(sim, gun);
        const stormRate = gun.stormNow ? C.STORM_RELOAD : 1;
        // A battery in a planned offensive does what the plan says: hold its fire to stock shells, or shell the stretch.
        const planAim = planGunAim(sim, gun);
        if (planAim) {
          const plan = planAim.plan;
          // The last seconds before zero hour: every plan battery with the shells for it fires a storm of steel.
          if (plan.phase === 'barrage' && !plan.held && plan.zero != null && plan.zero - sim.time <= C.STORM_TIME && !gun.stormNow && !cantStorm(sim, gun)) { gunStorm(sim, gun); gun.stormNow = true; }
          gun.laid += dt; gun.planFire = planAim.hold ? 'hold' : plan.phase;
          let spot = planAim.pt || (planAim.aim ? aimAt(sim, gun, planAim.aim) : null);
          if (spot && !gunReach(sim, gun, spot.x, spot.y)) spot = null;
          gun.target = planAim.aim || null; gun.firing = !!spot && gun.ammo >= 1;
          if (spot && gun.reload <= 0 && gun.ammo >= 1) {
            fireGun(sim, gun, spot); gun.ammo -= 1; plan.shells++;
            gun.reload = gunReload(gun) * (gun.stormNow ? C.STORM_RELOAD : planAim.fast ? C.PLAN_DRUMFIRE : 1) * (plan.held ? C.PLAN_HOLD_RELOAD : 1);
            sim.shells[sim.shells.length - 1].plan = plan.id;
          }
          continue;
        }
        gun.planFire = null;
        let point = gun.aim ? aimAt(sim, gun, gun.aim) : null;
        if (gun.aim && !point && gun.aim.x == null) {
          const gone = gun.aim.gun != null ? !gunById(sim, gun.aim.gun) : gun.aim.train != null ? !trainById(sim, gun.aim.train) : !armyById(sim, gun.aim.army);
          if (gone) gun.aim = null;                               // its target is destroyed: back to its own choice
        }
        if (!point && !gun.aim) { const picked = pickTarget(sim, gun); gun.target = picked; if (picked) point = aimAt(sim, gun, picked); }
        else gun.target = gun.aim;
        gun.laid += dt;
        gun.firing = !!point && gun.ammo >= 1;
        if (point && gun.reload <= 0 && gun.ammo >= 1) { fireGun(sim, gun, point); gun.ammo -= 1; gun.reload = gunReload(gun) * stormRate * (gun.underFire ? C.GUN_UNDER_RIFLES : 1); }
      }
    }
  }
