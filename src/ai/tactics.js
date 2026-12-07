  // FILE ai/tactics.js : when to charge, road raids round a flank, and picking hills and towns to march to.
  // Is this the moment to go over the top? A dug-in enemy needs a clear edge in numbers;
  // an enemy caught in column or still deploying, or one far weaker, is an opening.
  function goodCharge(a) {
    const e = a.K.near, n = a.dots.length;
    if (!e || a.flanked || a.K.nearDist > C.FIRE) return false;
    if (Sim.stamina(SIM, a) < 0.5) return false;        // tired men are rested before they are sent over the top
    const en = e.dots.length;
    if (e.charge) return false;
    if (a.mode === 'line' && a.formed < 0.9) return false;      // never from a half-formed line
    // A held trench is not to be stormed without overwhelming numbers, unless it has just been wrecked.
    // (Trench raids, which only mean to wreck the trench, are decided separately.)
    // Attacks behind a barrage now go through a planned offensive (see offensive()), with its countdown and
    // the warning it gives. Outside one, only a wrecked trench or crushing numbers tempt it.
    if (e.entrenched) return n >= en * (e.trench < 0.6 ? 2 : 4);
    if (e.mode === 'column' || e.formed < 0.5) return n >= en * 1.5;   // an opening, but only with a clear edge
    return n >= en * 2;
  }

  // How close a point is to any enemy formation.
  function foeDist(foes, x, y) {
    let best = Infinity;
    for (const f of foes) for (const p of f.body) { const d = Sim.dist(p.x, p.y, x, y); if (d < best) best = d; }
    return best;
  }
  // A way round the end of the enemy's line to one of their supply roads, or null if both flanks are shut.
  function roadRaidRoute(ai, a, foes) {
    const sim = ai.sim, back = ai.side === 1 ? 1 : -1;
    let tx = ai.side === 1 ? Infinity : -Infinity;
    for (const f of foes) for (const p of f.body) tx = ai.side === 1 ? Math.min(tx, p.x) : Math.max(tx, p.x);
    tx -= back * 480;
    if (tx < 160 || tx > C.W - 160) return null;
    let best = null;
    for (const ey of [70, C.H - 70]) {
      let road = sim.roads[0];
      for (const r of sim.roads) if (Math.abs(Sim.roadY(r, tx) - ey) < Math.abs(Sim.roadY(road, tx) - ey)) road = r;
      const pts = [{ x: a.x, y: a.y }, { x: a.x + back * 260, y: a.y }, { x: a.x + back * 260, y: ey }, { x: tx, y: ey }, { x: tx, y: Sim.roadY(road, tx) }];
      let clear = true, len = 0;
      for (let i = 1; i + 1 < pts.length && clear; i++) {
        const p = pts[i], q = pts[i + 1], L = Sim.dist(p.x, p.y, q.x, q.y); len += L;
        for (let d = 0; d <= L && clear; d += 60) if (foeDist(foes, p.x + (q.x - p.x) * d / L, p.y + (q.y - p.y) * d / L) < 350) clear = false;
      }
      if (clear && (!best || len < best.len)) best = { len, wps: pts.slice(1) };
    }
    return best && best.wps;
  }
  // One army on a road raid: march round, sit on the road, come home when worn down. True while the raid goes on.
  function raidStep(ai, a) {
    const sim = ai.sim, r = a.ai.raid;
    if (a.entrenched) {
      if (r.phase === 'back') { a.ai.raid = null; ai.nextRoadRaid = sim.time + 180; return false; }
      r.phase = 'sit';
      if (a.dots.length < Math.max(40, r.n0 * 0.5) && !Sim.detOf(sim, a)) { Sim.entrench(sim, a); r.phase = 'back'; r.moving = false; r.wps = r.way.slice().reverse().slice(1).concat([r.home]); }
      return true;
    }
    if (a.digging) return true;
    if (a.mode === 'line') {
      // Just out of the trench: step back in column. Deployed again later means it ran into someone, so fight it out as usual.
      if (!r.moving) { r.moving = true; const w = r.wps.shift(); Sim.orderMove(sim, a, w.x, w.y, r.wps.length === 0); return true; }
      if (a.order) return true;
      a.ai.raid = null; ai.nextRoadRaid = sim.time + 180; return false;
    }
    r.moving = true;
    if (!a.order) {
      if (r.wps.length) { const w = r.wps.shift(); Sim.orderMove(sim, a, w.x, w.y, r.wps.length === 0); }
      else Sim.entrench(sim, a);
    }
    return true;
  }

  // The summits on the map, one per hill (two mounds that run together count once, at the higher one).
  function summits(sim) {
    if (sim.tops) return sim.tops;
    const tops = [];
    for (const h of sim.hills.slice().sort((p, q) => Sim.heightAt(sim, q.x, q.y) - Sim.heightAt(sim, p.x, p.y)))
      if (Sim.heightAt(sim, h.x, h.y) > 0.5 && !tops.some(t => Sim.dist(t.x, t.y, h.x, h.y) < 260)) tops.push({ x: h.x, y: h.y });
    return (sim.tops = tops);
  }
  // A hill worth marching to: free, not spoken for by a friend, one this army can reach before the enemy,
  // and close enough to the enemy to fight from. A hilltop away from the fighting is of no use to anyone.
  function pickHill(ai, a, mine, foes) {
    const sim = ai.sim; let best = null, bs = Infinity;
    summits(sim).forEach((t, k) => {
      if (mine.some(o => o !== a && (o.ai.hill === k || (Sim.dist(o.x, o.y, t.x, t.y) < 230 && (o.entrenched || o.digging))))) return;
      if (a.ai.hillTried && a.ai.hillTried[k] > sim.time) return;
      const my = Sim.dist(a.x, a.y, t.x, t.y); if (my > 1100) return;
      let foe = Infinity, held = false;
      for (const f of foes) { const d = Sim.dist(f.x, f.y, t.x, t.y); if (d < foe) foe = d; if (d < 260 && (f.entrenched || f.digging)) held = true; }
      if (held || foe < 330 || my > foe * 1.15) return;                 // theirs already, or they would be there first
      if (foe > 850) return;                                            // too far from any enemy to matter
      // Not behind our own line either: some friend must not already stand between this hill and the enemy.
      const fwd = ai.side === 1 ? -1 : 1;
      if (mine.some(o => o !== a && (o.entrenched || o.digging) && (o.x - t.x) * fwd > 150 && Math.abs(o.y - t.y) < 500)) return;
      const score = my + foe;                                           // the nearest hill that is nearest the enemy
      if (score < bs) { bs = score; best = k; }
    });
    return best;
  }

  // A town worth marching to: not ours, within reach, no known enemy sitting on it, and not already
  // the errand of another of our armies. Towns pay points, and the ones on the railway sit on the track.
  function pickTown(ai, a, mine, foes) {
    const sim = ai.sim; let best = null, bs = Infinity;
    const sites = sim.towns.map(t => ({ id: t.id, x: t.x, y: t.y, owner: t.owner, junction: t.junction, depot: sim.depots.some(d => d.town === t.id) }))
      .concat(sim.depots.filter(d => d.town == null).map(d => ({ id: 100 + d.id, x: d.x, y: d.y, owner: d.owner, depot: true })));
    for (const t of sites) {
      if (t.owner === ai.side) continue;
      if (a.ai.townTried && a.ai.townTried[t.id] > sim.time) continue;
      if (mine.some(o => o !== a && o.ai.town === t.id)) continue;
      const my = Sim.dist(a.x, a.y, t.x, t.y); if (my > 1300) continue;
      if (foeDist(foes, t.x, t.y) < 420) continue;
      const sc = my - (t.depot ? 600 : t.junction ? 250 : 0);     // depots decide who runs the railway
      if (sc < bs) { bs = sc; best = t; }
    }
    return best;
  }

