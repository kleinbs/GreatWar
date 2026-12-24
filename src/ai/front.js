  // FILE ai/front.js : the computer's front line (Brian 12-17). It keeps its own line closed, sending reserves into any
  // gap and onto any open flank even where there is nothing there worth having, and it goes round the open ends
  // of the enemy's line and through the gaps in it to hit a trench from the side or from behind.
  // It works only from what it knows: its own armies, and the enemy it can see or remembers (knownFoes).

  // Is this army part of a line (deployed or dug in), rather than marching?
  const inLine = army => army.mode === 'line' || army.entrenched || army.digging;

  // A front as the stretches of map height (north to south) its armies cover, merged where they touch,
  // each with the armies in it and how far east the line stands there on average.
  function frontSpans(armies) {
    const spans = [];
    for (const army of armies) {
      if (!army.body || !army.body.length) continue;
      let top = Infinity, bottom = -Infinity, x = 0;
      for (const point of army.body) { top = Math.min(top, point.y); bottom = Math.max(bottom, point.y); x += point.x; }
      spans.push({ top, bottom, x: x / army.body.length, armies: [army] });
    }
    spans.sort((first, second) => first.top - second.top);
    const merged = [];
    for (const span of spans) {
      const last = merged[merged.length - 1];
      if (last && span.top <= last.bottom + 60) { last.x = (last.x * last.armies.length + span.x) / (last.armies.length + 1); last.bottom = Math.max(last.bottom, span.bottom); last.armies.push(...span.armies); }
      else merged.push(span);
    }
    return merged;
  }
  // The openings in a front at least AI_GAP_MIN wide: between two stretches of it, and between its ends and the map edges.
  function frontGaps(spans) {
    const gaps = [];
    if (!spans.length) return gaps;
    if (spans[0].top > C.AI_GAP_MIN) gaps.push({ top: 0, bottom: spans[0].top, above: null, below: spans[0] });
    for (let i = 0; i + 1 < spans.length; i++) if (spans[i + 1].top - spans[i].bottom > C.AI_GAP_MIN) gaps.push({ top: spans[i].bottom, bottom: spans[i + 1].top, above: spans[i], below: spans[i + 1] });
    const last = spans[spans.length - 1];
    if (C.H - last.bottom > C.AI_GAP_MIN) gaps.push({ top: last.bottom, bottom: C.H, above: last, below: null });
    return gaps;
  }
  // Our armies that make up the front: in line, and within reach of an enemy we know of.
  function frontArmies(mine) {
    return mine.filter(army => !army.parent && !army.engineer && inLine(army) && army.intel && army.intel.nearDist < C.AI_FRONT_REACH);
  }
  // Where a known enemy stands nearest to us across a stretch of map height, or null if none is known there.
  function enemyEdge(ai, foes, top, bottom) {
    let edge = null;
    for (const foe of foes) for (const point of foe.body) {
      if (point.y < top || point.y > bottom) continue;
      if (edge === null || (ai.side === 1 ? point.x > edge : point.x < edge)) edge = point.x;
    }
    return edge;
  }
  // How close the nearest known enemy is to the middle of a gap.
  function gapDanger(foes, gap) {
    const middle = (gap.top + gap.bottom) / 2, x = gap.above ? gap.above.x : gap.below.x;
    let nearest = Infinity;
    for (const foe of foes) for (const point of foe.body) {
      const dy = Math.max(0, gap.top - point.y, point.y - gap.bottom);          // within the gap's stretch counts as level with it
      nearest = Math.min(nearest, Math.hypot(point.x - x, dy), Sim.dist(point.x, point.y, x, middle));
    }
    return nearest;
  }
  // Where to dig in to close a gap: in the middle of one between two stretches, or next to the end of the line
  // for an open flank, just out of rifle range of any enemy opposite, else level with the neighbouring line.
  function plugSpot(ai, gap, foes) {
    const back = ai.side === 1 ? 1 : -1, reach = 280;
    let y;
    if (gap.above && gap.below) y = (gap.top + gap.bottom) / 2;
    else if (gap.above) y = Math.min(gap.top + reach, (gap.top + gap.bottom) / 2);       // open southern flank
    else y = Math.max(gap.bottom - reach, (gap.top + gap.bottom) / 2);                    // open northern flank
    const neighbourX = gap.above && gap.below ? (gap.above.x + gap.below.x) / 2 : (gap.above || gap.below).x;
    const edge = enemyEdge(ai, foes, y - 350, y + 350);
    let x = edge === null ? neighbourX : edge + back * (C.FIRE + 140);
    // Not far out ahead of, or far back behind, the line it is closing.
    x = Math.max(neighbourX - 350, Math.min(neighbourX + 350, x));
    x = Math.max(80, Math.min(C.W - 80, x)); y = Math.max(80, Math.min(C.H - 80, y));
    for (let step = 0; step < 6 && foeDist(foes, x, y) < C.FIRE + 60; step++) x = Math.max(80, Math.min(C.W - 80, x + back * 80));
    return dryNear(ai.sim, x, y);
  }
  // The nearest dry ground to a spot (a march order into a river never arrives), or the spot itself if it is dry.
  function dryNear(sim, x, y) {
    if (!Sim.waterAt(sim, x, y)) return { x, y };
    for (let ring = 1; ring <= 6; ring++) for (let k = 0; k < 8; k++) {
      const angle = k / 8 * Math.PI * 2, spotX = x + Math.cos(angle) * ring * 40, spotY = y + Math.sin(angle) * ring * 40;
      if (spotX > 60 && spotY > 60 && spotX < C.W - 60 && spotY < C.H - 60 && !Sim.waterAt(sim, spotX, spotY)) return { x: spotX, y: spotY };
    }
    return { x, y };
  }

  // (12-19) In the mountains a gap the cliffs close is no gap: walking down it level with the line, is there no open
  // stretch at least AI_GAP_MIN long?
  function cliffClosed(sim, gap) {
    if (!sim.water || !sim.water.cliffs) return false;
    const x = gap.above && gap.below ? (gap.above.x + gap.below.x) / 2 : (gap.above || gap.below).x;
    let run = 0;
    for (let y = gap.top; y <= gap.bottom; y += 20) {
      const blocked = [-80, 0, 80].some(offset => Sim.waterAt(sim, x + offset, y) === 3);
      run = blocked ? 0 : run + 20; if (run >= C.AI_GAP_MIN) return false;
    }
    return true;
  }
  // Would taking this army out of the line open a gap there with the enemy close by? Then it stays.
  function neededInLine(ai, army, front, foes) {
    if (!front.includes(army)) return false;
    const before = frontGaps(frontSpans(front)), after = frontGaps(frontSpans(front.filter(other => other !== army)));
    const opened = after.filter(gap => !before.some(old => old.top <= gap.top + 1 && old.bottom >= gap.bottom - 1) || before.every(old => old.bottom - old.top < gap.bottom - gap.top - 100));
    return opened.some(gap => gapDanger(foes, gap) < C.AI_GAP_REACH);
  }

  // Armies free to send somewhere: not on another errand that matters more, and either out of the line or in a
  // stretch of it that is held twice over (taking it out opens no gap), and not shooting just now.
  function reserves(ai, mine, front, foes) {
    const sim = ai.sim;
    return mine.filter(army => !army.parent && !army.engineer && !army.charge && !army.rout && army.leaving <= 0 && !army.withdraw && !army.firing
      && !army.ai.raid && !army.ai.plug && !army.ai.shift && !army.ai.flank && !Sim.unitPlan(sim, army) && !Sim.detOf(sim, army) && !holdsBridge(ai, army) && army.ai.bridge == null && !holdsPass(ai, army) && army.ai.pass == null
      && !(army.entrenched && [...sim.towns, ...sim.depots].some(place => Sim.dist(place.x, place.y, army.x, army.y) < Sim.holdRadius(place)))
      && army.dots.length >= 60 && (!front.includes(army) || !neededInLine(ai, army, front, foes)));
  }

  // Close the gaps in our front, the most dangerous first, each with the nearest free reserve.
  function plugGaps(ai, mine, foes) {
    const sim = ai.sim;
    let front = frontArmies(mine);
    if (!front.length) return;
    const gaps = frontGaps(frontSpans(front)).map(gap => ({ gap, danger: gapDanger(foes, gap) }))
      .filter(entry => entry.danger < C.AI_GAP_REACH).sort((first, second) => first.danger - second.danger);
    for (const { gap } of gaps) {
      if (cliffClosed(sim, gap)) continue;                       // (12-19) a cliff across it is a closed line in itself
      // Already being closed by one on its way?
      if (mine.some(army => army.ai.plug && army.ai.plug.y >= gap.top && army.ai.plug.y <= gap.bottom)) continue;
      const spot = plugSpot(ai, gap, foes);
      const free = reserves(ai, mine, front, foes).sort((first, second) => Sim.dist(first.x, first.y, spot.x, spot.y) - Sim.dist(second.x, second.y, spot.x, spot.y));
      const army = free[0];
      if (!army) return;
      army.ai.plug = { x: spot.x, y: spot.y, until: sim.time + C.AI_PLUG_TIME };
      army.ai.target = null; army.ai.plan = null; army.ai.town = null; army.ai.hill = null;
      front = front.filter(other => other !== army);
    }
  }
  // One army on its way to close a gap. True while it is busy with that.
  function plugStep(ai, army) {
    const sim = ai.sim, plug = army.ai.plug;
    if (sim.time > plug.until || army.firing || army.charge || army.rout) { army.ai.plug = null; return false; }
    // Not getting anywhere (the way is shut): give it up and think again.
    if (army.mode === 'column' && army.order) {
      if (!plug.last || Sim.dist(plug.last.x, plug.last.y, army.x, army.y) > 30) plug.last = { x: army.x, y: army.y, t: sim.time };
      else if (sim.time - plug.last.t > 20) { army.ai.plug = null; sendOrder('halt', army); return false; }
    }
    const there = Sim.dist(army.x, army.y, plug.x, plug.y) < 160;
    if (army.digging) { if (there || !army.order) army.ai.plug = null; return true; }
    if (army.entrenched) {
      if (there) { army.ai.plug = null; return false; }
      sendOrder('entrench', army); return true;                  // climb out of the trench it is in first
    }
    if (army.leaving > 0) return true;
    if (!army.order || Sim.dist(army.order.x, army.order.y, plug.x, plug.y) > 60) sendOrder('orderMove', army, { x: plug.x, y: plug.y, digIn: true });
    return true;
  }

  // The open end of a dug-in enemy line, if it has one: where to stand to fire into it from beside and behind,
  // and the way there round the end of the line, out of rifle range until the last step.
  // Null when another enemy line covers both ends, or the ground beyond them is off the map.
  function openEnd(ai, foe, foes, from) {
    if (!foe.body || !foe.body.length) return null;
    const faceX = Math.cos(foe.facing), faceY = Math.sin(foe.facing), rightX = -faceY, rightY = faceX;
    let best = null;
    for (const side of [-1, 1]) {
      let end = null, far = -Infinity;
      for (const point of foe.body) { const along = ((point.x - foe.x) * rightX + (point.y - foe.y) * rightY) * side; if (along > far) { far = along; end = point; } }
      const outX = rightX * side, outY = rightY * side;
      const at = (out, ahead) => ({ x: end.x + outX * out + faceX * ahead, y: end.y + outY * out + faceY * ahead });
      const strike = at(170, -120), beside = at(C.FIRE + 180, -60), wide = at(C.FIRE + 200, C.FIRE + 150);
      const inside = point => point.x > 60 && point.x < C.W - 60 && point.y > 60 && point.y < C.H - 60;
      if (!inside(strike) || !inside(beside) || Sim.waterAt(ai.sim, strike.x, strike.y) || Sim.waterAt(ai.sim, beside.x, beside.y)) continue;
      // The end is open only if no other enemy line stands near where we would be.
      const others = foes.filter(other => other !== foe);
      if (foeDist(others, strike.x, strike.y) < C.FIRE + 80 || foeDist(others, beside.x, beside.y) < C.FIRE) continue;
      if (Sim.waterBetween(ai.sim, beside.x, beside.y, strike.x, strike.y)) continue;
      const way = [];
      // Come round wide of the end unless already beside or behind the line.
      const ahead = (from.x - end.x) * faceX + (from.y - end.y) * faceY;
      if (ahead > 0 && inside(wide) && foeDist(others, wide.x, wide.y) > C.FIRE) way.push(wide);
      way.push(beside, strike);
      let length = 0, previous = from;
      for (const point of way) { length += Sim.dist(previous.x, previous.y, point.x, point.y); previous = point; }
      if (!best || length < best.length) best = { way, length, strike };
    }
    return best;
  }
  // Is this army standing beside or behind the enemy line it is fighting, so that its fire lands on a flank?
  function onFlankOf(army, foe) {
    if (!foe || foe.mode !== 'line') return false;
    const point = Sim.closestOnLine(foe, army.x, army.y);
    return Math.cos(Math.atan2(army.y - point.y, army.x - point.x) - foe.facing) < C.FLANK_COS;
  }

  // (Brian 12-17) Trench against trench, the computer does not wait for a reserve to turn up: every so often it sends
  // an army round the open end of an enemy trench, if it knows of one and has the men for it. The army is one it can
  // spare from the line (its going opens no gap), or the end of its own line facing the end of theirs: that one
  // swings round onto their flank and stays in the same stretch of front, so its own flank is still covered.
  // Never one that is in a firefight. At most two such attacks go on at once.
  function flankStrike(ai, mine, foes, front, quiet, elapsed) {
    const sim = ai.sim;
    ai.quietFor = quiet ? (ai.quietFor || 0) + elapsed : 0;
    if (ai.quietFor < 60 || sim.time < (ai.nextFlank || 0)) return;
    ai.nextFlank = sim.time + 15;
    if (mine.filter(army => army.ai.flank != null && foes.some(foe => foe.id === army.ai.flank)).length >= 2) return;
    let best = null;
    const spare = reserves(ai, mine, front, foes);
    for (const army of mine) {
      if (army.parent || army.engineer || army.firing || army.charge || army.rout || army.leaving > 0 || army.withdraw || army.ai.raid || army.ai.plug || army.ai.flank != null) continue;
      if (army.dots.length < 150 || army.hillHeight > 0.45 || Sim.unitPlan(sim, army) || Sim.detOf(sim, army) || holdsBridge(ai, army)) continue;
      const free = spare.includes(army);
      if (!free && !front.includes(army)) continue;
      let top = Infinity, bottom = -Infinity;
      for (const point of army.body) { top = Math.min(top, point.y); bottom = Math.max(bottom, point.y); }
      for (const foe of foes) {
        if (!(foe.entrenched || foe.digging) || army.dots.length < foe.dots.length * C.AI_FLANK_ODDS) continue;
        const end = openEnd(ai, foe, foes, army);
        if (!end) continue;
        // One needed in the line only goes for an end in its own stretch of the front, close by.
        if (!free && (end.strike.y < top - 400 || end.strike.y > bottom + 400 || end.length > 1100)) continue;
        if (!best || end.length < best.end.length) best = { army, foe, end };
      }
    }
    if (!best) return;
    const { army, foe, end } = best, notes = army.ai;
    notes.target = foe.id; notes.flank = foe.id; notes.strike = end.strike; notes.plan = end.way.slice(); notes.planAge = 0; notes.at = { x: foe.x, y: foe.y };
    notes.town = null; notes.hill = null;
    if (army.entrenched || army.digging) sendOrder('entrench', army);
    else { const waypoint = notes.plan.shift(); sendOrder('orderMove', army, { x: waypoint.x, y: waypoint.y }); }
    ai.nextFlank = sim.time + 90;
  }
