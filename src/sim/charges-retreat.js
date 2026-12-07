  // FILE sim/charges-retreat.js : going over the top, driving defenders out, routs, the retreat order and fall-back lines.
  /* ---------- over the top ---------- */

  // The assault party an army currently has out, if any.
  const detOf = (sim, a) => { if (!a.det) return null; const d = sim.armies.find(o => o.id === a.det); return d && d.alive ? d : (a.det = null, null); };

  // Over the top: half the army leaves the line and charges the nearest enemy as an assault party.
  // The other half stays where it is, so a trench stays held. The party comes back to it afterwards.
  function charge(sim, a, tgt) {
    if (!a.alive || a.mode !== 'line' || a.leaving > 0 || a.charge || a.parent || a.rout || detOf(sim, a)) return false;
    // A planned offensive names the trench to storm; otherwise it is the nearest enemy.
    let e = a.near, ed = a.nearDist, ept = a.nearPt;
    if (tgt && tgt.alive && tgt !== e) { const r = bodyDist(a, tgt); e = tgt; ed = r.d; ept = r.pt; }
    if (!e || ed > C.CHARGE_RANGE || a.dots.length < 24) return false;
    if (chargeWait(sim, a) > 0) return false;
    a.chargedAt = sim.time;
    const going = [], staying = [];
    a.dots.forEach((d, i) => ((i % 2 === 0 && !d.reinf && going.length < a.dots.length * C.CHARGE_SHARE) ? going : staying).push(d));   // every other man, all along the line
    a.dots = staying;
    const p = blankArmy(sim, a.side, going.length, a.name + ' assault', a.x + Math.cos(a.facing) * bendAt(a, 0), a.y + Math.sin(a.facing) * bendAt(a, 0), a.facing);
    Object.assign(p, {
      mode: 'line', width: Math.min(a.width, naturalWidth(going.length) * 1.5), dots: going, parent: a.id,
      near: e, nearDist: ed, nearPt: ept,
      charge: { target: e.id, phase: 'advance', n0: going.length, lost0: 0, morale: 1, reached: false, home: { x: a.x, y: a.y, facing: a.facing, width: a.width, depth: a.depth, bend: null, entrenched: false } }
    });
    computeBody(p);
    sim.armies.push(p); a.det = p.id;
    sim.events.push({ t: sim.time, side: a.side, text: a.name + (a.entrenched || a.digging ? ' sends half its men over the top' : ' sends half its men forward in a charge') });
    return true;
  }
  // Seconds until this army has reorganised enough to go over the top again.
  const chargeWait = (sim, a) => Math.max(0, C.CHARGE_COOLDOWN - (sim.time - (a.chargedAt === undefined ? -999 : a.chargedAt)));
  function fallBack(sim, a) {
    const p = a.charge ? a : detOf(sim, a);
    if (!p || p.charge.phase === 'retreat') return false;
    p.charge.phase = 'retreat'; return true;
  }
  // The assault party is back: its men rejoin the army they came from.
  function rejoin(sim, p, a) {
    for (const d of p.dots) a.dots.push(d);
    p.dots = []; p.alive = false; p.mergedInto = a.id; p.charge = null; a.det = null;
  }
  function updateCharge(sim, a, dt, v) {
    const c = a.charge, h = c.home;
    const par = a.parent ? sim.armies.find(o => o.id === a.parent && o.alive) : null;
    c.morale = clamp(1 - (a.lost - c.lost0) / ((c.brk || C.CHARGE_BREAK) * c.n0), 0, 1);
    if (c.phase !== 'retreat' && c.morale <= 0) {
      c.phase = 'retreat';
      sim.events.push({ t: sim.time, side: a.side, text: a.name + ' has broken off its charge and is falling back' });
    }
    if (c.phase === 'retreat') {
      a.bend = null;
      const hx = par ? par.x : h.x, hy = par ? par.y : h.y;
      const dx = hx - a.x, dy = hy - a.y, L = Math.hypot(dx, dy), step = v * dt;
      if (L <= step + 25) {
        if (par) rejoin(sim, a, par);
        else { a.charge = null; a.parent = null; a.name = a.name.replace(' assault', ' remnant'); }   // nothing left to go back to
      } else { a.x += dx / L * step; a.y += dy / L * step; }
      return;
    }
    if (c.phase === 'take') {
      // The defenders are running. Once they are clear of the trench the whole army moves up into it.
      const k = c.take, f = sim.armies.find(o => o.id === k.from);
      if (f && f.alive && dist(f.x, f.y, k.x, k.y) < 170 && sim.time - k.at < 15) return;
      const who = par || a, nm = who.name;
      if (par) rejoin(sim, a, par); else { a.charge = null; a.parent = null; }
      occupyTrench(sim, who, k);
      sim.events.push({ t: sim.time, side: who.side, text: nm + ' has taken the trench it stormed and is moving up to hold it', big: true });
      return;
    }
    // Whoever stands in the way gets charged: chargers never pass through an enemy formation.
    let t = sim.armies.find(o => o.id === c.target);
    if (a.near && a.near.id !== c.target && a.nearDist <= C.CHARGE_REACH + 5 && !(t && t.alive && bodyDist(a, t).d <= C.CHARGE_REACH + 25)) { c.target = a.near.id; t = a.near; }
    if (!t || !t.alive) {
      if (t && c.phase === 'melee' && t.entrenched && !t.takenBy) {
        // The assault won the fight at the trench. The whole army moves up and takes it over.
        t.takenBy = a.id;
        const who = par || a, nm = who.name;
        if (par) rejoin(sim, a, par); else { a.charge = null; a.parent = null; }
        occupyTrench(sim, who, t);
        sim.events.push({ t: sim.time, side: who.side, text: nm + ' has taken the trench it stormed and is moving up to hold it' });
        return;
      }
      // Someone else holds the trench, the enemy broke before the chargers got in, or there was no
      // trench to take: back to their own line, under fire from anyone still in range.
      sim.events.push({ t: sim.time, side: a.side, text: a.name + ' is returning to its own line' });
      c.phase = 'retreat'; return;
    }
    // Each party makes for the stretch of the enemy line opposite it, and keeps clear of other chargers.
    const p = t.mode === 'line' ? segClosest(t, a.x, a.y) : (a.nearPt || t);
    const dx = p.x - a.x, dy = p.y - a.y, L = Math.hypot(dx, dy);
    if (L > 1) {
      // Come in square to the enemy line, so the two lines meet front to front instead of crossing.
      let want = Math.atan2(dy, dx);
      if (t.mode === 'line' && L < 260) { const opp = t.facing + Math.PI; want = Math.cos(want - opp) >= 0 ? opp : t.facing; }
      a.facing = turnToward(a.facing, want, 1.5 * dt);
    }
    const rx = -Math.sin(t.facing), ry = Math.cos(t.facing);
    for (const o of sim.armies) {
      if (o === a || !o.alive || o.side !== a.side || !o.charge || o.charge.phase === 'retreat') continue;
      const gap = (a.x - o.x) * rx + (a.y - o.y) * ry, need = (a.width + o.width) / 2 * 0.8;
      if (Math.abs(gap) < need && dist(a.x, a.y, o.x, o.y) < need * 1.5) {
        const sg = gap > 0 ? 1 : gap < 0 ? -1 : (a.id > o.id ? 1 : -1);
        a.x += rx * sg * v * 0.7 * dt; a.y += ry * sg * v * 0.7 * dt;
      }
    }
    // Close to the enemy the party's line gives way wherever it would run into them, so it laps
    // round a curved trench instead of standing across it.
    if (L < 320) {
      const K = Math.max(5, Math.round(a.width / 60) + 1);
      a.bend = wrapBend(sim, a, K);
    } else a.bend = null;
    const touching = a.near === t && a.nearDist <= C.CHARGE_REACH + 5;   // any part of the line has reached them
    if (c.phase === 'melee' && c.reached) {
      t.hitAt = sim.time;                                                // no repair work while men are fighting in the trench
      if (t.entrenched && !behind(t, a)) {
        // The fight for the trench: defenders who lose too many men while it lasts are thrown out of it.
        if (!t.storm || sim.time - t.storm.last > 6) t.storm = { n0: t.dots.length, lost0: t.lost };
        t.storm.last = sim.time;
        if (t.lost - t.storm.lost0 >= C.TRENCH_BREAK * t.storm.n0 && !t.takenBy && driveOut(sim, t, par || h)) {
          sim.events.push({ t: sim.time, side: t.side, text: t.name + ' has been driven out of its trench', big: true });
          // Every party in that trench stops fighting; this one holds it until the army can move up.
          for (const o of sim.armies) if (o !== a && o.alive && o.charge && o.charge.target === t.id && o.charge.phase !== 'retreat') o.charge.phase = 'retreat';
          c.phase = 'take'; c.take = { x: t.sx, y: t.sy, facing: t.sf, width: t.sw, mode: 'line', bend: null, at: sim.time, from: t.id };
          return;
        }
      }
    }
    // Once in the fight they stay in it unless the enemy really pulls away, so the state cannot flicker.
    const far = c.phase === 'melee' ? (L > C.CHARGE_REACH + 60 && !(a.near === t && a.nearDist <= C.CHARGE_REACH + 40)) : (L > C.CHARGE_REACH && !touching);
    if (far) {
      c.phase = 'advance';
      const wire = t.entrenched && t.wire > 0 && L < C.WIRE_DEPTH + C.CHARGE_REACH && !behind(t, a) ? 1 - C.WIRE_SLOW * t.wire : 1;
      c.inWire = wire < 1;
      const step = Math.min(v * C.CHARGE_SPEED * wire * dt, Math.max(0, L - C.CHARGE_REACH));
      if (L > 1) { a.x += dx / L * step; a.y += dy / L * step; }
    } else if (c.phase !== 'melee') {
      c.phase = 'melee';
      if (!c.reached) {                                                    // once per charge
        c.reached = true; sim.events.push({ t: sim.time, side: a.side, text: a.name + ' has reached the enemy line' });
        // Parties that go in together are one charge: the trench is knocked about once, not once for each.
        if (t.entrenched || t.digging) { if (sim.time - (t.bitAt || -999) > C.TRENCH_WAVE) { t.trench = Math.max(C.TRENCH_FLOOR, t.trench - C.TRENCH_BITE); t.wire = Math.max(0, (t.wire || 0) - C.WIRE_CHARGE); t.bitAt = sim.time; } t.hitAt = sim.time; }
      }
    }
  }
  // Thrown out of its trench: the army leaves it and falls back in column behind where it stood,
  // shaken for a while. Its own assault party, if it has one out, is called home.
  function driveOut(sim, t, from) {
    if (!t.alive || !t.entrenched || t.parent) return false;
    t.sx = t.x; t.sy = t.y; t.sf = t.facing; t.sw = t.width;
    return rout(sim, t);
  }
  // Where a beaten army runs to: the end of the nearest road on its own edge of the map.
  function roadEnd(sim, a) {
    const x = a.side === 0 ? 70 : C.W - 70; let best = null, bd = Infinity;
    for (const r of sim.roads) { const y = roadY(r, x), d = dist(a.x, a.y, x, y); if (d < bd) { bd = d; best = { x, y }; } }
    return best || { x, y: a.y };
  }
  // The army runs: out of its trench if it is in one, in column, for its fall-back line if it was given
  // one and for its road end if not. It takes no orders until it has its cohesion back.
  function rout(sim, t) {
    if (!t.alive || t.parent || t.charge || t.rout) return false;
    if (t.entrenched) leaveTrench(sim, t);
    t.entrenched = false; t.digging = false; t.dig = 0; t.leaving = 0; unTrench(t); t.storm = null;
    t.routed = sim.time; t.noAutoDig = false; t.chase = null;
    const det = detOf(sim, t); if (det && det.charge) det.charge.phase = 'retreat';
    const fb = t.fallback, to = fb || roadEnd(sim, t);
    t.fallback = null;
    t.rout = { until: sim.time + C.ROUT_CONTROL, x: to.x, y: to.y, line: !!fb };
    t.order = { x: to.x, y: to.y, entrench: !!fb, path: route(sim, t.x, t.y, to.x, to.y) }; t.withdraw = true;
    toColumn(t);
    return true;
  }
  // The player's (or the computer's) own order to retreat: the same as being broken.
  function retreat(sim, a) {
    if (!a.alive || a.parent || a.rout) return false;
    if (a.charge) return false;
    if (!rout(sim, a)) return false;
    sim.events.push({ t: sim.time, side: a.side, text: a.name + ' is retreating' + (a.rout.line ? ' to its fall-back line' : ' toward its road end') });
    return true;
  }
  // A fall-back line: where the army goes, and digs in, when it is driven out or told to retreat.
  // Set on an old trench it snaps to it, and the army will move into that trench.
  function setFallback(sim, a, x, y) {
    if (!a.alive || a.parent) return false;
    if (x == null) { a.fallback = null; return true; }
    x = clamp(x, 40, C.W - 40); y = clamp(y, 40, C.H - 40);
    const w = workAt(sim, x, y, 110);
    if (w) { const c = segClosest(w, x, y); x = c.x; y = c.y; }
    a.fallback = { x, y, work: w ? w.id : null };
    return true;
  }
