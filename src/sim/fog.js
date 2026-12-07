  // FILE sim/fog.js : fog of war: what each side can see, including woods hiding troops.
  /* ---------- fog of war ---------- */

  // What one side can see, as a grid of squares: 1 = in sight. Every army, battery and aircraft in the air sees a
  // circle round it. An army touching a road also sees that road, and a strip either side, all the way back to its base.
  function vision(sim, side, out) {
    const st = C.VIS_CELL, nx = Math.ceil(C.W / st), ny = Math.ceil(C.H / st);
    // 1 = in sight, but not into thick woods; 2 = close enough to see into woods too.
    const v = out && out.v.length === nx * ny ? out.v.fill(0) : new Uint8Array(nx * ny);
    const stamp = (x, y, r, val) => {
      val = val || 1;
      const i0 = Math.max(0, Math.floor((x - r) / st)), i1 = Math.min(nx - 1, Math.floor((x + r) / st));
      const j0 = Math.max(0, Math.floor((y - r) / st)), j1 = Math.min(ny - 1, Math.floor((y + r) / st));
      for (let j = j0; j <= j1; j++) { const cy = (j + 0.5) * st - y; for (let i = i0; i <= i1; i++) { const cx = (i + 0.5) * st - x; if (cx * cx + cy * cy <= r * r && v[j * nx + i] < val) v[j * nx + i] = val; } }
    };
    for (const a of sim.armies) if (a.alive && a.side === side) {
      const b = a.body.length ? a.body : [{ x: a.x, y: a.y }];
      for (let k = 0; k < b.length; k += b.length > 4 ? 2 : 1) { stamp(b[k].x, b[k].y, C.VIS_ARMY); stamp(b[k].x, b[k].y, C.VIS_WOOD_ARMY, 2); }
      stamp(b[b.length - 1].x, b[b.length - 1].y, C.VIS_ARMY); stamp(b[b.length - 1].x, b[b.length - 1].y, C.VIS_WOOD_ARMY, 2);
    }
    for (const g of sim.guns) if (g.alive && g.side === side) { stamp(g.x, g.y, C.VIS_GUN); stamp(g.x, g.y, C.VIS_WOOD_ARMY, 2); }
    for (const t of sim.towns || []) if (t.owner === side) stamp(t.x, t.y, C.VIS_TOWN);
    for (const t of sim.depots || []) if (t.owner === side) stamp(t.x, t.y, C.VIS_TOWN);
    for (const p of sim.planes) if (p.alive && p.side === side && p.state !== 'landed') { stamp(p.x, p.y, p.kind === 'scout' ? C.VIS_SCOUT : C.VIS_FIGHTER); stamp(p.x, p.y, Math.min(C.VIS_WOOD_AIR, p.kind === 'scout' ? C.VIS_SCOUT : C.VIS_FIGHTER), 2); }
    sim.roadSight = sim.roadSight || [[], []];
    sim.roadSight[side] = sim.roads.map(r => {
      // The furthest forward point where one of this side's armies touches the road.
      let reach = null;
      for (const a of sim.armies) if (a.alive && a.side === side) for (const q of a.body) {
        if (Math.abs(q.y - roadY(r, q.x)) < C.ROAD_WIDTH + 30 && (reach === null || (side === 0 ? q.x > reach : q.x < reach))) reach = q.x;
      }
      if (reach !== null) for (let x = side === 0 ? 0 : C.W; side === 0 ? x <= reach : x >= reach; x += side === 0 ? st / 2 : -st / 2) stamp(x, roadY(r, x), C.VIS_ROAD);
      return reach;
    });
    // Enemies firing from the woods give themselves away to anyone who can see that far.
    const show = (x, y) => { const i = Math.floor(x / st), j = Math.floor(y / st); if (i >= 0 && j >= 0 && i < nx && j < ny && v[j * nx + i] === 1) v[j * nx + i] = 2; };
    for (const a of sim.armies) if (a.alive && a.side !== side && a.firing) for (const d of a.dots) show(d.x, d.y);
    for (const g of sim.guns) if (g.alive && g.side !== side && g.firing && g.state === 'deployed') { show(g.x, g.y); for (const [ox, oy] of [[-st, 0], [st, 0], [0, -st], [0, st]]) show(g.x + ox, g.y + oy); }
    return { st, nx, ny, v, forest: sim.forest };
  }
  // What each side can see just now, worked out twice a second. Guns and the computer go by this.
  function updateSight(sim) {
    if (sim.sight && sim.time - sim.sightAt < 0.5 && sim.sightAt <= sim.time) return;
    sim.sightAt = sim.time; sim.sight = sim.sight || [null, null];
    for (const side of [0, 1]) sim.sight[side] = vision(sim, side, sim.sight[side]);
  }
  // Can this side see that enemy unit (an army, a battery or an aircraft)?
  function sees(sim, side, u) {
    const vis = sim.sight && sim.sight[side]; if (!vis) return true;
    if (u.dots) { for (let i = 0; i < u.dots.length; i += 4) if (seen(vis, u.dots[i].x, u.dots[i].y)) return true; return u.dots.length ? false : seen(vis, u.x, u.y); }
    return seen(vis, u.x, u.y);
  }
  const seen = (vis, x, y) => {
    const i = Math.floor(x / vis.st), j = Math.floor(y / vis.st);
    if (!(i >= 0 && j >= 0 && i < vis.nx && j < vis.ny)) return false;
    const s = vis.v[j * vis.nx + i];
    if (s !== 1) return s === 2;
    const f = vis.forest; if (!f) return true;                 // only near enough sees into thick woods
    const fi = Math.floor(x / f.st), fj = Math.floor(y / f.st);
    return !(fi >= 0 && fj >= 0 && fi < f.nx && fj < f.ny && f.d[fj * f.nx + fi] >= C.WOOD_HIDE);
  };

  // Can this battery hit that point from where it stands?
  const gunReach = (g, x, y) => { const r = dist(g.x, g.y, x, y); return r >= C.GUN_MIN && r <= C.GUN_RANGE; };

