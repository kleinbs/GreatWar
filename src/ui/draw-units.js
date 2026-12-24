  // FILE ui/draw-units.js : army status text, trenches, wire and bunkers.
  /* ---------- drawing ---------- */
  // An enemy army's orders and timers are its own: of the enemy you see only what it is doing.
  function stateText(army) {
    if (army.rout) return army.rout.until == null ? 'Retreating' : 'Retreating, out of control for ' + Math.max(1, Math.ceil(army.rout.until - sim.time)) + ' s';
    if (army.mode === 'column' && army.side !== mySide) return 'In column';
    if (army.mode === 'column') return army.withdraw ? 'Withdrawing' : army.order && army.order.entrench ? 'Marching to entrench' : army.order ? 'Marching in column' : 'Halted in column';
    if (army.charge) return army.charge.phase === 'advance' ? 'Charging over open ground' : army.charge.phase === 'melee' ? 'Fighting at the enemy line' : army.charge.phase === 'take' ? 'Holding the trench it has taken' : 'Falling back to its own line';
    if (army.leaving > 0) return 'Leaving trenches';
    if (army.entrenched) return army.firing ? 'Entrenched, under attack' : 'Entrenched';
    if (army.digging && army.digAt) return 'Moving up to dig in';
    if (army.digging) return 'Digging in ' + Math.round(army.dig * 100) + '%';
    if (army.formed < 0.9) return 'Deploying ' + Math.round(army.formed * 100) + '%';
    if (army.firing) return army.order ? 'Advancing in line' : 'Engaged';     // an enemy army carries no order: 'Engaged'
    return 'Deployed in line';
  }
  const shortState = army => army.mode === 'column' ? '' : army.charge ? (army.charge.phase === 'retreat' ? 'falling back' : army.charge.phase === 'take' ? 'trench taken' : 'charging') : army.entrenched ? (army.trench < 0.95 ? 'trench ' + Math.round(army.trench * 100) + '%' : 'dug in') + (army.suppression >= 0.4 ? ' · pinned down' : '') : army.digging ? 'digging' : army.formed < 0.9 ? 'deploying' : '';
  const men = dotCount => (dotCount * C.MEN_PER_DOT).toLocaleString('en-US');

  // Zigzag trench along the front of a line, growing from the centre while digging.
  function trenchPoints(line, progress) {
    const faceX = Math.cos(line.facing), faceY = Math.sin(line.facing), acrossX = -faceY, acrossY = faceX, front = line.depth / 2 + 7;
    const centreX = line.x + faceX * front, centreY = line.y + faceY * front, halfWidth = line.width / 2 * progress + 4, points = [];
    let step = 0;
    for (let along = -halfWidth; along <= halfWidth; along += 9, step++) {
      const zigzag = (step % 2 ? 3.2 : -3.2), bend = Sim.bendAt(line, along);
      points.push({ x: centreX + acrossX * along + faceX * (zigzag + bend), y: centreY + acrossY * along + faceY * (zigzag + bend) });
    }
    return points;
  }
  // Green, yellow or red for how well a trench is manned for its length.
  const holdColour = manning => manning >= C.THIN_OK ? '#58d06a' : manning >= C.THIN_WEAK ? '#f2c230' : '#ef4b3a';
  const holdWord = manning => manning >= C.THIN_OK ? 'well manned' : manning >= C.THIN_WEAK ? 'stretched' : 'very thin';
  // (Brian 12-19) How far the men have got improving their trench: what it has, and how long until the next stage.
  const STAGE_NAME = { 1: 'bare trench', 2: 'trench with wire', 3: 'reinforced trench', 4: 'reinforced trench with bunkers' };
  const NEXT_NAME = { 1: 'wire', 2: 'reinforcing', 3: 'bunkers' };
  function worksText(army) {
    const stage = Sim.trenchStage(army), wait = Sim.nextStageIn(army);
    const underFire = sim.time - (army.hitAt || -999) <= C.TRENCH_REST;
    const minutes = seconds => seconds >= 60 ? Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0') : Math.ceil(seconds) + ' s';
    return STAGE_NAME[stage] + (stage >= 2 && army.wire < 0.97 ? ' (wire ' + Math.round(army.wire * 100) + '%)' : '') +
      (wait > 0 ? ', ' + NEXT_NAME[stage] + ' in ' + minutes((underFire ? wait / C.WORKS_UNDER_FIRE : wait) / (army.engineer || (army.sappers && army.sappers.length) ? C.ENG_WORKS_PACE : 1)) + (underFire ? ' <span class="warn">(slowed by fire)</span>' : '') : '');
  }
  function holdTag(line, manning) {
    const onePixel = 1 / cam.scale, text = 'trench ' + Math.round(manning * 100) + '% · ' + holdWord(manning);
    ctx.font = '600 ' + 11 * onePixel + 'px "IBM Plex Sans", system-ui, sans-serif'; ctx.textAlign = 'center';
    const point = Sim.closestOnLine(line, line.x, line.y), width = ctx.measureText(text).width + 10 * onePixel, x = point.x, y = point.y - 26 * onePixel;
    ctx.fillStyle = 'rgba(22,27,23,0.85)'; ctx.fillRect(x - width / 2, y - 11 * onePixel, width, 15 * onePixel);
    ctx.fillStyle = holdColour(manning); ctx.fillText(text, x, y); ctx.textAlign = 'start';
  }
  function drawTrench(line, progress, alpha, colour) {
    if (progress <= 0) return;
    ctx.strokeStyle = colour || COLOURS.trench; ctx.lineWidth = Math.max(2.4, 1.6 / cam.scale); ctx.lineJoin = 'round'; ctx.globalAlpha = alpha;
    ctx.beginPath();
    trenchPoints(line, progress).forEach((point, k) => k ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y));
    ctx.stroke(); ctx.globalAlpha = 1;
  }
  // The works of a trench: a sandbag parapet along its front lip once it is reinforced, barbed wire in front
  // (a belt of crosses, thinner as it is cut) and bunkers along it.
  function drawFort(line, alpha) {
    const wire = line.wire || 0, bunker = !!line.bunker;
    if (!(wire > 0.03) && !bunker && !line.reinforced) return;
    const faceX = Math.cos(line.facing), faceY = Math.sin(line.facing), acrossX = -faceY, acrossY = faceX, front = (line.depth || C.TRENCH_DEPTH) / 2 + 7, halfWidth = line.width / 2;
    ctx.globalAlpha = alpha;
    if (line.reinforced) {
      ctx.fillStyle = '#c9b88c'; ctx.strokeStyle = 'rgba(70,56,34,0.8)'; ctx.lineWidth = Math.max(0.6, 0.6 / cam.scale);
      for (let along = -halfWidth + 4; along <= halfWidth - 4; along += 9) {
        const forward = Sim.bendAt(line, along) + front - 4, x = line.x + acrossX * along + faceX * forward, y = line.y + acrossY * along + faceY * forward;
        ctx.save(); ctx.translate(x, y); ctx.rotate(line.facing);
        ctx.fillRect(-2.5, -4, 5, 8); ctx.strokeRect(-2.5, -4, 5, 8);
        ctx.restore();
      }
    }
    if (wire > 0.03) {
      ctx.strokeStyle = 'rgba(28,28,30,0.9)'; ctx.lineWidth = Math.max(1, 0.9 / cam.scale); ctx.beginPath();
      let k = 0;
      for (const row of [22, 34]) for (let along = -halfWidth + (row === 34 ? 9 : 2); along <= halfWidth; along += 18, k++) {
        if (((k * 7919) % 100) / 100 > wire) continue;                     // gaps where it has been cut
        const forward = Sim.bendAt(line, along) + front + row, x = line.x + acrossX * along + faceX * forward, y = line.y + acrossY * along + faceY * forward;
        ctx.moveTo(x - 4, y - 4); ctx.lineTo(x + 4, y + 4); ctx.moveTo(x - 4, y + 4); ctx.lineTo(x + 4, y - 4);
        ctx.moveTo(x - acrossX * 9, y - acrossY * 9); ctx.lineTo(x + acrossX * 9, y + acrossY * 9);
      }
      ctx.stroke();
    }
    if (bunker) {
      const bunkerCount = Math.max(2, Math.round(line.width / 110));
      for (let i = 0; i < bunkerCount; i++) {
        const along = (i + 0.5) / bunkerCount * line.width - halfWidth, forward = Sim.bendAt(line, along) + front - 9, x = line.x + acrossX * along + faceX * forward, y = line.y + acrossY * along + faceY * forward;
        ctx.save(); ctx.translate(x, y); ctx.rotate(line.facing);
        ctx.fillStyle = 'rgba(20,18,16,0.5)'; ctx.fillRect(-6, -7, 14, 16);
        ctx.fillStyle = '#8d8a80'; ctx.fillRect(-7, -8, 14, 16);
        ctx.fillStyle = '#5f5d56'; ctx.fillRect(3, -8, 4, 16);
        ctx.fillStyle = '#1c1b19'; ctx.fillRect(5, -3, 2, 6);               // the firing slit, facing the enemy
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;
  }
  // Old trenches nobody is in, darker and empty, with whatever wire and bunkers are left. The view holds your own and
  // the enemy's you have seen, as you last saw them (sim/view.js).
  function drawWorks() {
    for (const work of sim.works) {
      ctx.setLineDash([10, 5]); drawTrench(work, 1, 0.9, 'rgba(46,32,16,0.95)'); ctx.setLineDash([]);
      drawFort(work, 0.8);
    }
  }
  // Closest point on an army's line (or its column head) to a world point.
  function nearestOnLine(army, x, y) {
    if (army.mode !== 'line') return { x: army.x, y: army.y };
    const acrossX = -Math.sin(army.facing), acrossY = Math.cos(army.facing);
    const along = Math.max(-army.width / 2, Math.min(army.width / 2, (x - army.x) * acrossX + (y - army.y) * acrossY)), bend = Sim.bendAt(army, along);
    return { x: army.x + acrossX * along + Math.cos(army.facing) * bend, y: army.y + acrossY * along + Math.sin(army.facing) * bend };
  }

