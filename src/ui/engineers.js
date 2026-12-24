  // FILE ui/engineers.js : drawing side roads, engineer roads, broken stretches, depot state and engineer jobs; the engineer orders.
  /* ---------- side roads, breaks and engineers ---------- */
  const roadStroke = (points, count) => { ctx.beginPath(); for (let i = 0; i < count; i++) i ? ctx.lineTo(points[i].x, points[i].y) : ctx.moveTo(points[i].x, points[i].y); };
  // Side roads under the main roads' colours, a little narrower. Engineer roads still being laid show the rest of
  // their way dashed (your own only); of the enemy's the view holds only the stretches you have seen, each its own piece.
  function drawLanes() {
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const lane of sim.lanes) {
      const built = Math.min(lane.pts.length, Math.floor(lane.built + 1e-6));
      let points = lane.pts, count = built;
      if (lane.kind === 'engineer' && lane.side !== mySide) {
        if (count >= 2) { roadStroke(points, count); ctx.strokeStyle = 'rgba(122,100,62,0.5)'; ctx.lineWidth = 7; ctx.stroke(); ctx.strokeStyle = 'rgba(214,198,150,0.85)'; ctx.lineWidth = 3.2; ctx.stroke(); }
        continue;
      }
      if (count >= 2) {
        roadStroke(points, count);
        ctx.strokeStyle = 'rgba(122,100,62,0.5)'; ctx.lineWidth = 7; ctx.stroke();
        ctx.strokeStyle = lane.kind === 'engineer' ? 'rgba(214,198,150,0.9)' : 'rgba(226,214,176,0.85)'; ctx.lineWidth = 3.2; ctx.stroke();
      }
      if (lane.kind === 'engineer' && lane.side === mySide && built < lane.pts.length) {
        const rest = lane.pts.slice(Math.max(0, built - 1));
        roadStroke(rest, rest.length); ctx.setLineDash([7 / cam.scale, 7 / cam.scale]); ctx.strokeStyle = 'rgba(29,79,145,0.75)'; ctx.lineWidth = 2 / cam.scale; ctx.stroke(); ctx.setLineDash([]);
      }
    }
    ctx.lineCap = 'butt'; ctx.lineJoin = 'miter';
  }
  // (Brian 12-10) Your roads that are cut off from your supply glow a soft, pulsing red. Only your own: the map never
  // shows which of the enemy's roads are cut.
  // The view carries them worked out in the battle, as segments (sim.cutSegments: x1, y1, x2, y2, ...).
  function drawCutRoads(now) {
    const cut = sim.cutSegments; if (!cut || !cut.length) return;
    const pulse = 0.5 + 0.5 * Math.sin(now / 1000 * Math.PI * 2 / C.CUT_ROAD_PULSE);
    ctx.save(); ctx.lineCap = 'round'; ctx.beginPath();
    for (let k = 0; k + 3 < cut.length; k += 4) { ctx.moveTo(cut[k], cut[k + 1]); ctx.lineTo(cut[k + 2], cut[k + 3]); }
    ctx.strokeStyle = 'rgba(214,48,38,' + (0.05 + 0.13 * pulse).toFixed(3) + ')'; ctx.lineWidth = 13; ctx.stroke();
    ctx.strokeStyle = 'rgba(232,70,56,' + (0.08 + 0.17 * pulse).toFixed(3) + ')'; ctx.lineWidth = 4.5; ctx.stroke();
    ctx.restore();
  }
  // Broken stretches: torn-up road, craters and spoil (the view holds your own and the enemy's you have seen).
  function drawBreaks() {
    for (const roadBreak of sim.breaks) {
      let seed = roadBreak.id * 977;
      const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
      ctx.fillStyle = 'rgba(86,70,48,0.85)'; ctx.beginPath(); ctx.ellipse(roadBreak.x, roadBreak.y, C.BREAK_LEN / 2, 17, 0, 0, 7); ctx.fill();
      for (let k = 0; k < 9; k++) {
        const x = roadBreak.x + (rand() - 0.5) * C.BREAK_LEN * 0.9, y = roadBreak.y + (rand() - 0.5) * 22, r = 4 + rand() * 6;
        ctx.fillStyle = 'rgba(52,42,30,0.9)'; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
        ctx.fillStyle = 'rgba(150,130,100,0.6)'; ctx.beginPath(); ctx.arc(x - r * 0.3, y - r * 0.3, r * 0.35, 0, 7); ctx.fill();
      }
      ctx.strokeStyle = 'rgba(40,30,20,0.9)'; ctx.lineWidth = 2.5;
      for (const offset of [-1, 1]) { ctx.beginPath(); ctx.moveTo(roadBreak.x + offset * C.BREAK_LEN * 0.5, roadBreak.y - 12); ctx.lineTo(roadBreak.x + offset * C.BREAK_LEN * 0.5, roadBreak.y + 12); ctx.stroke(); }
    }
  }
  // Depots that pay nothing say why: wrecked or shut by shelling. Only those you can see, or hold.
  function drawDepotState() {
    const size = 1 / cam.scale;
    for (const depot of sim.depots) {
      if (depot.owner !== mySide && !canSee(depot.x, depot.y)) continue;
      if (depot.wrecked) {
        // Rubble and smoke over the shed.
        ctx.fillStyle = 'rgba(30,26,22,0.75)'; for (let k = 0; k < 7; k++) { ctx.beginPath(); ctx.arc(depot.x - 30 + k * 10, depot.y - 30 + ((k * 7) % 5) * 3, 6 + (k % 3) * 2, 0, 7); ctx.fill(); }
        ctx.fillStyle = 'rgba(70,66,62,0.35)'; for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.arc(depot.x - 10 + k * 12, depot.y - 52 - k * 10, 10 + k * 3, 0, 7); ctx.fill(); }
      }
      const why = depot.owner < 0 ? '' : depot.contested ? 'contested' : depot.wrecked ? 'wrecked' : depot.why === 'shut by shelling' ? 'shut by shelling' : 'paying';
      if (!why || (why === 'paying' && cam.scale < 0.45)) continue;
      ctx.font = '600 ' + Math.max(10, 11 * size) + 'px "IBM Plex Sans", system-ui, sans-serif'; ctx.textAlign = 'center';
      // (Playtest 12) Just below the depot's name label (drawn at depot.y + 44, ui/rail-towns.js), not on top of it.
      const top = depot.y + 44 + Math.max(15, 15 * size) + 3 * size, y = top + 12 * size;
      // A spectator reads the side's name, a co-op commander "our" (playtest of 0.11.2).
      const whose = watching ? sideWord(depot.owner) + ' depot: ' : depot.owner === mySide ? (sharedSide() ? 'our depot: ' : 'your depot: ') : 'enemy depot: ';
      const text = whose + why, width = ctx.measureText(text).width + 10 * size;
      ctx.fillStyle = 'rgba(22,27,23,0.72)'; ctx.fillRect(depot.x - width / 2, top, width, 16 * size);
      ctx.fillStyle = why === 'paying' ? (depot.owner === 0 ? '#9cc3ff' : '#ffb0a6') : '#ffd27a'; ctx.fillText(text, depot.x, y);
      ctx.textAlign = 'start';
    }
  }
  // Your engineers' jobs: a line to the work, the outline of a trench being dug, and a progress ring.
  function drawJobs() {
    const size = 1 / cam.scale;
    for (const army of sim.armies) if (army.alive && army.engineer && army.side === mySide && army.job) {
      const job = army.job, site = Sim.jobSite(sim, army, job); if (!site) continue;
      const isSelected = selected.has(army.id);
      if (job.kind === 'trench') {
        const outline = { x: job.x, y: job.y, facing: job.facing, width: job.width, bend: null, depth: C.TRENCH_DEPTH };
        ctx.setLineDash([6 * size, 6 * size]); drawTrench(outline, 1, 0.7, 'rgba(29,79,145,0.8)'); if (job.progress > 0) drawTrench(outline, job.progress, 0.9, COLOURS.trench); ctx.setLineDash([]);
      }
      if (isSelected || job.state === 'working' || job.state === 'working under fire') {
        ctx.strokeStyle = 'rgba(29,79,145,0.7)'; ctx.lineWidth = 1.5 * size; ctx.setLineDash([3 * size, 5 * size]);
        ctx.beginPath(); ctx.moveTo(army.x, army.y); ctx.lineTo(site.x, site.y); ctx.stroke(); ctx.setLineDash([]);
      }
      // Progress ring with a pick at the work site.
      const r = 13 * size;
      ctx.fillStyle = 'rgba(22,27,23,0.75)'; ctx.beginPath(); ctx.arc(site.x, site.y, r + 3 * size, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = 3 * size; ctx.beginPath(); ctx.arc(site.x, site.y, r, 0, 7); ctx.stroke();
      ctx.strokeStyle = job.state === 'held up' ? '#e0453a' : '#f2c230'; ctx.beginPath(); ctx.arc(site.x, site.y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, job.progress)); ctx.stroke();
      ctx.fillStyle = '#f2e6c0'; ctx.font = '700 ' + 12 * size + 'px "IBM Plex Sans", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(JOB_ICON[job.kind] || '⛏', site.x, site.y + 0.5 * size); ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic';
    }
    // Queued jobs: numbered rings, chained from the current job in order (the line only for a selected company).
    for (const army of sim.armies) if (army.alive && army.engineer && army.side === mySide && army.jobQueue && army.jobQueue.length) {
      const isSelected = selected.has(army.id);
      let previous = army.job ? Sim.jobSite(sim, army, army.job) : army;
      if (army.job && army.job.kind === 'road') { const lane = sim.lanes.find(other => other.id === army.job.laneId); if (lane) previous = lane.pts[lane.pts.length - 1]; }
      army.jobQueue.forEach((queued, i) => {
        const site = queued.kind === 'road' ? { x: queued.x, y: queued.y } : { x: queued.siteX != null ? queued.siteX : queued.x, y: queued.siteY != null ? queued.siteY : queued.y };
        // Two jobs at one spot (a trench, then wire on it): set the later ring beside the earlier one.
        if (previous && Sim.dist(previous.x, previous.y, site.x, site.y) < 22 * size) { site.x = previous.x + 26 * size; site.y = previous.y; }
        ctx.globalAlpha = isSelected ? 0.95 : 0.55;
        if (queued.kind === 'road') { ctx.strokeStyle = 'rgba(29,79,145,0.8)'; ctx.lineWidth = 2 * size; ctx.setLineDash([7 * size, 7 * size]); ctx.beginPath(); ctx.moveTo(queued.x, queued.y); ctx.lineTo(queued.end.x, queued.end.y); ctx.stroke(); ctx.setLineDash([]); }
        if (queued.kind === 'trench' && queued.width) { ctx.setLineDash([6 * size, 6 * size]); drawTrench({ x: queued.siteX, y: queued.siteY, facing: queued.facing, width: queued.width, bend: null, depth: C.TRENCH_DEPTH }, 1, 0.7, 'rgba(29,79,145,0.8)'); ctx.setLineDash([]); }
        if (isSelected && previous) { ctx.strokeStyle = 'rgba(242,194,48,0.75)'; ctx.lineWidth = 1.5 * size; ctx.setLineDash([3 * size, 5 * size]); ctx.beginPath(); ctx.moveTo(previous.x, previous.y); ctx.lineTo(site.x, site.y); ctx.stroke(); ctx.setLineDash([]); }
        const r = 10 * size;
        ctx.fillStyle = 'rgba(22,27,23,0.8)'; ctx.beginPath(); ctx.arc(site.x, site.y, r, 0, 7); ctx.fill();
        ctx.strokeStyle = 'rgba(242,194,48,0.9)'; ctx.lineWidth = 2 * size; ctx.beginPath(); ctx.arc(site.x, site.y, r, 0, 7); ctx.stroke();
        ctx.fillStyle = '#f2e6c0'; ctx.font = '700 ' + 11 * size + 'px "IBM Plex Sans", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(String(i + (army.job ? 2 : 1)), site.x, site.y + 0.5 * size); ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic';
        ctx.globalAlpha = 1;
        previous = queued.kind === 'road' ? queued.end : site;
      });
    }
    // Enemy engineers at work, where you can see them, show a small pick.
    for (const army of sim.armies) if (army.alive && army.engineer && army.side !== mySide && army.job && /^working/.test(army.job.state) && spottedIds.has(army.id)) {
      ctx.fillStyle = '#ffb0a6'; ctx.font = '700 ' + 13 / cam.scale + 'px system-ui'; ctx.textAlign = 'center'; ctx.fillText('⛏', army.x, army.y - 18 / cam.scale); ctx.textAlign = 'start';
    }
  }
  const JOB_ICON = { blowBridge: '✖', fixBridge: '⚒', pontoon: '≈', road: '⛏', break: '✖', repair: '⚒', trench: '⛏', wreck: '✖', fixDepot: '⚒' };
  // While picking a job: what would happen at the spot under the mouse.
  // The road a drag would lay, worked out again only when the drag moves to another spot (laying it routes round hills).
  let roadPreview = null;
  function plannedRoad(engineer, from, to) {
    const key = engineer.id + ':' + Math.round(from.x) + ',' + Math.round(from.y) + ':' + Math.round(to.x / 4) + ',' + Math.round(to.y / 4) + ':' + (sim.net ? sim.net.xs.length : 0);
    if (!roadPreview || roadPreview.key !== key) roadPreview = { key, plan: Sim.planJob(sim, engineer, 'road', from.x, from.y, to.x, to.y) };
    return roadPreview.plan;
  }
  function previewLabel(text, x, y, colour) {
    const size = 1 / cam.scale;
    ctx.font = '600 ' + 12 * size + 'px "IBM Plex Sans", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.lineWidth = 3 * size; ctx.strokeStyle = 'rgba(22,27,23,0.85)';
    // Keep it on screen: on a phone the end of the road is often near the edge.
    const half = ctx.measureText(text).width / 2 + 8 * size, left = cam.x - viewWidth / 2 * size, right = cam.x + viewWidth / 2 * size;
    if (right - left > half * 2) x = Math.max(left + half, Math.min(right - half, x));
    ctx.strokeText(text, x, y); ctx.fillStyle = colour; ctx.fillText(text, x, y); ctx.textAlign = 'start';
  }
  function drawJobPreview() {
    // On a phone there is no hover: while dragging, the finger's spot stands in for it.
    const dragging = drag && drag.engFrom ? toWorld(drag.cx, drag.cy) : null;
    if (!ENG_MODES[armed] || !(hover || dragging)) return;
    const engineer = jobEngineer(), size = 1 / cam.scale; if (!engineer) return;
    const from = drag && drag.engFrom, to = dragging || hover;
    if (armed === 'road') {
      const at = from || to, pending = (shiftHeld || queueMode) ? Sim.pendingRoadEnds(sim, queueEngineer(at)).find(point => Sim.dist(point.x, point.y, at.x, at.y) < C.ENG_SNAP) : null;
      const start = pending || Sim.roadPointNear(sim, at.x, at.y, C.ENG_SNAP);
      if (start) { ctx.fillStyle = COLOURS.sel; ctx.beginPath(); ctx.arc(start.x, start.y, 7 * size, 0, 7); ctx.fill(); }
      if (!from || !start || !drag.moved) return;
      // (Brian 12-10) Show the road as it will be laid, and where its end snaps onto a bridge or another road.
      const plan = pending ? null : plannedRoad(engineer, from, to);
      const lift = drag.touch ? 46 * size : 24 * size;                // above the finger on a phone
      if (plan && plan.job) {
        const points = plan.job.points, end = points[points.length - 1];
        ctx.strokeStyle = COLOURS.sel; ctx.lineWidth = 3 * size; ctx.setLineDash([9 * size, 6 * size]); ctx.beginPath();
        points.forEach((point, i) => i ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y)); ctx.stroke(); ctx.setLineDash([]);
        if (plan.job.snap) {
          ctx.strokeStyle = '#7fe07a'; ctx.lineWidth = 3 * size; ctx.beginPath(); ctx.arc(end.x, end.y, 13 * size, 0, 7); ctx.stroke();
          ctx.fillStyle = '#7fe07a'; ctx.beginPath(); ctx.arc(end.x, end.y, 5 * size, 0, 7); ctx.fill();
          const bridge = plan.job.snap.bridgeId != null ? sim.bridges.find(other => other.id === plan.job.snap.bridgeId) : null;
          previewLabel(bridge ? 'Joins ' + Sim.bridgeName(sim, bridge).replace(/^The /, 'the ') : 'Joins the road', end.x, end.y - lift, '#c8f5c0');
        } else if (plan.job.short) {
          ctx.strokeStyle = '#e0a03a'; ctx.lineWidth = 2 * size; ctx.beginPath(); ctx.arc(end.x, end.y, 11 * size, 0, 7); ctx.stroke();
          previewLabel('Stops at the river: no bridge here', end.x, end.y - lift, '#ffd59a');
        }
      } else {
        const refused = plan && plan.why && !/^Drag/.test(plan.why);
        ctx.strokeStyle = refused ? '#e0453a' : COLOURS.sel; ctx.lineWidth = 3 * size; ctx.setLineDash([9 * size, 6 * size]); ctx.beginPath(); ctx.moveTo(start.x, start.y); ctx.lineTo(to.x, to.y); ctx.stroke(); ctx.setLineDash([]);
        if (refused) previewLabel(plan.why.split(':')[0], to.x, to.y - lift, '#ffb4ad');
      }
      return;
    }
    if (armed === 'trench') {
      const plan = Sim.planJob(sim, engineer, 'trench', from ? from.x : to.x, from ? from.y : to.y, from ? to.x : null, from ? to.y : null);
      if (plan.job) drawTrench({ x: plan.job.x, y: plan.job.y, facing: plan.job.facing, width: plan.job.width, bend: null, depth: C.TRENCH_DEPTH }, 1, 0.9, COLOURS.sel);
      return;
    }
    const plan = Sim.planJob(sim, engineer, ENG_MODES[armed], to.x, to.y);
    // A pontoon bridge: show where it would float, bank to bank.
    if (plan.job && plan.job.kind === 'pontoon') { ctx.strokeStyle = COLOURS.sel; ctx.lineWidth = 10 * Math.max(0.5, size); ctx.setLineDash([5 * size, 4 * size]); ctx.beginPath(); ctx.moveTo(plan.job.a.x, plan.job.a.y); ctx.lineTo(plan.job.b.x, plan.job.b.y); ctx.stroke(); ctx.setLineDash([]); }
    ctx.strokeStyle = plan.job ? COLOURS.sel : '#e0453a'; ctx.lineWidth = 2 * size;
    ctx.beginPath(); ctx.arc(plan.job ? plan.job.x : to.x, plan.job ? plan.job.y : to.y, 16 * size, 0, 7); ctx.stroke();
    if (plan.job) { const verb = { blowBridge: 'Blow the bridge', fixBridge: 'Repair the bridge', pontoon: 'Pontoon bridge', break: 'Break the road', repair: 'Repair the road' }[plan.job.kind]; if (verb) { ctx.font = '600 ' + 12 * size + 'px "IBM Plex Sans", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.lineWidth = 3 * size; ctx.strokeStyle = 'rgba(22,27,23,0.85)'; ctx.strokeText(verb, plan.job.x, plan.job.y - 24 * size); ctx.fillStyle = '#fff2b0'; ctx.fillText(verb, plan.job.x, plan.job.y - 24 * size); ctx.textAlign = 'start'; } }
  }

  // The engineer orders. Each mode is a job kind: the next click (or drag) on the map gives it.
  const ENG_MODES = { road: 'road', roadwork: 'roadwork', trench: 'trench', depot: 'depot' };
  const selectedEngineers = () => selectedArmies().filter(army => army.engineer);
  // The company that takes a job: the one selected (the first, if more are).
  const jobEngineer = () => selectedEngineers()[0] || null;
  // Shift adds to a queue: the selected company with the fewest jobs waiting takes it (the first, on a tie).
  function queueEngineer(point) {
    const engineers = selectedEngineers(), load = army => (army.job ? 1 : 0) + (army.jobQueue ? army.jobQueue.length : 0);
    return engineers.slice().sort((first, second) => load(first) - load(second))[0] || null;
  }
  function cmdEngineer(mode, from, to, add) {
    const engineers = selectedEngineers(); if (!engineers.length) return;
    const kind = ENG_MODES[mode];
    if (add) {
      const engineer = queueEngineer(from), x2 = to ? to.x : null, y2 = to ? to.y : null;
      const why = Sim.cantQueue(sim, engineer, kind, from.x, from.y, x2, y2);
      if (why) { toast(why + '.'); addMarker('no', from.x, from.y); return; }
      sendOrder('queueJob', engineer, { kind, x: from.x, y: from.y, x2, y2 });
      queue.delete(engineer.id);
      addMarker('way', (to || from).x, (to || from).y);
      const waiting = (engineer.jobQueue || []).length;
      toast(engineer.name + ': ' + (waiting ? 'job ' + (waiting + 1) + ' queued' : Sim.jobName(engineer.job)) + '.', 'blue');
      refreshPanel(); refreshBar(); return;
    }
    // With two companies selected, the one nearest the work takes it.
    const point = from || to, engineer = engineers.slice().sort((first, second) => Sim.dist(first.x, first.y, point.x, point.y) - Sim.dist(second.x, second.y, point.x, point.y))[0];
    const why = Sim.cantJob(sim, engineer, kind, from.x, from.y, to ? to.x : null, to ? to.y : null);
    if (why) { toast(why + '.'); addMarker('no', from.x, from.y); return; }
    sendOrder('engineerJob', engineer, { kind, x: from.x, y: from.y, x2: to ? to.x : null, y2: to ? to.y : null });
    queue.delete(engineer.id);
    const job = engineer.job, lane = job && job.kind === 'road' ? sim.lanes.find(other => other.id === job.laneId) : null, end = lane ? lane.pts[lane.pts.length - 1] : (to || from);
    addMarker('dig', end.x, end.y);
    const bridge = job && job.snap && job.snap.bridgeId != null ? sim.bridges.find(other => other.id === job.snap.bridgeId) : null;
    const joins = job && job.snap ? (bridge ? ', joining ' + Sim.bridgeName(sim, bridge).replace(/^The /, 'the ') : ', joining the road there') : job && job.short ? ', as far as the river' : '';
    toast(engineer.name + ': ' + Sim.jobName(engineer.job) + joins + '.', 'blue');
    refreshPanel(); refreshBar();
  }
  function cmdCancelJob() { selectedEngineers().forEach(army => sendOrder('cancelJob', army)); refreshPanel(); refreshBar(); }
  const ENG_HINT = {
    road: 'Drag from a road to where the new road should go · it bends round hills · Shift adds to the queue · Esc cancels',
    roadwork: 'Click a road to break it, a broken stretch to repair it, a bridge to blow or repair it, or open river to float a pontoon bridge · Shift adds to the queue · Esc cancels',
    trench: 'Click where the reserve trench goes, or drag along its line · it faces the enemy’s side · Shift adds to the queue · Esc cancels',
    depot: 'Click a rail depot: wreck it if it stands, repair it if it is wrecked · Shift adds to the queue · Esc cancels'
  };
  const ENG_TITLE = { road: 'BUILD A ROAD', roadwork: 'ROADS AND BRIDGES', trench: 'RESERVE TRENCH', depot: 'WRECK OR REPAIR A DEPOT' };
  // What a company is doing, for its card and the panel.
  function jobText(army) {
    const job = army.job, waiting = army.jobQueue ? army.jobQueue.length : 0, more = waiting ? ' · ' + waiting + ' queued' : '';
    if (!job) return waiting ? 'next job starting' + more : 'no job';
    return Sim.jobName(job) + (job.state === 'working' ? ' ' + Math.round(job.progress * 100) + '%' : ' ('  + job.state + ')') + more;
  }
  // (Brian 12-24) Engineers into an army's trench. The army under a point that the selected engineers could join:
  // only when every selected unit is an engineering company.
  function joinTarget(point) {
    if (!point || (armed && armed !== 'join')) return null;
    const armies = selectedArmies(), engineers = armies.filter(army => army.engineer && !army.rout);
    if (!engineers.length || engineers.length !== armies.length) return null;
    const host = armyAt(point.x, point.y, mySide);
    return host && mine(host) && !Sim.cantJoin(sim, engineers[0], host) ? host : null;
  }
  function cmdJoin(host) {
    const engineers = selectedEngineers().filter(army => !army.rout);
    let sent = 0;
    for (const company of engineers) { queue.delete(company.id); if (sendOrder('joinTrench', company, { host: host.id })) sent++; }
    const point = Sim.closestOnLine(host, engineers.length ? engineers[0].x : host.x, engineers.length ? engineers[0].y : host.y);
    addMarker(sent ? 'dig' : 'no', point.x, point.y);
    toast(sent ? (engineers.length === 1 ? engineers[0].name + ' are' : 'The engineers are') + ' going into ' + host.name + "'s trench. Its works will go up " + C.ENG_WORKS_PACE + ' times faster.' : 'They cannot join that trench now.');
    refreshPanel();
  }
  function cmdReleaseEngineers() {
    const hosts = selectedArmies().filter(army => Sim.hasSappers(army));
    hosts.forEach(army => sendOrder('releaseEngineers', army));
    if (hosts.length) toast('The engineers come out and form up behind the trench.');
    refreshPanel();
  }
  function refreshEngineerButtons(armies) {
    $('sappersOut').hidden = !armies.some(army => Sim.hasSappers(army));
    if (!$('sappersOut').hidden) $('sappersOut').textContent = 'Engineers out (K)';
    const engineers = armies.filter(army => army.engineer), only = engineers.length && engineers.length === armies.length;
    $('eActions').hidden = !only;
    if (!only) return;
    for (const [id, mode] of [['engRoad', 'road'], ['engRoadwork', 'roadwork'], ['engTrench', 'trench'], ['engDepot', 'depot'], ['engJoin', 'join']]) $(id).setAttribute('aria-pressed', armed === mode);
    $('engCancel').hidden = !engineers.some(army => army.job || (army.jobQueue && army.jobQueue.length));
  }
