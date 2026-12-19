  // FILE sim/hills.js : hills: height at a point, an army's height, and the high-ground bonus to defence and range.
  /* ---------- hills ---------- */

  // Each hill is a smooth mound. Height is 0 on the plain and about 1 on a full hilltop.
  function makeHills(sim) {
    sim.hills = [];
    for (let i = 0; i < sim.land.hills; i++) {
      const hill = { x: 480 + sim.rand() * 1060, y: 230 + sim.rand() * (C.H - 460), rx: 170 + sim.rand() * 160, ry: 130 + sim.rand() * 130, rot: sim.rand() * Math.PI, h: (0.65 + sim.rand() * 0.4) * sim.land.hillHeight };
      hill.c = Math.cos(hill.rot); hill.s = Math.sin(hill.rot);
      sim.hills.push(hill, Object.assign({}, hill, { x: C.W - hill.x, y: C.H - hill.y }));
    }
  }
  function heightAt(sim, x, y) {
    if (sim.heightGrid) return gridHeight(sim.heightGrid, x, y);       // the mountains (sim/mountains.js) keep their heights on a grid
    let height = 0;
    for (const hill of sim.hills) {
      const dx = x - hill.x, dy = y - hill.y, along = (dx * hill.c + dy * hill.s) / hill.rx, across = (-dx * hill.s + dy * hill.c) / hill.ry, distSq = along * along + across * across;
      if (distSq < 9) height += hill.h * Math.exp(-distSq);
    }
    return height;
  }
  // How high an army stands: the average along its line, capped at one full hill.
  function armyHeight(sim, army) {
    if (!army.body.length) return 0;
    let total = 0; for (const point of army.body) total += heightAt(sim, point.x, point.y);
    return Math.min(1, total / army.body.length);
  }
  // Height advantage of `a` over `e` (0 to 1), counted for more when `a` is dug in up there.
  const highGround = (army, enemy) => clamp((army.hillHeight || 0) - (enemy.hillHeight || 0), 0, 1) * (army.entrenched ? C.HILL_DUG : 1);
  // (12-08 Brian) Guns get the hill bonus too: a battery higher than the spot it fires at reaches further (same scale as rifles).
  const gunRange = (sim, gun, x, y) => C.GUN_RANGE * (1 + C.HILL_RANGE * clamp(heightAt(sim, gun.x, gun.y) - heightAt(sim, x, y), 0, 1));
  // ... and is sheltered by its height from fire coming up from below: the share of damage it still takes.
  const gunHillShelter = (sim, gun, fromX, fromY) => 1 - C.HILL_DEF * clamp(heightAt(sim, gun.x, gun.y) - heightAt(sim, fromX, fromY), 0, 1);
  const rangeOf = (army, enemy) => C.FIRE * (1 + C.HILL_RANGE * (enemy ? highGround(army, enemy) : 0));

