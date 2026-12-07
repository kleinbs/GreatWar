  // FILE sim/trench-shape.js : keeping lines and trenches clear of the enemy, digging previews, bending, reshaping and connecting trenches.
  /* ---------- keeping clear of the enemy ---------- */

  function pointSeg(x, y, p, q) {
    const dx = q.x - p.x, dy = q.y - p.y, l2 = dx * dx + dy * dy;
    const t = l2 ? clamp(((x - p.x) * dx + (y - p.y) * dy) / l2, 0, 1) : 0;
    return Math.hypot(x - p.x - dx * t, y - p.y - dy * t);
  }
  // Distance from a point to the nearest enemy formation (its centre line, not just its dots).
  function enemyClear(sim, side, x, y, ignoreChargers) {
    let best = Infinity;
    for (const e of sim.armies) if (e.alive && e.side !== side && !(ignoreChargers && e.charge)) {
      const b = e.body;
      for (let i = 0; i < b.length; i++) { const d = pointSeg(x, y, b[i], b[Math.min(i + 1, b.length - 1)]); if (d < best) best = d; }
      // A trench the enemy is on its way to dig counts as already there.
      if (e.digAt && e.laidBody) { const l = e.laidBody; for (let i = 0; i + 1 < l.length; i++) { const d = pointSeg(x, y, l[i], l[i + 1]); if (d < best) best = d; } }
    }
    return best;
  }
  // How far a line can run from (ox, oy) along (ux, uy) before it nears the enemy or leaves the map.
  function extent(sim, side, ox, oy, ux, uy, maxLen, self) {
    for (let s = 0; s <= maxLen; s += 15) {
      const x = ox + ux * s, y = oy + uy * s;
      if (x < 6 || y < 6 || x > C.W - 6 || y > C.H - 6 || enemyClear(sim, side, x, y) < C.CLEAR) return Math.max(0, s - 15);
      if (self && s > 45 && friendTrenchDist(sim, self, x, y) < C.TRENCH_GAP) return Math.max(0, s - 15);   // do not run alongside a friendly trench
    }
    return maxLen;
  }
  // Dig where the army stands, shortening or shifting the trench so it never runs through the enemy.
  function layInPlace(sim, a, w) {
    const rx = -Math.sin(a.facing), ry = Math.cos(a.facing);
    const lo = extent(sim, a.side, a.x, a.y, -rx, -ry, w, a), hi = extent(sim, a.side, a.x, a.y, rx, ry, w, a);
    let from, to;
    if (lo + hi <= w) { from = -lo; to = hi; }
    else if (lo < w / 2) { from = -lo; to = from + w; }
    else if (hi < w / 2) { to = hi; from = to - w; }
    else { from = -w / 2; to = w / 2; }
    // Never dig a stub: a trench is at least half the army's proper frontage.
    // Never dig a stub if there is room for more, but never run into the enemy to avoid one either.
    if (to - from < 80) { const m = (from + to) / 2; from = m - 40; to = m + 40; }
    a.x += rx * (from + to) / 2; a.y += ry * (from + to) / 2; a.width = to - from;
  }
  // If the open ground is too cramped for a proper trench, look for room a little further back
  // rather than digging a stub.
  function layRoomy(sim, a, w) {
    const sx = a.x, sy = a.y; let best = null;
    for (let k = 0; k < 5; k++) {
      a.x = clamp(sx - Math.cos(a.facing) * k * (C.TRENCH_GAP + 25), 30, C.W - 30); a.y = clamp(sy - Math.sin(a.facing) * k * (C.TRENCH_GAP + 25), 30, C.H - 30);
      layInPlace(sim, a, w);
      if (!best || a.width > best.w + 1) best = { x: a.x, y: a.y, w: a.width };
      if (a.width >= w * 0.5) break;
    }
    a.x = best.x; a.y = best.y; a.width = best.w;
  }
  // Pull any stretch of trench back until it stands clear of the enemy, of friendly trenches and of the map edge.
  function limitBend(sim, a, b, clear) {
    clear = clear || a.clear || C.CLEAR;
    const fx = Math.cos(a.facing), fy = Math.sin(a.facing), K = b.length;
    // (A trench the player shaped by hand is held back by the enemy and the map edge only.)
    const bad = (x, y, k) => x < 12 || y < 12 || x > C.W - 12 || y > C.H - 12 || enemyClear(sim, a.side, x, y) < clear ||
      (!a.clear && k > 0 && k < K - 1 && friendTrenchDist(sim, a, x, y) < 45);
    for (let k = 0; k < K; k++) {
      const lat = (k / (K - 1) - 0.5) * a.width, bx = a.x - fy * lat, by = a.y + fx * lat;
      if (bad(bx, by, k)) {
        // The straight line itself is too close here: pull the point in until it stands clear.
        let guard = 60;
        while (Math.abs(b[k]) > 1 && guard-- > 0 && bad(bx + fx * b[k], by + fy * b[k], k))
          b[k] -= Math.sign(b[k]) * Math.min(15, Math.abs(b[k]));
      } else {
        // Walk out from the straight line and stop at the first thing in the way, so a stretch of
        // trench can never be bowed out past an enemy formation to clear ground on its far side.
        const want = b[k], sg = Math.sign(want); let ok = 0;
        for (let s = 15; s < Math.abs(want) + 15; s += 15) {
          const v = sg * Math.min(s, Math.abs(want));
          if (bad(bx + fx * v, by + fy * v, k)) break;
          ok = v;
        }
        b[k] = ok;
      }
    }
    return b;
  }
  // Where two segments cross: how far along the first one (0 to 1), or null.
  function segX(p, q, r, s) {
    const d = (q.x - p.x) * (s.y - r.y) - (q.y - p.y) * (s.x - r.x); if (Math.abs(d) < 1e-9) return null;
    const t = ((r.x - p.x) * (s.y - r.y) - (r.y - p.y) * (s.x - r.x)) / d, u = ((r.x - p.x) * (q.y - p.y) - (r.y - p.y) * (q.x - p.x)) / d;
    return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : null;
  }
  // Keep the stretch of trench between two points along it, and give up the rest.
  function cutTrench(a, from, to) {
    if (to - from < 60) { const m = (from + to) / 2; from = m - 30; to = m + 30; }
    const K = Math.max(3, Math.round((to - from) / 80) + 1), nb = [];
    if (a.bend) for (let k = 0; k < K; k++) nb.push(bendAt(a, from + k / (K - 1) * (to - from)));
    a.x += -Math.sin(a.facing) * (from + to) / 2; a.y += Math.cos(a.facing) * (from + to) / 2;
    a.width = to - from; if (a.bend) a.bend = nb; a.pin = null;
  }
  // Two friendly trenches never run through each other: this one gives up the shorter part beyond the crossing.
  function trimFriendly(sim, a) {
    for (let pass = 0; pass < 3; pass++) {
      computeBody(a);
      const B = a.body, N = B.length; let cut = null;
      for (const o of friendTrenches(sim, a)) {
        const ob = o.digAt && o.laidBody ? o.laidBody : o.body;
        for (let i = 0; i + 1 < N && cut === null; i++) for (let j = 0; j + 1 < ob.length; j++) {
          const t = segX(B[i], B[i + 1], ob[j], ob[j + 1]);
          if (t !== null) { cut = ((i + t) / (N - 1) - 0.5) * a.width; break; }
        }
        if (cut !== null) break;
      }
      if (cut === null) return;
      if (cut > 0) cutTrench(a, -a.width / 2, cut - 35); else cutTrench(a, cut + 35, a.width / 2);
    }
    computeBody(a);
  }
  // Last line of defence for the rule that opposing trenches never cross: if this trench still runs
  // through an enemy one, flatten its curve, and if that is not enough give up the part beyond the crossing.
  function crossesEnemy(sim, a) {
    computeBody(a);
    const B = a.body, N = B.length;
    for (const o of sim.armies) {
      if (!o.alive || o.side === a.side || o.mode !== 'line' || !(o.entrenched || o.digging)) continue;
      const ob = o.digAt && o.laidBody ? o.laidBody : o.body;
      for (let i = 0; i + 1 < N; i++) for (let j = 0; j + 1 < ob.length; j++) {
        const t = segX(B[i], B[i + 1], ob[j], ob[j + 1]);
        if (t !== null) return ((i + t) / (N - 1) - 0.5) * a.width;
      }
    }
    return null;
  }
  function trimEnemy(sim, a) {
    for (let pass = 0; pass < 5 && a.bend; pass++) { if (crossesEnemy(sim, a) === null) return; a.bend = a.bend.map(v => v * 0.55); }
    for (let pass = 0; pass < 3; pass++) {
      const cut = crossesEnemy(sim, a); if (cut === null) return;
      if (cut > 0) cutTrench(a, -a.width / 2, cut - 60); else cutTrench(a, cut + 60, a.width / 2);
    }
    computeBody(a);
  }
  // Where a march-and-dig order to (x, y) would lay this army's trench, for showing before the order is given.
  function previewDig(sim, a, x, y) {
    if (!a.alive || a.entrenched || a.leaving > 0 || a.charge) return null;
    x = clamp(x, 40, C.W - 40); y = clamp(y, 40, C.H - 40);
    const c = Object.assign({}, a, { x, y, mode: 'line', body: [], order: null, digging: false, bend: null, pin: null, digAt: null, laidBody: null, near: null, nearDist: Infinity, nearPt: null });
    for (const e of sim.armies) if (e.alive && e.side !== a.side) for (const q of e.body) { const d = dist(q.x, q.y, x, y); if (d < c.nearDist) { c.nearDist = d; c.near = e; c.nearPt = q; } }
    // Only a look: an old trench it would move into, and the note saying so, must be left as they are.
    const rand = sim.rand, works = sim.works, ne = sim.events.length, nw = sim.nextWork; sim.rand = () => 0.5; sim.works = works.slice();
    try { entrench(sim, c, true); } finally { sim.rand = rand; sim.works = works; sim.events.length = ne; sim.nextWork = nw; }
    if (c.digAt) { c.x = c.digAt.x; c.y = c.digAt.y; }
    return { x: c.x, y: c.y, facing: c.facing, width: c.width, depth: c.depth, bend: c.bend };
  }

  // Closest point to (x, y) on the centre line of a deployed army.
  function segClosest(t, x, y) {
    const rx = -Math.sin(t.facing), ry = Math.cos(t.facing);
    const s = clamp((x - t.x) * rx + (y - t.y) * ry, -t.width / 2, t.width / 2);
    const o = bendAt(t, s);
    return { x: t.x + rx * s + Math.cos(t.facing) * o, y: t.y + ry * s + Math.sin(t.facing) * o };
  }

  // Shape a trench to the enemy in front of it: each stretch of the line pushes forward
  // (or pulls back) until it stands STANDOFF away, with a little natural waviness.
  function autoBend(sim, a) {
    const K = Math.max(3, Math.round(a.width / 80) + 1);
    const fx = Math.cos(a.facing), fy = Math.sin(a.facing), rx = -fy, ry = fx;
    const b = new Array(K).fill(null);
    const foes = sim.armies.filter(o => o.alive && o.side !== a.side);
    const reach = a.width / (K - 1) * 0.75 + 60;
    for (let k = 0; k < K; k++) {
      const lat = (k / (K - 1) - 0.5) * a.width, bx = a.x + rx * lat, by = a.y + ry * lat;
      let best = Infinity;
      for (const e of foes) for (const q of e.body) {
        const f = (q.x - bx) * fx + (q.y - by) * fy, l = (q.x - bx) * rx + (q.y - by) * ry;
        if (f > 0 && f < 750 && Math.abs(l) < reach && f < best) best = f;
      }
      if (best < Infinity) b[k] = clamp(best - C.STANDOFF, -120, C.MAX_BEND);
    }
    // Stretches with no enemy in front ease back towards the straight line.
    for (let k = 1; k < K; k++) if (b[k] === null && b[k - 1] !== null) b[k] = { v: b[k - 1].v !== undefined ? b[k - 1].v * 0.6 : b[k - 1] * 0.6 };
    for (let k = K - 2; k >= 0; k--) {
      const nx = b[k + 1] === null ? null : (b[k + 1].v !== undefined ? b[k + 1].v : b[k + 1]);
      if (b[k] === null && nx !== null) b[k] = { v: nx * 0.6 };
      else if (b[k] !== null && b[k].v !== undefined && nx !== null && Math.abs(nx * 0.6) > Math.abs(b[k].v)) b[k] = { v: nx * 0.6 };
    }
    for (let k = 0; k < K; k++) b[k] = (b[k] === null ? 0 : b[k].v !== undefined ? b[k].v : b[k]) + (sim.rand() - 0.5) * 26;
    // A trench on a height holds the height: no stretch of it bows forward down the slope.
    for (let k = 0; k < K; k++) {
      const lat = (k / (K - 1) - 0.5) * a.width, bx = a.x + rx * lat, by = a.y + ry * lat, h0 = heightAt(sim, bx, by);
      if (h0 > C.HILL_HOLD) while (b[k] > 15 && heightAt(sim, bx + fx * b[k], by + fy * b[k]) < h0 * 0.8) b[k] -= 15;
      if (forestAt(sim, bx, by) > 0.4) while (b[k] > 15 && forestAt(sim, bx + fx * b[k], by + fy * b[k]) < 0.3) b[k] -= 15;   // nor out of a wood
    }
    const pin = () => { if (a.pin) b[a.pin.end ? K - 1 : 0] = a.pin.v; };
    const maxStep = a.width / (K - 1) * 0.9;
    pin();
    for (let pass = 0; pass < 2; pass++) {
      const from = a.pin && a.pin.end ? 1 : 0;       // sweep away from the pinned end first
      for (let j = 0; j < 2; j++) {
        if ((j === 0) === (from === 0)) { for (let k = 1; k < K; k++) b[k] = clamp(b[k], b[k - 1] - maxStep, b[k - 1] + maxStep); }
        else { for (let k = K - 2; k >= 0; k--) b[k] = clamp(b[k], b[k + 1] - maxStep, b[k + 1] + maxStep); }
      }
      pin();
    }
    a.bend = limitBend(sim, a, b);
  }

  // Changing the shape of a trench means digging new stretches: cover drops while that is done.
  function redig(a) {
    a.redug = true; a.wire = 0;          // a line that moves leaves its wire behind
    if (a.entrenched) { a.entrenched = false; a.digging = true; a.dig = 0.4; }
    else a.dig = Math.min(a.dig, 0.4);
  }
  function reshape(sim, a, bend) {
    if (!a.alive || a.leaving > 0 || a.charge || !(a.entrenched || a.digging) || !a.bend) return false;
    const b = bend.map(v => clamp(v, -C.MAX_BEND, C.MAX_BEND)), K = b.length;
    // Keep the trench a smooth line: no stretch may jump further than about its own length.
    const maxStep = a.width / (K - 1) * 1.4;
    for (let pass = 0; pass < 2; pass++) {
      for (let k = 1; k < K; k++) { const m = (b[k] + b[k - 1]) / 2, h = clamp((b[k] - b[k - 1]) / 2, -maxStep / 2, maxStep / 2); b[k - 1] = m - h; b[k] = m + h; }
      for (let k = K - 2; k >= 0; k--) { const m = (b[k] + b[k + 1]) / 2, h = clamp((b[k] - b[k + 1]) / 2, -maxStep / 2, maxStep / 2); b[k + 1] = m - h; b[k] = m + h; }
    }
    a.bend = limitBend(sim, a, b); a.pin = null;
    trimFriendly(sim, a); trimEnemy(sim, a);
    redig(a); return true;
  }
  // Reshape a trench by hand so that it runs through the given points, in order from one end to the other.
  // Any shape, length and direction goes: the ends can be dragged to swing, stretch or shift the whole trench.
  // The one thing that stops it is the enemy: no stretch may come within SHAPE_CLEAR of an enemy formation,
  // so it can never touch or cross their line. With `dry` nothing changes and the outcome is only returned.
  function shapeTo(sim, a, pts, dry) {
    if (!a.alive || a.leaving > 0 || a.charge || !(a.entrenched || a.digging) || a.digAt || !pts || pts.length < 2) return null;
    const p0 = pts[0], p1 = pts[pts.length - 1], L = dist(p0.x, p0.y, p1.x, p1.y);
    if (L < 20) return null;
    const rx = (p1.x - p0.x) / L, ry = (p1.y - p0.y) / L, fx = ry, fy = -rx, facing = Math.atan2(fy, fx);
    if (Math.cos(facing - a.facing) < 0) return null;                       // that would turn its back to where it faces now
    const nat = a.dots.length * C.DOT_SP * C.DOT_SP / C.TRENCH_DEPTH;
    const W = clamp(L, Math.min(L, Math.max(80, nat * 0.3)), nat * C.SHAPE_MAX), sc = W / L;
    const cx = (p0.x + p1.x) / 2, cy = (p0.y + p1.y) / 2;
    const q = pts.map(p => ({ l: ((p.x - cx) * rx + (p.y - cy) * ry) * sc, f: (p.x - cx) * fx + (p.y - cy) * fy }));
    const K = Math.max(3, Math.round(W / 80) + 1), b = [];
    for (let k = 0; k < K; k++) {
      const lat = (k / (K - 1) - 0.5) * W; let v = 0;
      for (let i = 0; i + 1 < q.length; i++) if ((q[i].l - lat) * (q[i + 1].l - lat) <= 0 && q[i].l !== q[i + 1].l) { v = q[i].f + (q[i + 1].f - q[i].f) * (lat - q[i].l) / (q[i + 1].l - q[i].l); break; }
      b.push(clamp(v, -C.MAX_BEND, C.MAX_BEND));
    }
    const c = { id: a.id, side: a.side, x: cx, y: cy, facing, width: W, depth: a.depth, bend: b, pin: null, mode: 'line', body: [], alive: true, clear: C.SHAPE_CLEAR, entrenched: a.entrenched, digging: a.digging, leaving: 0, charge: null };
    c.bend = limitBend(sim, c, b);
    trimFriendly(sim, c);
    const N = Math.max(8, Math.ceil(c.width / 25));
    for (let k = 0; k <= N; k++) {
      const lat = (k / N - 0.5) * c.width, o = bendAt(c, lat), x = c.x + rx * lat + fx * o, y = c.y + ry * lat + fy * o;
      if (x < 6 || y < 6 || x > C.W - 6 || y > C.H - 6 || enemyClear(sim, a.side, x, y) < C.SHAPE_CLEAR - 8) return null;
    }
    // The men walk from the old trench to the new one: that walk may not pass through an enemy formation,
    // so a trench can never be redrawn on the far side of the enemy's line.
    for (let k = 0; k <= 8; k++) {
      const la = (k / 8 - 0.5) * a.width, oa = bendAt(a, la), lc = (k / 8 - 0.5) * c.width, oc = bendAt(c, lc);
      const x0 = a.x - Math.sin(a.facing) * la + Math.cos(a.facing) * oa, y0 = a.y + Math.cos(a.facing) * la + Math.sin(a.facing) * oa;
      const x1 = c.x + rx * lc + fx * oc, y1 = c.y + ry * lc + fy * oc, D = dist(x0, y0, x1, y1);
      const c0 = enemyClear(sim, a.side, x0, y0, true);                    // (already that close: it may still pull away)
      for (let d = 25; d < D; d += 25) if (enemyClear(sim, a.side, x0 + (x1 - x0) * d / D, y0 + (y1 - y0) * d / D, true) < Math.min(40, c0 - 1)) return null;
    }
    const out = { x: c.x, y: c.y, facing, width: c.width, depth: a.depth, bend: c.bend };
    if (dry) return out;
    a.x = c.x; a.y = c.y; a.facing = facing; a.width = c.width; a.bend = c.bend; a.pin = null; a.clear = C.SHAPE_CLEAR;
    redig(a); computeBody(a);
    return out;
  }
  function bendToEnemy(sim, a) {
    if (!a.alive || a.leaving > 0 || a.charge || !(a.entrenched || a.digging)) return false;
    a.clear = null; autoBend(sim, a); trimFriendly(sim, a); trimEnemy(sim, a); redig(a); return true;
  }

  // If a friendly trench is nearby, take post on the open end of it, same facing, so the
  // trench grows longer instead of two armies digging in on top of each other.
  // The point at one end (sg = -1 or +1) of a trench.
  function endPoint(a, sg) {
    const o = a.bend ? a.bend[sg > 0 ? a.bend.length - 1 : 0] : 0;
    return { x: a.x - Math.sin(a.facing) * sg * a.width / 2 + Math.cos(a.facing) * o, y: a.y + Math.cos(a.facing) * sg * a.width / 2 + Math.sin(a.facing) * o };
  }

  // Stretch and bend the nearest end of trench `a` until it meets the nearest end of trench `b`.
  function connect(sim, a, b) {
    const ok = t => t && t.alive && t.mode === 'line' && (t.entrenched || t.digging) && t.leaving <= 0 && !t.charge;
    if (!ok(a) || !ok(b) || a === b || a.side !== b.side) return false;
    // Two trenches lying side by side cannot be joined end to end.
    { const qa = segClosest(b, a.x, a.y), qb = segClosest(a, b.x, b.y);
      if (dist(qa.x, qa.y, a.x, a.y) < C.TRENCH_GAP || dist(qb.x, qb.y, b.x, b.y) < C.TRENCH_GAP) return false; }
    let best = Infinity, sgA = 1, T = null;
    for (const sa of [-1, 1]) for (const sb of [-1, 1]) {
      const p = endPoint(a, sa), q = endPoint(b, sb), d = dist(p.x, p.y, q.x, q.y);
      if (d < best) { best = d; sgA = sa; T = q; }
    }
    if (best > 700) return false;
    const fx = Math.cos(a.facing), fy = Math.sin(a.facing), rx = -fy, ry = fx;
    const lat = (T.x - a.x) * rx + (T.y - a.y) * ry, fwd = (T.x - a.x) * fx + (T.y - a.y) * fy;
    const other = -sgA * a.width / 2, newW = (lat - other) * sgA;
    if (newW < a.width * 0.3 || newW > a.width * 2.5) return false;
    const K = Math.max(3, Math.round(newW / 80) + 1), nb = new Array(K);
    const lo = Math.min(other, lat);
    for (let k = 0; k < K; k++) nb[k] = bendAt(a, lo + k / (K - 1) * newW);
    const end = sgA > 0 ? K - 1 : 0, step = newW / (K - 1) * 1.2;
    nb[end] = clamp(fwd, -C.MAX_BEND, C.MAX_BEND);
    if (sgA > 0) for (let k = K - 2; k >= 0; k--) nb[k] = clamp(nb[k], nb[k + 1] - step, nb[k + 1] + step);
    else for (let k = 1; k < K; k++) nb[k] = clamp(nb[k], nb[k - 1] - step, nb[k - 1] + step);
    a.x += rx * (lat + other) / 2; a.y += ry * (lat + other) / 2; a.width = newW; a.pin = null;
    a.bend = limitBend(sim, a, nb);
    redig(a); return true;
  }

