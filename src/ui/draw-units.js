  // FILE ui/draw-units.js : army status text, trenches, wire and bunkers.
  /* ---------- drawing ---------- */
  function stateText(a) {
    if (a.rout) return 'Retreating, out of control for ' + Math.max(1, Math.ceil(a.rout.until - sim.time)) + ' s';
    if (a.mode === 'column') return a.withdraw ? 'Withdrawing' : a.order && a.order.entrench ? 'Marching to entrench' : a.order ? 'Marching in column' : 'Halted in column';
    if (a.charge) return a.charge.phase === 'advance' ? 'Charging over open ground' : a.charge.phase === 'melee' ? 'Fighting at the enemy line' : a.charge.phase === 'take' ? 'Holding the trench it has taken' : 'Falling back to its own line';
    if (a.leaving > 0) return 'Leaving trenches';
    if (a.entrenched) return a.firing ? 'Entrenched, under attack' : 'Entrenched';
    if (a.digging && a.digAt) return 'Moving up to dig in';
    if (a.digging) return 'Digging in ' + Math.round(a.dig * 100) + '%';
    if (a.formed < 0.9) return 'Deploying ' + Math.round(a.formed * 100) + '%';
    if (a.firing) return a.order ? 'Advancing in line' : 'Engaged';
    return 'Deployed in line';
  }
  const shortState = a => a.mode === 'column' ? '' : a.charge ? (a.charge.phase === 'retreat' ? 'falling back' : a.charge.phase === 'take' ? 'trench taken' : 'charging') : a.entrenched ? (a.trench < 0.95 ? 'trench ' + Math.round(a.trench * 100) + '%' : 'dug in') + (a.supp >= 0.4 ? ' · pinned down' : '') : a.digging ? 'digging' : a.formed < 0.9 ? 'deploying' : '';
  const men = n => (n * C.MEN_PER_DOT).toLocaleString('en-US');

  // Zigzag trench along the front of a line, growing from the centre while digging.
  function trenchPts(g, p) {
    const fx = Math.cos(g.facing), fy = Math.sin(g.facing), rx = -fy, ry = fx, front = g.depth / 2 + 7;
    const cx = g.x + fx * front, cy = g.y + fy * front, half = g.width / 2 * p + 4, pts = [];
    let k = 0;
    for (let s = -half; s <= half; s += 9, k++) {
      const z = (k % 2 ? 3.2 : -3.2), o = Sim.bendAt(g, s);
      pts.push({ x: cx + rx * s + fx * (z + o), y: cy + ry * s + fy * (z + o) });
    }
    return pts;
  }
  // Green, yellow or red for how well a trench is manned for its length.
  const holdColour = h => h >= C.THIN_OK ? '#58d06a' : h >= C.THIN_WEAK ? '#f2c230' : '#ef4b3a';
  const holdWord = h => h >= C.THIN_OK ? 'well manned' : h >= C.THIN_WEAK ? 'stretched' : 'very thin';
  function holdTag(g, h) {
    const u = 1 / cam.scale, text = 'trench ' + Math.round(h * 100) + '% · ' + holdWord(h);
    ctx.font = '600 ' + 11 * u + 'px "IBM Plex Sans", system-ui, sans-serif'; ctx.textAlign = 'center';
    const q = Sim.segClosest(g, g.x, g.y), w = ctx.measureText(text).width + 10 * u, x = q.x, y = q.y - 26 * u;
    ctx.fillStyle = 'rgba(22,27,23,0.85)'; ctx.fillRect(x - w / 2, y - 11 * u, w, 15 * u);
    ctx.fillStyle = holdColour(h); ctx.fillText(text, x, y); ctx.textAlign = 'start';
  }
  function drawTrench(g, p, alpha, colour) {
    if (p <= 0) return;
    ctx.strokeStyle = colour || COL.trench; ctx.lineWidth = Math.max(2.4, 1.6 / cam.scale); ctx.lineJoin = 'round'; ctx.globalAlpha = alpha;
    ctx.beginPath();
    trenchPts(g, p).forEach((q, k) => k ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y));
    ctx.stroke(); ctx.globalAlpha = 1;
  }
  // Barbed wire in front of a trench (a belt of crosses, thinner as it is cut) and bunkers along it.
  function drawFort(g, wire, bunker, alpha) {
    if (!(wire > 0.03) && !bunker) return;
    const fx = Math.cos(g.facing), fy = Math.sin(g.facing), rx = -fy, ry = fx, front = (g.depth || C.TRENCH_DEPTH) / 2 + 7, half = g.width / 2;
    ctx.globalAlpha = alpha;
    if (wire > 0.03) {
      ctx.strokeStyle = 'rgba(28,28,30,0.9)'; ctx.lineWidth = Math.max(1, 0.9 / cam.scale); ctx.beginPath();
      let k = 0;
      for (const row of [22, 34]) for (let s = -half + (row === 34 ? 9 : 2); s <= half; s += 18, k++) {
        if (((k * 7919) % 100) / 100 > wire) continue;                     // gaps where it has been cut
        const o = Sim.bendAt(g, s) + front + row, x = g.x + rx * s + fx * o, y = g.y + ry * s + fy * o;
        ctx.moveTo(x - 4, y - 4); ctx.lineTo(x + 4, y + 4); ctx.moveTo(x - 4, y + 4); ctx.lineTo(x + 4, y - 4);
        ctx.moveTo(x - rx * 9, y - ry * 9); ctx.lineTo(x + rx * 9, y + ry * 9);
      }
      ctx.stroke();
    }
    if (bunker) {
      const n = Math.max(2, Math.round(g.width / 110));
      for (let i = 0; i < n; i++) {
        const s = (i + 0.5) / n * g.width - half, o = Sim.bendAt(g, s) + front - 9, x = g.x + rx * s + fx * o, y = g.y + ry * s + fy * o;
        ctx.save(); ctx.translate(x, y); ctx.rotate(g.facing);
        ctx.fillStyle = 'rgba(20,18,16,0.5)'; ctx.fillRect(-6, -7, 14, 16);
        ctx.fillStyle = '#8d8a80'; ctx.fillRect(-7, -8, 14, 16);
        ctx.fillStyle = '#5f5d56'; ctx.fillRect(3, -8, 4, 16);
        ctx.fillStyle = '#1c1b19'; ctx.fillRect(5, -3, 2, 6);               // the firing slit, facing the enemy
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;
  }
  // Old trenches nobody is in: shown once you have seen them, darker and empty, with whatever wire and bunkers are left.
  const workSeen = new Set();
  function drawWorks() {
    for (const w of sim.works) {
      if (!workSeen.has(w.id)) { if (w.side === 0 || canSee(w.x, w.y) || [-0.4, 0.4].some(f => { const q = Sim.segClosest(w, w.x - Math.sin(w.facing) * w.width * f, w.y + Math.cos(w.facing) * w.width * f); return canSee(q.x, q.y); })) workSeen.add(w.id); else continue; }
      ctx.setLineDash([10, 5]); drawTrench(w, 1, 0.9, 'rgba(46,32,16,0.95)'); ctx.setLineDash([]);
      drawFort(w, w.wire, w.bunker, 0.8);
    }
  }
  // Closest point on an army's line (or its column head) to a world point.
  function nearOn(a, x, y) {
    if (a.mode !== 'line') return { x: a.x, y: a.y };
    const rx = -Math.sin(a.facing), ry = Math.cos(a.facing);
    const s = Math.max(-a.width / 2, Math.min(a.width / 2, (x - a.x) * rx + (y - a.y) * ry)), o = Sim.bendAt(a, s);
    return { x: a.x + rx * s + Math.cos(a.facing) * o, y: a.y + ry * s + Math.sin(a.facing) * o };
  }

