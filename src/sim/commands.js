  // FILE sim/commands.js : orders shared by the player and the computer: move, halt, entrench.
  /* ---------- commands (used by both the player and the computer) ---------- */

  // digIn: entrench on arrival. Meeting the enemy on the way cancels it.
  function orderMove(sim, a, x, y, digIn) {
    if (a.rout) return false;                                     // running: it takes no orders
    if (a.alive && a.charge) { fallBack(sim, a); return true; }   // any move order calls the charge off
    if (!a.alive || a.entrenched || a.leaving > 0) return false;
    x = clamp(x, 40, C.W - 40); y = clamp(y, 40, C.H - 40);
    a.order = { x, y, entrench: !!digIn, path: route(sim, a.x, a.y, x, y) }; a.noAutoDig = false; a.chase = null;
    if (a.digging) { a.digging = false; a.dig = 0; unTrench(a); }
    const e = a.near;
    if (e && a.nearDist < C.RELEASE) {
      // Marching away from an enemy in contact = withdrawing in column. Towards = advancing.
      const p = aimPoint(a, e);
      a.withdraw = dist(x, y, p.x, p.y) > dist(a.x, a.y, p.x, p.y);
    } else a.withdraw = false;
    return true;
  }

  function halt(sim, a) { if (a.rout) return; a.order = null; a.withdraw = false; }

  // Toggles: dig in, or climb out of the trenches.
  function entrench(sim, a, exact) {
    if (!a.alive || a.leaving > 0 || a.charge || a.rout) return false;
    if (a.entrenched) { a.leaving = C.UNDIG_TIME; a.noAutoDig = true; return true; }
    if (a.digging) { a.digging = false; a.dig = 0; unTrench(a); a.noAutoDig = true; return true; }
    a.order = null;
    let e = a.near;
    if (!e) e = nearestEnemyAnywhere(sim, a);
    if (a.mode === 'column') deploy(sim, a, e);
    // A trench fronts the enemy the army is in touch with, taken from the nearest point of the enemy's
    // formation. With no enemy near it fronts the enemy's side of the map.
    const facesEnemy = !!(a.near && a.nearDist < 700);
    if (facesEnemy) { const p = a.near.mode === 'line' ? segClosest(a.near, a.x, a.y) : (a.nearPt || a.near); a.facing = Math.atan2(p.y - a.y, p.x - a.x); }
    else a.facing = a.side === 0 ? 0 : Math.PI;
    a.order = null; a.withdraw = false; a.digging = true; a.dig = 0; a.trench = 1;
    a.depth = C.TRENCH_DEPTH; a.bend = null; a.pin = null;
    const w = a.dots.length * C.DOT_SP * C.DOT_SP / C.TRENCH_DEPTH;
    const ox = a.x, oy = a.y;
    // In contact the army digs where it stands. Out of contact it extends a friendly trench whose open
    // end is close (very close for a march-and-dig order, so it digs where the player clicked).
    // Either way it never digs on top of a friendly trench: then it takes the nearest free end.
    const inTouch = a.near && a.nearDist < 450;
    let onTop = friendTrenchDist(sim, a, a.x, a.y) < C.TRENCH_GAP;
    // An old trench close by: move into it. Most of the digging is done already.
    const old = onTop ? null : workAt(sim, a.x, a.y);
    if (old) {
      takeWork(sim, a, old, w, a.facing);
      a.dig = C.REOCCUPY_DIG; a.how = 'old@' + (sim.time | 0); a.reoccupied = sim.time;
      trimFriendly(sim, a); trimEnemy(sim, a); computeBody(a);
      if (dist(ox, oy, a.x, a.y) > 30) { a.laidBody = a.body.slice(); a.body = []; a.digAt = { x: a.x, y: a.y }; a.x = ox; a.y = oy; computeBody(a); }
      sim.events.push({ t: sim.time, side: a.side, text: a.name + ' is moving into an old trench' });
      return true;
    }
    // A march-and-dig order digs where the player clicked. If a friendly trench already holds that
    // stretch, the new one goes in as a second line just behind it, not somewhere far along the front.
    const stepBehind = () => {
      for (let k = 0; k < 4; k++) {
        let t = null, bd = C.TRENCH_GAP + 10, q = null;
        for (const o of friendTrenches(sim, a)) { const c = segClosest(o, a.x, a.y), d = dist(c.x, c.y, a.x, a.y); if (d < bd) { bd = d; t = o; q = c; } }
        if (!t) break;
        a.x = clamp(q.x - Math.cos(t.facing) * (C.TRENCH_GAP + 25), 30, C.W - 30); a.y = clamp(q.y - Math.sin(t.facing) * (C.TRENCH_GAP + 25), 30, C.H - 30);
        if (!facesEnemy) a.facing = t.facing;
      }
    };
    if (exact && onTop && !inTouch) { stepBehind(); onTop = false; }
    // Standing on a friendly trench: extend it only from an end close by. Never walk the length of the
    // line to its far end, leaving this stretch open; if the near end has no room, dig a second line here.
    const range = exact ? 110 : onTop ? Math.max(C.JOIN_RANGE, w * 0.6) : C.JOIN_RANGE;
    a.how = 'join';
    if ((inTouch && !onTop) || !joinTrench(sim, a, w, facesEnemy, range)) {
      if (onTop && !inTouch && friendTrenchDist(sim, a, a.x, a.y) < C.TRENCH_GAP) stepBehind();
      layRoomy(sim, a, w); a.how = 'place';
    }
    a.how += (onTop ? '+onTop' : '') + (inTouch ? '+touch' : '') + '@' + (sim.time | 0);
    autoBend(sim, a);
    trimFriendly(sim, a); trimEnemy(sim, a);
    computeBody(a);      // so anyone else laying a trench this same moment sees this one
    // If the trench is to be dug somewhere else, the army walks there first.
    if (dist(ox, oy, a.x, a.y) > 30) { computeBody(a); a.laidBody = a.body.slice(); a.body = []; a.digAt = { x: a.x, y: a.y }; a.x = ox; a.y = oy; computeBody(a); }
    return true;
  }

  // A trench as it will be once dug: an army still walking to its dig site counts at the site.
  const laid = o => o.digAt ? Object.assign({}, o, { x: o.digAt.x, y: o.digAt.y }) : o;
  const friendTrenches = (sim, a) => sim.armies.filter(o => o.alive && o.id !== a.id && o.side === a.side && o.mode === 'line' && (o.entrenched || o.digging) && o.leaving <= 0 && !o.charge).map(laid);
  // Distance from a point to the nearest friendly trench.
  function friendTrenchDist(sim, a, x, y) {
    let best = Infinity;
    for (const o of friendTrenches(sim, a)) { const q = segClosest(o, x, y); best = Math.min(best, dist(q.x, q.y, x, y)); }
    return best;
  }

