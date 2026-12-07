  // FILE sim/army-update.js : each army's per-tick state: contact, deploying, digging, marching, linking up with friends, moving its dots.
  function nearestEnemyAnywhere(sim, a) {
    let best = null, bd = Infinity;
    for (const o of sim.armies) if (o.alive && o.side !== a.side) {
      const d = dist(a.x, a.y, o.x, o.y); if (d < bd) { bd = d; best = o; }
    }
    return best;
  }

  /* ---------- one tick ---------- */

  function turnToward(cur, want, max) {
    let d = want - cur;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    return cur + clamp(d, -max, max);
  }

  // A deployed line with no orders shuffles sideways until its end meets the end of the
  // nearest friendly line: gaps close, and lines standing on top of each other move apart.
  function linkUp(sim, a, dt, v) {
    const rxa = -Math.sin(a.facing), rya = Math.cos(a.facing);
    let best = null, bestGap = C.LINK_RANGE, bestDelta = 0, bx = 0, by = 0;
    for (const b of sim.armies) {
      if (!b.alive || b === a || b.side !== a.side || b.mode !== 'line' || b.charge) continue;
      if (Math.cos(a.facing - b.facing) < 0.3) continue;      // facing different ways: not one front
      const fx = Math.cos(b.facing), fy = Math.sin(b.facing), rx = -fy, ry = fx;
      const s = (a.x - b.x) * rx + (a.y - b.y) * ry, f = (a.x - b.x) * fx + (a.y - b.y) * fy;
      if (Math.abs(f) > 320) continue;
      const side = s > 0 ? 1 : s < 0 ? -1 : (a.id > b.id ? 1 : -1);
      const want = b.width / 2 + a.width / 2 * Math.abs(rxa * rx + rya * ry) + 6;
      const gap = Math.abs(s) - want;                          // negative means overlapping
      if (gap < bestGap) { bestGap = gap; best = b; bestDelta = side * want - s; bx = rx; by = ry; }
    }
    if (!best || Math.abs(bestDelta) < 4) return;
    const step = Math.min(Math.abs(bestDelta), v * C.LINE_ADV * dt) * Math.sign(bestDelta);
    const nx = clamp(a.x + bx * step, 20, C.W - 20), ny = clamp(a.y + by * step, 20, C.H - 20);
    // Never shuffle into the enemy.
    for (const k of [-0.5, 0, 0.5]) {
      const ox = rxa * a.width * k, oy = rya * a.width * k;
      const c1 = enemyClear(sim, a.side, nx + ox, ny + oy);
      if (c1 < C.MIN_GAP && c1 < enemyClear(sim, a.side, a.x + ox, a.y + oy)) return;
    }
    a.x = nx; a.y = ny;
  }

  // Slide a line back inside the map if either end hangs over the edge.
  function keepOnMap(a) {
    if (a.entering) { if (a.x > 40 && a.x < C.W - 40) a.entering = false; else return; }    // still marching on from off the map
    const rx = -Math.sin(a.facing), ry = Math.cos(a.facing), m = 12;
    a.width = Math.min(a.width, Math.abs(rx) > 0.02 ? (C.W - 2 * m) / Math.abs(rx) : Infinity, Math.abs(ry) > 0.02 ? (C.H - 2 * m) / Math.abs(ry) : Infinity);
    const hx = Math.abs(rx) * a.width / 2, hy = Math.abs(ry) * a.width / 2;
    a.x = clamp(a.x, m + hx, C.W - m - hx); a.y = clamp(a.y, m + hy, C.H - m - hy);
  }

  function updateState(sim, a, dt) {
    const e = a.near, d = a.nearDist;
    // The ground sets the pace: taken from the way the army moved last tick.
    { const mx = a.x - (a.px === undefined ? a.x : a.px), my = a.y - (a.py === undefined ? a.y : a.py), m = Math.hypot(mx, my);
      if (m > 0.01) a.pace = paceAt(sim, a.x, a.y, mx / m, my / m, a.mode === 'column' && !!a.order);
      else if (a.mode === 'column' && a.order) { const w = a.order.path && a.order.path[0] || a.order, L = Math.hypot(w.x - a.x, w.y - a.y) || 1; a.pace = paceAt(sim, a.x, a.y, (w.x - a.x) / L, (w.y - a.y) / L, true); }
      else a.pace = 1;
      a.px = a.x; a.py = a.y; }
    const v = speedOf(a.dots.length) * (a.pace || 1);
    if (a.rout) {
      // Cohesion comes back with time, or on getting near where it was running to.
      const r = a.rout;
      if (sim.time >= r.until || !a.order || a.mode !== 'column' || dist(a.x, a.y, r.x, r.y) < C.ROUT_NEAR) {
        a.rout = null;
        if (!r.line) { a.order = null; a.withdraw = false; }       // at a fall-back line it carries on and digs in
        sim.events.push({ t: sim.time, side: a.side, text: a.name + ' has rallied and takes orders again', x: a.x, y: a.y });
      }
    }
    if (a.mode === 'column') {
      if (a.rout) a.withdraw = true;
      else if (a.withdraw && (!e || d > C.CONTACT + 80)) a.withdraw = false;
      // Deploy on contact, or as soon as a deployed enemy line has us in range.
      if (e && !a.withdraw && (d < C.CONTACT || (d < rangeOf(e, a) - 25 && e.mode === 'line'))) { deploy(sim, a, e); return; }
      // An enemy battery close by, moving or not: form line and shoot it. (Not while pulling back from a fight.)
      if (a.gunNear && !a.withdraw && !a.rout && !a.entering && a.gunDist < C.FIRE - 10) {
        const g = a.gunNear, chase = a.order && a.order.gun === g.id ? g.id : a.chase;
        deploy(sim, a, { mode: 'line', x: g.x, y: g.y }); a.chase = chase; return;
      }
      // Ordered to attack a battery: keep after it wherever it goes, for as long as it can be seen.
      if (a.order && a.order.gun != null) {
        const g = gunById(sim, a.order.gun);
        if (!g || !sees(sim, a.side, g)) { a.order.gun = null; }
        else if (dist(g.x, g.y, a.order.x, a.order.y) > 50) { a.order.x = g.x; a.order.y = g.y; a.order.path = route(sim, a.x, a.y, g.x, g.y); }
      }
      if (a.order) {
        // March by the planned route, one point after another; the last point is the destination itself.
        const path = a.order.path, final = !path || path.length <= 1, w = final ? a.order : path[0];
        const dx = w.x - a.x, dy = w.y - a.y, L = Math.hypot(dx, dy);
        if (L <= v * dt + 1 && !final) { a.x = w.x; a.y = w.y; path.shift(); }
        else if (L <= v * dt + 1) { a.x = a.order.x; a.y = a.order.y; const dig = a.order.entrench; a.order = null; if (dig) { a.rout = null; entrench(sim, a, true); return; } }
        else {
          a.heading = Math.atan2(dy, dx);
          const nx = a.x + dx / L * v * dt, ny = a.y + dy / L * v * dt;
          // An enemy formation is a wall: a column cannot march through it.
          const c1 = enemyClear(sim, a.side, nx, ny);
          if (c1 < 60 && c1 < enemyClear(sim, a.side, a.x, a.y)) {
            if (!a.rout) { a.order = null; a.withdraw = false; return; }
            // Running men do not stop at an enemy in the way: they shy away from him and look for another way round.
            const q = a.nearPt || a.near, ex = q ? a.x - q.x : 0, ey = q ? a.y - q.y : 0, E = Math.hypot(ex, ey);
            if (E > 1) { const fx = a.x + ex / E * v * dt, fy = a.y + ey / E * v * dt; if (fx > 40 && fy > 40 && fx < C.W - 40 && fy < C.H - 40 && enemyClear(sim, a.side, fx, fy) >= enemyClear(sim, a.side, a.x, a.y)) { a.x = fx; a.y = fy; } }
            a.order.path = null;                                   // the planned way is shut: straight for home from here
            return;
          }
          a.x = nx; a.y = ny;
        }
        const last = a.trail[a.trail.length - 1];
        if (!last || dist(last.x, last.y, a.x, a.y) >= 5) {
          a.trail.push({ x: a.x, y: a.y });
          const maxPts = Math.ceil(a.dots.length / C.COL_ABREAST) * C.COL_RANK / 5 + 12;
          if (a.trail.length > maxPts) a.trail.splice(0, a.trail.length - maxPts);
        }
      }
      return;
    }
    // --- deployed in line ---
    if (a.charge) { updateCharge(sim, a, dt, v); return; }
    if (a.leaving > 0) {
      a.leaving -= dt;
      if (a.leaving <= 0) { a.leaving = 0; leaveTrench(sim, a); a.entrenched = false; a.dig = 0; unTrench(a); }
      return;
    }
    if (a.entrenched) return;                  // immobile, facing fixed
    if (a.digging) {
      if (a.digAt) {                                   // still walking to where the trench will be
        const dx = a.digAt.x - a.x, dy = a.digAt.y - a.y, L = Math.hypot(dx, dy), step = v * dt;
        const arrive = () => { a.digAt = null; a.laidBody = null; if (a.bend) a.bend = limitBend(sim, a, a.bend); trimFriendly(sim, a); trimEnemy(sim, a); };   // the enemy may have moved up meanwhile
        if (L <= step + 1) { a.x = a.digAt.x; a.y = a.digAt.y; arrive(); }
        else {
          // The enemy is a wall on the way there too: a line that would walk into them stops and digs where it stands.
          const mx = dx / L * step, my = dy / L * step; let blocked = false;
          for (const p of a.body) { const c1 = enemyClear(sim, a.side, p.x + mx, p.y + my, true); if (c1 < 60 && c1 < enemyClear(sim, a.side, p.x, p.y, true)) { blocked = true; break; } }
          if (blocked) arrive(); else { a.x += mx; a.y += my; }
        }
        return;
      }
      if (a.formed > 0.8) a.dig += dt / C.DIG_TIME;   // digging starts once the men are in place
      if (a.dig >= 1) {
        a.dig = 1; a.digging = false; a.entrenched = true;
        if (a.bend) a.bend = limitBend(sim, a, a.bend);
        trimFriendly(sim, a); trimEnemy(sim, a);
        if (!a.redug) sim.events.push({ t: sim.time, side: a.side, text: a.name + ' is entrenched' });   // say it once, not on every reshape
        a.redug = false;
      }
      return;
    }
    // A line left with no orders does not stand in the open trading fire with a trench: it digs in opposite.
    if (!a.order && a.firing && e && e.entrenched && !a.parent && !a.noAutoDig && a.formed > 0.8) {
      a.vsTrench = (a.vsTrench || 0) + dt;
      if (a.vsTrench > C.AUTO_DIG) { a.vsTrench = 0; sim.events.push({ t: sim.time, side: a.side, text: a.name + ' is digging in opposite the enemy trench' }); entrench(sim, a); return; }
    } else a.vsTrench = 0;
    const inContact = e && d < Math.max(C.RELEASE, rangeOf(e, a), rangeOf(a, e));   // in touch as long as either side can shoot
    if (inContact) {
      const p = aimPoint(a, e);
      a.facing = turnToward(a.facing, Math.atan2(p.y - a.y, p.x - a.x), C.LINE_TURN * dt);
    }
    // No enemy troops at hand but a battery in reach: front it. One it was sent to attack that has got
    // out of range is followed.
    if (!inContact && a.gunNear && a.gunDist < C.FIRE + 60) a.facing = turnToward(a.facing, Math.atan2(a.gunNear.y - a.y, a.gunNear.x - a.x), C.LINE_TURN * 2 * dt);
    if (a.chase != null && !a.order) {
      const g = gunById(sim, a.chase);
      if (!g || !sees(sim, a.side, g)) a.chase = null;
      else if (!inContact && a.gunNear === g && a.gunDist > C.FIRE - 30) { if (orderMove(sim, a, g.x, g.y) && a.order) a.order.gun = g.id; }
    }
    const want = desiredWidth(a, inContact ? e : null);
    // If an end of the line is running into an enemy formation, pull that end in.
    let squeezed = false;
    {
      const rx = -Math.sin(a.facing), ry = Math.cos(a.facing);
      for (const sg of [-1, 1]) {
        if (enemyClear(sim, a.side, a.x + rx * sg * a.width / 2, a.y + ry * sg * a.width / 2, true) < 70 && a.width > naturalWidth(a.dots.length) * 0.7) {
          squeezed = true; a.width -= 80 * dt; a.x -= rx * sg * 40 * dt; a.y -= ry * sg * 40 * dt;
        }
      }
    }
    if (!squeezed) a.width += clamp(want - a.width, -C.WIDTH_RATE * dt, C.WIDTH_RATE * dt);
    // An idle line does not stand and watch a neighbour being shot up just out of its range.
    if (!a.order && !a.firing && e && d > rangeOf(a, e) - 10 && d < C.SUPPORT_RANGE + 100 && e.firing) {
      const p = aimPoint(a, e), dx = p.x - a.x, dy = p.y - a.y, L = Math.hypot(dx, dy), step = v * C.LINE_ADV * dt;
      if (L > 1) { a.x += dx / L * step; a.y += dy / L * step; }
    } else if (!a.order && !squeezed) linkUp(sim, a, dt, v);
    keepOnMap(a);
    if (a.order) {
      if (!inContact || a.withdraw) { toColumn(a); return; }
      const dx = a.order.x - a.x, dy = a.order.y - a.y, L = Math.hypot(dx, dy);
      const step = v * C.LINE_ADV * dt;
      if (L <= step + 1 || d < C.MIN_GAP) { const dig = a.order.entrench && L <= step + 1; a.order = null; if (dig) entrench(sim, a, true); }
      else { a.x += dx / L * step; a.y += dy / L * step; }
    }
  }

  function updateDots(a, dt) {
    const n = a.dots.length;
    const sp = (speedOf(n) * 1.6 + 25) * dt;
    let formed = 0;
    const g = a.mode === 'line' ? lineGeom(a) : null;
    if (!g) computeRanks(a);
    for (let i = 0; i < n; i++) {
      const s = g ? lineSlot(a, i, g) : columnSlot(a, i);
      const d = a.dots[i];
      if (d.via) {
        // Reinforcements hurry up the supply road, then turn off it to join their army.
        const tx = s ? s.x : a.x, gap = tx - d.x, v = sp * 2.6;
        if (Math.abs(gap) <= 40) d.via = null;
        else { d.x += Math.sign(gap) * Math.min(v, Math.abs(gap)); d.y = roadY(d.via, d.x); continue; }
      }
      if (!s) continue;
      const dx = s.x - d.x, dy = s.y - d.y, L = Math.hypot(dx, dy);
      if (L <= sp) { d.x = s.x; d.y = s.y; formed++; if (d.reinf) d.reinf = false; }
      else { d.x += dx / L * sp; d.y += dy / L * sp; if (L < 14) formed++; }
    }
    a.formed = n ? formed / n : 0;
  }

  // Which way a line fronts at the point of it nearest to p: a bent trench faces different ways along its length.
  function frontAt(t, p) {
    const rx = -Math.sin(t.facing), ry = Math.cos(t.facing), fx = Math.cos(t.facing), fy = Math.sin(t.facing);
    const lat = clamp((p.x - t.x) * rx + (p.y - t.y) * ry, -t.width / 2, t.width / 2);
    const slope = t.bend ? (bendAt(t, Math.min(t.width / 2, lat + 15)) - bendAt(t, Math.max(-t.width / 2, lat - 15))) / 30 : 0;
    const nx = fx - rx * slope, ny = fy - ry * slope, L = Math.hypot(nx, ny) || 1;
    return { x: nx / L, y: ny / L };
  }
  // The two points, one on each formation, that are nearest each other.
  function closest(a, b) {
    let best = Infinity, s = null, t = null;
    for (const p of a.body) for (const q of b.body) {
      const d = (p.x - q.x) * (p.x - q.x) + (p.y - q.y) * (p.y - q.y);
      if (d < best) { best = d; s = p; t = q; }
    }
    return { d: Math.sqrt(best), s, t };
  }
