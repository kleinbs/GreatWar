/* ============================================================
   COMPUTER OPPONENT — reads the simulation and issues the same
   commands a player can. Knows nothing about drawing.
   ============================================================ */
const AI = (() => {
  const C = Sim.C;

  function create(sim, side) {
    return { sim, side, clock: 0, idle: 0, stale: 0, refFoe: 0, refMine: 0 };
  }

  // Is this the moment to go over the top? A dug-in enemy needs a clear edge in numbers;
  // an enemy caught in column or still deploying, or one far weaker, is an opening.
  function goodCharge(a) {
    const e = a.K.near, n = a.dots.length;
    if (!e || a.flanked || a.K.nearDist > C.FIRE) return false;
    const en = e.dots.length;
    if (e.charge) return false;
    if (a.mode === 'line' && a.formed < 0.9) return false;      // never from a half-formed line
    // A held trench is not to be stormed without overwhelming numbers, unless it has just been wrecked.
    // (Trench raids, which only mean to wreck the trench, are decided separately.)
    // Shellfire changes that: a trench that is wrecked or pinned down by a barrage can be carried at
    // far shorter odds, and one that is both at about even numbers.
    if (e.entrenched) {
      const wrecked = e.trench < 0.6, pinned = (e.supp || 0) >= 0.5;
      return n >= en * (wrecked && pinned ? 0.95 : pinned ? 1.7 : wrecked ? 2 : 4);
    }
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

  // A spot for a battery: behind our army that is closest to the enemy, far enough back to be out of
  // rifle range with room to spare, close enough that the enemy is well inside the guns' reach.
  function gunSpot(ai, g, mine, foes) {
    const sim = ai.sim, back = ai.side === 1 ? 1 : -1;
    let best = null, bs = Infinity;
    for (const a of mine) if (!a.parent && a.K.near) {
      const p = a.K.nearPt || a.K.near;
      // Two or three batteries spread along the front rather than all behind one army.
      const crowd = sim.guns.filter(o => o.alive && o !== g && o.side === ai.side && Sim.dist(o.x, o.y, a.x, a.y) < 500).length;
      const sc = a.K.nearDist + crowd * 400;
      if (sc < bs) { bs = sc; best = { a, p }; }
    }
    if (!best) return null;
    const { a, p } = best;
    let dx = a.x - p.x, dy = a.y - p.y, L = Math.hypot(dx, dy) || 1;
    dx /= L; dy /= L;
    if (dx * back < 0.2) { dx = back; dy = 0; }                  // never in front of our own line
    const want = Math.min(C.GUN_RANGE * 0.72, L + 330);
    for (const r of [want, want + 120, want + 240]) {
      const x = Math.max(60, Math.min(C.W - 60, p.x + dx * r)), y = Math.max(60, Math.min(C.H - 60, p.y + dy * r));
      if (foeDist(foes, x, y) <= C.FIRE + 220) continue;
      // Not on top of another of our batteries: one lucky shell should not catch two.
      const near = sim.guns.find(o => o.alive && o !== g && o.side === ai.side && Sim.dist(o.x, o.y, x, y) < 130);
      if (near) { const sy = y + (y > C.H / 2 ? -170 : 170); if (foeDist(foes, x, sy) > C.FIRE + 220) return { x, y: sy }; continue; }
      return { x, y };
    }
    return null;
  }
  // What a deployed battery should shell. Troops in the open in reach: leave it to the guns' own choice.
  // An enemy battery firing from not too far off: knock it out. Otherwise wear down the most battered
  // enemy trench in reach, so the raids that follow find it wrecked.
  function gunAim(ai, g, foes) {
    const sim = ai.sim, inReach = f => f.dots.some((d, i) => i % 9 === 0 && Sim.gunReach(g, d.x, d.y));
    const at = f => f.ghost ? { x: f.x, y: f.y } : { army: f.id };      // a line only remembered is shelled where it was last seen
    // A barrage ordered ahead of a charge comes before everything else.
    if (ai.barrage) { const b = foes.find(f => f.id === ai.barrage.target && !f.ghost); if (b && inReach(b)) return at(b); }
    if (foes.some(f => !f.entrenched && !f.digging && inReach(f))) return null;
    const cb = sim.guns.filter(o => o.alive && o.side !== ai.side && Sim.sees(sim, ai.side, o) && o.state === 'deployed' && sim.time - (o.shotAt || -99) < 20 && Sim.gunReach(g, o.x, o.y) && Sim.dist(g.x, g.y, o.x, o.y) < 900)
      .sort((p, q) => Sim.dist(g.x, g.y, p.x, p.y) - Sim.dist(g.x, g.y, q.x, q.y))[0];
    if (cb) return { gun: cb.id };
    const t = foes.filter(f => f.entrenched && inReach(f)).sort((p, q) => p.trench - q.trench || Sim.dist(g.x, g.y, p.x, p.y) - Sim.dist(g.x, g.y, q.x, q.y))[0];
    return t ? at(t) : null;
  }
  // The computer's shopping. A scout first, since it cannot see past its own lines without one. Then guns,
  // because guns are what break a trench line, and an army lost is replaced as soon as it can be afforded.
  // Fighters only to answer enemy aircraft it has seen, only two at a time, and fewer the more it has lost.
  function shop(ai, mine, foes) {
    const sim = ai.sim, side = ai.side, can = it => !Sim.cantBuy(sim, side, it), pts = sim.points[side];
    const planes = sim.planes.filter(p => p.alive && p.side === side);
    const count = k => planes.filter(p => p.kind === k).length;
    // Keep count of aircraft lost, so the computer learns not to feed them in.
    for (const k of ['scout', 'fighter']) {
      const key = k + 'Had', n = count(k);
      if (n < (ai[key] || 0)) { ai[k + 'Lost'] = (ai[k + 'Lost'] || 0) + (ai[key] - n); ai[k + 'Wait'] = sim.time + 120 * ai[k + 'Lost']; }
      ai[key] = n;
    }
    const armies = mine.filter(a => !a.parent).length, guns = sim.guns.filter(g => g.alive && g.side === side).length;
    if (armies < 4 && can('army')) { Sim.buy(sim, side, 'army'); return; }
    if (!count('scout') && sim.time > (ai.scoutWait || 0) && (ai.scoutLost || 0) < 4 && can('scout')) { Sim.buy(sim, side, 'scout'); return; }
    // Down an army: two batteries to hold the line with, then save for the replacement.
    if (armies < 4 && guns >= 2) return;
    if (can('gun')) { Sim.buy(sim, side, 'gun'); return; }
    if (guns < C.GUN_MAX) return;                                        // saving for the next battery
    const theirs = sim.planes.filter(p => p.alive && p.side !== side && p.state !== 'landed' && Sim.sees(sim, side, p));
    if (theirs.length) ai.airSeen = sim.time;
    if (sim.time - (ai.airSeen || -999) < 90 && !count('fighter') && sim.time > (ai.fighterWait || 0) && (ai.fighterLost || 0) < 6 && pts >= 2 * C.COST_FIGHTER && planes.length + 2 <= C.PLANE_MAX) {
      Sim.buy(sim, side, 'fighter'); Sim.buy(sim, side, 'fighter'); return;
    }
    // Guns at the limit and points to spare: another army for the line.
    if (pts >= C.COST_ARMY + 2 * C.COST_FIGHTER && can('army')) Sim.buy(sim, side, 'army');
  }
  // The computer's aircraft: a scout circles over the enemy's front, fighters over our own front to guard it.
  // Repaired aircraft go back up. (They head home on their own when badly hit.)
  function planes(ai, mine, foes) {
    const sim = ai.sim, mid = list => { let x = 0, y = 0; for (const a of list) { x += a.x; y += a.y; } return list.length ? { x: x / list.length, y: y / list.length } : null; };
    const front = mine.filter(a => a.K.near && a.K.nearDist < 900), theirs = mid(foes), ours = mid(front.length ? front : mine);
    if (!theirs || !ours) return;
    for (const p of sim.planes) if (p.alive && p.side === ai.side) {
      if (p.state === 'returning') continue;
      // The scout circles just behind their front, where it can see their guns as well as their line.
      const tgt = p.kind === 'scout' ? { x: theirs.x + (ai.side === 1 ? -150 : 150), y: theirs.y } : { x: (ours.x * 2 + theirs.x) / 3, y: ours.y };
      if (p.state === 'landed') {
        // Fighters go up in pairs when it has a pair: one on its own waits for the other to be repaired.
        const mates = sim.planes.filter(q => q.alive && q.side === ai.side && q.kind === 'fighter' && q !== p);
        if (p.kind === 'fighter' && mates.some(q => q.state === 'landed' && q.hp < C.FIGHTER.hp * 0.95)) continue;
        if (!p.next) Sim.planeTo(sim, p, tgt.x, tgt.y); continue;
      }
      if (!p.order || Sim.dist(p.order.x, p.order.y, tgt.x, tgt.y) > 400) Sim.planeTo(sim, p, tgt.x, tgt.y);
    }
  }
  // The computer's batteries: buy when it can, set up behind the front, get out from under rifle fire,
  // shift when shelled hard or when nothing is in reach.
  function guns(ai, mine, foes, elapsed) {
    const sim = ai.sim;
    shop(ai, mine, foes);
    for (const g of sim.guns) if (g.alive && g.side === ai.side) {
      const m = g.ai;
      if (g.state === 'limbered') {
        if (g.order) continue;
        if (m.wait > sim.time) continue;
        const s = gunSpot(ai, g, mine, foes);
        if (s && Sim.dist(s.x, s.y, g.x, g.y) > 40) Sim.gunMove(sim, g, s.x, s.y, true);
        else if (s || foeDist(foes, g.x, g.y) > C.FIRE + 100) Sim.gunDeploy(sim, g);
        m.wait = sim.time + 10; m.idle = 0;
      } else if (g.state === 'deployed' || g.state === 'setup') {
        // Enemy troops close enough to shoot the crews: pack up and pull back.
        if (g.underFire || foeDist(foes, g.x, g.y) < C.FIRE + 60) { Sim.gunPack(sim, g); m.wait = 0; continue; }
        if (g.state === 'deployed' && sim.time - (m.aimed || -99) > 8) { m.aimed = sim.time; Sim.gunTarget(sim, g, gunAim(ai, g, foes)); }
        m.idle = g.firing ? 0 : (m.idle || 0) + elapsed;
        // Nothing in reach for a while: move up to where it can do some good.
        if (m.idle > 40) { Sim.gunPack(sim, g); m.idle = 0; continue; }
        // Shelled and badly hurt: shift a little way so their guns have to find it again.
        if (g.hp < 45 && sim.time - (g.shelled || -99) < 4 && !m.shifted) {
          m.shifted = true; const back = ai.side === 1 ? 1 : -1;
          Sim.gunMove(sim, g, g.x + back * 150, g.y + (sim.rand() < 0.5 ? -1 : 1) * 220, true);
        }
      }
    }
  }

  // The computer plays under the same fog as the player. It knows of an enemy army only while one of its
  // own units, roads or aircraft can see it. One that slips out of sight is remembered where it was last
  // seen, until that spot is seen empty or the memory is four minutes old.
  function knownFoes(ai) {
    const sim = ai.sim, mem = ai.mem = ai.mem || new Map(), vis = sim.sight && sim.sight[ai.side], out = [];
    for (const f of sim.armies) if (f.side !== ai.side && f.alive && f.body.length && Sim.sees(sim, ai.side, f)) { mem.set(f.id, { live: f, t: sim.time }); out.push(f); }
    for (const [id, m] of mem) {
      if (m.t === sim.time) continue;
      if (m.live) {
        // Just lost sight of it: keep a picture of it as it was.
        const f = m.live;
        m.ghost = Object.assign({}, f, { ghost: true, body: f.body.map(p => ({ x: p.x, y: p.y })), dots: f.dots.map(d => ({ x: d.x, y: d.y })), firing: false, charge: null, near: null, supp: 0, ai: {} });
        m.live = null;
      }
      const g = m.ghost;
      if (sim.time - m.t > 240 || (vis && Sim.seen(vis, g.x, g.y))) { mem.delete(id); continue; }
      out.push(g);
    }
    return out;
  }
  // No enemy seen or remembered: feel forward along the roads until something turns up.
  function explore(ai, mine) {
    const sim = ai.sim, fwd = ai.side === 1 ? -1 : 1;
    // A scout looks ahead of the armies for them.
    for (const p of sim.planes) if (p.alive && p.side === ai.side && p.kind === 'scout' && p.state !== 'returning' && !(p.state === 'landed' && p.next)) {
      let x = 0, y = 0, n = 0; for (const a of mine) { x += a.x; y += a.y; n++; }
      const tx = Math.max(300, Math.min(C.W - 300, x / n + fwd * 900));
      if (!p.order || Sim.dist(p.order.x, p.order.y, tx, y / n) > 400) Sim.planeTo(sim, p, tx, y / n);
    }
    for (const a of mine) {
      if (a.parent || a.charge || a.leaving > 0 || a.order || a.digging) continue;
      if (a.entrenched) { Sim.entrench(sim, a); continue; }
      const x = Math.max(260, Math.min(C.W - 260, a.x + fwd * 500));
      if (Math.abs(x - a.x) < 60) continue;                                 // at the far edge: nothing more to do
      let road = sim.roads[0];
      for (const r of sim.roads) if (Math.abs(Sim.roadY(r, x) - a.y) < Math.abs(Sim.roadY(road, x) - a.y)) road = r;
      // Keep the armies spread out as they started, drifting toward the nearest road only a little.
      Sim.orderMove(sim, a, x, a.y + (Sim.roadY(road, x) - a.y) * 0.15);
    }
  }

  function update(ai, dt) {
    ai.clock += dt;
    if (ai.clock < 1) return;
    const elapsed = ai.clock; ai.clock = 0;
    const sim = ai.sim;
    const mine = sim.armies.filter(a => a.alive && a.side === ai.side);
    if (!mine.length) return;
    const foes = knownFoes(ai);
    // What each of our armies knows to be nearest: the nearest enemy it can see or remembers.
    for (const a of mine) {
      if (a.near && foes.includes(a.near)) { a.K = { near: a.near, nearDist: a.nearDist, nearPt: a.nearPt }; continue; }
      const k = a.K = { near: null, nearDist: Infinity, nearPt: null };
      for (const f of foes) { const r = Sim.bodyDist(a, f); if (r.d < k.nearDist) { k.nearDist = r.d; k.near = f; k.nearPt = r.pt; } }
    }
    guns(ai, mine, foes, elapsed);
    if (!foes.length) { explore(ai, mine); return; }
    planes(ai, mine, foes);
    const byId = id => foes.find(f => f.id === id);
    const myTotal = Sim.strength(sim, ai.side), foeTotal = foes.reduce((n, f) => n + f.dots.length, 0);
    let anyEngaged = false;
    const dug = f => f.entrenched || f.digging;
    const soft = foes.filter(f => !dug(f));          // enemies caught outside a trench
    // The longer nothing happens, the worse the odds the computer will accept.
    const threshold = Math.max(0.35, 0.9 - ai.idle / 150);

    // Biggest armies choose first so smaller ones can pile on to their targets.
    mine.sort((p, q) => q.dots.length - p.dots.length);

    // Stalemate breaker: if neither side's strength has really moved for two minutes and we are not
    // the weaker side, the strongest dug-in army climbs out to look for a fight.
    if (Math.abs(foeTotal - ai.refFoe) > foeTotal * 0.05 || Math.abs(myTotal - ai.refMine) > myTotal * 0.05) { ai.refFoe = foeTotal; ai.refMine = myTotal; ai.stale = 0; }
    else ai.stale += elapsed;
    // That only applies while there is an enemy in the open to go after. Against a dug-in line the computer holds its own.
    if (ai.stale > 120 && myTotal >= foeTotal * 0.9 && soft.length) {
      const d = mine.find(a => a.entrenched && a.leaving <= 0 && !a.charge && !Sim.detOf(sim, a) && !(a.hgt > 0.45));   // never the one holding a hill
      if (d) { Sim.entrench(sim, d); d.ai.target = null; }
      ai.stale = 60;
    }
    // Trench against trench the computer does not just sit. Every so often it raids the enemy trench it
    // has the best odds against, to wreck it, and it sends one army round an open flank to sit on a supply road.
    const holding = mine.filter(a => !a.parent);
    // An enemy army kept back out of the fighting (a reserve) does not count: the front is still a stalemate.
    const softNear = soft.filter(f => mine.some(a => !a.parent && Sim.dist(a.x, a.y, f.x, f.y) < 600 + a.width / 2 + f.width / 2));
    const stalemate = !softNear.length && holding.every(a => a.entrenched || a.ai.raid);
    ai.dugFor = stalemate ? (ai.dugFor || 0) + elapsed : 0;
    // A barrage ordered earlier: when the trench is pinned down, or the guns have had their time, over the top.
    if (ai.barrage) {
      const b = ai.barrage, e = byId(b.target), el = sim.time - b.t0;
      if (!e || e.ghost || !e.entrenched || !stalemate) ai.barrage = null;
      else if ((el > 14 && (e.supp || 0) >= 0.6) || el > 50) {
        ai.barrage = null;
        // Only if the shelling told: an unshaken trench is left alone, and the guns have still worn it down.
        if ((e.supp || 0) >= 0.4 || e.trench < 0.6) {
          let sent = 0;
          for (const a of holding.slice().sort((p, q) => q.dots.length - p.dots.length)) {
            if (sent >= 2 || !a.entrenched || a.ai.raid || a.K.near !== e || a.K.nearDist > C.FIRE + 40 || Sim.detOf(sim, a) || Sim.chargeWait(sim, a) > 0 || a.dots.length < 150) continue;
            if (Sim.charge(sim, a)) { a.ai.charged = sim.time; sent++; }
          }
        }
        ai.lastRaid = sim.time;
      }
    }
    if (stalemate && !ai.barrage && ai.dugFor > 40 && sim.time - (ai.lastRaid || -999) > 70) {
      let pick = null, ps = 0;
      for (const a of holding) {
        const e = a.K.near;
        if (!a.entrenched || a.ai.raid || !e || !e.entrenched || a.K.nearDist > C.FIRE + 40 || Sim.detOf(sim, a) || Sim.chargeWait(sim, a) > 0) continue;
        if (a.dots.length < 180 || a.dots.length < e.dots.length * 0.9) continue;
        const sc = a.dots.length / e.dots.length * (2 - e.trench);
        if (sc > ps) { ps = sc; pick = a; }
      }
      // With guns that can reach that trench, shell it first and go in behind the barrage.
      const e = pick && pick.K.near;
      const batteries = e ? sim.guns.filter(g => g.alive && g.side === ai.side && g.state === 'deployed' && g.ammo >= 6 && e.dots.some((d, i) => i % 9 === 0 && Sim.gunReach(g, d.x, d.y))) : [];
      if (pick && batteries.length) { ai.barrage = { target: e.id, t0: sim.time }; for (const g of batteries) g.ai.aimed = -99; }
      else if (pick && Sim.charge(sim, pick)) { pick.ai.charged = sim.time; ai.lastRaid = sim.time; }
      else ai.lastRaid = sim.time - 50;                       // nobody fit for it: look again soon
    }
    if (stalemate && ai.dugFor > 120 && sim.time > (ai.nextRoadRaid || 0) && holding.length >= 3 && !holding.some(a => a.ai.raid)) {
      ai.nextRoadRaid = sim.time + 60;
      const cand = holding.filter(a => a.entrenched && a.dots.length >= 100 && !Sim.detOf(sim, a)).sort((p, q) => p.dots.length - q.dots.length)[0];
      const way = cand && roadRaidRoute(ai, cand, foes);
      if (way) {
        cand.ai.raid = { phase: 'go', way, wps: way.slice(), n0: cand.dots.length, home: { x: cand.x, y: cand.y } };
        cand.ai.target = null; Sim.entrench(sim, cand);
        ai.nextRoadRaid = sim.time + 300;
      }
    }
    for (const a of mine) {
      const m = a.ai;
      const n = a.dots.length;
      if (a.leaving > 0) continue;
      if (a.charge) { anyEngaged = true; continue; }
      if (m.raid && raidStep(ai, a)) continue;

      if (a.entrenched) {
        if (a.firing) {
          anyEngaged = true; m.quiet = 0;
          // Trench against trench is a stalemate: with a clear edge in numbers, go over the top.
          if (goodCharge(a) && sim.time - (m.charged || -99) > 45) { Sim.charge(sim, a); m.charged = sim.time; continue; }
        }
        // Enemy nearby but out of range: bend the trench forward to reach them.
        else if (a.K.near && !dug(a.K.near) && a.K.nearDist < 650 && sim.time - (m.rebend || -99) > 30) { Sim.bendToEnemy(sim, a); m.rebend = sim.time; }
        else m.quiet = (m.quiet || 0) + elapsed;
        // Climb out once the front has been quiet for a while and we are not outmatched.
        // A hill is held on to while the enemy is anywhere near it. One far from the fighting is given up like any other trench.
        if (m.quiet > (a.hgt > 0.45 && a.K.nearDist < 900 ? 240 : 45) && soft.length && !Sim.detOf(sim, a) && ((a.K.nearDist > 700 && myTotal > foeTotal * 0.85) || myTotal > foeTotal * 1.25)) { Sim.entrench(sim, a); m.target = null; }
        // Dug in out of reach of everyone, with nothing to hold the place for: come out and move up to the fighting.
        if (!a.firing && a.K.nearDist > 800 && m.quiet > 30 && !soft.length && !m.raid && !Sim.detOf(sim, a)) { Sim.entrench(sim, a); m.target = null; m.hillTried = m.hillTried || {}; summits(sim).forEach((t, k) => { m.hillTried[k] = sim.time + 120; }); }
        continue;
      }
      if (a.digging) { if (a.firing) anyEngaged = true; continue; }

      // In contact: fight it out, and dig in if outnumbered here.
      if (a.mode === 'line' && a.K.near && a.K.nearDist < C.FIRE + 150 && !a.firing) {
        // Deployed but out of range: walk the line forward, unless they are dug in. Then dig in opposite them.
        if (dug(a.K.near)) Sim.entrench(sim, a);
        else if (!a.order) Sim.orderMove(sim, a, a.K.near.x, a.K.near.y);
        continue;
      }
      if (a.mode === 'line' && a.firing) {
        anyEngaged = true;
        if (goodCharge(a) && sim.time - (m.charged || -99) > 45) { Sim.charge(sim, a); m.charged = sim.time; continue; }
        if (dug(a.K.near)) { Sim.entrench(sim, a); continue; }      // never stand in the open shooting at a trench
        let foeLocal = 0, myLocal = 0;
        for (const f of foes) if (Sim.dist(f.x, f.y, a.x, a.y) < C.FIRE + 250) foeLocal += f.dots.length;
        for (const o of mine) if (Sim.dist(o.x, o.y, a.x, a.y) < 450) myLocal += o.dots.length;
        if (myLocal < foeLocal * 0.85 && !a.flanked) Sim.entrench(sim, a);
        continue;
      }
      if (a.withdraw || (a.order && a.order.entrench)) continue;

      // High ground first: while no fight is at hand, make for a free hill and dig in on top of it.
      if (m.hill != null) m.hill = null;                                  // the last attempt is over, one way or another
      if (a.mode === 'column' && !(a.hgt > 0.45) && (!a.K.near || a.K.nearDist > 480)) {
        const k = pickHill(ai, a, mine, foes);
        if (k != null) {
          const t = summits(sim)[k];
          m.hill = k; (m.hillTried = m.hillTried || {})[k] = sim.time + 90; m.target = null; m.plan = null;
          Sim.orderMove(sim, a, t.x, t.y, true);
          continue;
        }
      }

      // Free to manoeuvre: keep a plan for a while, then think again.
      m.planAge = (m.planAge || 0) + elapsed;
      const tgt = m.target ? byId(m.target) : null;
      const stale = !tgt || m.planAge > 12 || (m.at && Sim.dist(tgt.x, tgt.y, m.at.x, m.at.y) > 200);
      if (!stale) {
        if (!a.order && m.plan && m.plan.length) { const w = m.plan.shift(); Sim.orderMove(sim, a, w.x, w.y); }
        else if (!a.order) m.target = null;
        continue;
      }

      let best = null, bestScore = Infinity;
      for (const f of foes) {
        let support = 0;
        for (const o of mine) if (o !== a && o.ai.target === f.id) support += o.dots.length;
        // A dug-in enemy is only worth attacking with a crushing edge, however long things have been quiet.
        const need = f.dots.length * (f.entrenched ? 3.5 : f.digging ? 2 : 1);
        const odds = (n + support) / need;
        if (odds < (dug(f) ? 0.9 : threshold)) continue;
        const score = Sim.dist(a.x, a.y, f.x, f.y) / 1000 - Math.min(odds, 3) * 0.5;
        if (score < bestScore) { bestScore = score; best = f; }
      }

      if (best) {
        m.target = best.id; m.planAge = 0; m.at = { x: best.x, y: best.y };
        const busy = best.mode === 'line' && (best.entrenched || best.digging || best.firing);
        if (busy && Sim.dist(a.x, a.y, best.x, best.y) > C.FIRE + 60) {
          // Swing wide and come in on the end of the line rather than its front.
          const fx = Math.cos(best.facing), fy = Math.sin(best.facing);
          const rx = -fy, ry = fx;
          const side = ((a.x - best.x) * rx + (a.y - best.y) * ry) >= 0 ? 1 : -1;
          const out = best.width / 2 + C.FIRE + 90;
          const w1 = { x: best.x + rx * side * out + fx * 60, y: best.y + ry * side * out + fy * 60 };
          const w2 = { x: best.x - fx * 110, y: best.y - fy * 110 };
          const inFront = (a.x - best.x) * fx + (a.y - best.y) * fy > 0;
          m.plan = inFront ? [w1, w2] : [w2];
        } else m.plan = [{ x: best.x, y: best.y }];
        const w = m.plan.shift();
        Sim.orderMove(sim, a, w.x, w.y);
      } else {
        // Nothing worth attacking alone: close up on the strongest friend, or dig in if threatened.
        m.target = null; m.plan = null;
        const big = mine[0];
        if (a.K.near && a.K.nearDist < 650 && a.K.near.dots.length > n * 1.1) Sim.entrench(sim, a);
        else if (!soft.length && a.K.near) {
          // Everyone opposite is dug in: take up a line just out of their range and dig in too.
          const p = a.K.nearPt || a.K.near, d = a.K.nearDist, want = C.FIRE + 150;
          if (d < want + 110) Sim.entrench(sim, a);
          else {
            // Take up the line on the best ground on offer: a height within reach of them beats the flat.
            const L = Sim.dist(a.x, a.y, p.x, p.y) || 1, base = Math.atan2(a.y - p.y, a.x - p.x);
            let bx = p.x + (a.x - p.x) / L * (want + 30), by = p.y + (a.y - p.y) / L * (want + 30), bh = Sim.heightAt(sim, bx, by) + 0.15;
            for (const da of [-0.7, -0.35, 0.35, 0.7]) for (const rr of [want - 60, want + 30]) {
              const x = p.x + Math.cos(base + da) * rr, y = p.y + Math.sin(base + da) * rr;
              if (x < 80 || y < 80 || x > C.W - 80 || y > C.H - 80 || foeDist(foes, x, y) < want - 110) continue;
              const h = Sim.heightAt(sim, x, y);
              if (h > bh) { bh = h; bx = x; by = y; }
            }
            Sim.orderMove(sim, a, bx, by, true);
          }
        }
        else if (big !== a && Sim.dist(a.x, a.y, big.x, big.y) > 420) {
          const ang = Math.atan2(a.y - big.y, a.x - big.x);
          Sim.orderMove(sim, a, big.x + Math.cos(ang) * 330, big.y + Math.sin(ang) * 330);
          m.planAge = 6;
        } else Sim.halt(sim, a);
      }
    }
    ai.idle = anyEngaged ? 0 : ai.idle + elapsed;
  }

  return { create, update };
})();
