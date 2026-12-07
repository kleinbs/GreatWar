  // FILE ui/store.js : the store panel, buying, and quick orders for guns and aircraft.
  /* ---------- the store ---------- */
  const STORE = [
    { item: 'gun', name: 'Artillery battery', text: 'Four field guns. Must deploy to fire; deadly to men in the open.' },
    { item: 'scout', name: 'Scout plane', text: 'Sees a wide circle through the fog. Takes pot shots at other aircraft.' },
    { item: 'fighter', name: 'Fighter plane', text: 'Sees half as far. Hunts and shoots down enemy aircraft.' },
    { item: 'army', name: 'Replacement army', text: '3,000 fresh troops, marching on from your supply base.' }
  ];
  function toggleStore(open) {
    const el = $('store'); el.hidden = open === undefined ? !el.hidden : !open;
    $('storeBtn').setAttribute('aria-expanded', !el.hidden);
    if (!el.hidden) { refreshStore(); if (!$('keys').hidden) toggleKeys(false); }
  }
  function refreshStore() {
    if ($('store').hidden) return;
    const html = STORE.map(s => {
      const why = Sim.cantBuy(sim, 0, s.item);
      return '<div class="item"><div><b>' + s.name + '</b> <span class="cost">' + Sim.COSTS[s.item] + ' pts</span><br><span class="muted">' + (why && !why.startsWith('Needs') ? why : s.text) + '</span></div>' +
        '<button type="button" data-buy="' + s.item + '"' + (why ? ' disabled' : '') + '>Buy</button></div>';
    }).join('');
    const list = $('storeItems');
    if (list.dataset.html !== html) { list.innerHTML = html; list.dataset.html = html; }
  }
  function buyItem(item) {
    const why = Sim.cantBuy(sim, 0, item);
    if (why) { toast(why + '. You earn a point for every 10 enemy troops killed.'); return; }
    const u = Sim.buy(sim, 0, item);
    if (u) { selected.clear(); selected.add(u.id); inspected = null; }
    refreshPanel(); refreshBar(); refreshStore();
  }
  function cmdHome() { leavePlan(selPlanes()); selPlanes().forEach(p => Sim.planeHome(sim, p)); refreshPanel(); }
  // Point the selected deployed batteries at an enemy army, an enemy battery or a spot on the map.
  function cmdFire(wx, wy) {
    leavePlan(selGuns());
    const gl = selGuns().filter(g => g.state === 'deployed' || g.state === 'setup'); if (!gl.length) return;
    const eg = gunAt(wx, wy, 1), ea = eg ? null : armyAt(wx, wy, 1);
    const aim = eg ? { gun: eg.id } : ea ? { army: ea.id } : { x: wx, y: wy };
    mark('fire', wx, wy, eg || ea);
    let out = 0;
    for (const g of gl) {
      const p = eg || (ea ? ea.dots.reduce((b, d) => Sim.dist(g.x, g.y, d.x, d.y) < Sim.dist(g.x, g.y, b.x, b.y) ? d : b, ea.dots[0]) : aim);
      if (!Sim.gunReach(g, p.x, p.y)) out++;
      Sim.gunTarget(sim, g, aim);
    }
    if (out) toast((out === 1 && gl.length === 1 ? 'That is' : out + ' of your batteries are') + ' out of range (' + C.GUN_MIN + ' to ' + C.GUN_RANGE + '). They will hold fire until the target comes in reach, or press Free fire.');
    refreshPanel();
  }
  function cmdFreeFire() { leavePlan(selGuns()); selGuns().forEach(g => Sim.gunTarget(sim, g, null)); refreshPanel(); }

  function armyAt(wx, wy, side) {
    let best = null, bd = (18 / cam.scale) ** 2;
    for (const a of sim.armies) if (a.alive && a.side === (side || 0) && shown(a)) {
      for (const d of a.dots) { const q = (d.x - wx) ** 2 + (d.y - wy) ** 2; if (q < bd) { bd = q; best = a; } }
    }
    return best;
  }

