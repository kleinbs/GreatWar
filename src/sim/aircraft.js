  // FILE sim/aircraft.js : scouts and fighters: launching, orders, circling, dogfights, repair.
  /* ---------- aircraft ---------- */

  // Aircraft are based off the map, behind each side's own edge. They fly on from there and leave that way for repairs.
  const airfield = (sim, side) => ({ x: side === 0 ? -70 : C.W + 70, y: C.H / 2 });
  function buyPlane(sim, side, kind) {
    const T = kind === 'scout' ? C.SCOUT : C.FIGHTER, f = airfield(sim, side);
    const n = sim.planes.filter(p => p.side === side && p.kind === kind).length + 1;
    const p = { id: sim.nextId++, plane: true, kind, side, name: ordinal(n) + (kind === 'scout' ? ' Scout' : ' Fighter'), x: f.x, y: f.y, heading: side === 0 ? 0 : Math.PI,
      hp: T.hp, state: 'landed', order: null, next: null, target: null, alive: true, firing: false, ai: {} };
    sim.planes.push(p);
    sim.planesBought[side]++;
    sim.events.push({ t: sim.time, side, text: p.name + ' is ready to fly' });
    return p;
  }
  // Send an aircraft somewhere. It circles there until told otherwise. One still under repair goes when repaired.
  function planeTo(sim, p, x, y) {
    if (!p.alive) return false;
    x = clamp(x, 60, C.W - 60); y = clamp(y, 60, C.H - 60);
    const T = p.kind === 'scout' ? C.SCOUT : C.FIGHTER;
    if (p.state === 'landed' && p.hp < T.hp) { p.next = { x, y }; return true; }
    p.state = 'air'; p.order = { x, y }; p.next = null; return true;
  }
  function planeHome(sim, p) { if (!p.alive || p.state === 'landed') return false; p.state = 'returning'; p.target = null; return true; }
  function updatePlanes(sim, dt) {
    for (const p of sim.planes) if (p.alive) { p.firing = false; p.hit = false; }
    for (const p of sim.planes) if (p.alive) {
      const T = p.kind === 'scout' ? C.SCOUT : C.FIGHTER, home = airfield(sim, p.side);
      if (p.state === 'landed') {
        p.x = home.x; p.y = home.y; p.target = null;
        p.hp = Math.min(T.hp, p.hp + T.hp * dt / C.PLANE_REPAIR);
        if (p.hp >= T.hp && p.next) { const n = p.next; p.next = null; planeTo(sim, p, n.x, n.y); }
        continue;
      }
      if (p.state === 'air' && p.hp < T.hp * C.PLANE_LOW) { p.state = 'returning'; p.target = null; sim.events.push({ t: sim.time, side: p.side, text: p.name + ' is badly hit and heading home' }); }
      // Enemy aircraft in sight: a fighter goes after the nearest; a scout only takes pot shots at anything close.
      let foe = null, fd = Infinity;
      for (const q of sim.planes) if (q.alive && q.side !== p.side && q.state !== 'landed' && q.x > 0 && q.y > 0 && q.x < C.W && q.y < C.H) { const d = dist(p.x, p.y, q.x, q.y); if (d < fd) { fd = d; foe = q; } }
      const sight = p.kind === 'scout' ? C.VIS_SCOUT : C.VIS_FIGHTER;
      p.target = p.kind === 'fighter' && p.state === 'air' && foe && fd < sight ? foe.id : null;
      let want;
      if (p.state === 'returning') {
        want = Math.atan2(home.y - p.y, home.x - p.x);
        if (dist(p.x, p.y, home.x, home.y) < 30) { p.state = 'landed'; p.order = null; sim.events.push({ t: sim.time, side: p.side, text: p.name + ' has landed for repairs' }); continue; }
      } else if (p.target) {
        // Lead the target a little.
        const lead = fd / T.speed * 0.5 * (foe.kind === 'scout' ? C.SCOUT : C.FIGHTER).speed, tx = foe.x + Math.cos(foe.heading) * lead, ty = foe.y + Math.sin(foe.heading) * lead;
        want = Math.atan2(ty - p.y, tx - p.x);
      } else if (p.order) {
        const o = p.order, d = dist(p.x, p.y, o.x, o.y), toC = Math.atan2(o.y - p.y, o.x - p.x);
        // Far off: fly straight there. Near: fly round the circle, steering in or out to hold its radius.
        want = d > C.ORBIT * 1.6 ? toC : toC - Math.PI / 2 + clamp((d - C.ORBIT) / C.ORBIT, -0.6, 0.6) * 1.2;
      } else want = p.heading;
      // Near the edge of the map an aircraft turns back in, whatever it is chasing, so a dogfight cannot
      // pin it in a corner. (One going home for repairs is let out.)
      if (p.state !== 'returning') {
        const m = 70, out = p.x < m || p.y < m || p.x > C.W - m || p.y > C.H - m;
        if (out) { p.edge = sim.time; }
        if (sim.time - (p.edge === undefined ? -99 : p.edge) < 1.2) want = Math.atan2(clamp(p.y, 300, C.H - 300) - p.y, clamp(p.x, 300, C.W - 300) - p.x);
      }
      // Aircraft of one side keep out of each other's way instead of flying stacked on top of one another.
      for (const q of sim.planes) if (q !== p && q.alive && q.side === p.side && q.state !== 'landed') {
        const d = dist(p.x, p.y, q.x, q.y);
        if (d < 55) { const away = d > 0.5 ? Math.atan2(p.y - q.y, p.x - q.x) : p.heading + (p.id > q.id ? 1.5 : -1.5); want += clamp(Math.atan2(Math.sin(away - want), Math.cos(away - want)), -0.9, 0.9) * (1 - d / 55); }
      }
      p.heading = turnToward(p.heading, want, T.turn * dt);
      const sp = T.speed * (p.state === 'returning' ? 1.2 : 1) * (1 - 0.06 * (p.id % 3));   // a damaged aircraft heading home dives for it at full throttle; no two fly at quite the same speed
      p.x = clamp(p.x + Math.cos(p.heading) * sp * dt, -90, C.W + 90); p.y = clamp(p.y + Math.sin(p.heading) * sp * dt, 10, C.H - 10);
      // Shooting.
      if (foe && fd < T.range && (p.state === 'air' || p.kind === 'scout')) {
        const ang = Math.cos(Math.atan2(foe.y - p.y, foe.x - p.x) - p.heading);
        if (ang >= T.arc) { foe.hp -= T.dps * dt; foe.hit = true; foe.shotBy = p.id; p.firing = true; p.firingAt = foe.id; }
      }
    }
    for (const p of sim.planes) if (p.alive && p.hp <= 0) {
      p.alive = false; p.hp = 0;
      sim.events.push({ t: sim.time, side: p.side, text: p.name + ' has been shot down', big: true });
      sim.impacts.push({ x: p.x, y: p.y, t: sim.time, r: 20, crash: true });
    }
  }

