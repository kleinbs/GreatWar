  // FILE sim/combat.js : rifle fire, flank and rear hits, tiredness, and losses.
  // An army shoots at every enemy it has in range and divides its fire among them. (Chargers, and
  // anyone with chargers on top of them, fight the nearest enemy only.)
  function fire(sim, army, dt) {
    army.firing = false; army.outOfArc = false; army.targets = [];
    const near = army.near;
    if (!near || army.rout) return;
    let targets;
    if (army.charge) targets = army.nearDist <= rangeOf(army, near) ? [near] : [];
    else if (near.charge) {
      // Men coming over the top draw every rifle: all the charging parties in range, not just the nearest.
      targets = sim.armies.filter(enemy => enemy.alive && enemy.side !== army.side && enemy.charge && enemy.body.length && (enemy === near ? army.nearDist : closest(army, enemy).d) <= rangeOf(army, enemy));
    }
    else targets = sim.armies.filter(enemy => enemy.alive && enemy.side !== army.side && enemy.body.length && (enemy === near ? army.nearDist : closest(army, enemy).d) <= rangeOf(army, enemy));
    if (!targets.length) return;
    army.firing = true;
    for (const enemy of targets) fireAt(sim, army, enemy, 1 / targets.length, dt);
  }
  function fireAt(sim, army, enemy, share, dt) {
    const contact = closest(army, enemy), fromPoint = contact.s, toPoint = contact.t;                // where the fire leaves this army and where it lands
    army.targets.push({ id: enemy.id, s: fromPoint, t: toPoint });
    const length = contact.d || 1, dirX = (toPoint.x - fromPoint.x) / length, dirY = (toPoint.y - fromPoint.y) / length;
    let firepower = (army.mode === 'line' ? 0.25 + 0.75 * army.formed : C.COLUMN_FIRE) * share;
    if (army.leaving > 0) firepower *= 0.5;
    firepower *= 1 - C.SUPP_FIRE * (army.suppression || 0);                   // heads down under shellfire
    firepower *= 1 - C.TIRED_FIRE * (1 - stamina(sim, army));          // tired men shoot worse
    if (disordered(sim, army)) firepower *= C.ROUT_FIRE;
    const ownCharge = army.charge, enemyCharge = enemy.charge;
    // Machine guns sweep no man's land now and then, and pour it on when men come across it.
    if (gunsInTrench(army)) {
      if (enemyCharge && enemyCharge.phase === 'advance') { firepower *= C.MG_CHARGE_FIRE; army.mgHeavy = sim.time; }
      else firepower *= C.MG_FIRE;
    }
    if (ownCharge) firepower *= ownCharge.phase === 'advance' ? 0.3 : ownCharge.phase === 'retreat' ? 0.1 : 1;
    if (army.mode === 'line' && contact.d > 1) {
      const front = frontAt(army, fromPoint), aimCos = front.x * dirX + front.y * dirY;      // shooting out to a flank or behind is clumsy
      if (aimCos < C.FLANK_COS) { firepower *= aimCos < C.REAR_COS ? C.REAR_DEALT : C.FLANK_DEALT; if (enemy === army.near) army.outOfArc = true; }
    }
    // Where does it land on the target: front, flank or rear of that stretch of its line?
    let hitCos = 1;
    if (enemy.mode === 'line' && contact.d > 1) { const front = frontAt(enemy, toPoint); hitCos = -(front.x * dirX + front.y * dirY); }
    let exposure = 1, men = army.dots.length;
    // A charge is the business of the trench it is aimed at. Neighbours along the line can only help
    // from an angle and at longer range, with their own front to watch.
    if (enemyCharge && enemyCharge.phase !== 'retreat' && enemyCharge.target !== army.id && !ownCharge) firepower *= C.CHARGE_SUPPORT;
    if (enemyCharge && enemyCharge.target === army.id && army.entrenched) firepower *= trenchHold(army);   // chargers meet only the men on the stretch they hit
    if (enemyCharge) {
      exposure = enemyCharge.phase === 'advance' ? C.CHARGE_EXPOSED : enemyCharge.phase === 'retreat' ? C.CHARGE_RETREAT : C.CHARGE_MELEE;
      if (enemy.onDeck) exposure *= C.BRIDGE_ASSAULT_EXPOSED;                 // crowded onto a bridge deck: every shot finds someone
      // A wrecked trench has lost its wire and firing steps: the men storming it cross more cheaply.
      if (enemyCharge.phase === 'advance' && enemyCharge.target === army.id && army.entrenched) exposure -= (C.CHARGE_EXPOSED - C.CHARGE_WRECKED) * (1 - clamp((army.trench - C.TRENCH_FLOOR) / (1 - C.TRENCH_FLOOR), 0, 1));
      // (Brian 12-19) Caught in the wire in front of it, the chargers are cut down as well as slowed.
      if (enemyCharge.phase === 'advance' && enemyCharge.target === army.id && army.entrenched && enemyCharge.inWire) exposure *= 1 + C.WIRE_EXPOSED * (army.wire || 0);
    }
    else if (ownCharge && ownCharge.phase === 'melee') {
      // Hand to hand the trench gives no cover from fire, only an edge that shrinks as it is wrecked.
      // The state of the trench matters to the chargers alone: everyone else still shoots at full cover.
      const intact = enemy.entrenched ? clamp((enemy.trench - C.TRENCH_FLOOR) / (1 - C.TRENCH_FLOOR), 0, 1) : 0;
      exposure = C.CHARGE_DEFENDER - (C.CHARGE_DEFENDER - C.MELEE_INTACT) * intact;
      // (Brian 12-19) The later works help hand to hand too: a reinforced trench, and bunkers the men hold out in.
      if (enemy.entrenched && enemy.reinforced) exposure *= C.REINFORCED_MELEE;
      if (enemy.entrenched && enemy.bunker) exposure *= C.BUNKER_MELEE;
      if (ownCharge.open && !enemy.entrenched && !enemy.digging) exposure = C.OPEN_MELEE;   // caught in the open hand to hand
      if (enemy.entrenched || enemy.digging) {
        // A trench has only so much frontage, shared between every party storming it.
        let stormers = 0; for (const party of sim.armies) if (party.alive && party.charge && party.charge.phase === 'melee' && party.charge.target === enemy.id) stormers += party.dots.length;
        men = Math.min(men, enemy.dots.length * C.MELEE_FRONT * men / Math.max(men, stormers));
      }
      if (enemy.mode === 'line' && behind(enemy, army)) { exposure = C.CHARGE_DEFENDER * C.REAR_MELEE; men = army.dots.length; enemy.flankedNow = true; enemy.rearNow = true; }   // taken from behind: the trench is no help at all
    }
    else if (enemy.mode === 'column') exposure = C.COLUMN_VULN;
    else {
      const cover = enemy.entrenched ? 1 : enemy.digging && !enemy.digAt ? enemy.dig * 0.5 : 0;
      let defence = 1 - (1 - C.ENTRENCH_DEF) * cover;
      if (enemy.entrenched) defence = Math.min(1, defence / trenchHold(enemy));          // a thinly held trench shelters its men less
      if (enemy.entrenched && enemy.reinforced) defence *= C.REINFORCED_COVER;            // (Brian 12-19) stage 3: a reinforced trench
      if (hitCos < C.REAR_COS) { defence = C.REAR_TAKEN; enemy.flankedNow = true; enemy.rearNow = true; }            // from behind: devastating, trench or no trench
      else if (hitCos < C.FLANK_COS) { defence = Math.min(1, defence * 2) * C.FLANK_TAKEN; enemy.flankedNow = true; }
      exposure = defence;
    }
    if (gunsInTrench(enemy) && !(ownCharge && ownCharge.phase === 'melee')) exposure *= C.MG_COVER;   // the guns keep the enemy's heads down
    if (enemy.rout) exposure *= C.ROUT_COVER; else if (disordered(sim, enemy) && !enemy.entrenched) exposure *= C.DISORDER_TAKEN;
    if (!(ownCharge && ownCharge.phase === 'melee') && hitCos >= C.REAR_COS) exposure *= forestCover(sim, enemy) * ruinCover(sim, enemy);   // trees and ruins: cover from fire, not from men in the trench or behind
    exposure *= 1 - C.HILL_DEF * Math.min(1.6, highGround(enemy, army));
    if (enemy.entrenched && enemy.stream) exposure *= 1 + C.STREAM_TRENCH * enemy.stream;   // (Brian 12-08) a trench across a stream is weaker
    if (enemy.entrenched && enemy.marsh) exposure *= 1 + C.MARSH_TRENCH * enemy.marsh;   // (Brian 12-19) a trench in a marsh floods
    const hurt = C.FIRE_K * men * firepower * exposure * dt;
    enemy.pending += hurt; credit(sim, army, 'army', 'men', hurt); enemy.lastHitBy = { unit: army, kind: 'army' };
  }

  const disordered = (sim, army) => army.routed != null && sim.time - army.routed < C.DISORDER;
  // An army's stamina. An assault party is as tired as the army it came from: they share one meter.
  function stamina(sim, army) { const parent = army.parent ? armyById(sim, army.parent) : null, value = (parent || army).stamina; return value === undefined ? 1 : value; }
  // Tiredness comes from sustained fighting and goes with rest. Sitting in a trench trading pot shots
  // is rest; charging, being charged, fighting in the open and being pinned by shellfire are not.
  function updateStamina(sim, live, dt) {
    const charged = new Set();
    for (const attacker of live) if (attacker.alive && attacker.charge && attacker.charge.phase !== 'retreat' && attacker.charge.phase !== 'take') charged.add(attacker.charge.target);
    for (const army of live) if (army.alive && !army.parent) {
      if (army.stamina === undefined) army.stamina = 1;
      let change;
      if (detOf(sim, army)) change = -1 / C.TIRE_CHARGE;
      else if (charged.has(army.id)) change = -1 / C.TIRE_STORMED;
      else if (army.entrenched) change = (army.suppression || 0) >= 0.4 ? 0 : 1 / C.REST_TRENCH;     // no rest under shellfire, but it does not tire them either
      else if (army.firing || (army.gunShots && army.gunShots.length)) change = -1 / C.TIRE_OPEN;
      else change = 1 / C.REST_IDLE;
      // (Brian 12-20) Moving through snow is a morale hit: it tires the men, on top of any fighting, and they get no rest.
      if (sim.snow) {
        const snowy = army.snow || 0;
        army.snowMarch = snowy > 0.05 && Math.hypot(army.x - (army.px === undefined ? army.x : army.px), army.y - (army.py === undefined ? army.y : army.py)) > C.SNOW_MOVING * dt;
        if (army.snowMarch) change = Math.min(change, 0) - snowy / C.SNOW_TIRE;
      }
      army.stamina = clamp(army.stamina + change * dt, 0, 1); army.tiring = change < 0;
    }
  }
  // Is army `a` behind the line of army `e`?
  function behind(line, army) {
    const nearestPoint = closestOnLine(line, army.x, army.y);
    return Math.cos(Math.atan2(army.y - nearestPoint.y, army.x - nearestPoint.x) - line.facing) < C.REAR_COS;
  }
  function applyLosses(sim, army) {
    army.pendingLosses += army.pending; army.pending = 0;
    while (army.pendingLosses >= 1 && army.dots.length) {
      army.pendingLosses -= 1;
      const victim = Math.floor(sim.rand() * army.dots.length);
      const dot = army.dots[victim];
      army.dots.splice(victim, 1); army.lost++; tallyDeath(sim, army, 'rifles');
      sim.points[1 - army.side] += C.GUN_POINT;
      sim.corpses.push({ x: dot.x, y: dot.y, side: army.side, t: sim.time });
    }
    const away = army.assaultPartyId ? detOf(sim, army) : null;
    if (army.dots.length + (away ? away.dots.length : 0) <= Math.max(5, C.BREAK_FRAC * army.startDots)) {
      for (const dot of army.dots) sim.corpses.push({ x: dot.x, y: dot.y, side: army.side, t: sim.time });
      if (army.entrenched) leaveTrench(sim, army);
      army.dots.length = 0; army.alive = false;
      if (army.engineer) cancelJob(sim, army, true);       // (Playtest 12) a road it was laying keeps only what it built, no unbuilt stub
      if (!army.parent) { tallyLoss(sim, army.side, army.engineer ? 'engineers' : 'armies'); if (army.lastHitBy) credit(sim, army.lastHitBy.unit, army.lastHitBy.kind, 'armies'); }
      sim.events.push({ t: sim.time, side: army.side, text: army.name + (army.parent ? ' has been wiped out' : ' has broken'), big: true });
    }
    if (sim.corpses.length > C.MAX_CORPSES) sim.corpses.splice(0, sim.corpses.length - C.MAX_CORPSES);
  }

