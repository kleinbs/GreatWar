  // FILE ui/rail-towns.js : drawing the railway, trains, depots and towns.
  /* ---------- the railway, its trains and the towns ---------- */
  function drawRail() {
    const pts = sim.rail.pts, u = 1 / cam.scale;
    ctx.lineCap = 'butt';
    ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
    ctx.strokeStyle = 'rgba(60,52,40,0.55)'; ctx.lineWidth = 11; ctx.stroke();                 // the bed
    ctx.strokeStyle = 'rgba(40,34,28,0.9)'; ctx.lineWidth = 9; ctx.setLineDash([3, 9]); ctx.stroke(); ctx.setLineDash([]);   // sleepers
    ctx.strokeStyle = 'rgba(210,205,195,0.85)'; ctx.lineWidth = Math.max(1, 0.8 * u);
    for (const off of [-2.6, 2.6]) { ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p.x + off, p.y) : ctx.moveTo(p.x + off, p.y)); ctx.stroke(); }
    // The side that holds most of the depots runs the whole line, and it is picked out in that side's colour.
    for (const side of [0, 1]) {
      const h = sim.rail.held[side]; if (!h) continue;
      const y0 = 0, y1 = C.H;
      ctx.beginPath(); let first = true;
      for (let y = y0; y <= y1; y += 25) { const x = Sim.railX(sim, y) + (side === 0 ? -9 : 9); if (side !== 0 && !canSee(x, y)) { first = true; continue; } first ? ctx.moveTo(x, y) : ctx.lineTo(x, y); first = false; }
      ctx.strokeStyle = side === 0 ? 'rgba(45,105,190,0.75)' : 'rgba(190,60,48,0.75)'; ctx.lineWidth = Math.max(3, 2 * u); ctx.stroke();
    }
    // Rail depots: a long goods shed and a platform beside the track, with a siding.
    for (const d of sim.depots) {
      const ang = Math.atan2(40, Sim.railX(sim, d.y + 20) - Sim.railX(sim, d.y - 20));
      ctx.save(); ctx.translate(d.x, d.y); ctx.rotate(ang);
      ctx.strokeStyle = 'rgba(40,34,28,0.85)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-58, 0); ctx.quadraticCurveTo(-40, -12, -26, -12); ctx.lineTo(26, -12); ctx.quadraticCurveTo(40, -12, 58, 0); ctx.stroke();   // siding
      ctx.fillStyle = 'rgba(196,186,160,0.9)'; ctx.fillRect(-34, -22, 68, 7);                       // platform
      ctx.fillStyle = 'rgba(30,24,18,0.35)'; ctx.fillRect(-30, -40, 64, 20);                        // shadow
      ctx.fillStyle = '#4a4138'; ctx.fillRect(-32, -42, 64, 20);                                    // goods shed
      ctx.fillStyle = 'rgba(255,255,255,0.13)'; ctx.fillRect(-32, -42, 64, 10);
      ctx.fillStyle = '#2a2520'; for (const k of [-20, 0, 20]) ctx.fillRect(k - 4, -24, 8, 3);      // doors
      ctx.fillStyle = '#6b5a44'; ctx.fillRect(38, -38, 10, 10); ctx.fillRect(50, -36, 8, 8);        // stacked stores
      ctx.restore();
    }
    // Supply trains: an engine and four wagons run in from the map edge, stop at a depot, unload and go back.
    for (const t of sim.trains) {
      const T = C.TRAIN_TIME, dir = t.end === 0 ? 1 : -1;
      let f = sim.time <= t.t1 ? (sim.time - t.t0) / Math.max(1, t.t1 - t.t0) : sim.time < t.t1 + 5 ? 1 : 1 - (sim.time - t.t1 - 5) / T;
      f = Math.max(0, Math.min(1, f)); if (f <= 0 && sim.time > t.t1) continue;
      const head = t.end + (t.y - t.end) * f, back = sim.time > t.t1 + 5;
      for (let k = 0; k < 5; k++) {
        const y = head - dir * k * 37 * (back ? -1 : 1) - (back ? dir * 148 : 0), x = Sim.railX(sim, y);
        if (y < 0 || y > C.H || (t.side !== 0 && !canSee(x, y))) continue;
        const ang = Math.atan2(25, Sim.railX(sim, y + 25) - x), loco = back ? k === 4 : k === 0;
        ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
        ctx.fillStyle = loco ? '#1c1a18' : '#5a4630'; ctx.fillRect(-16, -8, 32, 16);
        ctx.fillStyle = COL.side[t.side]; ctx.fillRect(-16, -2.5, 32, 5);
        ctx.restore();
        if (loco && f > 0 && f < 1 && !paused) { ctx.fillStyle = 'rgba(235,235,230,0.5)'; for (let q = 0; q < 3; q++) { ctx.beginPath(); ctx.arc(x + (Math.random() - 0.5) * 14, y - dir * (back ? -1 : 1) * (14 + q * 12) + (Math.random() - 0.5) * 8, 5 + q * 2.5, 0, 7); ctx.fill(); } }
      }
    }
  }
  const townSeen = new Map();          // who you last saw holding each town
  // Each town's plan is worked out once: a main street along its road, a few side streets, houses
  // fronting them, thinning out towards the edges; at a junction a street and a station along the track.
  const townPlans = new Map();
  function townLayout(t) {
    if (townPlans.has(t.id)) return townPlans.get(t.id);
    let seed = (t.id + 1) * 7919 + Math.round(t.x) * 31 + Math.round(t.y);
    const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    let road = sim.roads[0];
    for (const r of sim.roads) if (Math.abs(Sim.roadY(r, t.x) - t.y) < Math.abs(Sim.roadY(road, t.x) - t.y)) road = r;
    const main = Math.atan2(Sim.roadY(road, t.x + 20) - Sim.roadY(road, t.x - 20), 40);
    const ROOFS = ['#8a5a44', '#7b6252', '#94705a', '#6f5546', '#857565'];
    const streets = [], houses = [];
    const clear = (x, y) => sim.roads.every(r => Math.abs(y - Sim.roadY(r, x)) > 9) && Math.abs(x - Sim.railX(sim, y)) > 13 && !houses.some(h => Math.hypot(h.x - x, h.y - y) < 13);
    // Houses down both sides of a street from (x, y) along angle a for len; `keep` thins them out.
    const row = (x, y, a, len, keep, drawn) => {
      const cx = Math.cos(a), cy = Math.sin(a);
      if (drawn) streets.push([x, y, x + cx * len, y + cy * len]);
      for (let s = 8; s < len; ) {
        const w = 11 + rnd() * 10;
        for (const side of [-1, 1]) {
          if (rnd() > keep * (1 - 0.55 * s / len)) continue;
          const d = 8 + rnd() * 6, off = side * (6 + d / 2 + rnd() * 2.5);
          const hx = x + cx * (s + w / 2) - cy * off, hy = y + cy * (s + w / 2) + cx * off;
          if (clear(hx, hy)) houses.push({ x: hx, y: hy, w, d, a: a + (rnd() - 0.5) * 0.08, c: ROOFS[Math.floor(rnd() * ROOFS.length)] });
        }
        s += w + 2 + rnd() * 5;
      }
    };
    const at = s => ({ x: t.x + s, y: Sim.roadY(road, t.x + s) });
    // The main street is the road itself, built up for a different distance each way.
    const east = 85 + rnd() * 75, west = 85 + rnd() * 75;
    row(t.x, t.y, main, east, 0.95, false); row(t.x, t.y, main + Math.PI, west, 0.95, false);
    // Side streets leave the road at uneven intervals, to one side or the other, at slightly different angles.
    const n = 3 + Math.floor(rnd() * 3);
    for (let k = 0; k < n; k++) {
      const p = at(-west * 0.8 + (east + west) * 0.8 * (k + 0.2 + rnd() * 0.6) / n);
      row(p.x, p.y, main + (rnd() < 0.5 ? 1 : -1) * (Math.PI / 2 + (rnd() - 0.5) * 0.5), 40 + rnd() * 75, 0.85, true);
    }
    if (t.junction) {
      // Station road beside the track, and the station building itself.
      const ra = Math.atan2(40, Sim.railX(sim, t.y + 20) - Sim.railX(sim, t.y - 20)), sg = rnd() < 0.5 ? 1 : -1;
      const sx = Sim.railX(sim, t.y + sg * 24) + 30, sy = t.y + sg * 24;
      row(sx, sy, ra * 1 + (sg < 0 ? Math.PI : 0), 70 + rnd() * 50, 0.8, true);
      const py = t.y + sg * 46;
      houses.push({ x: Sim.railX(sim, py) - 19, y: py, w: 34, d: 11, a: ra, c: '#5d5348' });
    }
    // A church a little back from the main street.
    let cp = at((rnd() - 0.5) * 50); const cs = rnd() < 0.5 ? 1 : -1;
    if (Math.abs(cp.x - Sim.railX(sim, cp.y)) < 45) cp = at(cp.x - t.x + (rnd() < 0.5 ? 60 : -60));     // not on the track
    const chx = cp.x - Math.sin(main) * cs * 34, chy = cp.y + Math.cos(main) * cs * 34;
    for (let i = houses.length - 1; i >= 0; i--) if (Math.hypot(houses[i].x - chx, houses[i].y - chy) < 20) houses.splice(i, 1);
    houses.push({ x: chx, y: chy, w: 24, d: 11, a: main, c: '#6a6a66' }, { x: chx + Math.cos(main) * 14, y: chy + Math.sin(main) * 14, w: 9, d: 9, a: main, c: '#4f4f4c' });
    const plan = { streets, houses };
    townPlans.set(t.id, plan); return plan;
  }
  // Drawn in two goes: the buildings with the ground, under the troops; the flag and name over them.
  function drawTowns(ground) {
    const u = 1 / cam.scale;
    const lone = ground ? [] : sim.depots.filter(d => d.town == null).map(d => ({ id: 'd' + d.id, name: d.name.replace(' depot', ''), x: d.x, y: d.y, owner: d.owner, isDepot: true }));
    for (const t of [...sim.towns, ...lone]) {
      if (t.owner === 0 || canSee(t.x, t.y)) townSeen.set(t.id, t.owner);
      const owner = townSeen.has(t.id) ? townSeen.get(t.id) : -1;
      // Streets and blocks of buildings, laid out along the road (and the railway, at a junction).
      const L = ground ? townLayout(t) : null;
      if (ground) {
      ctx.lineCap = 'round'; ctx.strokeStyle = 'rgba(226,214,176,0.8)'; ctx.lineWidth = 3;
      ctx.beginPath(); for (const s of L.streets) { ctx.moveTo(s[0], s[1]); ctx.lineTo(s[2], s[3]); } ctx.stroke(); ctx.lineCap = 'butt';
      for (const pass of [0, 1]) for (const h of L.houses) {
        ctx.save(); ctx.translate(h.x + (pass ? 0 : 1.8), h.y + (pass ? 0 : 1.8)); ctx.rotate(h.a);
        ctx.fillStyle = pass ? h.c : 'rgba(30,24,18,0.35)'; ctx.fillRect(-h.w / 2, -h.d / 2, h.w, h.d);
        if (pass) { ctx.fillStyle = 'rgba(255,255,255,0.13)'; ctx.fillRect(-h.w / 2, -h.d / 2, h.w, h.d / 2); }   // the lit side of the roof
        ctx.restore();
      }
      continue; }
      // With an army selected, a faint ring shows how close it must come to hold the town.
      if (selArmies().length) {
        ctx.strokeStyle = 'rgba(240,236,220,0.35)'; ctx.lineWidth = Math.max(1.5, 1.2 * u); ctx.setLineDash([6 * u, 9 * u]); ctx.beginPath(); ctx.arc(t.x, t.y, t.isDepot ? C.DEPOT_HOLD : C.TOWN_HOLD, 0, 7); ctx.stroke(); ctx.setLineDash([]);
      }
      const fx = t.x, fy = t.y - 44, fh = Math.max(26, 20 * u);
      ctx.strokeStyle = '#2a2520'; ctx.lineWidth = Math.max(1.5, 1.2 * u); ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(fx, fy - fh); ctx.stroke();
      ctx.fillStyle = owner < 0 ? '#e9e4d0' : COL.side[owner]; ctx.beginPath(); ctx.moveTo(fx, fy - fh); ctx.lineTo(fx + fh * 0.7, fy - fh * 0.78); ctx.lineTo(fx, fy - fh * 0.56); ctx.closePath(); ctx.fill();
      const text = t.name + (t.isDepot ? ' · rail depot' : sim.depots.some(d => d.town === t.id) ? ' · rail depot' : '') + (owner === 0 ? ' · yours' : owner === 1 ? ' · enemy' : '');
      ctx.font = '600 ' + Math.max(11, 11 * u) + 'px "IBM Plex Sans", system-ui, sans-serif'; ctx.textAlign = 'center';
      const w = ctx.measureText(text).width + 10 * u, hh = Math.max(15, 15 * u), ty = t.y + 44;
      ctx.fillStyle = 'rgba(22,27,23,0.78)'; ctx.fillRect(t.x - w / 2, ty, w, hh);
      ctx.fillStyle = '#e9e4d0'; ctx.textBaseline = 'middle'; ctx.fillText(text, t.x, ty + hh / 2 + 0.5); ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'start';
    }
  }

