/* ============================================================
   SIMULATION — game rules only. No DOM, no canvas, no drawing.
   The renderer and the computer opponent read this state and
   send commands through Sim.orderMove / Sim.entrench / Sim.halt.
   ============================================================ */
const Sim = (() => {
  // Every number here is a tuning knob.
  const C = {
    W: 3200, H: 2000,          // map size in world units
    MEN_PER_DOT: 10,
    MAX_ARMY: 420,             // every army shares this maximum strength, in dots
    REINF_EVERY: 30,           // seconds between reinforcement convoys
    REINF_DOTS: 20,            // each army gets up to this many dots (200 troops) per convoy
    ROADS: 3,                  // supply roads running east to west
    INTERCEPT: 45,             // reinforcements on the march that come this close to an enemy formation are destroyed
    ROAD_BLOCK: 70,            // an enemy formation this close to a road is sitting on it
    COL_ABREAST: 5,            // dots side by side in a marching column
    COL_LAT: 6, COL_RANK: 7,   // spacing inside a column
    DOT_SP: 7,                 // natural spacing between dots in a battle line
    LINE_DEPTH: 35,            // how deep a battle line is
    MAX_STRETCH: 2.5,          // how far a small army can stretch its line to match a bigger one
    CONTACT: 260,              // an enemy this close makes a column deploy
    FIRE: 300,                 // firing range
    RELEASE: 300,              // beyond this an army counts as out of contact
    MIN_GAP: 90,               // lines advancing on the enemy stop this far away
    FIRE_K: 0.010,             // casualties per second inflicted by each firing dot
    COLUMN_FIRE: 0.12,         // a column fights at this fraction of its strength
    COLUMN_VULN: 1.5,          // extra losses when caught in column
    ENTRENCH_DEF: 0.25,        // entrenched armies take this fraction of losses from the front
    FLANK_TAKEN: 1.6,          // extra losses when fired on from the flank or rear
    FLANK_DEALT: 0.5,          // an army firing out to its flank fires at half strength
    FLANK_COS: Math.cos(70 * Math.PI / 180),
    DIG_TIME: 14, UNDIG_TIME: 5,
    TRENCH_DEPTH: 21,          // entrenched armies thin out into a longer, shallower line
    LINK_RANGE: 380,           // deployed lines this close to a friendly line slide over to stand beside it
    STANDOFF: 200,             // a trench bends forward until it is this far from the enemy in front of it
    CLEAR: 100,                // trenches and lines keep at least this far from any enemy formation
    CHARGE_EXPOSED: 2.5,       // losses multiplier while crossing open ground in a charge
    CHARGE_MELEE: 1.2,         // losses multiplier once the chargers are at the enemy trench
    CHARGE_DEFENDER: 0.85,     // defenders hit by chargers at their line lose their cover but keep a small edge
    CHARGE_RETREAT: 1.6,       // losses multiplier while falling back
    CHARGE_BREAK: 0.30,        // charge morale hits zero at this share of casualties
    CHARGE_RANGE: 700,         // furthest enemy an army can be sent over the top against
    CHARGE_REACH: 40,          // chargers stop this close to the enemy line
    MAX_BEND: 500,             // furthest a trench can bow forward or back from its straight line
    JOIN_RANGE: 450,           // entrenching this close to a friendly trench extends that trench

    BREAK_FRAC: 0.12,          // an army breaks when it falls to this share of its starting strength
    LINE_TURN: 0.2,            // radians per second a deployed line can wheel
    LINE_ADV: 0.4,             // a deployed line advances at this share of march speed
    WIDTH_RATE: 30,
    MAX_CORPSES: 1400
  };

  const NAMES = ['1st', '2nd', '3rd', '4th', '5th', '6th'];

  function rng(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s + 0x6D2B79F5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Bigger armies march slower (logistics), smaller ones faster.
  const speedOf = n => 14 + 11000 / (n + 100);
  const naturalWidth = n => n * C.DOT_SP * C.DOT_SP / C.LINE_DEPTH;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);

  function makeArmy(sim, side, n, x, y, heading) {
    const a = {
      id: sim.nextId++, side, n0: n, name: NAMES[sim.armies.filter(o => o.side === side).length] + ' Army',
      x, y, heading, facing: heading, mode: 'column', width: naturalWidth(n), depth: C.LINE_DEPTH, bend: null, pin: null,
      order: null, withdraw: false, trail: [],
      dig: 0, digging: false, entrenched: false, leaving: 0,
      near: null, nearDist: Infinity, nearPt: null,
      charge: null, lost: 0,
      formed: 1, firing: false, flanked: false, pending: 0, dmgAcc: 0,
      alive: true, body: [], ranks: [], dots: [], ai: {}
    };
    // Straight trail behind the head so the column starts fully formed.
    const len = Math.ceil(n / C.COL_ABREAST) * C.COL_RANK + 20;
    for (let d = len; d > 0; d -= 5) a.trail.push({ x: x - Math.cos(heading) * d, y: y - Math.sin(heading) * d });
    for (let i = 0; i < n; i++) a.dots.push({ x: 0, y: 0, jx: sim.rand() - 0.5, jy: sim.rand() - 0.5 });
    computeRanks(a);
    for (let i = 0; i < n; i++) { const s = columnSlot(a, i); a.dots[i].x = s.x; a.dots[i].y = s.y; }
    sim.armies.push(a);
    return a;
  }

  function create(seed) {
    const sim = {
      C, time: 0, armies: [], corpses: [], events: [], nextId: 1, winner: null,
      roads: [], nextReinf: C.REINF_EVERY, roadsOpen: [C.ROADS, C.ROADS],
      rand: rng(seed || 1)
    };
    for (let i = 0; i < C.ROADS; i++) sim.roads.push({ y0: C.H * (i + 1) / (C.ROADS + 1), amp: 0 /* straight for now; roads will bend only around obstacles once there are any */, freq: 1.5 + sim.rand() * 2, ph: sim.rand() * 6.28, cut: [false, false] });
    const sizes = [420, 300, 220, 140];
    const ys = [0.2, 0.42, 0.62, 0.82];
    const order = [0, 1, 2, 3];
    const shuffle = arr => { for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(sim.rand() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; };
    const py = shuffle(order.slice()), ey = shuffle(order.slice());
    sizes.forEach((n, i) => makeArmy(sim, 0, n, 620 + sim.rand() * 120, C.H * ys[py[i]], 0));
    sizes.forEach((n, i) => makeArmy(sim, 1, n, C.W - 620 - sim.rand() * 120, C.H * ys[ey[i]], Math.PI));
    return sim;
  }

  /* ---------- supply ---------- */

  const roadY = (r, x) => r.y0 + r.amp * Math.sin(x / C.W * 6.283 * r.freq + r.ph);

  // A side's road is cut when an enemy formation sits on it between that side's map edge
  // (where its off-map supply base is) and every one of its armies.
  function updateRoads(sim) {
    for (const side of [0, 1]) {
      let front = side === 0 ? Infinity : -Infinity;      // the friendly body point nearest the base edge
      for (const a of sim.armies) if (a.alive && a.side === side) for (const p of a.body) front = side === 0 ? Math.min(front, p.x) : Math.max(front, p.x);
      let open = 0;
      for (const r of sim.roads) {
        let cut = false;
        for (const e of sim.armies) if (e.alive && e.side !== side && !cut) for (const p of e.body) {
          if (Math.abs(p.y - roadY(r, p.x)) < C.ROAD_BLOCK && (side === 0 ? p.x < front : p.x > front)) { cut = true; break; }
        }
        r.cut[side] = cut; if (!cut) open++;
      }
      sim.roadsOpen[side] = open;
    }
  }

  // Each convoy brings every army up to REINF_DOTS, scaled down by the share of roads cut.
  function reinforce(sim, side) {
    const open = sim.roads.filter(r => !r.cut[side]);
    const per = Math.round(C.REINF_DOTS * open.length / sim.roads.length);
    let total = 0;
    if (per > 0) for (const a of sim.armies) if (a.alive && a.side === side) {
      const add = Math.min(per, C.MAX_ARMY - a.dots.length);
      if (add <= 0) continue;
      let road = open[0];
      for (const r of open) if (Math.abs(r.y0 - a.y) < Math.abs(road.y0 - a.y)) road = r;
      for (let k = 0; k < add; k++) {
        const x = side === 0 ? 4 - k * 5 : C.W - 4 + k * 5;   // they come up the road in a file
        a.dots.push({ x, y: roadY(road, x), jx: sim.rand() - 0.5, jy: sim.rand() - 0.5, via: road, reinf: true });
      }
      total += add;
    }
    const cutN = sim.roads.length - open.length;
    if (total || cutN) sim.events.push({ t: sim.time, side, text: 'reinforcements: +' + (total * C.MEN_PER_DOT) + ' troops' + (cutN ? ' (' + cutN + ' of ' + sim.roads.length + ' roads cut)' : '') });
  }

  // Reinforcements still on their way are helpless: any that run into an enemy formation are destroyed.
  function interceptReinforcements(sim) {
    for (const a of sim.armies) if (a.alive) {
      let lost = 0;
      for (let i = a.dots.length - 1; i >= 0; i--) {
        const d = a.dots[i];
        if (d.reinf && enemyClear(sim, a.side, d.x, d.y) < C.INTERCEPT) {
          a.dots.splice(i, 1); lost++;
          sim.corpses.push({ x: d.x, y: d.y, side: a.side, t: sim.time });
        }
      }
      if (lost) {
        a.cutOff = (a.cutOff || 0) + lost;
        if (!a.cutOffAt || sim.time - a.cutOffAt > 8) { a.cutOffAt = sim.time; sim.events.push({ t: sim.time, side: a.side, text: 'reinforcements for ' + a.name + ' ran into the enemy and were destroyed' }); }
      }
    }
  }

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

  function unTrench(a) { a.depth = C.LINE_DEPTH; a.bend = null; a.pin = null; }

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
    return clamp(Math.max(nat, e ? naturalWidth(e.dots.length) : 0), nat, nat * C.MAX_STRETCH);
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
    a.order = null; a.withdraw = false; a.trail.length = 0;
  }

  function toColumn(a) {
    const cx = a.x, cy = a.y;
    a.dots.sort((p, q) => ((p.x - cx) ** 2 + (p.y - cy) ** 2) - ((q.x - cx) ** 2 + (q.y - cy) ** 2));
    a.mode = 'column'; a.trail.length = 0;
    a.digging = false; a.dig = 0; unTrench(a);
    if (a.order) a.heading = Math.atan2(a.order.y - a.y, a.order.x - a.x);
  }

  /* ---------- commands (used by both the player and the computer) ---------- */

  // digIn: entrench on arrival. Meeting the enemy on the way cancels it.
  function orderMove(sim, a, x, y, digIn) {
    if (a.alive && a.charge) { fallBack(sim, a); return true; }   // any move order calls the charge off
    if (!a.alive || a.entrenched || a.leaving > 0) return false;
    x = clamp(x, 40, C.W - 40); y = clamp(y, 40, C.H - 40);
    a.order = { x, y, entrench: !!digIn };
    if (a.digging) { a.digging = false; a.dig = 0; unTrench(a); }
    const e = a.near;
    if (e && a.nearDist < C.RELEASE) {
      // Marching away from an enemy in contact = withdrawing in column. Towards = advancing.
      const p = aimPoint(a, e);
      a.withdraw = dist(x, y, p.x, p.y) > dist(a.x, a.y, p.x, p.y);
    } else a.withdraw = false;
    return true;
  }

  function halt(sim, a) { a.order = null; a.withdraw = false; }

  // Toggles: dig in, or climb out of the trenches.
  function entrench(sim, a) {
    if (!a.alive || a.leaving > 0 || a.charge) return false;
    if (a.entrenched) { a.leaving = C.UNDIG_TIME; return true; }
    if (a.digging) { a.digging = false; a.dig = 0; unTrench(a); return true; }
    a.order = null;
    let e = a.near;
    if (!e) e = nearestEnemyAnywhere(sim, a);
    if (a.mode === 'column') deploy(sim, a, e);
    // A trench always fronts the enemy the army is in touch with.
    const facesEnemy = !!(a.near && a.nearDist < 700);
    if (facesEnemy) { const p = aimPoint(a, a.near); a.facing = Math.atan2(p.y - a.y, p.x - a.x); }
    a.order = null; a.withdraw = false; a.digging = true; a.dig = 0;
    a.depth = C.TRENCH_DEPTH; a.bend = null; a.pin = null;
    const w = a.dots.length * C.DOT_SP * C.DOT_SP / C.TRENCH_DEPTH;
    // In contact the army digs where it stands; only out of contact does it go and extend a friendly trench.
    const inTouch = a.near && a.nearDist < 450;
    if (inTouch || !joinTrench(sim, a, w, facesEnemy)) layInPlace(sim, a, w);
    autoBend(sim, a);
    return true;
  }

  /* ---------- keeping clear of the enemy ---------- */

  function pointSeg(x, y, p, q) {
    const dx = q.x - p.x, dy = q.y - p.y, l2 = dx * dx + dy * dy;
    const t = l2 ? clamp(((x - p.x) * dx + (y - p.y) * dy) / l2, 0, 1) : 0;
    return Math.hypot(x - p.x - dx * t, y - p.y - dy * t);
  }
  // Distance from a point to the nearest enemy formation (its centre line, not just its dots).
  function enemyClear(sim, side, x, y) {
    let best = Infinity;
    for (const e of sim.armies) if (e.alive && e.side !== side) {
      const b = e.body;
      for (let i = 0; i < b.length; i++) { const d = pointSeg(x, y, b[i], b[Math.min(i + 1, b.length - 1)]); if (d < best) best = d; }
    }
    return best;
  }
  // How far a line can run from (ox, oy) along (ux, uy) before it nears the enemy or leaves the map.
  function extent(sim, side, ox, oy, ux, uy, maxLen) {
    for (let s = 0; s <= maxLen; s += 15) {
      const x = ox + ux * s, y = oy + uy * s;
      if (x < 6 || y < 6 || x > C.W - 6 || y > C.H - 6 || enemyClear(sim, side, x, y) < C.CLEAR) return Math.max(0, s - 15);
    }
    return maxLen;
  }
  // Dig where the army stands, shortening or shifting the trench so it never runs through the enemy.
  function layInPlace(sim, a, w) {
    const rx = -Math.sin(a.facing), ry = Math.cos(a.facing);
    const lo = extent(sim, a.side, a.x, a.y, -rx, -ry, w), hi = extent(sim, a.side, a.x, a.y, rx, ry, w);
    let from, to;
    if (lo + hi <= w) { from = -lo; to = hi; }
    else if (lo < w / 2) { from = -lo; to = from + w; }
    else if (hi < w / 2) { to = hi; from = to - w; }
    else { from = -w / 2; to = w / 2; }
    if (to - from < 80) { const m = (from + to) / 2; from = m - 40; to = m + 40; }
    a.x += rx * (from + to) / 2; a.y += ry * (from + to) / 2; a.width = to - from;
  }
  // Pull any stretch of trench back until it stands clear of the enemy.
  function limitBend(sim, a, b) {
    const fx = Math.cos(a.facing), fy = Math.sin(a.facing), K = b.length;
    for (let k = 0; k < K; k++) {
      const lat = (k / (K - 1) - 0.5) * a.width, bx = a.x - fy * lat, by = a.y + fx * lat;
      let guard = 60;
      while (Math.abs(b[k]) > 1 && guard-- > 0 && enemyClear(sim, a.side, bx + fx * b[k], by + fy * b[k]) < C.CLEAR)
        b[k] -= Math.sign(b[k]) * Math.min(15, Math.abs(b[k]));
    }
    return b;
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
    if (a.entrenched) { a.entrenched = false; a.digging = true; a.dig = 0.4; }
    else a.dig = Math.min(a.dig, 0.4);
  }
  function reshape(sim, a, bend) {
    if (!a.alive || a.leaving > 0 || a.charge || !(a.entrenched || a.digging) || !a.bend) return false;
    a.bend = limitBend(sim, a, bend.map(v => clamp(v, -C.MAX_BEND, C.MAX_BEND))); a.pin = null;
    redig(a); return true;
  }
  function bendToEnemy(sim, a) {
    if (!a.alive || a.leaving > 0 || a.charge || !(a.entrenched || a.digging)) return false;
    autoBend(sim, a); redig(a); return true;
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

  /* ---------- over the top ---------- */

  // Leave the line and charge the nearest enemy. The army remembers its own position to fall back to.
  function charge(sim, a) {
    if (!a.alive || a.mode !== 'line' || a.leaving > 0 || a.charge) return false;
    const e = a.near;
    if (!e || a.nearDist > C.CHARGE_RANGE) return false;
    a.charge = {
      target: e.id, phase: 'advance', n0: a.dots.length, lost0: a.lost, morale: 1,
      home: { x: a.x, y: a.y, facing: a.facing, width: a.width, depth: a.depth, bend: a.bend, entrenched: a.entrenched, dig: a.dig, digging: a.digging }
    };
    a.entrenched = false; a.digging = false; a.dig = 0; a.bend = null; a.pin = null; a.order = null; a.withdraw = false;
    sim.events.push({ t: sim.time, side: a.side, text: a.name + ' goes over the top' });
    return true;
  }
  function fallBack(sim, a) {
    if (!a.charge || a.charge.phase === 'retreat') return false;
    a.charge.phase = 'retreat'; return true;
  }
  function updateCharge(sim, a, dt, v) {
    const c = a.charge, h = c.home;
    c.morale = clamp(1 - (a.lost - c.lost0) / (C.CHARGE_BREAK * c.n0), 0, 1);
    if (c.phase !== 'retreat' && c.morale <= 0) {
      c.phase = 'retreat';
      sim.events.push({ t: sim.time, side: a.side, text: a.name + "'s charge has broken. It is falling back" });
    }
    if (c.phase === 'retreat') {
      const dx = h.x - a.x, dy = h.y - a.y, L = Math.hypot(dx, dy), step = v * dt;
      if (L <= step + 1) {
        // Back in its own trench, which is still dug.
        a.x = h.x; a.y = h.y; a.facing = h.facing; a.width = h.width; a.depth = h.depth; a.bend = h.bend;
        a.entrenched = h.entrenched; a.digging = h.digging; a.dig = h.dig; a.charge = null;
      } else { a.x += dx / L * step; a.y += dy / L * step; }
      return;
    }
    const t = sim.armies.find(o => o.id === c.target);
    if (!t || !t.alive) {
      if (t && c.phase === 'melee' && t.entrenched) {
        // The chargers won the fight at the trench: they occupy it, turned to face the enemy's side.
        a.x = t.x; a.y = t.y; a.width = t.width; a.depth = t.depth; a.facing = t.facing + Math.PI;
        a.bend = t.bend ? t.bend.map(v => -v).reverse() : null; a.pin = null;
        a.entrenched = true; a.digging = false; a.dig = 1; a.charge = null;
        sim.events.push({ t: sim.time, side: a.side, text: a.name + ' has taken the enemy trench and now holds it' });
        return;
      }
      // The enemy broke before the chargers got in, or had no trench to take: back to their own line, under fire from anyone still in range.
      sim.events.push({ t: sim.time, side: a.side, text: a.name + ' has broken the enemy and is returning to its line' });
      c.phase = 'retreat'; return;
    }
    const p = t.mode === 'line' ? segClosest(t, a.x, a.y) : (a.nearPt || t);
    const dx = p.x - a.x, dy = p.y - a.y, L = Math.hypot(dx, dy);
    if (L > 1) a.facing = turnToward(a.facing, Math.atan2(dy, dx), 1.5 * dt);
    const touching = a.near === t && a.nearDist <= C.CHARGE_REACH + 5;   // any part of the line has reached them
    if (L > C.CHARGE_REACH && !touching) {
      c.phase = 'advance';
      const step = Math.min(v * dt, L - C.CHARGE_REACH);
      a.x += dx / L * step; a.y += dy / L * step;
    } else if (c.phase !== 'melee') {
      c.phase = 'melee';
      sim.events.push({ t: sim.time, side: a.side, text: a.name + ' has reached the enemy line' });
    }
  }

  function joinTrench(sim, a, w, facesEnemy) {
    const trenches = sim.armies.filter(o => o.alive && o !== a && o.side === a.side && o.mode === 'line' && (o.entrenched || o.digging) && o.leaving <= 0);
    let t = null, bd = C.JOIN_RANGE;
    for (const o of trenches) { const p = segClosest(o, a.x, a.y); const d = dist(p.x, p.y, a.x, a.y); if (d < bd) { bd = d; t = o; } }
    if (!t) return false;
    const rx0 = -Math.sin(t.facing), ry0 = Math.cos(t.facing);
    const first = ((a.x - t.x) * rx0 + (a.y - t.y) * ry0) >= 0 ? 1 : -1;
    for (const dir of [first, -first]) {
      let cur = t, wx = rx0 * dir, wy = ry0 * dir;
      for (let k = 0; k < 8; k++) {
        const ex = cur.x + wx * (cur.width / 2 + 4), ey = cur.y + wy * (cur.width / 2 + 4);
        const px = ex + wx * w / 2, py = ey + wy * w / 2;
        const next = trenches.find(o => { if (o === cur) return false; const q = segClosest(o, px, py); return dist(q.x, q.y, px, py) < w / 2 - 10; });
        if (next) {
          const ux = -Math.sin(next.facing), uy = Math.cos(next.facing);
          const sgn = ux * wx + uy * wy >= 0 ? 1 : -1;
          cur = next; wx = ux * sgn; wy = uy * sgn; continue;
        }
        // The open end of the neighbour's trench, where the two will meet.
        const crx = -Math.sin(cur.facing), cry = Math.cos(cur.facing), outward = wx * crx + wy * cry >= 0;
        const eb = cur.bend ? cur.bend[outward ? cur.bend.length - 1 : 0] : 0;
        const jx = ex + Math.cos(cur.facing) * eb, jy = ey + Math.sin(cur.facing) * eb;
        // With no enemy near, carry straight on. In contact, hinge at the joint and front the enemy.
        const facing = facesEnemy ? a.facing : cur.facing;
        let ux = -Math.sin(facing), uy = Math.cos(facing), sg = 1;
        if (ux * wx + uy * wy < 0) { ux = -ux; uy = -uy; sg = -1; }
        const len = extent(sim, a.side, jx, jy, ux, uy, w);
        if (len < w * 0.3) break;
        a.facing = facing; a.width = len;
        a.x = jx + ux * len / 2; a.y = jy + uy * len / 2;
        a.pin = { end: sg < 0, v: facesEnemy ? 0 : eb };
        if (!facesEnemy) { a.x -= Math.cos(facing) * eb; a.y -= Math.sin(facing) * eb; }
        return true;
      }
    }
    // Both ends are taken or blocked: dig a support trench just behind the line.
    if (!facesEnemy) {
      const q = segClosest(t, a.x, a.y);
      a.facing = t.facing;
      a.x = clamp(q.x - Math.cos(t.facing) * 75, 20, C.W - 20); a.y = clamp(q.y - Math.sin(t.facing) * 75, 20, C.H - 20);
    }
    return false;
  }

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

  function updateState(sim, a, dt) {
    const e = a.near, d = a.nearDist;
    const v = speedOf(a.dots.length);
    if (a.mode === 'column') {
      if (a.withdraw && (!e || d > C.CONTACT + 80)) a.withdraw = false;
      // Deploy on contact, or as soon as a deployed enemy line has us in range.
      if (e && !a.withdraw && (d < C.CONTACT || (d < C.FIRE && e.mode === 'line'))) { deploy(sim, a, e); return; }
      if (a.order) {
        const dx = a.order.x - a.x, dy = a.order.y - a.y, L = Math.hypot(dx, dy);
        if (L <= v * dt + 1) { a.x = a.order.x; a.y = a.order.y; const dig = a.order.entrench; a.order = null; if (dig) { entrench(sim, a); return; } }
        else {
          a.heading = Math.atan2(dy, dx);
          const nx = a.x + dx / L * v * dt, ny = a.y + dy / L * v * dt;
          // An enemy formation is a wall: a column cannot march through it.
          const c1 = enemyClear(sim, a.side, nx, ny);
          if (c1 < 60 && c1 < enemyClear(sim, a.side, a.x, a.y)) { a.order = null; a.withdraw = false; return; }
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
      if (a.leaving <= 0) { a.leaving = 0; a.entrenched = false; a.dig = 0; unTrench(a); }
      return;
    }
    if (a.entrenched) return;                  // immobile, facing fixed
    if (a.digging) {
      if (a.formed > 0.8) a.dig += dt / C.DIG_TIME;   // digging starts once the men are in place
      if (a.dig >= 1) { a.dig = 1; a.digging = false; a.entrenched = true; sim.events.push({ t: sim.time, side: a.side, text: a.name + ' is entrenched' }); }
      return;
    }
    const inContact = e && d < C.RELEASE;
    if (inContact) {
      const p = aimPoint(a, e);
      a.facing = turnToward(a.facing, Math.atan2(p.y - a.y, p.x - a.x), C.LINE_TURN * dt);
    }
    const want = desiredWidth(a, inContact ? e : null);
    // If an end of the line is running into an enemy formation, pull that end in.
    let squeezed = false;
    {
      const rx = -Math.sin(a.facing), ry = Math.cos(a.facing);
      for (const sg of [-1, 1]) {
        if (enemyClear(sim, a.side, a.x + rx * sg * a.width / 2, a.y + ry * sg * a.width / 2) < 70 && a.width > 80) {
          squeezed = true; a.width -= 80 * dt; a.x -= rx * sg * 40 * dt; a.y -= ry * sg * 40 * dt;
        }
      }
    }
    if (!squeezed) a.width += clamp(want - a.width, -C.WIDTH_RATE * dt, C.WIDTH_RATE * dt);
    if (!a.order && !squeezed) linkUp(sim, a, dt, v);
    if (a.order) {
      if (!inContact || a.withdraw) { toColumn(a); return; }
      const dx = a.order.x - a.x, dy = a.order.y - a.y, L = Math.hypot(dx, dy);
      const step = v * C.LINE_ADV * dt;
      if (L <= step + 1 || d < C.MIN_GAP) { const dig = a.order.entrench && L <= step + 1; a.order = null; if (dig) entrench(sim, a); }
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

  function fire(sim, a, dt) {
    const e = a.near;
    a.firing = false; a.outOfArc = false;
    if (!e || a.nearDist > C.FIRE) return;
    a.firing = true;
    let eff = a.mode === 'line' ? 0.25 + 0.75 * a.formed : C.COLUMN_FIRE;
    if (a.leaving > 0) eff *= 0.5;
    const ac = a.charge, ec = e.charge;
    if (ac) eff *= ac.phase === 'advance' ? 0.3 : ac.phase === 'retreat' ? 0.1 : 1;
    if (a.mode === 'line') {
      const p = aimPoint(a, e);
      const o = segClosest(a, p.x, p.y);
      const ang = Math.atan2(p.y - o.y, p.x - o.x);
      if (Math.cos(ang - a.facing) < C.FLANK_COS) { eff *= C.FLANK_DEALT; a.outOfArc = true; }
    }
    let mult = 1;
    if (ec) mult = ec.phase === 'advance' ? C.CHARGE_EXPOSED : ec.phase === 'retreat' ? C.CHARGE_RETREAT : C.CHARGE_MELEE;
    else if (ac && ac.phase === 'melee') mult = C.CHARGE_DEFENDER;   // hand to hand: no trench cover, only against the chargers
    else if (e.mode === 'column') mult = C.COLUMN_VULN;
    else {
      const cover = e.entrenched ? 1 : e.digging ? e.dig * 0.5 : 0;
      let def = 1 - (1 - C.ENTRENCH_DEF) * cover;
      // Measured from the nearest point of the target's line, so only fire from beyond the end counts.
      const o = segClosest(e, a.x, a.y);
      const ang = Math.atan2(a.y - o.y, a.x - o.x);
      if (Math.cos(ang - e.facing) < C.FLANK_COS) { def = Math.min(1, def * 2) * C.FLANK_TAKEN; e.flankedNow = true; }
      mult = def;
    }
    e.pending += C.FIRE_K * a.dots.length * eff * mult * dt;
  }

  function applyLosses(sim, a) {
    a.dmgAcc += a.pending; a.pending = 0;
    while (a.dmgAcc >= 1 && a.dots.length) {
      a.dmgAcc -= 1;
      const k = Math.floor(sim.rand() * a.dots.length);
      const d = a.dots[k];
      a.dots.splice(k, 1); a.lost++;
      sim.corpses.push({ x: d.x, y: d.y, side: a.side, t: sim.time });
    }
    if (a.dots.length <= Math.max(5, C.BREAK_FRAC * a.n0)) {
      for (const d of a.dots) sim.corpses.push({ x: d.x, y: d.y, side: a.side, t: sim.time });
      a.dots.length = 0; a.alive = false;
      sim.events.push({ t: sim.time, side: a.side, text: a.name + ' has broken', big: true });
    }
    if (sim.corpses.length > C.MAX_CORPSES) sim.corpses.splice(0, sim.corpses.length - C.MAX_CORPSES);
  }

  function step(sim, dt) {
    if (sim.winner !== null) return;
    const live = sim.armies.filter(a => a.alive);
    for (const a of live) computeBody(a);
    for (const a of live) {
      a.near = null; a.nearDist = Infinity; a.nearPt = null;
      for (const b of live) if (b.side !== a.side) {
        const r = bodyDist(a, b);
        if (r.d < a.nearDist) { a.nearDist = r.d; a.near = b; a.nearPt = r.pt; }
      }
    }
    for (const a of live) updateState(sim, a, dt);
    for (const a of live) updateDots(a, dt);
    interceptReinforcements(sim);
    for (const a of live) { a.flanked = !!a.flankedNow; a.flankedNow = false; }
    for (const a of live) fire(sim, a, dt);
    for (const a of live) { a.flanked = a.flanked || !!a.flankedNow; applyLosses(sim, a); }
    sim.time += dt;
    updateRoads(sim);
    if (sim.time >= sim.nextReinf) { sim.nextReinf += C.REINF_EVERY; reinforce(sim, 0); reinforce(sim, 1); }
    const s0 = sim.armies.some(a => a.alive && a.side === 0), s1 = sim.armies.some(a => a.alive && a.side === 1);
    if (!s0 || !s1) sim.winner = s0 ? 0 : s1 ? 1 : -1;
  }

  const strength = (sim, side) => sim.armies.reduce((s, a) => s + (a.alive && a.side === side ? a.dots.length : 0), 0);

  return { C, create, step, orderMove, halt, entrench, reshape, bendToEnemy, connect, charge, fallBack, bendAt, roadY, speedOf, naturalWidth, lineGeom, strength, dist };
})();
