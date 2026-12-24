  // FILE sim/snow.js : seasonal snow (Brian 2026-12-20): which months bring it, where it lies (high ground first),
  // and how it wears down the men who march through it.
  /* ---------- snow ---------- */

  // Snow falls only from late fall to early spring (C.SNOW_LINE lists the months). Each snowy battle rolls a snow line,
  // a height on the map: above it the ground is white, below it bare, with a patchy band between. Deep winter brings the
  // line down to the plain; November and March leave snow on the hilltops only, and sometimes none at all.
  // Snow is a grid of squares like the marsh, each with a depth from 0 (none) to 1, and it never changes during a battle.
  // It uses its own random roll (from the seed and month), so the rest of the map, and every battle out of season, is
  // exactly as before. Main and side roads, the railway and towns are trodden clear. Out of season sim.snow is left unset.
  function makeSnow(sim, seed) {
    delete sim.snow;                     // (no key at all out of season, so those battles are exactly as before)
    const season = sim.month && C.SNOW_LINE[sim.month]; if (!season) return;
    const roll = seededRandom((((seed || 1) * 2654435761) ^ (sim.month * 40503 + 977)) >>> 0);
    const snowLine = season[0] + roll() * season[1];
    // Two waves of drifts, laid twice (once turned through the map centre) so neither side is favoured.
    const waves = [0, 1, 2].map(() => ({ ax: 0.004 + roll() * 0.006, ay: 0.004 + roll() * 0.006, phase: roll() * 6.2832, turn: roll() * 3.1416 }));
    const drift = (x, y) => { let total = 0; for (const wave of waves) total += Math.sin((x * Math.cos(wave.turn) - y * Math.sin(wave.turn)) * wave.ax + wave.phase) * Math.sin((x * Math.sin(wave.turn) + y * Math.cos(wave.turn)) * wave.ay + wave.phase * 0.7); return total / waves.length; };
    const cellSize = C.SNOW_ST, cols = Math.ceil(C.W / cellSize), rows = Math.ceil(C.H / cellSize);
    const depth = new Float32Array(cols * rows);
    let covered = 0;
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const x = (i + 0.5) * cellSize, y = (j + 0.5) * cellSize;
      const patch = (drift(x, y) + drift(C.W - x, C.H - y)) * C.SNOW_PATCHY;
      let value = clamp((heightAt(sim, x, y) - snowLine) / C.SNOW_FADE + 0.5 + patch, 0, 1);
      if (!value) continue;
      if (waterAt(sim, x, y) === WATER_RIVER) continue;              // the rivers run dark through it (streams and cliffs take snow)
      if (onRoad(sim, x, y) || (hasRail(sim) && Math.abs(x - railX(sim, y)) < C.SNOW_CLEAR)) value *= C.SNOW_TRODDEN;
      else for (const place of sim.towns || []) if (dist(x, y, place.x, place.y) < (place.city ? C.CITY_RADIUS : 110)) { value *= C.SNOW_TRODDEN; break; }
      if (value > 0.08) { depth[j * cols + i] = value; covered++; }
    }
    if (covered) sim.snow = { st: cellSize, nx: cols, ny: rows, d: depth, line: snowLine };
  }
  // How deep the snow is at (x, y), 0 to 1 (always 0 out of season).
  function snowAt(sim, x, y) {
    const snow = sim.snow; if (!snow) return 0;
    const i = Math.floor(x / snow.st), j = Math.floor(y / snow.st);
    return i >= 0 && j >= 0 && i < snow.nx && j < snow.ny ? snow.d[j * snow.nx + i] : 0;
  }
  // How much of an army stands in snow: the average depth along its line or column.
  function armySnow(sim, army) {
    if (!army.body.length || !sim.snow) return 0;
    let total = 0; for (const point of army.body) total += snowAt(sim, point.x, point.y);
    return total / army.body.length;
  }
