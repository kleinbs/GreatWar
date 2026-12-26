  // FILE sim/charges-retreat.js : going over the top, driving defenders out, routs, the retreat order and fall-back lines.
  /* ---------- over the top ---------- */

  // The assault party an army currently has out, if any.
  const detOf = (sim, army) => { if (!army.assaultPartyId) return null; const party = sim.armies.find(other => other.id === army.assaultPartyId); return party && party.alive ? party : (army.assaultPartyId = null, null); };

  // Over the top: half the army leaves the line and charges the nearest enemy as an assault party.
  // The other half stays where it is, so a trench stays held. The party comes back to it afterwards.
  // (Brian 12-08) Out of the trenches, a charge is the whole army rushing the enemy: troops (army.near) or a battery
  // (army.gunNear), whichever is nearer, or the one given. A column shakes out into line first. Infantry that reaches
  // a battery overruns it. The rush stops when the enemy is beaten or runs, or when the chargers lose heart.
  function openCharge(sim, army, target) {
    if (!army.alive || army.engineer || army.entrenched || army.digging || army.leaving > 0 || army.charge || army.parent || army.rout || detOf(sim, army)) return false;
    if (army.dots.length < 12 || chargeWait(sim, army) > 0) return false;
    let enemy = null, gun = null;
    if (target && target.alive) { if (target.dots) enemy = target; else gun = target; }
    else {
      const troops = army.near && army.nearDist <= C.OPEN_CHARGE_RANGE ? army.nearDist : Infinity, guns = army.gunNear && army.gunDist <= C.OPEN_CHARGE_RANGE ? army.gunDist : Infinity;
      if (troops === Infinity && guns === Infinity) return false;
      if (troops <= guns) enemy = army.near; else gun = army.gunNear;
    }
    const reach = enemy ? bodyDist(army, enemy).d : dist(army.x, army.y, gun.x, gun.y);
    const openOver = riverInTheWay(sim, army, enemy ? bodyDist(army, enemy).pt : gun);
    if (openOver === true) return false;                                         // nobody charges across a river (but over a bridge, yes)
    if (reach > C.OPEN_CHARGE_RANGE + 50) return false;
    if (army.mode === 'column') deploy(sim, army, enemy || { mode: 'line', x: gun.x, y: gun.y });
    army.order = null; army.withdraw = false; army.chargedAt = sim.time;
    army.charge = { open: true, target: enemy ? enemy.id : null, gun: gun ? gun.id : null, phase: 'advance', startDots: army.dots.length, lost0: army.lost, morale: 1, reached: false, breakShare: C.OPEN_CHARGE_BREAK,
      home: { x: army.x, y: army.y, facing: army.facing, width: army.width, depth: army.depth, bend: null, entrenched: false }, over: openOver || null };
    tallyLoss(sim, army.side, 'charges');
    sim.events.push({ t: sim.time, side: army.side, text: army.name + ' is charging ' + (gun ? 'the enemy guns' : enemy.entrenched ? 'the enemy trench' : 'the enemy line'), x: army.x, y: army.y });
    return true;
  }
  function charge(sim, army, target) {
    if (army.alive && !army.entrenched && !army.digging && !army.parent && !army.charge) return openCharge(sim, army, target);
    if (!army.alive || army.engineer || army.mode !== 'line' || army.leaving > 0 || army.charge || army.parent || army.rout || detOf(sim, army)) return false;   // engineers do not go over the top
    // A planned offensive names the trench to storm; otherwise it is the nearest enemy.
    let enemy = army.near, enemyDist = army.nearDist, enemyPoint = army.nearPt;
    if (target && target.alive && target !== enemy) { const nearest = bodyDist(army, target); enemy = target; enemyDist = nearest.d; enemyPoint = nearest.pt; }
    if (!enemy || enemyDist > C.CHARGE_RANGE || army.dots.length < 24) return false;
    const over = riverInTheWay(sim, army, enemyPoint);
    if (over === true) return false;                                             // nobody charges across a river (but over a bridge, yes)
    if (chargeWait(sim, army) > 0) return false;
    army.chargedAt = sim.time;
    const going = [], staying = [];
    army.dots.forEach((dot, i) => ((i % 2 === 0 && !dot.reinf && dot.sapper == null && going.length < army.dots.length * C.CHARGE_SHARE) ? going : staying).push(dot));   // every other man, all along the line
    army.dots = staying;
    const party = blankArmy(sim, army.side, going.length, army.name + ' assault', army.x + Math.cos(army.facing) * bendAt(army, 0), army.y + Math.sin(army.facing) * bendAt(army, 0), army.facing);
    Object.assign(party, {
      mode: 'line', width: Math.min(army.width, naturalWidth(going.length) * 1.5), dots: going, parent: army.id, seat: army.seat,
      near: enemy, nearDist: enemyDist, nearPt: enemyPoint,
      charge: { target: enemy.id, phase: 'advance', startDots: going.length, lost0: 0, morale: 1, reached: false, home: { x: army.x, y: army.y, facing: army.facing, width: army.width, depth: army.depth, bend: null, entrenched: false }, over: over || null }
    });
    computeBody(party);
    sim.armies.push(party); army.assaultPartyId = party.id;
    tallyLoss(sim, army.side, 'charges');
    sim.events.push({ t: sim.time, side: army.side, text: army.name + (army.entrenched || army.digging ? ' sends half its men over the top' : ' sends half its men forward in a charge') });
    return true;
  }
  // Seconds until this army has reorganised enough to go over the top again.
  const chargeWait = (sim, army) => Math.max(0, C.CHARGE_COOLDOWN - (sim.time - (army.chargedAt === undefined ? -999 : army.chargedAt)));
  function fallBack(sim, army) {
    const party = army.charge ? army : detOf(sim, army);
    if (!party || party.charge.phase === 'retreat') return false;
    party.charge.phase = 'retreat'; return true;
  }
  // The assault party is back: its men rejoin the army they came from.
  function rejoin(sim, party, army) {
    for (const dot of party.dots) army.dots.push(dot);
    party.dots = []; party.alive = false; party.mergedInto = army.id; party.charge = null; army.assaultPartyId = null;
  }
  // (Playtest 16) A beaten charging party falls back as a line as wide as the trench it charged, so one end of it can
  // sweep through the next enemy trench along. While it falls back, its line closes up narrower until it cuts no
  // enemy line; the men go back the same way, only bunched up.
  function retreatClear(sim, army) {
    if (army.mode !== 'line') return;
    const enemyLines = sim.armies.filter(enemy => enemy.alive && enemy.side !== army.side && enemy.mode === 'line' && !enemy.charge && !enemy.rout && enemy.body.length > 1 && dist(enemy.x, enemy.y, army.x, army.y) < enemy.width / 2 + army.width / 2 + 100);
    if (!enemyLines.length) return;
    const oldBody = army.body.slice(), cuts = () => { computeBody(army); return enemyLines.some(enemy => linesCross(army.body, enemy.body)); };
    if (cuts()) {
      const minWidth = naturalWidth(army.dots.length) * C.RETREAT_MIN_WIDTH;
      while (army.width > minWidth) { army.width = Math.max(minWidth, army.width * 0.85); if (!cuts()) break; }
      // (Brian 12-17: a trench is a wall) Still cutting one, as a party that went in at a trench's end does: turn the
      // line square to that trench so it lies alongside it, and if even that cuts it, close up into a knot.
      const crossed = enemyLines.find(enemy => linesCross(army.body, enemy.body));
      if (crossed) {
        const before = army.facing; army.facing = crossed.facing + Math.PI;
        if (cuts()) { army.facing = before; army.width = Math.min(army.width, C.RETREAT_KNOT); cuts(); }
      }
    }
    army.body.length = 0; for (const point of oldBody) army.body.push(point);   // the rest of this tick still sees last tick's body
  }
  // (Playtest of the trench fix, 12-20) Last word for a charging party, each tick once every rule has moved it (a river
  // bank can shift its line too): if its line still cuts an enemy line it is not fighting hand to hand in, it closes up,
  // down to a knot, then turns square to that line. cross.js used to catch parties for a tick or two as they advanced
  // or fell back past a trench edge or off a bridge.
  function keepPartyClear(sim, army) {
    const attack = army.charge;
    if (!attack || army.mode !== 'line') return;
    const storming = enemy => attack.phase === 'melee' && enemy.id === attack.target;
    const enemyLines = sim.armies.filter(enemy => enemy.alive && enemy.side !== army.side && enemy.mode === 'line' && !enemy.charge && !enemy.rout && enemy.body.length > 1 && !storming(enemy) && dist(enemy.x, enemy.y, army.x, army.y) < enemy.width / 2 + army.width / 2 + 100);
    if (!enemyLines.length) return;
    const crossed = () => { computeBody(army); return enemyLines.find(enemy => linesCross(army.body, enemy.body)); };
    let line = crossed();
    while (line && army.width > C.RETREAT_KNOT) { army.width = Math.max(C.RETREAT_KNOT, army.width * 0.8); line = crossed(); }
    if (line) { const before = army.facing; army.facing = line.facing + Math.PI; if (crossed()) { army.facing = before; computeBody(army); } }
  }
  // (Playtest of the fronts, 12-19) A charge is aimed at one trench. Where that trench meets the next one along the line
  // at an angle, chargers spread as wide as their own line lay across the neighbour's trench, which no line may cross.
  // They bunch up instead: the line narrows (to a third of its natural width at most) until it clears every other trench.
  function chargeClear(sim, army, attack) {
    const others = sim.armies.filter(enemy => enemy.alive && enemy.side !== army.side && enemy.id !== attack.target && enemy.mode === 'line' && (enemy.entrenched || enemy.digging) && enemy.body.length > 1 && dist(enemy.x, enemy.y, army.x, army.y) < enemy.width / 2 + army.width / 2 + 100);
    if (!others.length) return;
    const minWidth = naturalWidth(army.dots.length) * C.CHARGE_NARROW;
    computeBody(army);
    while (army.width > minWidth && others.some(enemy => linesCross(army.body, enemy.body))) { army.width = Math.max(minWidth, army.width * 0.85); computeBody(army); }
    // Bunched as tight as they can be and still across another trench: they have run into the wrong trench, a wall, and fall back.
    if (attack.phase !== 'retreat' && others.some(enemy => linesCross(army.body, enemy.body))) {
      attack.phase = 'retreat';
      sim.events.push({ t: sim.time, side: army.side, text: army.name + ' has run into another trench and is falling back', x: army.x, y: army.y });
    }
  }
  function updateCharge(sim, army, dt, speed) {
    const attack = army.charge, home = attack.home;
    const parentArmy = army.parent ? sim.armies.find(other => other.id === army.parent && other.alive) : null;
    attack.morale = clamp(1 - (army.lost - attack.lost0) / ((attack.breakShare || C.CHARGE_BREAK) * attack.startDots), 0, 1);
    if (sim.time - (attack.clearAt || -99) >= 0.5) { attack.clearAt = sim.time; chargeClear(sim, army, attack); }
    if (attack.phase !== 'retreat' && attack.morale <= 0) {
      attack.phase = 'retreat';
      sim.events.push({ t: sim.time, side: army.side, text: army.name + ' has broken off its charge and is falling back' });
    }
    if (attack.phase === 'retreat') {
      army.bend = null;
      if (attack.over && attack.over.stage === 1 && attack.over.homeStage == null) attack.over.homeStage = 1;   // broke on the deck: straight back off it
      if (attack.over && (attack.over.stage || 0) > 0 && crossOver(sim, army, attack, dt, speed, true)) return;
      const homeX = parentArmy ? parentArmy.x : home.x, homeY = parentArmy ? parentArmy.y : home.y;
      const dx = homeX - army.x, dy = homeY - army.y, distance = Math.hypot(dx, dy), step = speed * dt;
      if (distance <= step + 25) {
        if (parentArmy) rejoin(sim, army, parentArmy);
        else if (attack.open) army.charge = null;                       // an open-field charge falls back to where it set off
        else { army.charge = null; army.parent = null; army.name = army.name.replace(' assault', ' remnant'); }   // nothing left to go back to
      } else { army.x += dx / distance * step; army.y += dy / distance * step; retreatClear(sim, army); }
      return;
    }
    if (attack.phase === 'take') {
      // The defenders are running. Once they are clear of the trench the whole army moves up into it.
      const taken = attack.take, defender = sim.armies.find(other => other.id === taken.from);
      if (defender && defender.alive && dist(defender.x, defender.y, taken.x, taken.y) < 170 && sim.time - taken.at < 15) return;
      const who = parentArmy || army, name = who.name;
      if (parentArmy) rejoin(sim, army, parentArmy); else { army.charge = null; army.parent = null; }
      occupyTrench(sim, who, taken);
      sim.events.push({ t: sim.time, side: who.side, text: name + ' has taken the trench it stormed and is moving up to hold it', big: true });
      return;
    }
    // Rushing a battery: straight at the guns. Infantry in among them overruns them (see updateGuns).
    if (attack.gun != null) {
      const gun = gunById(sim, attack.gun);
      if (!gun) { army.charge = null; sim.events.push({ t: sim.time, side: army.side, text: army.name + ' has taken the enemy guns', x: army.x, y: army.y }); return; }
      // Enemy troops stepping in front of the guns take the charge instead.
      if (army.near && army.nearDist <= C.CHARGE_REACH + 5) { attack.gun = null; attack.target = army.near.id; }
      else {
        const dx = gun.x - army.x, dy = gun.y - army.y, distance = Math.hypot(dx, dy), step = Math.min(speed * C.OPEN_CHARGE_SPEED * dt, distance);
        if (distance > 1) { army.facing = turnToward(army.facing, Math.atan2(dy, dx), 2 * dt); army.x += dx / distance * step; army.y += dy / distance * step; }
        army.bend = null;
        return;
      }
    }
    if (attack.over && attack.phase === 'advance' && crossOver(sim, army, attack, dt, speed, false)) return;
    // Whoever stands in the way gets charged: chargers never pass through an enemy formation.
    let target = sim.armies.find(other => other.id === attack.target);
    // In the open the fight is over once the enemy breaks and runs, or is gone: the chargers halt where they are.
    if (attack.open && (!target || !target.alive || target.rout) && !(target && target.entrenched && attack.phase === 'melee')) {
      army.charge = null;
      sim.events.push({ t: sim.time, side: army.side, text: army.name + (target && target.rout ? ' has broken the enemy and halts' : ' has won the fight and halts'), x: army.x, y: army.y });
      return;
    }
    if (army.near && army.near.id !== attack.target && army.nearDist <= C.CHARGE_REACH + 5 && !(target && target.alive && bodyDist(army, target).d <= C.CHARGE_REACH + 25)) { attack.target = army.near.id; target = army.near; }
    if (!target || !target.alive) {
      if (target && attack.phase === 'melee' && target.entrenched && !target.takenBy) {
        // The assault won the fight at the trench. The whole army moves up and takes it over.
        target.takenBy = army.id;
        const who = parentArmy || army, name = who.name;
        if (parentArmy) rejoin(sim, army, parentArmy); else { army.charge = null; army.parent = null; }
        occupyTrench(sim, who, target);
        sim.events.push({ t: sim.time, side: who.side, text: name + ' has taken the trench it stormed and is moving up to hold it' });
        return;
      }
      // Someone else holds the trench, the enemy broke before the chargers got in, or there was no
      // trench to take: back to their own line, under fire from anyone still in range.
      sim.events.push({ t: sim.time, side: army.side, text: army.name + ' is returning to its own line' });
      attack.phase = 'retreat'; return;
    }
    // (Brian 12-17) A trench is a wall: chargers cannot go over one enemy trench to get at another. If another enemy
    // trench lies across their way to the target, that trench is the one they charge.
    if (attack.phase === 'advance') {
      const goal = target.mode === 'line' ? closestOnLine(target, army.x, army.y) : target;
      for (const other of sim.armies) {
        if (other === target || !other.alive || other.side === army.side || !(other.entrenched || other.digging) || other.digAt || other.body.length < 2) continue;
        if (linesCross([{ x: army.x, y: army.y }, goal], other.body)) { attack.target = other.id; target = other; break; }
      }
    }
    // Each party makes for the stretch of the enemy line opposite it, and keeps clear of other chargers.
    const aimPoint = target.mode === 'line' ? closestOnLine(target, army.x, army.y) : (army.nearPt || target);
    const dx = aimPoint.x - army.x, dy = aimPoint.y - army.y, distance = Math.hypot(dx, dy);
    if (distance > 1) {
      // Come in square to the enemy line, so the two lines meet front to front instead of crossing.
      let want = Math.atan2(dy, dx);
      // (Playtest of the trench fix, 12-20) Not when the party has come round the end of the line and stands beside its tip:
      // squaring up to the trench's own facing there turned it side on, its back half to the enemy, and wrapBend then
      // pulled its line back along the trench. There it simply faces the tip it is making for.
      const alongX = -Math.sin(target.facing), alongY = Math.cos(target.facing);
      const beyondTip = Math.abs((army.x - target.x) * alongX + (army.y - target.y) * alongY) > target.width / 2;
      if (target.mode === 'line' && distance < 260 && !beyondTip) { const opposite = target.facing + Math.PI; want = Math.cos(want - opposite) >= 0 ? opposite : target.facing; }
      army.facing = turnToward(army.facing, want, 1.5 * dt);
    }
    const rightX = -Math.sin(target.facing), rightY = Math.cos(target.facing);
    for (const other of sim.armies) {
      if (other === army || !other.alive || other.side !== army.side || !other.charge || other.charge.phase === 'retreat') continue;
      const gap = (army.x - other.x) * rightX + (army.y - other.y) * rightY, need = (army.width + other.width) / 2 * 0.8;
      if (Math.abs(gap) < need && dist(army.x, army.y, other.x, other.y) < need * 1.5) {
        const push = gap > 0 ? 1 : gap < 0 ? -1 : (army.id > other.id ? 1 : -1);
        army.x += rightX * push * speed * 0.7 * dt; army.y += rightY * push * speed * 0.7 * dt;
      }
    }
    // Close to the enemy the party's line gives way wherever it would run into them, so it laps
    // round a curved trench instead of standing across it.
    if (distance < 320) {
      const pointCount = Math.max(5, Math.round(army.width / 60) + 1);
      army.bend = wrapBend(sim, army, pointCount);
    } else army.bend = null;
    const touching = army.near === target && army.nearDist <= C.CHARGE_REACH + 5;   // any part of the line has reached them
    // In the open, a line caught by a charge that loses too many men in the fight breaks and runs.
    if (attack.open && attack.phase === 'melee' && attack.reached && !target.entrenched && !target.digging && !target.parent && !target.charge) {
      if (!target.shock || sim.time - target.shock.last > 6) target.shock = { startDots: target.dots.length, lost0: target.lost };
      target.shock.last = sim.time;
      if (target.lost - target.shock.lost0 >= C.OPEN_SHOCK * clamp(target.shock.startDots / Math.max(1, army.dots.length), 0.5, 2) * target.shock.startDots && rout(sim, target)) {
        tallyLoss(sim, army.side, 'chargesWon');
        sim.events.push({ t: sim.time, side: target.side, text: target.name + ' has been broken by the charge and is running', big: true, x: target.x, y: target.y });
        target.shock = null;
      }
    }
    if (attack.phase === 'melee' && attack.reached) {
      closeQuarters(army, target, attack);
      target.hitAt = sim.time;                                                // no repair work while men are fighting in the trench
      if (target.entrenched && !behind(target, army)) {
        // The fight for the trench: defenders who lose too many men while it lasts are thrown out of it.
        if (!target.storm || sim.time - target.storm.last > 6) target.storm = { startDots: target.dots.length, lost0: target.lost };
        target.storm.last = sim.time;
        // (Brian 12-17) Who holds the trench, for the bar over the fight: each side's fight left before it breaks (the
        // defenders are thrown out at TRENCH_BREAK of their men lost, the chargers fall back when their morale is gone),
        // as the chargers' share. It fills to 1 as the defenders are driven out and empties to 0 as the chargers break.
        // (Brian 12-19) Men with bunkers to hold out in take more to throw out.
        const breakShare = C.TRENCH_BREAK * (target.bunker ? C.BUNKER_HOLD : 1);
        const defendersLeft = clamp(1 - (target.lost - target.storm.lost0) / Math.max(1, breakShare * target.storm.startDots), 0, 1), chargersLeft = attack.morale;
        attack.fight.control = chargersLeft + defendersLeft > 0 ? chargersLeft / (chargersLeft + defendersLeft) : 0.5;
        if (target.lost - target.storm.lost0 >= breakShare * target.storm.startDots && !target.takenBy && driveOut(sim, target, parentArmy || home)) {
          tallyLoss(sim, army.side, 'chargesWon');
          sim.events.push({ t: sim.time, side: target.side, text: target.name + ' has been driven out of its trench', big: true });
          // Every party in that trench stops fighting; this one holds it until the army can move up.
          for (const other of sim.armies) if (other !== army && other.alive && other.charge && other.charge.target === target.id && other.charge.phase !== 'retreat') other.charge.phase = 'retreat';
          attack.phase = 'take'; attack.take = { x: target.sx, y: target.sy, facing: target.lostFacing, width: target.lostWidth, mode: 'line', bend: null, at: sim.time, from: target.id };
          return;
        }
      }
    }
    // Once in the fight they stay in it unless the enemy really pulls away, so the state cannot flicker.
    const far = attack.phase === 'melee' ? (distance > C.CHARGE_REACH + 60 && !(army.near === target && army.nearDist <= C.CHARGE_REACH + 40)) : (distance > C.CHARGE_REACH && !touching);
    if (far) {
      attack.phase = 'advance';
      const wireFactor = target.entrenched && target.wire > 0 && distance < C.WIRE_DEPTH + C.CHARGE_REACH && !behind(target, army) ? 1 - C.WIRE_SLOW * target.wire : 1;
      attack.inWire = wireFactor < 1;
      const step = Math.min(speed * (attack.open && !target.entrenched ? C.OPEN_CHARGE_SPEED : C.CHARGE_SPEED) * wireFactor * dt, Math.max(0, distance - C.CHARGE_REACH));
      if (distance > 1) { army.x += dx / distance * step; army.y += dy / distance * step; }
    } else if (attack.phase !== 'melee') {
      attack.phase = 'melee';
      if (!attack.reached) {                                                    // once per charge
        attack.reached = true; sim.events.push({ t: sim.time, side: army.side, text: army.name + ' has reached the enemy line' });
        // Parties that go in together are one charge: the trench is knocked about once, not once for each.
        if (target.entrenched || target.digging) { if (sim.time - (target.bitAt || -999) > C.TRENCH_WAVE) { target.trench = Math.max(C.TRENCH_FLOOR, target.trench - trenchWear(target, C.TRENCH_BITE)); target.wire = Math.max(0, (target.wire || 0) - C.WIRE_CHARGE); target.bitAt = sim.time; } target.hitAt = sim.time; }
      }
    }
  }
  // (Brian 12-17) Hand to hand there are no lines. At a trench the chargers jump into it and fight among the defenders;
  // in the open both sides' men mash together in the ground between the two lines. This only moves the men (updateDots
  // reads attack.melee and army.mashedBy): who shoots whom and every loss is worked out from the lines as before.
  function closeQuarters(army, target, attack) {
    const dug = target.entrenched || target.digging;
    const shift = dug ? 0 : C.CHARGE_REACH / 2;                            // the trench itself, or halfway between the lines
    const ground = { x: target.x + Math.cos(target.facing) * shift, y: target.y + Math.sin(target.facing) * shift, facing: target.facing, width: target.width, bend: target.bend, depth: dug ? target.depth : C.MASH_DEPTH };
    attack.melee = ground;
    attack.fight = attack.fight || { control: 0.5, trench: dug };
    attack.fight.trench = dug; attack.fight.x = army.x; attack.fight.y = army.y;
    if (!dug) target.mashedBy = { ground, body: army.body.slice() };            // the line it hit is pulled into the scrum where they touch
  }
  // Where a man in a hand-to-hand fight stands: on the fought-over ground opposite his place in the line, scattered
  // through its depth and a little along it, so the two sides' men are mixed.
  function scrumSlot(ground, slot, dot) {
    const point = closestOnLine(ground, slot.x, slot.y), along = dot.jitterX * C.MASH_SPREAD, deep = dot.jitterY * ground.depth;
    return { x: point.x - Math.sin(ground.facing) * along + Math.cos(ground.facing) * deep, y: point.y + Math.cos(ground.facing) * along + Math.sin(ground.facing) * deep };
  }
  // Thrown out of its trench: the army leaves it and falls back in column behind where it stood,
  // shaken for a while. Its own assault party, if it has one out, is called home.
  function driveOut(sim, army, from) {
    if (!army.alive || !army.entrenched || army.parent) return false;
    army.sx = army.x; army.sy = army.y; army.lostFacing = army.facing; army.lostWidth = army.width;
    return rout(sim, army);
  }
  // Where a beaten army runs to: the end of the nearest road on its own edge of the map.
  function roadEnd(sim, army) {
    const x = army.side === 0 ? 70 : C.W - 70; let best = null, bestDist = Infinity;
    for (const road of sim.roads) { const y = roadY(road, x), distance = dist(army.x, army.y, x, y); if (distance < bestDist) { bestDist = distance; best = { x, y }; } }
    return best || { x, y: army.y };
  }
  // (Brian 12-07) Wreck it as you leave: a depot the army was holding, with no other friendly army staying there, is
  // blown up. (Playtest 12, Brian 12-10) Judged by the army's whole line, as holding a depot is, so an army holding it
  // with the end of its line wrecks it too; and it happens whenever the army leaves running, driven out or told to retreat.
  const lineNear = (army, x, y, reach) => army.body.some(point => dist(point.x, point.y, x, y) < reach) || dist(army.x, army.y, x, y) < reach;
  function wreckOnLeaving(sim, army) {
    for (const depot of sim.depots) if (depot.owner === army.side && !depot.wrecked && lineNear(army, depot.x, depot.y, C.DEPOT_WRECK_REACH)
      && !sim.armies.some(other => other !== army && other.alive && other.side === army.side && !other.rout && lineNear(other, depot.x, depot.y, C.DEPOT_WRECK_REACH))) {
      depot.wrecked = true; depot.wreckedBy = army.side;
      sim.events.push({ t: sim.time, side: army.side, text: army.name + ' wrecked the ' + depot.name + ' as it left: it pays nobody until engineers repair it', big: true, x: depot.x, y: depot.y });
    }
  }
  // The army runs: out of its trench if it is in one, in column, for its fall-back line if it was given
  // one and for its road end if not. It takes no orders until it has its cohesion back.
  function rout(sim, army) {
    if (!army.alive || army.parent || army.charge || army.rout) return false;
    wreckOnLeaving(sim, army);
    if (army.entrenched) leaveTrench(sim, army);
    army.entrenched = false; army.digging = false; army.dig = 0; army.leaving = 0; unTrench(army); army.storm = null;
    army.routed = sim.time; army.noAutoDig = false; army.chase = null;
    const party = detOf(sim, army); if (party && party.charge) party.charge.phase = 'retreat';
    const fallback = army.fallback, goal = fallback || roadEnd(sim, army);
    army.fallback = null;
    army.rout = { until: sim.time + C.ROUT_CONTROL, x: goal.x, y: goal.y, line: !!fallback };
    army.order = { x: goal.x, y: goal.y, entrench: !!fallback, path: route(sim, army.x, army.y, goal.x, goal.y) }; marchEnd(army.order); army.withdraw = true;
    toColumn(army);
    return true;
  }
  // The player's (or the computer's) own order to retreat: the same as being broken.
  function retreat(sim, army) {
    if (!army.alive || army.parent || army.rout) return false;
    if (army.charge) return false;
    if (!rout(sim, army)) return false;
    sim.events.push({ t: sim.time, side: army.side, text: army.name + ' is retreating' + (army.rout.line ? ' to its fall-back line' : ' toward its road end') });
    return true;
  }
  // A fall-back line: where the army goes, and digs in, when it is driven out or told to retreat.
  // Set on an old trench it snaps to it, and the army will move into that trench.
  function setFallback(sim, army, x, y) {
    if (!army.alive || army.parent) return false;
    if (x == null) { army.fallback = null; return true; }
    x = clamp(x, 40, C.W - 40); y = clamp(y, 40, C.H - 40);
    const work = workAt(sim, x, y, 110);
    if (work) { const point = closestOnLine(work, x, y); x = point.x; y = point.y; }
    army.fallback = { x, y, work: work ? work.id : null };
    return true;
  }

  // (12-08) A river between an army and the spot it would charge: men cannot charge across it (true). If a standing
  // bridge carries the charge over (playtest 14), the crossing to use instead: { bridge id, near end, far end }.
  function riverInTheWay(sim, army, point) {
    if (!point || !anyBlocked(sim)) return false;
    const from = { x: army.x + Math.cos(army.facing) * bendAt(army, 0), y: army.y + Math.sin(army.facing) * bendAt(army, 0) };
    if (!waterBetween(sim, from.x, from.y, point.x, point.y)) return false;
    const crossing = bridgeAssault(sim, from, point);
    return crossing ? { bridge: crossing.bridge.id, near: crossing.near, far: crossing.far, width: army.width } : true;
  }
  // (12-25) Could this army charge that enemy formation now, as far as water goes? False when a river lies between and no
  // standing bridge carries the charge over (each end within BRIDGE_ASSAULT_REACH of its own side). The computer asks
  // before it plans an assault, so it does not plan one its men cannot make.
  function canChargeAt(sim, army, target) {
    return riverInTheWay(sim, army, bodyDist(army, target).pt) !== true;
  }
  // A charge going over a bridge: first to the near end, then along the deck in a narrow file, then on at the enemy.
  // Coming back, the same way the other way round. Returns true while it is busy with the crossing.
  function crossOver(sim, army, attack, dt, speed, homeward) {
    const over = attack.over; if (!over) return false;
    const bridge = bridgeById(sim, over.bridge);
    if (!bridge || !bridge.intact) { if (!homeward) attack.phase = 'retreat'; attack.over = null; army.onDeck = false; return !homeward; }
    const [first, second] = homeward ? [over.far, over.near] : [over.near, over.far];
    const stage = homeward ? over.homeStage || 0 : over.stage || 0;
    if (stage >= 2) return false;
    // (Playtest of the trench fix, 12-20) A trench dug at the far end of the bridge is reached from the deck: the party
    // stops there and fights for it, rather than walking on to the deck's end through the trench.
    if (!homeward && stage === 1 && army.near && army.near.side !== army.side && army.nearDist <= C.CHARGE_REACH + 5) {
      over.stage = 2; over.homeStage = 1;            // still on the deck: if beaten, straight back off it the way they came
      if (attack.target !== army.near.id) attack.target = army.near.id;
      return false;
    }
    const goal = stage === 0 ? first : second, dx = goal.x - army.x, dy = goal.y - army.y, distance = Math.hypot(dx, dy);
    const step = Math.min(speed * C.CHARGE_SPEED * (stage === 1 ? 0.8 : 1) * dt, distance);
    if (distance > 1) { army.facing = turnToward(army.facing, Math.atan2(dy, dx), 3 * dt); army.x += dx / distance * step; army.y += dy / distance * step; }
    army.bend = null;
    if (stage === 1) { army.onDeck = true; army.width = Math.min(army.width, C.BRIDGE_ASSAULT_WIDTH); }
    else retreatClear(sim, army);              // (Brian 12-17: a trench is a wall) turning toward the deck it must not sweep through a trench round the bridge end
    if (distance <= step + 4) {
      if (homeward) over.homeStage = stage + 1; else over.stage = stage + 1;
      if (stage === 1) { army.onDeck = false; army.width = over.width; }       // off the deck: the men spread out again
    }
    return true;
  }
