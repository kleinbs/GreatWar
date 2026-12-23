  // FILE sim/fog.js : fog of war: what each side can see, including woods hiding troops.
  /* ---------- fog of war ---------- */

  // What one side can see, as a grid of squares: 1 = in sight. Every army, battery and aircraft in the air sees a
  // circle round it. An army touching a road also sees that road, and a strip either side, all the way back to its base.
  // pure: leave the battle untouched (the fogged view, sim/view.js, works out a side's sight without changing anything).
  function vision(sim, side, out, pure) {
    const cellSize = C.VIS_CELL, cols = Math.ceil(C.W / cellSize), rows = Math.ceil(C.H / cellSize);
    // 1 = in sight, but not into thick woods; 2 = close enough to see into woods too.
    const grid = out && out.v.length === cols * rows ? out.v.fill(0) : new Uint8Array(cols * rows);
    const stamp = (x, y, radius, level) => {
      level = level || 1;
      const i0 = Math.max(0, Math.floor((x - radius) / cellSize)), i1 = Math.min(cols - 1, Math.floor((x + radius) / cellSize));
      const j0 = Math.max(0, Math.floor((y - radius) / cellSize)), j1 = Math.min(rows - 1, Math.floor((y + radius) / cellSize));
      for (let j = j0; j <= j1; j++) { const cy = (j + 0.5) * cellSize - y; for (let i = i0; i <= i1; i++) { const cx = (i + 0.5) * cellSize - x; if (cx * cx + cy * cy <= radius * radius && grid[j * cols + i] < level) grid[j * cols + i] = level; } }
    };
    // (12-19) In the mountains a unit on the ground does not see past a crest (sim/mountains.js); it looks out from fewer
    // points of its line, as each look is dearer there. (Brian 12-22) The same on every map with hills: a hill hides
    // what is behind it from anyone who cannot see round it.
    const hilly = !!sim.heightGrid || sim.hills.length > 0;
    const look = (x, y, radius) => {
      if (!hilly) { stamp(x, y, radius); stamp(x, y, C.VIS_WOOD_ARMY, 2); return; }
      const list = viewshed(sim, x, y, radius, cellSize, cols, rows);
      for (let k = 0; k < list.length; k++) { const entry = list[k], cell = entry >> 1, level = (entry & 1) + 1; if (grid[cell] < level) grid[cell] = level; }
    };
    for (const army of sim.armies) if (army.alive && army.side === side) {
      const body = army.body.length ? army.body : [{ x: army.x, y: army.y }], every = sim.heightGrid ? Math.max(1, Math.ceil(body.length / 2)) : body.length > 4 ? 2 : 1;
      for (let k = 0; k < body.length; k += every) look(body[k].x, body[k].y, C.VIS_ARMY);
      look(body[body.length - 1].x, body[body.length - 1].y, C.VIS_ARMY);
    }
    for (const gun of sim.guns) if (gun.alive && gun.side === side) look(gun.x, gun.y, C.VIS_GUN);
    for (const train of sim.trains || []) if (train.alive && train.side === side && train.kind === 'armoured' && train.y > 0 && train.y < C.H) stamp(train.x, train.y, C.VIS_TRAIN);
    for (const place of sim.towns || []) if (holderOf(place) === side) stamp(place.x, place.y, townSight(place));
    for (const place of sim.depots || []) if (holderOf(place) === side) stamp(place.x, place.y, C.VIS_TOWN);
    for (const place of sim.peaks || []) if (holderOf(place) === side) stamp(place.x, place.y, C.SUMMIT_SIGHT);   // (12-19) from the top: over every crest
    for (const plane of sim.planes) if (plane.alive && plane.side === side && plane.state !== 'landed') { stamp(plane.x, plane.y, plane.kind === 'scout' ? C.VIS_SCOUT : C.VIS_FIGHTER); stamp(plane.x, plane.y, Math.min(C.VIS_WOOD_AIR, plane.kind === 'scout' ? C.VIS_SCOUT : C.VIS_FIGHTER), 2); }
    const roadReach = sim.roads.map(road => {
      // The furthest forward point where one of this side's armies touches the road.
      let reach = null;
      for (const army of sim.armies) if (army.alive && army.side === side) for (const point of army.body) {
        if (Math.abs(point.y - roadY(road, point.x)) < C.ROAD_WIDTH + 30 && (reach === null || (side === 0 ? point.x > reach : point.x < reach))) reach = point.x;
      }
      if (reach !== null) for (let x = side === 0 ? 0 : C.W; side === 0 ? x <= reach : x >= reach; x += side === 0 ? cellSize / 2 : -cellSize / 2) stamp(x, roadY(road, x), C.VIS_ROAD);
      return reach;
    });
    if (!pure) { sim.roadSight = sim.roadSight || [[], []]; sim.roadSight[side] = roadReach; }
    // Enemies firing from the woods give themselves away to anyone who can see that far.
    const show = (x, y) => { const i = Math.floor(x / cellSize), j = Math.floor(y / cellSize); if (i >= 0 && j >= 0 && i < cols && j < rows && grid[j * cols + i] === 1) grid[j * cols + i] = 2; };
    for (const army of sim.armies) if (army.alive && army.side !== side && army.firing) for (const dot of army.dots) show(dot.x, dot.y);
    for (const gun of sim.guns) if (gun.alive && gun.side !== side && gun.firing && gun.state === 'deployed') { show(gun.x, gun.y); for (const [offsetX, offsetY] of [[-cellSize, 0], [cellSize, 0], [0, -cellSize], [0, cellSize]]) show(gun.x + offsetX, gun.y + offsetY); }
    return { st: cellSize, nx: cols, ny: rows, v: grid, forest: sim.forest };
  }
  // What each side can see just now, worked out twice a second. Guns and the computer go by this.
  function updateSight(sim) {
    if (sim.sight && sim.time - sim.sightAt < 0.5 && sim.sightAt <= sim.time) return;
    sim.sightAt = sim.time; sim.sight = sim.sight || [null, null];
    for (const side of [0, 1]) sim.sight[side] = vision(sim, side, sim.sight[side]);
  }
  // Can this side see that enemy unit (an army, a battery or an aircraft)?
  function sees(sim, side, unit) {
    const view = sim.sight && sim.sight[side]; if (!view) return true;
    if (unit.dots) { for (let i = 0; i < unit.dots.length; i += 4) if (seen(view, unit.dots[i].x, unit.dots[i].y)) return true; return unit.dots.length ? false : seen(view, unit.x, unit.y); }
    return seen(view, unit.x, unit.y);
  }
  const seen = (view, x, y) => {
    const i = Math.floor(x / view.st), j = Math.floor(y / view.st);
    if (!(i >= 0 && j >= 0 && i < view.nx && j < view.ny)) return false;
    const level = view.v[j * view.nx + i];
    if (level !== 1) return level === 2;
    const forest = view.forest; if (!forest) return true;                 // only near enough sees into thick woods
    const forestCol = Math.floor(x / forest.st), forestRow = Math.floor(y / forest.st);
    return !(forestCol >= 0 && forestRow >= 0 && forestCol < forest.nx && forestRow < forest.ny && forest.d[forestRow * forest.nx + forestCol] >= C.WOOD_HIDE);
  };

  // Can this battery hit that point from where it stands?
  const gunReach = (sim, gun, x, y) => { const range = dist(gun.x, gun.y, x, y); return range >= C.GUN_MIN && range <= gunRange(sim, gun, x, y); };

