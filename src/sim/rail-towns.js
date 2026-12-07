  // FILE sim/rail-towns.js : the north-south railway, its depots, who holds the line, and the towns.
  /* ---------- the railway and the towns ---------- */

  // One railway runs from the north edge to the south edge down the middle of the map, in a slow curve.
  // Towns stand where it crosses each road, and one more on a road in each side's half.
  const TOWN_NAMES = ['Vaucourt', 'Saint-Aubry', 'Kesselhof', 'Morlaix', 'Brunnweiler', 'Les Ormes', 'Altmuhl'];
  function makeRail(sim) {
    const cx = C.W * (0.46 + sim.rand() * 0.08), amp = 60 + sim.rand() * 90, ph = sim.rand() * 6.28, pts = [];
    sim.rail = { cx, amp, ph, pts, held: [null, null] };
    sim.depots = [];
    for (let y = 0; y <= C.H; y += 25) pts.push({ x: railX(sim, y), y });
    sim.trains = []; sim.towns = [];
    const names = TOWN_NAMES.slice(), name = () => names.splice(Math.floor(sim.rand() * names.length), 1)[0];
    const add = (x, y, junction) => { if (!sim.towns.some(t => dist(t.x, t.y, x, y) < 380)) sim.towns.push({ id: sim.towns.length, name: name(), x, y, owner: -1, junction: !!junction }); };
    for (const r of sim.roads) {
      // Where this road crosses the track.
      let y = C.H / 2; for (let k = 0; k < 8; k++) y = roadY(r, railX(sim, y));
      if (y > 120 && y < C.H - 120) add(railX(sim, y), y, true);
    }
    // A town well inside each side's half, on the road with the most room.
    const r = sim.roads[Math.floor(sim.rand() * sim.roads.length)], off = C.W * (0.2 + sim.rand() * 0.05);
    add(cx - off - 250, roadY(r, cx - off - 250)); add(cx + off + 250, roadY(r, cx + off + 250));
    // Rail depots, spread along the line: at a junction town's station where one is near, else out in the country.
    const DN = ['North', 'Central', 'South', 'Upper', 'Lower'];
    for (let k = 0; k < C.DEPOTS; k++) {
      let y = C.H * (k + 0.5) / C.DEPOTS + (sim.rand() - 0.5) * 160;
      const town = sim.towns.find(t => t.junction && Math.abs(t.y - y) < C.H / C.DEPOTS / 2 && !sim.depots.some(d => d.town === t.id));
      if (town) y = town.y + 46;
      sim.depots.push({ id: k, name: (town ? town.name : DN[C.DEPOTS === 3 ? k : k % 5]) + ' depot', x: railX(sim, y), y, owner: -1, town: town ? town.id : null });
    }
  }
  function railX(sim, y) { const r = sim.rail; return r.cx + r.amp * Math.sin(y / C.H * Math.PI * 1.5 + r.ph); }
  // Who runs the railway: the side that holds more rail depots than the other. Level, nobody does.
  // A depot, like a town, belongs to the side with an army beside it when the enemy has none there,
  // and stays theirs until it is taken.
  function updateRail(sim) {
    const n = [0, 0];
    for (const d of sim.depots) if (d.owner >= 0) n[d.owner]++;
    const was = sim.rail.owner === undefined ? -1 : sim.rail.owner;
    const now = n[0] > n[1] ? 0 : n[1] > n[0] ? 1 : -1;
    for (const side of [0, 1]) sim.rail.held[side] = now === side ? { depots: sim.depots.filter(d => d.owner === side).length } : null;
    if (now !== was) {
      sim.rail.owner = now;
      if (was >= 0) sim.events.push({ t: sim.time, side: was, text: 'side has lost the railway: reinforcements and shells back to normal', big: true, rail: true });
      if (now >= 0) sim.events.push({ t: sim.time, side: now, text: 'side now runs the railway: reinforcements and shells doubled', big: true, rail: true });
    }
    // Towns change hands when one side has an army there and the other has none.
    for (const t of sim.towns) {
      const near = [false, false];
      for (const a of sim.armies) if (a.alive && !near[a.side]) for (const p of a.body) if (dist(p.x, p.y, t.x, t.y) < C.TOWN_HOLD) { near[a.side] = true; break; }
      const to = near[0] && !near[1] ? 0 : near[1] && !near[0] ? 1 : t.owner;
      if (to !== t.owner) {
        if (t.owner >= 0) sim.events.push({ t: sim.time, side: t.owner, text: 'town of ' + t.name + ' has been lost to the enemy', big: true, x: t.x, y: t.y, town: t.id });
        t.owner = to;
        sim.events.push({ t: sim.time, side: to, text: 'troops have taken the town of ' + t.name, big: true, x: t.x, y: t.y, town: t.id });
      }
    }
    // A depot in a town goes with the town. One out on the line is held the same way as a town.
    for (const t of sim.depots) {
      const near = [false, false];
      if (t.town == null) for (const a of sim.armies) if (a.alive && !near[a.side]) for (const p of a.body) if (dist(p.x, p.y, t.x, t.y) < C.DEPOT_HOLD) { near[a.side] = true; break; }
      let to = near[0] && !near[1] ? 0 : near[1] && !near[0] ? 1 : t.owner;
      if (t.town != null) { to = sim.towns.find(o => o.id === t.town).owner; if (to !== t.owner) { t.owner = to; } continue; }
      if (to !== t.owner) {
        if (t.owner >= 0) sim.events.push({ t: sim.time, side: t.owner, text: t.name + ' has been lost to the enemy', big: true, x: t.x, y: t.y, town: t.id });
        t.owner = to;
        sim.events.push({ t: sim.time, side: to, text: 'troops have taken the ' + t.name, big: true, x: t.x, y: t.y, town: t.id });
      }
    }
  }
  const railBonus = (sim, side) => sim.rail && sim.rail.held[side] ? C.RAIL_BONUS : 1;

