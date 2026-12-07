  // FILE sim/hills.js : hills: height at a point, an army's height, and the high-ground bonus to defence and range.
  /* ---------- hills ---------- */

  // Each hill is a smooth mound. Height is 0 on the plain and about 1 on a full hilltop.
  function makeHills(sim) {
    sim.hills = [];
    for (let i = 0; i < C.HILLS; i++) {
      const h = { x: 480 + sim.rand() * 1060, y: 230 + sim.rand() * (C.H - 460), rx: 170 + sim.rand() * 160, ry: 130 + sim.rand() * 130, rot: sim.rand() * Math.PI, h: 0.65 + sim.rand() * 0.4 };
      h.c = Math.cos(h.rot); h.s = Math.sin(h.rot);
      sim.hills.push(h, Object.assign({}, h, { x: C.W - h.x, y: C.H - h.y }));
    }
  }
  function heightAt(sim, x, y) {
    let v = 0;
    for (const h of sim.hills) {
      const dx = x - h.x, dy = y - h.y, u = (dx * h.c + dy * h.s) / h.rx, w = (-dx * h.s + dy * h.c) / h.ry, d2 = u * u + w * w;
      if (d2 < 9) v += h.h * Math.exp(-d2);
    }
    return v;
  }
  // How high an army stands: the average along its line, capped at one full hill.
  function armyHeight(sim, a) {
    if (!a.body.length) return 0;
    let v = 0; for (const p of a.body) v += heightAt(sim, p.x, p.y);
    return Math.min(1, v / a.body.length);
  }
  // Height advantage of `a` over `e` (0 to 1), counted for more when `a` is dug in up there.
  const highGround = (a, e) => clamp((a.hgt || 0) - (e.hgt || 0), 0, 1) * (a.entrenched ? C.HILL_DUG : 1);
  const rangeOf = (a, e) => C.FIRE * (1 + C.HILL_RANGE * (e ? highGround(a, e) : 0));

