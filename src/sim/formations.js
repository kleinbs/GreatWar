  // FILE sim/formations.js : where each dot stands in a column or line, trench length and strength, deploying and forming column.
  /* ---------- formations ---------- */

  // Position of every rank of a column, walking back along the trail the head has travelled.
  function computeRanks(a) {
    const nRanks = Math.ceil(a.dots.length / C.COL_ABREAST);
    const ranks = a.ranks; ranks.length = 0;
    let px = a.x, py = a.y, acc = 0, next = 0;
    let dx = Math.cos(a.heading), dy = Math.sin(a.heading);
    ranks.push({ x: px, y: py, dx, dy });
    next = C.COL_RANK;
    for (let i = a.trail.length - 1; i >= 0 && ranks.length < nRanks; i--) {
      const q = a.trail[i];
      const seg = Math.hypot(px - q.x, py - q.y);
      if (seg < 1e-6) continue;
      const ux = (px - q.x) / seg, uy = (py - q.y) / seg;
      while (acc + seg >= next && ranks.length < nRanks) {
        const t = next - acc;
        ranks.push({ x: px - ux * t, y: py - uy * t, dx: ux, dy: uy });
        next += C.COL_RANK;
      }
      acc += seg; px = q.x; py = q.y;
    }
  }

  function columnSlot(a, i) {
    const r = a.ranks[Math.floor(i / C.COL_ABREAST)];
    if (!r) return null;                       // column has not marched far enough yet: wait
    const d = a.dots[i];
    const lat = ((i % C.COL_ABREAST) - (C.COL_ABREAST - 1) / 2) * C.COL_LAT + d.jx * 2;
    return { x: r.x - r.dy * lat + r.dx * d.jy * 2, y: r.y + r.dx * lat + r.dy * d.jy * 2 };
  }

  // A battle line is a box `width` wide and LINE_DEPTH deep. The same box with fewer
  // dots gives wider gaps, so a stretched army looks visibly thinner.
  function lineGeom(a) {
    const n = Math.max(1, a.dots.length);
    const s = Math.sqrt(a.width * a.depth / n);
    const R = Math.max(1, Math.round(a.depth / s));
    const F = Math.ceil(n / R);
    return { R, F, lat: a.width / F, dep: a.depth / R, fx: Math.cos(a.facing), fy: Math.sin(a.facing) };
  }
  function lineSlot(a, i, g) {
    const d = a.dots[i];
    const file = Math.floor(i / g.R), rank = i % g.R;
    const lat = (file + 0.5) * g.lat - a.width / 2 + d.jx * g.lat * 0.5;
    const dep = (rank + 0.5) * g.dep - a.depth / 2 + d.jy * g.dep * 0.5;
    const fwd = bendAt(a, lat) - dep;
    return { x: a.x - g.fy * lat + g.fx * fwd, y: a.y + g.fx * lat + g.fy * fwd };
  }

  function unTrench(a) { a.depth = C.LINE_DEPTH; a.bend = null; a.pin = null; a.digAt = null; a.redug = false; a.trench = 1; a.clear = null; }

  // Earthworks outlast the men: a trench an army leaves stays on the map, with its wear, wire and bunkers,
  // and either side can move into it later.
  function leaveTrench(sim, a) {
    if (!(a.width > 20)) return;
    sim.works.push({ id: sim.nextWork++, x: a.x, y: a.y, facing: a.facing, width: a.width, bend: a.bend ? a.bend.slice() : null,
      depth: C.TRENCH_DEPTH, trench: a.trench, wire: a.wire || 0, bunker: !!a.bunker, side: a.side, t: sim.time, from: a.id });
    if (sim.works.length > C.WORKS_MAX) sim.works.shift();
    a.wire = 0; a.bunker = false;
  }
  // The old trench nearest a point, if one is close enough to move into.
  function workAt(sim, x, y, reach) {
    let best = null, bd = reach === undefined ? C.REOCCUPY : reach;
    for (const w of sim.works) { const c = segClosest(w, x, y), d = dist(c.x, c.y, x, y); if (d < bd) { bd = d; best = w; } }
    return best;
  }
  // Move into an old trench: its line, shape and works become the army's. If it is too long the army
  // takes the stretch nearest it and the rest stays empty. Wire only guards the side it was strung on.
  function takeWork(sim, a, rec, w, want) {
    const rx = -Math.sin(rec.facing), ry = Math.cos(rec.facing), lat = (a.x - rec.x) * rx + (a.y - rec.y) * ry;
    sim.works.splice(sim.works.indexOf(rec), 1);
    const piece = (from, to) => { const o = { x: rec.x, y: rec.y, facing: rec.facing, width: rec.width, bend: rec.bend ? rec.bend.slice() : null }; cutTrench(o, from, to); return o; };
    let me = rec; const maxW = w * 1.5, W2 = rec.width / 2;
    if (rec.width > maxW) {
      const from = clamp(lat - maxW / 2, -W2, W2 - maxW), to = from + maxW;
      me = piece(from, to);
      if (from + W2 > 80) sim.works.push(Object.assign({}, rec, piece(-W2, from), { id: sim.nextWork++ }));
      if (W2 - to > 80) sim.works.push(Object.assign({}, rec, piece(to, W2), { id: sim.nextWork++ }));
    }
    a.x = me.x; a.y = me.y; a.facing = me.facing; a.width = me.width; a.bend = me.bend ? me.bend.slice() : null; a.pin = null;
    a.trench = rec.trench; a.wire = rec.wire; a.bunker = rec.bunker;
    if (Math.cos(want - a.facing) < 0) { a.facing += Math.PI; if (a.bend) a.bend = a.bend.map(v => -v).reverse(); a.wire = 0; }
  }

  // How long a trench really is, following its bends.
  function trenchLen(g) {
    let L = 0, px = 0, py = 0;
    for (let k = 0; k <= 14; k++) { const s = (k / 14 - 0.5) * g.width, o = bendAt(g, s); if (k) L += Math.hypot(s - px, o - py); px = s; py = o; }
    return L;
  }
  // How well a trench is manned: 1 at its proper length for the men in it (with a little slack), falling
  // as it is stretched. Twice the length, about half the strength. `n` = men, for a trench not yet occupied.
  function trenchHold(g, n) {
    if (n === undefined) { if (!(g.entrenched || g.digging) || !g.dots) return 1; n = g.dots.length; }
    const proper = n * C.DOT_SP * C.DOT_SP / C.TRENCH_DEPTH, L = trenchLen(g);
    return L > 1 ? clamp(C.THIN_SLACK * proper / L, C.THIN_FLOOR, 1) : 1;
  }

  // A trench is not straight: `bend` holds how far forward each control point along the
  // line sits, and the line curves smoothly through them.
  function bendAt(a, lat) {
    const b = a.bend; if (!b) return 0;
    const t = clamp(lat / a.width + 0.5, 0, 1) * (b.length - 1);
    const i = Math.min(b.length - 2, Math.floor(t)), u = t - i;
    const p0 = b[Math.max(0, i - 1)], p1 = b[i], p2 = b[i + 1], p3 = b[Math.min(b.length - 1, i + 2)];
    return 0.5 * (2 * p1 + (p2 - p0) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (3 * p1 - p0 - 3 * p2 + p3) * u * u * u);
  }

  function computeBody(a) {
    const b = a.body; b.length = 0;
    if (a.mode === 'line') {
      const rx = -Math.sin(a.facing), ry = Math.cos(a.facing);
      const N = a.bend ? Math.max(7, a.bend.length) : 7, fx = Math.cos(a.facing), fy = Math.sin(a.facing);
      for (let k = 0; k < N; k++) {
        const lat = (k / (N - 1) - 0.5) * a.width, o = bendAt(a, lat);
        b.push({ x: a.x + rx * lat + fx * o, y: a.y + ry * lat + fy * o });
      }
    } else {
      computeRanks(a);
      for (let k = 0; k < a.ranks.length; k += 6) b.push(a.ranks[k]);
      if (a.ranks.length) b.push(a.ranks[a.ranks.length - 1]);
    }
  }

  function bodyDist(a, b) {
    let best = Infinity, pt = null;
    for (const p of a.body) for (const q of b.body) {
      const d = (p.x - q.x) * (p.x - q.x) + (p.y - q.y) * (p.y - q.y);
      if (d < best) { best = d; pt = q; }
    }
    return { d: Math.sqrt(best), pt };
  }

  const aimPoint = (a, e) => e.mode === 'line' ? e : (a.nearPt || e);

  function desiredWidth(a, e) {
    const nat = naturalWidth(a.dots.length);
    return clamp(Math.max(nat, e && e.dots ? naturalWidth(e.dots.length) : 0), nat, nat * C.MAX_STRETCH);
  }

  /* ---------- changing formation ---------- */

  function deploy(sim, a, e) {
    // Head of the column becomes the centre of the line; the tail fans out to both flanks.
    const left = [], right = [];
    const nR = Math.ceil(a.dots.length / C.COL_ABREAST);
    for (let r = 0; r < nR; r++) {
      const chunk = a.dots.slice(r * C.COL_ABREAST, (r + 1) * C.COL_ABREAST);
      (r % 2 ? right : left).push(chunk);
    }
    a.dots = [].concat(...left.reverse(), ...right);
    if (a.order && a.order.entrench) sim.events.push({ t: sim.time, side: a.side, text: a.name + ' met the enemy and dropped its order to entrench' });
    a.mode = 'line';
    if (e) { const p = aimPoint(a, e); a.facing = Math.atan2(p.y - a.y, p.x - a.x); }
    else a.facing = a.heading;
    a.width = desiredWidth(a, e && a.nearDist < C.RELEASE ? e : null);
    const rally = a.routed != null && sim.time - a.routed < 90 && a.order && a.order.entrench;
    a.order = null; a.withdraw = false; a.trail.length = 0; a.entering = false;
    if (rally) entrench(sim, a);               // a beaten army caught on its way back digs in where it stands
  }

  function toColumn(a) {
    const cx = a.x, cy = a.y;
    a.dots.sort((p, q) => ((p.x - cx) ** 2 + (p.y - cy) ** 2) - ((q.x - cx) ** 2 + (q.y - cy) ** 2));
    a.mode = 'column'; a.trail.length = 0;
    a.digging = false; a.dig = 0; unTrench(a);
    if (a.order) { const w = a.order.path && a.order.path[0] || a.order; a.heading = Math.atan2(w.y - a.y, w.x - a.x); }
  }

