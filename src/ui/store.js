  // FILE ui/store.js : the store panel, buying, and quick orders for guns and aircraft.
  /* ---------- the store ---------- */
  const STORE = [
    { item: 'gun', name: 'Artillery battery', text: 'Four field guns. Must deploy to fire; deadly to men in the open.' },
    { item: 'scout', name: 'Scout plane', text: 'Sees a wide circle through the fog. Takes pot shots at other aircraft.' },
    { item: 'fighter', name: 'Fighter plane', text: 'Sees half as far. Hunts and shoots down enemy aircraft.' },
    { item: 'army', name: 'Replacement army', text: '3,000 fresh troops, marching on from your supply base.' },
    { item: 'engineers', name: 'Engineering company', text: '500 men who build, break and repair roads, dig reserve trenches, and wreck or repair rail depots. They fight, but only hold a short trench well.' }
  ];
  function toggleStore(open) {
    if (watching) open = false;             // a spectator buys nothing
    const el = $('store'); el.hidden = open === undefined ? !el.hidden : !open;
    $('storeBtn').setAttribute('aria-expanded', !el.hidden);
    if (!el.hidden) { refreshStore(); if (!$('keys').hidden) toggleKeys(false); }
  }
  function refreshStore() {
    if ($('store').hidden) return;
    const html = STORE.map(entry => {
      const why = Sim.cantBuy(sim, mySide, entry.item, mySeat);
      return '<div class="item"><div><b>' + entry.name + '</b> <span class="cost">' + Sim.COSTS[entry.item] + ' pts</span><br><span class="muted">' + (why && !why.startsWith('Needs') ? why : entry.text) + '</span></div>' +
        '<button type="button" data-buy="' + entry.item + '"' + (why ? ' disabled' : '') + '>Buy</button></div>';
    }).join('');
    const container = $('storeItems');
    if (container.dataset.html !== html) { container.innerHTML = html; container.dataset.html = html; }
  }
  function buyItem(item) {
    const why = Sim.cantBuy(sim, mySide, item, mySeat);
    if (why) { toast(why + '. You earn a point for every 10 enemy troops killed.'); return; }
    sendOrder('buy', null, { item }, unit => {
      if (unit) { selected.clear(); selected.add(unit.id); inspected = null; }
      refreshPanel(); refreshBar(); refreshStore();
    });
  }
  function cmdHome() { leavePlan(selectedPlanes()); selectedPlanes().forEach(plane => sendOrder('planeHome', plane)); refreshPanel(); }
  // Point the selected deployed batteries at an enemy army, an enemy battery or a spot on the map.
  function cmdFire(wx, wy) {
    leavePlan(selectedGuns());
    const guns = selectedGuns().filter(gun => gun.state === 'deployed' || gun.state === 'setup'); if (!guns.length) return;
    const enemyGun = gunAt(wx, wy, enemySide()), enemyArmy = enemyGun ? null : armyAt(wx, wy, enemySide()), enemyTrain = enemyGun || enemyArmy ? null : trainAt(wx, wy, enemySide());
    const aim = enemyGun ? { gun: enemyGun.id } : enemyArmy ? { army: enemyArmy.id } : enemyTrain ? { train: enemyTrain.id } : { x: wx, y: wy };
    addMarker('fire', wx, wy, enemyGun || enemyArmy || enemyTrain);
    let outOfRange = 0;
    for (const gun of guns) {
      const aimPoint = enemyGun || enemyTrain || (enemyArmy ? enemyArmy.dots.reduce((nearest, dot) => Sim.dist(gun.x, gun.y, dot.x, dot.y) < Sim.dist(gun.x, gun.y, nearest.x, nearest.y) ? dot : nearest, enemyArmy.dots[0]) : aim);
      if (!Sim.gunReach(sim, gun, aimPoint.x, aimPoint.y)) outOfRange++;
      sendOrder('gunTarget', gun, { aim });
    }
    if (outOfRange) toast((outOfRange === 1 && guns.length === 1 ? 'That is' : outOfRange + ' of your batteries are') + ' out of range (' + C.GUN_MIN + ' to ' + C.GUN_RANGE + ', further from a hill). They will hold fire until the target comes in reach, or press Free fire.');
    refreshPanel();
  }
  function cmdFreeFire() { leavePlan(selectedGuns()); selectedGuns().forEach(gun => sendOrder('gunTarget', gun, { aim: null })); refreshPanel(); }

  function armyAt(wx, wy, side) {
    let best = null, bestDistSq = (18 / cam.scale) ** 2;
    for (const army of sim.armies) if (army.alive && (side == null ? mine(army) : army.side === side) && shown(army)) {
      for (const dot of army.dots) { const distSq = (dot.x - wx) ** 2 + (dot.y - wy) ** 2; if (distSq < bestDistSq) { bestDistSq = distSq; best = army; } }
    }
    return best;
  }

