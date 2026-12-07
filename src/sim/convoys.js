  // FILE sim/convoys.js : shell convoys that keep the guns supplied, and per-tick gun updates.
  /* ---------- shell convoys ---------- */
  // A battery's shells come up from its side's base by wagon: one convoy every CONVOY_EVERY s while it has room,
  // along an open road and then across country to wherever the battery stands. A convoy that runs into the
  // enemy is lost. Where convoys keep passing they wear a dirt track into the ground.
  function sendConvoy(sim, g) {
    if (sim.time < (g.convoyAt || 0)) return;
    const coming = sim.convoys.filter(c => c.gun === g.id).reduce((n, c) => n + c.load, 0);
    if (g.ammo + coming >= C.GUN_AMMO - 1) return;
    g.convoyAt = sim.time + C.CONVOY_EVERY;
    const open = sim.roads.filter(r => !roadBlocked(sim, r, g));
    if (!open.length) return;                                  // every road cut: nothing gets through
    const load = Math.max(1, Math.round(C.CONVOY_LOAD * open.length / sim.roads.length * railBonus(sim, g.side)));
    const x0 = g.side === 0 ? 8 : C.W - 8;
    // The open road whose head is nearest the battery.
    const r = open.slice().sort((p, q) => Math.abs(roadY(p, g.x) - g.y) - Math.abs(roadY(q, g.x) - g.y))[0];
    const y0 = roadY(r, x0);
    sim.convoys.push({ id: sim.nextId++, side: g.side, gun: g.id, gunName: g.name, x: x0, y: y0, heading: g.side === 0 ? 0 : Math.PI, load, to: { x: g.x, y: g.y }, path: route(sim, x0, y0, g.x, g.y), cell: -1, t0: sim.time });
  }
  function updateConvoys(sim, dt) {
    const T = sim.track;
    for (let i = sim.convoys.length - 1; i >= 0; i--) {
      const c = sim.convoys[i], g = gunById(sim, c.gun);
      if (!g) { sim.convoys.splice(i, 1); continue; }           // its battery is gone: the wagons turn back
      // The battery has moved: find the way to where it is now.
      if (dist(g.x, g.y, c.to.x, c.to.y) > 120 && (!c.rerouteAt || sim.time - c.rerouteAt > 3)) { c.rerouteAt = sim.time; c.to = { x: g.x, y: g.y }; c.path = route(sim, c.x, c.y, g.x, g.y); }
      if (enemyClear(sim, c.side, c.x, c.y, true) < C.INTERCEPT) {
        sim.convoys.splice(i, 1);
        sim.corpses.push({ x: c.x, y: c.y, side: c.side, t: sim.time });
        sim.events.push({ t: sim.time, side: c.side, x: c.x, y: c.y, text: 'a shell convoy for ' + c.gunName + ' ran into the enemy and was destroyed' });
        continue;
      }
      let w = c.path && c.path.length ? c.path[0] : g, dx = w.x - c.x, dy = w.y - c.y, L = Math.hypot(dx, dy);
      if (L < 8 && c.path && c.path.length) { c.path.shift(); w = c.path.length ? c.path[0] : g; dx = w.x - c.x; dy = w.y - c.y; L = Math.hypot(dx, dy); }
      if (dist(c.x, c.y, g.x, g.y) < 22) { g.ammo = Math.min(C.GUN_AMMO, g.ammo + c.load); g.lastConvoy = sim.time; sim.convoys.splice(i, 1); continue; }
      if (L < 1) { c.path = []; continue; }
      const ux = dx / L, uy = dy / L, v = C.CONVOY_SPEED * paceAt(sim, c.x, c.y, ux, uy, true) * dt;
      c.x += ux * Math.min(v, L); c.y += uy * Math.min(v, L); c.heading = Math.atan2(uy, ux);
      // Wear the ground: every square entered off the roads gets a little more worn.
      const ci = Math.floor(c.x / T.st), cj = Math.floor(c.y / T.st), k = cj * T.nx + ci;
      if (k !== c.cell && ci >= 0 && cj >= 0 && ci < T.nx && cj < T.ny) {
        const was = c.offCell; c.cell = k; c.offCell = -1;
        if (!onRoad(sim, c.x, c.y)) {
          if (T.w[k] === 0) T.cells.push(k);
          T.w[k] += 1; T.dx[k] += ux; T.dy[k] += uy; T.px[k] += c.x; T.py[k] += c.y;   // where the wagons really went through it
          if (was != null && was >= 0 && was !== k) T.next[was] = k;                     // the track runs on from the square before
          c.offCell = k;
        }
      }
    }
  }
  function updateGuns(sim, dt) {
    for (let i = sim.shells.length - 1; i >= 0; i--) if (sim.shells[i].t1 <= sim.time) { const s = sim.shells[i]; sim.shells.splice(i, 1); burst(sim, s); }
    for (const a of sim.armies) a.gunShots = [];
    for (const g of sim.guns) if (g.alive) {
      // Enemy troops within rifle range shoot the gun crews down.
      g.underFire = 0; let overrun = null;
      for (const a of sim.armies) if (a.alive && a.side !== g.side && a.body.length && !(a.charge && a.charge.phase === 'retreat')) {
        let r = Infinity, from = null; for (const p of a.body) { const d = dist(g.x, g.y, p.x, p.y); if (d < r) { r = d; from = p; } }
        if (r > C.FIRE) continue;
        const eff = (a.mode === 'line' ? 0.25 + 0.75 * a.formed : C.COLUMN_FIRE) * (1 - C.SUPP_FIRE * (a.supp || 0));
        g.hp -= C.GUN_RIFLE * a.dots.length * eff * dt; g.underFire++;
        a.gunShots.push({ id: g.id, s: from, t: { x: g.x, y: g.y } });      // for the picture: who is shooting at which battery
        if (r < C.GUN_OVERRUN) overrun = a;
      }
      // Infantry in among the guns takes them: no battery survives being walked over.
      if (overrun && g.hp > 0) {
        g.alive = false; g.hp = 0; g.order = null;
        sim.events.push({ t: sim.time, side: g.side, text: g.name + ' has been overrun by enemy infantry', big: true });
        continue;
      }
      if (g.hp <= 0) {
        g.alive = false; g.hp = 0; g.order = null;
        sim.events.push({ t: sim.time, side: g.side, text: g.name + ' has been destroyed', big: true });
        continue;
      }
      // Shells come up the supply roads like reinforcements: a road an enemy army sits on brings none.
      if (!g.supplyAt || sim.time - g.supplyAt > 1) { g.supplyAt = sim.time; g.supply = sim.roads.filter(r => !roadBlocked(sim, r, g)).length / sim.roads.length; }
      sendConvoy(sim, g);
      if (g.state === 'setup' || g.state === 'packing') {
        g.t -= dt;
        if (g.t <= 0) {
          g.state = g.state === 'setup' ? 'deployed' : 'limbered'; g.t = 0; g.reload = Math.max(g.reload, 1.5);
          if (g.state === 'limbered' && g.next) { const n = g.next; g.next = null; gunMove(sim, g, n.x, n.y, n.deploy); }
        }
      } else if (g.state === 'limbered' && g.order) {
        const o = g.order;
        let w = o.path && o.path.length ? o.path[0] : o;
        let dx = w.x - g.x, dy = w.y - g.y, L = Math.hypot(dx, dy);
        if (L < 6 && o.path && o.path.length) { o.path.shift(); w = o.path.length ? o.path[0] : o; dx = w.x - g.x; dy = w.y - g.y; L = Math.hypot(dx, dy); }
        if (L < 6) { g.order = null; if (o.deploy) gunDeploy(sim, g); }
        else {
          const ux = dx / L, uy = dy / L, v = C.GUN_SPEED * paceAt(sim, g.x, g.y, ux, uy, true) * dt;
          const nx = g.x + ux * Math.min(v, L), ny = g.y + uy * Math.min(v, L);
          const now = enemyClear(sim, g.side, g.x, g.y), next = enemyClear(sim, g.side, nx, ny);
          // A battery never pushes into or through the enemy's line: it stops short and waits for orders.
          if (next < C.GUN_CLEAR && next < now) { g.order = null; g.blocked = sim.time; sim.events.push({ t: sim.time, side: g.side, text: g.name + ' halted: the enemy line is in the way' }); }
          else { g.x = nx; g.y = ny; g.heading = Math.atan2(uy, ux); }
        }
      } else if (g.state === 'deployed') {
        g.reload -= dt;
        // A battery in a planned offensive does what the plan says: hold its fire to stock shells, or shell the stretch.
        const pa = planGunAim(sim, g);
        if (pa) {
          const pl = pa.plan;
          g.laid += dt; g.planFire = pa.hold ? 'hold' : pl.phase;
          let q = pa.pt || (pa.aim ? aimAt(sim, g, pa.aim) : null);
          if (q && !gunReach(g, q.x, q.y)) q = null;
          g.target = pa.aim || null; g.firing = !!q && g.ammo >= 1;
          if (q && g.reload <= 0 && g.ammo >= 1) {
            fireGun(sim, g, q); g.ammo -= 1; pl.shells++;
            g.reload = gunReload(g) * (pa.fast ? C.PLAN_DRUMFIRE : 1) * (pl.held ? C.PLAN_HOLD_RELOAD : 1);
            sim.shells[sim.shells.length - 1].plan = pl.id;
          }
          continue;
        }
        g.planFire = null;
        let p = g.aim ? aimAt(sim, g, g.aim) : null;
        if (g.aim && !p && g.aim.x == null) {
          const gone = g.aim.gun != null ? !gunById(sim, g.aim.gun) : !armyById(sim, g.aim.army);
          if (gone) g.aim = null;                               // its target is destroyed: back to its own choice
        }
        if (!p && !g.aim) { const t = pickTarget(sim, g); g.target = t; if (t) p = aimAt(sim, g, t); }
        else g.target = g.aim;
        g.laid += dt;
        g.firing = !!p && g.ammo >= 1;
        if (p && g.reload <= 0 && g.ammo >= 1) { fireGun(sim, g, p); g.ammo -= 1; g.reload = gunReload(g); }
      }
    }
  }
