  // FILE sim/marshes.js : marshes (Brian 2026-12-19, Eastern Front): where the wet ground lies, how it slows armies,
  // and how it floods a trench dug in it.
  /* ---------- marshes ---------- */

  // Like the forest, the marsh is a grid of squares, each with a wetness from 0 (dry) to 1. It never changes during
  // a battle. Only fronts whose FRONT_LAND has marshes get any (sim.marsh is left unset on the others), so every other
  // map is exactly as before.
  function makeMarshes(sim) {
    if (!sim.land.marshes) return;
    const cellSize = C.MARSH_ST, cols = Math.ceil(C.W / cellSize), rows = Math.ceil(C.H / cellSize);
    const wetness = new Float32Array(cols * rows), pools = [];
    for (let i = 0; i < sim.land.marshes; i++) {
      // A marsh is a long, low sprawl of pools strung along a line, mirrored through the map centre like the hills.
      const centerX = 420 + sim.rand() * 1050, centerY = 180 + sim.rand() * (C.H - 360), angle = sim.rand() * Math.PI, poolCount = 4 + Math.floor(sim.rand() * 4), size = (0.8 + sim.rand() * 0.6) * sim.land.marshSize;
      for (let k = 0; k < poolCount; k++) {
        const along = (k / (poolCount - 1) - 0.5) * 520 * size, aside = (sim.rand() - 0.5) * 120 * size;
        const pool = { x: centerX + Math.cos(angle) * along - Math.sin(angle) * aside, y: centerY + Math.sin(angle) * along + Math.cos(angle) * aside, r: (90 + sim.rand() * 70) * size };
        pools.push(pool, { x: C.W - pool.x, y: C.H - pool.y, r: pool.r });
      }
    }
    const isDry = (x, y) => {
      if (heightAt(sim, x, y) > C.MARSH_LOW) return true;       // water lies in the low ground, never on a hill
      if (waterAt(sim, x, y) && !inStream(sim, x, y)) return true;   // a river is a river; a stream may run through a marsh
      for (const road of sim.roads) if (Math.abs(y - roadY(road, x)) < C.MARSH_CLEAR) return true;   // roads cross on causeways
      for (const lane of sim.lanes || []) for (const point of lane.pts) if (Math.abs(x - point.x) < C.MARSH_CLEAR && Math.abs(y - point.y) < C.MARSH_CLEAR) return true;
      if (hasRail(sim) && Math.abs(x - railX(sim, y)) < C.MARSH_CLEAR) return true;
      for (const place of sim.towns || []) if (dist(x, y, place.x, place.y) < C.MARSH_CLEAR + (place.city ? C.CITY_RADIUS + 40 : 130)) return true;
      for (const place of sim.depots || []) if (dist(x, y, place.x, place.y) < C.MARSH_CLEAR + 40) return true;
      return false;
    };
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const x = (i + 0.5) * cellSize, y = (j + 0.5) * cellSize;
      let value = 0;
      for (const pool of pools) { const ratio = dist(x, y, pool.x, pool.y) / pool.r; if (ratio < 1.2) value = Math.max(value, 1.2 - ratio); }
      if (value <= 0 || isDry(x, y)) continue;
      value = clamp(value * 2 + Math.sin(x * 0.043 - y * 0.021) * Math.sin(y * 0.035 + x * 0.013) * 0.3 - 0.1, 0, 1);
      if (value > 0.12) wetness[j * cols + i] = value;
    }
    sim.marsh = { st: cellSize, nx: cols, ny: rows, d: wetness };
  }
  // How wet the ground is at (x, y), 0 to 1 (always 0 on a map with no marsh).
  function marshAt(sim, x, y) {
    const marsh = sim.marsh; if (!marsh) return 0;
    const i = Math.floor(x / marsh.st), j = Math.floor(y / marsh.st);
    return i >= 0 && j >= 0 && i < marsh.nx && j < marsh.ny ? marsh.d[j * marsh.nx + i] : 0;
  }
  // How much of an army's line stands in the marsh: the average wetness along it.
  function armyMarsh(sim, army) {
    if (!army.body.length || !sim.marsh) return 0;
    let total = 0; for (const point of army.body) total += marshAt(sim, point.x, point.y);
    return total / army.body.length;
  }
