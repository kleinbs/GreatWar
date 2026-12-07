  // FILE sim/trench-works.js : wire and bunkers, old trenches left behind, re-occupying them, turning to face rear fire, joining a trench line.
  // Barbed wire and bunkers for the trench an army is dug into.
  function cantFortify(sim, a, what) {
    const cost = what === 'wire' ? C.COST_WIRE : C.COST_BUNKER;
    if (!a.alive || a.parent || !a.entrenched || a.leaving > 0) return 'Only an army dug into its trench can build ' + (what === 'wire' ? 'wire' : 'bunkers');
    if (what === 'wire' && a.wire >= 0.95) return 'The wire here is whole';
    if (what === 'bunker' && a.bunker) return 'This trench has its bunkers';
    if (a.storm && sim.time - a.storm.last < 8) return 'Not while the trench is being stormed';
    if (sim.points[a.side] < cost) return 'Needs ' + cost + ' points';
    return '';
  }
  function fortify(sim, a, what) {
    if (cantFortify(sim, a, what)) return false;
    sim.points[a.side] -= what === 'wire' ? C.COST_WIRE : C.COST_BUNKER;
    if (what === 'wire') a.wire = 1; else a.bunker = true;
    sim.events.push({ t: sim.time, side: a.side, text: a.name + (what === 'wire' ? ' has wired the front of its trench' : ' has built bunkers in its trench') });
    return true;
  }
  // For each stretch of a charging line: how far it must hang back to stay CHARGE_REACH short of any enemy.
  function wrapBend(sim, a, K) {
    const fx = Math.cos(a.facing), fy = Math.sin(a.facing), b = new Array(K), keep = C.CHARGE_REACH - 12;
    for (let k = 0; k < K; k++) {
      // Tested at the point itself and half a step to either side, so a trench met end on cannot slip between two points.
      const half = a.width / (K - 1) / 2;
      let v = 0, guard = 40;
      for (const off of [0, -half, half]) {
        const lat = clamp((k / (K - 1) - 0.5) * a.width + off, -a.width / 2, a.width / 2), bx = a.x - fy * lat, by = a.y + fx * lat;
        while (guard-- > 0 && enemyClear(sim, a.side, bx + fx * v, by + fy * v) < keep) v -= 12;
      }
      b[k] = v;
    }
    return b;
  }

  // Move into a captured trench: laid straight at the captor's own frontage, fronting the nearest
  // enemy still on the field, trimmed clear of enemy formations like any new trench, then shaped.
  function occupyTrench(sim, a, t) {
    let e = null, bd = Infinity, pt = null;
    for (const o of sim.armies) if (o.alive && o.side !== a.side) { const q = o.mode === 'line' ? segClosest(o, t.x, t.y) : o; const d = dist(q.x, q.y, t.x, t.y); if (d < bd) { bd = d; e = o; pt = q; } }
    const ox = a.x, oy = a.y;
    if (a.entrenched) leaveTrench(sim, a);
    // The works of the trench just taken come with it: its bunkers, not its wire, which faced the other way.
    let got = null;
    for (let i = sim.works.length - 1; i >= 0; i--) if (sim.works[i].from === t.from || (t.id != null && sim.works[i].from === t.id)) { got = sim.works[i]; sim.works.splice(i, 1); break; }
    a.x = t.x; a.y = t.y; a.mode = 'line';
    a.depth = C.TRENCH_DEPTH; a.bend = null; a.pin = null; a.charge = null; a.order = null; a.leaving = 0;
    const w = a.dots.length * C.DOT_SP * C.DOT_SP / C.TRENCH_DEPTH;
    // First choice: front the nearest enemy squarely. If that would lay the trench into another enemy
    // formation (captured trenches usually have enemy neighbours), keep to the line of the old trench
    // instead, turned whichever way is nearer to that enemy.
    // (Brian 12-06) A taken trench is turned round to face the enemy behind it: the old trench's own line,
    // facing back the way its defenders came from, unless the enemy is plainly the other way.
    const rev = t.facing + Math.PI;
    const tries = [threatTo(sim, a.side, t.x, t.y, t.facing, 1000) > 1.5 * threatTo(sim, a.side, t.x, t.y, rev, 1000) ? t.facing : rev];
    if (pt) tries.push(Math.atan2(pt.y - t.y, pt.x - t.x));
    for (const f of tries) {
      a.x = t.x; a.y = t.y; a.facing = f;
      layInPlace(sim, a, f === tries[tries.length - 1] ? Math.min(w, t.width) : w);
      let clear = true;
      for (let k = 0; k <= 8 && clear; k++) { const l = (k / 8 - 0.5) * a.width; if (enemyClear(sim, a.side, a.x - Math.sin(f) * l, a.y + Math.cos(f) * l) < 60) clear = false; }
      if (clear && a.width >= Math.min(w, t.width) * 0.5) break;
    }
    a.how = 'occupy@' + (sim.time | 0);
    autoBend(sim, a);
    trimFriendly(sim, a); trimEnemy(sim, a);
    // The trench is there already, but it only protects them once the men are in it.
    a.entrenched = false; a.digging = true; a.dig = 0.85; a.redug = true; a.trench = C.TRENCH_FLOOR; a.wire = 0; a.bunker = !!(got && got.bunker);
    computeBody(a); a.laidBody = a.body.slice(); a.body = [];
    a.digAt = { x: a.x, y: a.y }; a.x = ox; a.y = oy; computeBody(a);
  }

  // How much enemy strength stands toward one facing from a point: men weighted by how squarely in front and how near.
  // Beaten armies on the run do not count.
  function threatTo(sim, side, x, y, f, reach) {
    let n = 0;
    for (const o of sim.armies) if (o.alive && o.side !== side && !o.rout && o.dots.length) {
      const q = o.mode === 'line' ? segClosest(o, x, y) : o, d = dist(q.x, q.y, x, y);
      if (d > reach || d < 1) continue;
      const c = Math.cos(Math.atan2(q.y - y, q.x - x) - f);
      if (c > 0) n += o.dots.length * c / Math.max(200, d);
    }
    return n;
  }
  // An army in a trench being shot from behind, with no enemy worth the name in front, turns the trench round:
  // a short re-dig (REFACE_DIG of the way dug already), facing the enemy behind it. Wire, strung the other way, is lost.
  function reface(sim, a, dt) {
    if (!a.entrenched || a.parent || a.rout || detOf(sim, a) || a.mode !== 'line') { a.rearFor = 0; return; }
    a.rearFor = a.rear ? (a.rearFor || 0) + dt : Math.max(0, (a.rearFor || 0) - dt);
    if (a.rearFor < C.REFACE_AFTER || sim.time - (a.refaced || -999) < 60) return;
    const back = a.facing + Math.PI;
    if (threatTo(sim, a.side, a.x, a.y, back, C.FIRE + 150) <= 1.5 * threatTo(sim, a.side, a.x, a.y, a.facing, C.FIRE + 150)) return;
    a.rearFor = 0; a.refaced = sim.time;
    a.facing = back; if (a.bend) a.bend = a.bend.map(v => -v).reverse();
    a.wire = 0; a.entrenched = false; a.digging = true; a.digAt = null; a.dig = C.REFACE_DIG; a.redug = true;
    trimFriendly(sim, a); trimEnemy(sim, a);
    sim.events.push({ t: sim.time, side: a.side, text: a.name + ' is turning its trench round to face the enemy behind it', x: a.x, y: a.y });
  }

  function joinTrench(sim, a, w, facesEnemy, range) {
    const trenches = friendTrenches(sim, a);
    let t = null, bd = range + 200;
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
        if (dist(jx, jy, a.x, a.y) > range) break;      // the open end is too far: dig where we are
        const len = extent(sim, a.side, jx, jy, ux, uy, w);
        if (len < w * 0.5) break;
        a.facing = facing; a.width = len;
        a.x = jx + ux * len / 2; a.y = jy + uy * len / 2;
        a.pin = { end: sg < 0, v: facesEnemy ? 0 : eb };
        if (!facesEnemy) { a.x -= Math.cos(facing) * eb; a.y -= Math.sin(facing) * eb; }
        return true;
      }
    }
    // Both ends are taken or blocked: dig a support trench just behind the line.
    const q0 = segClosest(t, a.x, a.y);
    if (!facesEnemy && dist(q0.x, q0.y, a.x, a.y) < 60) {
      const q = q0;
      a.facing = t.facing;
      a.x = clamp(q.x - Math.cos(t.facing) * 75, 20, C.W - 20); a.y = clamp(q.y - Math.sin(t.facing) * 75, 20, C.H - 20);
    }
    return false;
  }

