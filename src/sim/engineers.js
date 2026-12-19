  // FILE sim/engineers.js : engineering companies: buying them, their jobs (roads, breaks, repairs, reserve trenches, wire, bunkers, depots), and doing the work.
  /* ---------- engineers ---------- */
  // (Brian 12-07) An engineering company is about 500 men. It fights and can hold a trench like an army, but being
  // small it can only man a short one well (trench strength by density does that). It does not go over the top.
  // Give it a job and it marches to the spot and works there, with a progress bar; it stops work while it is in a fight.

  function buyEngineers(sim, side) {
    const army = makeArmy(sim, side, C.ENG_DOTS, side === 0 ? 0 : C.W, C.H / 2, side === 0 ? 0 : Math.PI, ordinal(++sim.engCount[side]) + ' Engineers');
    army.engineer = true;
    putOnRoad(sim, army, entryRoad(sim, side, army), -60);
    sim.engBought[side]++;
    sim.events.push({ t: sim.time, side, text: army.name + ' (500 men) is coming up the road from the supply base' });
    return army;
  }
  const JOB_TIME = { blowBridge: C.ENG_BLOW_BRIDGE, fixBridge: C.ENG_FIX_BRIDGE, pontoon: C.ENG_PONTOON, break: C.ENG_BREAK, repair: C.ENG_REPAIR, trench: C.ENG_TRENCH, wire: C.ENG_WIRE, bunker: C.ENG_BUNKER, wreck: C.ENG_WRECK, fixDepot: C.ENG_FIX_DEPOT };
  const JOB_COST = { wire: C.ENG_WIRE_COST, bunker: C.ENG_BUNKER_COST };
  const JOB_NAME = { blowBridge: 'blowing a bridge', fixBridge: 'repairing a bridge', pontoon: 'floating a pontoon bridge', road: 'building a road', break: 'breaking a road', repair: 'repairing a road', trench: 'digging a reserve trench', wire: 'wiring a trench', bunker: 'building bunkers', wreck: 'wrecking a rail depot', fixDepot: 'repairing a rail depot' };

  // The friendly trench (a dug-in army, or an empty old or reserve trench) nearest a spot, within reach.
  function trenchNear(sim, side, x, y, reach) {
    let best = null, bestDist = reach;
    for (const army of sim.armies) if (army.alive && army.side === side && !army.parent && army.entrenched) { const point = closestOnLine(army, x, y), d = dist(point.x, point.y, x, y); if (d < bestDist) { bestDist = d; best = { army }; } }
    for (const work of sim.works) if (work.side === side || work.side == null) { const point = closestOnLine(work, x, y), d = dist(point.x, point.y, x, y); if (d < bestDist) { bestDist = d; best = { work }; } }
    return best;
  }
  const depotNear = (sim, x, y, reach) => { let best = null, bestDist = reach; for (const depot of sim.depots) { const d = dist(depot.x, depot.y, x, y); if (d < bestDist) { bestDist = d; best = depot; } } return best; };

  // (Brian 12-10) Where a new road should end when it is dragged to (x, y): it snaps onto the end of a bridge or
  // pontoon close by, or else onto another road close by, so that it joins it. Dropped on the river at a bridge, it
  // takes the bridge's end on the start's side. Bridges and roads the enemy built are left out (fog of war).
  // Returns { x, y, bridge } or { x, y, road } or null (no snap: the road ends where it was dropped).
  function snapRoadEnd(sim, side, start, x, y) {
    let best = null, bestDist = C.ENG_END_SNAP;
    const onRiver = waterAt(sim, x, y) === 2;
    for (const bridge of sim.bridges || []) {
      if (bridge.kind === 'rail' || (bridge.kind === 'pontoon' && bridge.side >= 0 && bridge.side !== side)) continue;
      const reach = pointSegmentDist(x, y, bridge.ends[0], bridge.ends[1]); if (reach >= bestDist) continue;
      const from = onRiver ? start : { x, y };
      const end = dist(from.x, from.y, bridge.ends[0].x, bridge.ends[0].y) <= dist(from.x, from.y, bridge.ends[1].x, bridge.ends[1].y) ? bridge.ends[0] : bridge.ends[1];
      bestDist = reach; best = { x: end.x, y: end.y, bridge };
    }
    if (best) return best;
    const net = sim.net; if (!net) return null;
    const startKey = start.key || (roadPointNear(sim, start.x, start.y, 30) || {}).key;
    const theirs = new Set(sim.lanes.filter(lane => lane.side === 1 - side && lane.kind === 'engineer').map(lane => 'l' + lane.id));
    for (const i of nodesNear(net, x, y, C.ENG_END_SNAP)) {
      if (net.broken[i] || net.keys[i] === startKey || theirs.has(net.keys[i])) continue;
      if (dist(net.xs[i], net.ys[i], start.x, start.y) < 120) continue;
      const d = dist(net.xs[i], net.ys[i], x, y); if (d < bestDist) { bestDist = d; best = { x: net.xs[i], y: net.ys[i], road: net.keys[i] }; }
    }
    return best;
  }
  // Work out a job from where it was asked for. kind: road (from x, y to x2, y2), roadwork (break the road at x, y,
  // or repair the break there), trench (a reserve trench at x, y, along to x2, y2 if given), wire, bunker (the trench
  // at x, y), depot (wreck the depot at x, y, or repair it if it is wrecked). Returns { job } or { why }.
  function planJob(sim, army, kind, x, y, x2, y2) {
    if (!army || !army.alive || !army.engineer) return { why: 'Only engineers can do that' };
    if (army.rout) return { why: 'The company is running: it takes orders again when it has rallied' };
    if (kind === 'roadwork') {
      // (Brian 12-08) Bridges: blow one that stands, repair one that is down. On open river: float a pontoon bridge.
      const bridge = bridgeNear(sim, x, y, 45, true);
      if (bridge) return { job: { kind: bridge.known[army.side] ? 'blowBridge' : 'fixBridge', bridgeId: bridge.id, x: bridge.x, y: bridge.y } };
      if (waterAt(sim, x, y) === 2) {
        const span = pontoonSpan(sim, x, y);
        if (!span) return { why: 'The river is too wide to bridge there' };
        const middleX = (span.a.x + span.b.x) / 2, middleY = (span.a.y + span.b.y) / 2;
        if (bridgeNear(sim, middleX, middleY, C.PONTOON_GAP, true)) return { why: 'There is a bridge close by already' };
        return { job: { kind: 'pontoon', x: middleX, y: middleY, a: span.a, b: span.b } };
      }
      const roadBreak = breakNear(sim, x, y, 90);
      if (roadBreak) return { job: { kind: 'repair', breakId: roadBreak.id, x: roadBreak.x, y: roadBreak.y } };
      const point = roadPointNear(sim, x, y, 70);
      if (!point) return { why: 'Click on a road to break it, a broken stretch to repair it, a bridge to blow or repair it, or a river to float a pontoon bridge' };
      return { job: { kind: 'break', node: point.node, key: point.key, x: point.x, y: point.y } };
    }
    if (kind === 'road') {
      const start = roadPointNear(sim, x, y, C.ENG_SNAP);
      if (!start) return { why: 'Start a new road on an existing road (drag from a road to where it should go)' };
      if (x2 == null || dist(start.x, start.y, x2, y2) < 80) return { why: 'Drag from a road to where the new road should go' };
      const snap = snapRoadEnd(sim, army.side, start, x2, y2);
      if (snap) { x2 = snap.x; y2 = snap.y; }
      const points = layLane(sim, start.x, start.y, clamp(x2, 30, C.W - 30), clamp(y2, 30, C.H - 30));
      let length = 0; for (let i = 1; i < points.length; i++) length += dist(points[i - 1].x, points[i - 1].y, points[i].x, points[i].y);
      if (length < 60) return { why: 'A road can\'t get there from that road: there is a river in the way' };
      if (length > C.ENG_ROAD_MAX) return { why: 'Too long: one order can lay at most ' + C.ENG_ROAD_MAX + ' of road' };
      const last = points[points.length - 1], short = dist(last.x, last.y, x2, y2) > 30;
      return { job: { kind: 'road', points, x: start.x, y: start.y, snap: snap && !short ? (snap.bridge ? { bridgeId: snap.bridge.id } : { road: snap.road }) : null, short } };
    }
    if (kind === 'trench') {
      let facing = army.side === 0 ? 0 : Math.PI, width = C.ENG_TRENCH_WIDTH, centerX = x, centerY = y;
      if (x2 != null && dist(x, y, x2, y2) > 80) {
        // Dragged: the trench runs along the drag, facing whichever way is toward the enemy's side.
        const along = Math.atan2(y2 - y, x2 - x); width = clamp(dist(x, y, x2, y2), 150, C.ENG_TRENCH_MAX);
        facing = along + Math.PI / 2; if (Math.cos(facing - (army.side === 0 ? 0 : Math.PI)) < 0) facing += Math.PI;
        centerX = (x + x2) / 2; centerY = (y + y2) / 2;
      }
      centerX = clamp(centerX, 60, C.W - 60); centerY = clamp(centerY, 60, C.H - 60);
      return { job: { kind: 'trench', x: centerX, y: centerY, facing, width } };
    }
    if (kind === 'wire' || kind === 'bunker') {
      const found = trenchNear(sim, army.side, x, y, 90);
      if (!found) return { why: 'Click one of your trenches: a dug-in army, or an empty old or reserve trench' };
      const trench = found.army || found.work;
      if (kind === 'wire' && trench.wire >= 0.95) return { why: 'The wire there is whole' };
      if (kind === 'bunker' && trench.bunker) return { why: 'That trench has its bunkers' };
      if (pointsFor(sim, army.side, seatOf(sim, army)) < JOB_COST[kind]) return { why: 'Needs ' + JOB_COST[kind] + ' points' };
      const point = closestOnLine(trench, x, y);
      return { job: { kind, armyId: found.army ? found.army.id : null, workId: found.work ? found.work.id : null, x: point.x, y: point.y } };
    }
    if (kind === 'depot') {
      const depot = depotNear(sim, x, y, 120);
      if (!depot) return { why: 'Click a rail depot' };
      return { job: { kind: depot.wrecked ? 'fixDepot' : 'wreck', depotId: depot.id, x: depot.x, y: depot.y } };
    }
    return { why: 'Unknown job' };
  }
  function cantJob(sim, army, kind, x, y, x2, y2) { return planJob(sim, army, kind, x, y, x2, y2).why || ''; }
  // Give an engineering company a job. It replaces any job it had (a road part-built stays as far as it got),
  // and clears its queue unless the job came from the queue.
  function engineerJob(sim, army, kind, x, y, x2, y2, fromQueue) {
    const plan = planJob(sim, army, kind, x, y, x2, y2);
    if (!plan.job) return false;
    cancelJob(sim, army, true, true);
    if (!fromQueue || !army.jobQueue) army.jobQueue = [];
    const job = Object.assign({ progress: 0, state: 'marching', since: sim.time }, plan.job);
    if (job.kind === 'road') { const lane = addLane(sim, 'engineer', army.side, job.points, true, 1); job.laneId = lane.id; delete job.points; }
    if (JOB_COST[job.kind]) { pay(sim, army.side, seatOf(sim, army), JOB_COST[job.kind]); job.paid = JOB_COST[job.kind]; }
    army.job = job;
    return true;
  }
  // (Brian 12-07) A job queue: later jobs wait their turn and start, in order, as each one ends.
  // A queued job is checked again when its turn comes; one that can no longer be done is skipped with a message.
  // Where the queue's last road will end, so a queued road can start from a road not laid yet.
  function pendingRoadEnds(sim, army) {
    const ends = [];
    if (army.job && army.job.kind === 'road') { const lane = jobLane(sim, army.job); if (lane) ends.push(lane.pts[lane.pts.length - 1]); }
    for (const queued of army.jobQueue || []) if (queued.kind === 'road' && queued.x2 != null) ends.push(queued.end || { x: queued.x2, y: queued.y2 });
    return ends;
  }
  // Reserve trenches the company is digging or has queued, so wire and bunkers for them can be queued too.
  function pendingTrenches(army) {
    const trenches = [];
    if (army.job && army.job.kind === 'trench') trenches.push({ x: army.job.x, y: army.job.y, facing: army.job.facing, width: army.job.width, bend: null });
    for (const queued of army.jobQueue || []) if (queued.kind === 'trench' && queued.width) trenches.push({ x: queued.siteX, y: queued.siteY, facing: queued.facing, width: queued.width, bend: null });
    return trenches;
  }
  // Can this job join the queue? '' if so. Same checks as giving it now, except that a road may start from the
  // end of a road the company has still to build, and points are only needed when the job starts.
  function cantQueue(sim, army, kind, x, y, x2, y2) {
    if (!army || !army.alive || !army.engineer) return 'Only engineers can do that';
    if ((army.jobQueue || []).length >= C.ENG_QUEUE_MAX) return 'The queue is full (' + C.ENG_QUEUE_MAX + ' jobs)';
    if (kind === 'road') {
      const end = pendingRoadEnds(sim, army).find(point => dist(point.x, point.y, x, y) < C.ENG_SNAP);
      if (end) return x2 == null || dist(end.x, end.y, x2, y2) < 80 ? 'Drag from a road to where the new road should go' : '';
    }
    if ((kind === 'wire' || kind === 'bunker') && pendingTrenches(army).some(trench => { const point = closestOnLine(trench, x, y); return dist(point.x, point.y, x, y) < 90; })) return '';
    const why = planJob(sim, army, kind, x, y, x2, y2).why || '';
    return /^Needs \d+ points$/.test(why) ? '' : why;
  }
  function queueJob(sim, army, kind, x, y, x2, y2) {
    if (cantQueue(sim, army, kind, x, y, x2, y2)) return false;
    if (!army.job && !(army.jobQueue || []).length && engineerJob(sim, army, kind, x, y, x2, y2, true)) return true;
    army.jobQueue = army.jobQueue || [];
    const queued = { kind, x, y, x2, y2 };
    // Remember the spot it will work at, for drawing the queue.
    if (kind === 'road') { const end = pendingRoadEnds(sim, army).find(point => dist(point.x, point.y, x, y) < C.ENG_SNAP); if (end) { queued.x = end.x; queued.y = end.y; } const snap = snapRoadEnd(sim, army.side, { x: queued.x, y: queued.y }, x2, y2); queued.end = snap ? { x: snap.x, y: snap.y } : { x: x2, y: y2 }; }
    else {
      const plan = planJob(sim, army, kind, x, y, x2, y2);
      if (plan.job) Object.assign(queued, { siteX: plan.job.x, siteY: plan.job.y, facing: plan.job.facing, width: plan.job.width });
      else if (kind === 'wire' || kind === 'bunker') { const trench = pendingTrenches(army).find(other => { const point = closestOnLine(other, x, y); return dist(point.x, point.y, x, y) < 90; }); if (trench) { const point = closestOnLine(trench, x, y); queued.siteX = point.x; queued.siteY = point.y; } }
    }
    army.jobQueue.push(queued);
    return true;
  }
  // Start the next queued job that can still be done.
  function startNextJob(sim, army) {
    while (army.jobQueue && army.jobQueue.length) {
      const next = army.jobQueue[0];
      if (next.kind === 'road' && sim.netDirty) return;              // wait for the road just finished to join the network
      const why = cantJob(sim, army, next.kind, next.x, next.y, next.x2, next.y2);
      if (/^Needs \d+ points$/.test(why)) { army.jobWait = why.toLowerCase(); return; }   // wire and bunkers wait for the points
      army.jobWait = null; army.jobQueue.shift();
      if (!why && engineerJob(sim, army, next.kind, next.x, next.y, next.x2, next.y2, true)) return;
      sim.events.push({ t: sim.time, side: army.side, text: army.name + ' skipped a queued job (' + JOB_NAME[next.kind === 'roadwork' ? 'break' : next.kind === 'depot' ? 'wreck' : next.kind] + '): ' + (why || 'it cannot be done now').replace(/^./, letter => letter.toLowerCase()), x: next.x, y: next.y });
    }
  }
  // Stop the job. Points paid for work not done are given back; a road keeps the stretch already laid.
  // The queue goes too, unless keepQueue (then the next job starts).
  function cancelJob(sim, army, quiet, keepQueue) {
    if (army && !keepQueue) { army.jobQueue = []; army.jobWait = null; }
    const job = army && army.job; if (!job) return false;
    if (job.paid) repay(sim, army.side, seatOf(sim, army), job.paid);
    if (job.kind === 'road') {
      const lane = sim.lanes.find(other => other.id === job.laneId);
      if (lane) { const built = Math.floor(lane.built + 1e-6); if (built < 2) sim.lanes.splice(sim.lanes.indexOf(lane), 1); else { lane.pts = lane.pts.slice(0, built); lane.built = built; lane.joinEnd = true; } sim.netDirty = true; }
    }
    army.job = null;
    if (army.order && !quiet) army.order = null;
    return true;
  }
  const jobLane = (sim, job) => sim.lanes.find(lane => lane.id === job.laneId);
  // Where the men have to stand to do the job, or null if the job can no longer be done.
  function jobSite(sim, army, job) {
    if (job.kind === 'road') { const lane = jobLane(sim, job); if (!lane) return null; const head = lane.pts[Math.min(lane.pts.length - 1, Math.floor(lane.built))]; return head; }
    if (job.kind === 'repair') return sim.breaks.some(roadBreak => roadBreak.id === job.breakId) ? job : null;
    if (job.kind === 'break') return breakNear(sim, job.x, job.y, C.BREAK_LEN / 2) ? null : job;
    if (job.kind === 'wire' || job.kind === 'bunker') {
      const trench = job.armyId != null ? sim.armies.find(other => other.id === job.armyId && other.alive && other.entrenched) : sim.works.find(work => work.id === job.workId);
      if (!trench) return null;
      // Work from just behind the trench line.
      const point = closestOnLine(trench, army.x, army.y);
      return { x: point.x - Math.cos(trench.facing) * 30, y: point.y - Math.sin(trench.facing) * 30, trench };
    }
    if (job.kind === 'blowBridge' || job.kind === 'fixBridge') {
      const bridge = bridgeById(sim, job.bridgeId); if (!bridge || bridge.intact !== (job.kind === 'blowBridge')) return null;
      return bankSite(sim, army, bridge.ends[0], bridge.ends[1], bridge.angle);
    }
    if (job.kind === 'pontoon') {
      if (bridgeNear(sim, job.x, job.y, C.PONTOON_GAP, true)) return null;
      return bankSite(sim, army, job.a, job.b, Math.atan2(job.b.y - job.a.y, job.b.x - job.a.x));
    }
    if (job.kind === 'wreck' || job.kind === 'fixDepot') { const depot = sim.depots.find(other => other.id === job.depotId); if (!depot || (job.kind === 'wreck') === !!depot.wrecked) return null; return depot; }
    return job;
  }
  function finishJob(sim, army, job, site) {
    const say = (text, extra) => sim.events.push(Object.assign({ t: sim.time, side: army.side, text: army.name + ' ' + text, x: job.x, y: job.y }, extra || {}));
    if (job.kind === 'break') { const point = roadPointNear(sim, job.x, job.y, 30); if (point) breakRoad(sim, army.side, point.node); say('has broken the road'); }
    else if (job.kind === 'repair') { const roadBreak = sim.breaks.find(other => other.id === job.breakId); if (roadBreak) repairRoad(sim, roadBreak); say('has repaired the road'); }
    else if (job.kind === 'blowBridge') { const bridge = bridgeById(sim, job.bridgeId); setBridge(sim, bridge, false); say('has blown ' + bridgeName(sim, bridge).replace(/^The/, 'the') + ': nothing crosses there until engineers repair it', { big: true }); }
    else if (job.kind === 'fixBridge') { const bridge = bridgeById(sim, job.bridgeId); setBridge(sim, bridge, true); say('has repaired ' + bridgeName(sim, bridge).replace(/^The/, 'the'), { big: true }); }
    else if (job.kind === 'pontoon') { if (buildPontoon(sim, army.side, { a: job.a, b: job.b })) say('has floated a pontoon bridge across the river', { big: true }); }
    else if (job.kind === 'trench') {
      sim.works.push({ id: sim.nextWork++, x: job.x, y: job.y, facing: job.facing, width: job.width, bend: null, depth: C.TRENCH_DEPTH, trench: 1, wire: 0, bunker: false, side: army.side, t: sim.time, from: null, reserve: true });
      if (sim.works.length > C.WORKS_MAX) sim.works.shift();
      say('has dug a reserve trench: any of your armies told to dig in there moves straight in');
    } else if (job.kind === 'wire' || job.kind === 'bunker') {
      const trench = site.trench;
      if (job.kind === 'wire') trench.wire = 1; else trench.bunker = true;
      say(job.kind === 'wire' ? 'has wired the trench' : 'has built bunkers in the trench');
    } else if (job.kind === 'wreck') {
      const depot = site; depot.wrecked = true; depot.wreckedBy = army.side;
      say('has wrecked the ' + depot.name + ': it pays nobody until engineers repair it', { big: true });
    } else if (job.kind === 'fixDepot') { const depot = site; depot.wrecked = false; say('has repaired the ' + depot.name, { big: true }); }
    job.paid = 0;
  }
  function updateEngineers(sim, dt) {
    for (const army of sim.armies) if (army.alive && army.engineer && !army.job && army.jobQueue && army.jobQueue.length && !army.rout) startNextJob(sim, army);
    for (const army of sim.armies) if (army.engineer) army.underCover = false;
    for (const army of sim.armies) if (army.alive && army.engineer && army.job) {
      const job = army.job, site = jobSite(sim, army, job);
      if (!site) { cancelJob(sim, army, false, true); continue; }
      // No work while it is fighting, pinned down or running, except wiring or bunkering a trench: that goes on, slowly, in its cover.
      const fighting = army.firing || (army.near && army.nearDist < C.FIRE) || (army.suppression || 0) > 0.4;
      const covered = job.kind === 'wire' || job.kind === 'bunker';
      const underFireOk = covered || job.kind === 'fixBridge';             // (Brian 12-08) a bridge can be repaired under fire, slowly
      if (army.rout || disordered(sim, army) || (fighting && !underFireOk)) { job.state = 'held up'; continue; }
      if (army.entrenched) { if (army.leaving <= 0) entrench(sim, army); job.state = 'leaving its trench'; continue; }
      if (army.leaving > 0) { job.state = 'leaving its trench'; continue; }
      if (army.digging) { army.digging = false; army.dig = 0; unTrench(army); }
      const reach = job.kind === 'road' ? 60 : C.ENG_SITE + (job.kind === 'trench' ? 40 : 0);
      if (dist(army.x, army.y, site.x, site.y) > reach) {
        job.state = 'marching';
        if ((!army.order || dist(army.order.x, army.order.y, site.x, site.y) > 30) && sim.time - (job.orderAt || -99) > 2) { job.orderAt = sim.time; orderMove(sim, army, site.x, site.y); }
        continue;
      }
      if (army.order && job.kind !== 'road') army.order = null;
      job.state = 'working';
      if (job.kind === 'road') {
        const lane = jobLane(sim, job), before = Math.floor(lane.built + 1e-6);
        // (12-19) Up a mountain slope the road is a mule track, cut at a third of the pace (sim/mountains.js).
        const laying = lane.pts[Math.min(lane.pts.length - 1, Math.floor(lane.built))], mule = laying && sim.heightGrid && heightAt(sim, laying.x, laying.y) > C.MOUNTAIN_GROUND;
        lane.built = Math.min(lane.pts.length, lane.built + C.ENG_ROAD_RATE * (mule ? C.MULE_TRACK_PACE : 1) * dt / C.LANE_STEP);
        job.progress = lane.built / lane.pts.length;
        if (Math.floor(lane.built + 1e-6) !== before) sim.netDirty = true;
        if (lane.built >= lane.pts.length) { army.job = null; army.order = null; sim.netDirty = true; sim.events.push({ t: sim.time, side: army.side, text: army.name + ' has finished its road', x: site.x, y: site.y }); }
        continue;
      }
      if (covered) { army.underCover = true; if (fighting) job.state = 'working under fire'; }
      if (job.kind === 'fixBridge' && fighting) job.state = 'repairing under fire';
      job.progress += dt / JOB_TIME[job.kind] * (covered && fighting ? C.ENG_COVER_RATE : job.kind === 'fixBridge' && fighting ? C.ENG_FIRE_BRIDGE : 1);
      if (job.progress >= 1) { finishJob(sim, army, job, site); army.job = null; }
    }
  }
  const jobName = job => JOB_NAME[job.kind] || job.kind;
  // Where engineers stand to work on a bridge: just off the end on their own bank (the end they can reach without
  // crossing, else the nearer one).
  function bankSite(sim, army, endA, endB, angle) {
    const outward = (end, sign) => ({ x: end.x + Math.cos(angle) * sign * 18, y: end.y + Math.sin(angle) * sign * 18 });
    const sites = [outward(endA, -1), outward(endB, 1)];
    sites.sort((first, second) => (waterBetween(sim, army.x, army.y, first.x, first.y) - waterBetween(sim, army.x, army.y, second.x, second.y)) || (dist(army.x, army.y, first.x, first.y) - dist(army.x, army.y, second.x, second.y)));
    return sites[0];
  }
