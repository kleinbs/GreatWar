  // FILE ai/flank-guard.js : (Brian 12-24) a computer army hit from the flank or rear does something about it.
  // "When a computer army is getting attacked from the rear of the flank, it should try to reposition its trench to
  // mitigate the danger, or it should leave and find a more tenable spot even if that means giving up ground."
  // First it tries to swing its trench round to face the enemy shooting into its side (the same reshape order a player
  // gives by dragging a trench). If no new line takes the danger off its flank and rear, as when it is caught between
  // two fires, it climbs out and falls back to a spot out of reach of every enemy it knows of, and digs in there.
  // It works only from what it knows: its own armies (an army knows when it is hit from the side), and the enemy it
  // can see (knownFoes, ghosts left out). Its orders go through sendOrder, so a refused reshape is all it learns.

  // The enemies firing into this army that it can see: where each stands, seen from the nearest stretch of our line,
  // and how much it threatens us (its men, less for a column, less the further off).
  function threatsTo(army, foes) {
    const threats = [];
    for (const foe of foes) {
      if (foe.ghost || !foe.body || !foe.body.length || !foe.dots.length || foe.rout) continue;
      let bestSq = Infinity, own = null, theirs = null;
      for (const ownPoint of army.body) for (const otherPoint of foe.body) {
        const distSq = (ownPoint.x - otherPoint.x) * (ownPoint.x - otherPoint.x) + (ownPoint.y - otherPoint.y) * (ownPoint.y - otherPoint.y);
        if (distSq < bestSq) { bestSq = distSq; own = ownPoint; theirs = otherPoint; }
      }
      const distance = Math.sqrt(bestSq);
      if (distance > C.FIRE + 60) continue;
      const weight = foe.dots.length * (foe.mode === 'column' ? C.COLUMN_FIRE : 1) / Math.max(150, distance);
      threats.push({ foe, weight, men: foe.dots.length, angle: Math.atan2(theirs.y - own.y, theirs.x - own.x) });
    }
    return threats;
  }
  // How badly a trench facing this way would be caught from the side and behind by these threats (behind counts double).
  function sideExposure(threats, facing) {
    let exposure = 0;
    for (const threat of threats) {
      const squareness = Math.cos(threat.angle - facing);
      if (squareness < C.REAR_COS) exposure += threat.weight * 2;
      else if (squareness < C.FLANK_COS) exposure += threat.weight;
    }
    return exposure;
  }
  const turnBetween = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

  // Each second: every army of ours in a trench that has been hit from the side or behind for a few seconds reacts.
  function flankGuard(ai, mine, foes, elapsed) {
    const sim = ai.sim;
    for (const army of mine) {
      const notes = army.ai;
      if (army.parent || army.engineer || army.charge || army.rout || army.leaving > 0 || notes.shift || notes.raid) { notes.sideHit = 0; continue; }
      if (!(army.entrenched || (army.digging && !army.digAt)) || army.mode !== 'line' || Sim.unitPlan(sim, army) || Sim.detOf(sim, army)) { notes.sideHit = 0; continue; }
      notes.sideHit = army.flanked || army.rear ? (notes.sideHit || 0) + elapsed : Math.max(0, (notes.sideHit || 0) - elapsed);
      if (notes.sideHit < C.AI_SIDE_HIT_AFTER || sim.time < (notes.sideActed || -999) + C.AI_SIDE_HIT_WAIT) continue;
      // Being stormed: the men fight it out where they stand.
      if (foes.some(foe => foe.charge && foe.charge.target === army.id && !foe.ghost)) continue;
      const threats = threatsTo(army, foes), now = sideExposure(threats, army.facing);
      const sideMen = threats.filter(threat => Math.cos(threat.angle - army.facing) < C.FLANK_COS).reduce((men, threat) => men + threat.men, 0);
      if (!now || sideMen < army.dots.length * C.AI_SIDE_HIT_MEN) continue;   // a handful of men off to one side is no reason to move
      notes.sideActed = sim.time; notes.sideHit = 0;
      if (swingTrench(ai, army, threats, now)) continue;
      if (fallBackFrom(ai, army, mine, foes, threats)) continue;
    }
  }

  // Swing the trench to front the enemy shooting into it: try lines facing between the old front and the danger, the
  // one that leaves the least of it on the flank first, pivoting on the middle, on the end away from the danger (so
  // that end stays joined to its neighbours) or set back a little. True if a reshape order was taken.
  function swingTrench(ai, army, threats, now) {
    let sumX = 0, sumY = 0;
    for (const threat of threats) { sumX += Math.cos(threat.angle) * threat.weight; sumY += Math.sin(threat.angle) * threat.weight; }
    const towards = Math.atan2(sumY, sumX), maxTurn = C.AI_SWING_TURN * Math.PI / 180;
    const facings = [];
    for (const share of [1, 0.75, 0.5, 1.25]) {
      const turn = Math.max(-maxTurn, Math.min(maxTurn, turnBetween(army.facing, towards) * share));
      if (Math.abs(turn) < 0.2) continue;
      const facing = army.facing + turn, exposure = sideExposure(threats, facing);
      if (exposure <= now * C.AI_SWING_GAIN) facings.push({ facing, exposure });
    }
    if (!facings.length) return false;
    facings.sort((first, second) => first.exposure - second.exposure);
    const ends = [army.body[0], army.body[army.body.length - 1]];
    const middle = { x: (ends[0].x + ends[1].x) / 2, y: (ends[0].y + ends[1].y) / 2 }, width = army.width;
    for (const { facing } of facings) {
      const frontX = Math.cos(facing), frontY = Math.sin(facing), rightX = -frontY, rightY = frontX;
      // The end of the trench furthest from the danger, which the new line can hinge on.
      const dangerX = Math.cos(towards), dangerY = Math.sin(towards);
      const far = (ends[0].x - middle.x) * dangerX + (ends[0].y - middle.y) * dangerY < (ends[1].x - middle.x) * dangerX + (ends[1].y - middle.y) * dangerY ? ends[0] : ends[1];
      const farSide = (far.x - middle.x) * rightX + (far.y - middle.y) * rightY >= 0 ? 1 : -1;
      const hingeMiddle = { x: far.x - rightX * farSide * width / 2, y: far.y - rightY * farSide * width / 2 };
      const setBack = { x: middle.x - frontX * C.AI_SWING_BACK, y: middle.y - frontY * C.AI_SWING_BACK };
      for (const centre of [middle, hingeMiddle, setBack]) {
        const points = [{ x: centre.x - rightX * width / 2, y: centre.y - rightY * width / 2 }, { x: centre.x + rightX * width / 2, y: centre.y + rightY * width / 2 }];
        if (points.some(point => point.x < 40 || point.y < 40 || point.x > C.W - 40 || point.y > C.H - 40)) continue;
        if (sendOrder('shapeTo', army, { points })) {
          army.ai.sideDone = { what: 'swing', t: ai.sim.time };     // for the headless checks; the AI writes nothing into the battle
          return true;
        }
      }
    }
    return false;
  }

  // No line holds here: pick a spot to fall back to, out of reach of every enemy we know of, away from the danger and
  // towards our own side, the nearer the better, and better still on a height, in a wood, in one of our old trenches or
  // beside our own line. The way there must not pass close to the enemy. True if the army was sent.
  function fallBackFrom(ai, army, mine, foes, threats) {
    const sim = ai.sim;
    let sumX = 0, sumY = 0;
    for (const threat of threats) { sumX += Math.cos(threat.angle) * threat.weight; sumY += Math.sin(threat.angle) * threat.weight; }
    const homeX = ai.side === 1 ? 1 : -1, away = Math.atan2(-sumY * 0.5, -sumX * 0.5 + homeX * Math.hypot(sumX, sumY));
    const seen = foes.filter(foe => !foe.ghost), friends = mine.filter(other => other !== army && !other.parent && !other.engineer && (other.entrenched || other.digging));
    let best = null, bestScore = Infinity;
    // The whole new trench must be out of reach, not just its middle: a trench is as wide as the army, and it bends
    // forward towards the enemy once dug.
    const clearance = C.FIRE + C.AI_FALLBACK_CLEAR + army.width / 2;
    for (let turn = -1.2; turn <= 1.21; turn += 0.3) for (const range of [400, 550, 700, 850, 1000]) {
      const angle = away + turn, x = army.x + Math.cos(angle) * range, y = army.y + Math.sin(angle) * range;
      if (x < 80 || y < 80 || x > C.W - 80 || y > C.H - 80 || Sim.waterAt(sim, x, y)) continue;
      const gapToFoe = foeDist(seen, x, y);
      if (gapToFoe < C.FIRE + C.AI_FALLBACK_CLEAR) continue;
      // Marching off in column it is easy meat: the sooner the way leaves rifle range, the better.
      let clearWay = true, underFire = 0;
      for (let step = 1; step < 8 && clearWay; step++) {
        const along = step / 8, gap = foeDist(seen, army.x + (x - army.x) * along, army.y + (y - army.y) * along);
        if (gap < C.AI_FALLBACK_PATH) clearWay = false; else if (gap < C.FIRE) underFire++;
      }
      if (!clearWay) continue;
      if (friends.some(friend => { const point = Sim.closestOnLine(friend, x, y); return Sim.dist(point.x, point.y, x, y) < 100; })) continue;   // not on top of our own trench
      let score = range / 1000 + Math.abs(turn) * 0.15 + underFire * 0.15 + (gapToFoe < clearance ? 1 : 0);   // a spot where the trench ends are in reach only if there is nothing better
      score -= 0.5 * Sim.heightAt(sim, x, y) + 0.3 * Sim.forestAt(sim, x, y);
      const work = Sim.workAt(sim, x, y, 120);
      if (work && (work.side === ai.side || work.side == null)) score -= 0.3;
      if (friends.some(friend => Sim.dist(friend.x, friend.y, x, y) < friend.width / 2 + army.width / 2 + 250)) score -= 0.25;
      if (score < bestScore) { bestScore = score; best = { x, y }; }
    }
    if (!best) return false;
    const notes = army.ai;
    notes.target = null; notes.plan = null; notes.flank = null; notes.strike = null; notes.plug = null; notes.town = null; notes.hill = null;
    // Shot at from behind as well as from in front, there is no time to climb out in good order: it retreats at once to
    // the spot as its fall-back line (the player's Retreat order: the men run in column, taking little fire, and are
    // shaken for a while after). Caught only from the side, it climbs out and marches there in good order.
    const crossfire = army.rear && threats.some(threat => Math.cos(threat.angle - army.facing) >= C.FLANK_COS);
    if (crossfire && sendOrder('setFallback', army, { x: best.x, y: best.y }) && sendOrder('retreat', army)) { notes.sideDone = { what: 'retreat', t: sim.time, x: best.x, y: best.y }; return true; }
    notes.shift = { x: best.x, y: best.y, until: sim.time + C.AI_FALLBACK_TIME, sent: false };
    notes.sideDone = { what: 'fall back', t: sim.time, x: best.x, y: best.y };
    return true;
  }
  // One army falling back to a safer spot. True while it is busy with that.
  function shiftStep(ai, army) {
    const sim = ai.sim, shift = army.ai.shift;
    if (sim.time > shift.until || army.charge || army.rout) { army.ai.shift = null; return false; }
    if (army.entrenched) { if (!shift.sent) sendOrder('entrench', army); else army.ai.shift = null; return !!army.ai.shift; }   // climb out first; dug in again = there
    if (army.leaving > 0) return true;
    if (shift.sent && army.digging && !army.order) { army.ai.shift = null; return false; }      // arrived and digging in
    if (army.mode === 'column' && army.order) {
      if (!shift.last || Sim.dist(shift.last.x, shift.last.y, army.x, army.y) > 30) shift.last = { x: army.x, y: army.y, t: sim.time };
      else if (sim.time - shift.last.t > 20) { army.ai.shift = null; sendOrder('entrench', army); return false; }   // the way is shut: dig in where it stands
    }
    if (!army.order || Sim.dist(army.order.x, army.order.y, shift.x, shift.y) > 60) { if (sendOrder('orderMove', army, { x: shift.x, y: shift.y, digIn: true })) shift.sent = true; else army.ai.shift = null; }
    return !!army.ai.shift;
  }
