/* ============================================================
   DRAWING AND CONTROLS — reads the simulation, never changes
   its rules. Swap this section to change how the game looks.
   ============================================================ */
(() => {
  const C = Sim.C;
  const $ = id => document.getElementById(id);
  const canvas = $('map'), ctx = canvas.getContext('2d');
  const COL = { field: '#8fae66', grid: 'rgba(28,48,18,0.08)', edge: '#4f6a34', side: ['#1d4f91', '#a82e25'], dead: ['#5d6b80', '#86605a'], trench: '#4a3a22', sel: '#f2c230' };
  const SPEEDS = [0.5, 1, 2, 4];
  const HINT = document.getElementById('hint').textContent;

  let sim, ai, seed = Math.floor(Math.random() * 1e6) + 1;
  let speedIdx = 1, paused = true, started = false, showEnemyNumbers = false;
  let selected = new Set();
  let inspected = null;          // id of an enemy army the player clicked to look at
  let armed = null;              // 'dig' | 'connect' | 'draw': what the next click or drag on the map will do
  const cam = { x: C.W / 2, y: C.H / 2, scale: 1 };
  let cw = 0, ch = 0, dpr = 1;
  const toasts = [];
  let eventCursor = 0;
  const queue = new Map();       // army id -> stops still to march through after its current order (Shift + right click)
  const groups = new Map();      // number key -> ids saved with Shift + number
  let lastGroup = { n: 0, t: 0 };
  const markers = [];            // click feedback drawn on the map for a moment: move, attack, dig, stop, refused
  const attackOrders = new WeakSet();   // orders that were given by right clicking an enemy
  const logItems = [];           // the battle log, newest last
  const alerts = new Map();      // 'id:kind' -> time the warning was last logged

  function newGame() {
    sim = Sim.create(seed++);
    ai = AI.create(sim, 1);
    selected.clear(); inspected = null; eventCursor = 0; toasts.length = 0;
    vis = null; visAt = -1; spot.clear(); lastSeen.clear(); smoke.length = 0; smokeAt = 0; drag = null; if (armed) arm(null);
    queue.clear(); groups.clear(); ghosts.clear(); prevSpot = new Set(); markers.length = 0; logItems.length = 0; alerts.clear(); rosterEls.clear();
    if ($('roster')) { $('roster').innerHTML = ''; delete $('roster').dataset.order; } if ($('log')) $('log').innerHTML = '';
    $('end').hidden = true;
    buildTerrain();
    fit(); refreshPanel(); refreshBar();
  }

  /* ---------- terrain: drawn once per battle as a topographic sheet ---------- */
  const LEVELS = [0.25, 0.4, 0.55, 0.7, 0.85, 1.0, 1.15];          // contour heights; roads keep below the lowest
  let terrain = null;
  function buildTerrain() {
    // Height tint: each band a shade warmer, on a small canvas that is stretched over the map.
    const tw = 400, th = 250, cv = document.createElement('canvas'); cv.width = tw; cv.height = th;
    const g = cv.getContext('2d'), img = g.createImageData(tw, th);
    const lo = [143, 174, 102], hi = [150, 128, 78];          // meadow green, rising to olive-brown uplands
    for (let j = 0; j < th; j++) for (let i = 0; i < tw; i++) {
      const h = Sim.heightAt(sim, (i + 0.5) * C.W / tw, (j + 0.5) * C.H / th);
      let band = 0; for (const l of LEVELS) if (h >= l) band++;
      const t = band / LEVELS.length * 0.9, o = (j * tw + i) * 4;
      let hh = Math.imul(i * 374761393 + j * 668265263, 1274126177); hh ^= hh >>> 13; hh = Math.imul(hh, 1103515245); const n = ((hh >>> 8) & 255) / 255 * 10 - 5;     // fixed grass mottling
      for (let c = 0; c < 3; c++) img.data[o + c] = lo[c] + (hi[c] - lo[c]) * t + n * (c === 1 ? 1 : 0.6);
      img.data[o + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    // Contour lines by marching squares.
    const st = 16, nx = C.W / st, ny = C.H / st, H = [];
    for (let j = 0; j <= ny; j++) { const row = new Float32Array(nx + 1); for (let i = 0; i <= nx; i++) row[i] = Sim.heightAt(sim, i * st, j * st); H.push(row); }
    const lines = LEVELS.map(l => {
      const path = new Path2D();
      const cross = (x0, y0, v0, x1, y1, v1) => { const t = (l - v0) / (v1 - v0); return [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t]; };
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const a = H[j][i], b = H[j][i + 1], c = H[j + 1][i + 1], d = H[j + 1][i];
        const x0 = i * st, y0 = j * st, x1 = x0 + st, y1 = y0 + st, pts = [];
        if ((a >= l) !== (b >= l)) pts.push(cross(x0, y0, a, x1, y0, b));
        if ((b >= l) !== (c >= l)) pts.push(cross(x1, y0, b, x1, y1, c));
        if ((c >= l) !== (d >= l)) pts.push(cross(x1, y1, c, x0, y1, d));
        if ((d >= l) !== (a >= l)) pts.push(cross(x0, y1, d, x0, y0, a));
        for (let k = 0; k + 1 < pts.length; k += 2) { path.moveTo(pts[k][0], pts[k][1]); path.lineTo(pts[k + 1][0], pts[k + 1][1]); }
      }
      return path;
    });
    // Spot heights at the summits, in metres, as on a staff map.
    const tops = [];
    for (const h of sim.hills) { const v = Sim.heightAt(sim, h.x, h.y); if (!tops.some(t => Math.hypot(t.x - h.x, t.y - h.y) < 150)) tops.push({ x: h.x, y: h.y, m: Math.round(v * 120 / 5) * 5 }); }
    terrain = { cv, lines, tops };
    resetMarks();
  }

  /* ---------- ground marks: trench scars and shell craters stay for the whole battle ---------- */
  const MARK_RES = 0.75;                                   // craters are baked onto a sheet at this many pixels per world unit
  let marks = null;
  function resetMarks() {
    const cv = document.createElement('canvas'); cv.width = Math.round(C.W * MARK_RES); cv.height = Math.round(C.H * MARK_RES);
    marks = { scars: [], keys: new Set(), last: new Map(), cv, g: cv.getContext('2d'), cursor: 0 };
  }
  // Note every trench line as it is dug or reshaped; once noted it stays, even after the army leaves it.
  function noteMarks() {
    if (!marks) return;
    for (const a of sim.armies) {
      if (!a.alive || a.mode !== 'line' || !a.entrenched) continue;
      if (a.side !== 0 && !spot.has(a.id)) continue;         // enemy trenches go on the map only once you have seen them
      const pts = trenchPts(a, 1);
      if (pts.length < 2) continue;
      const key = pts.filter((_, k) => k % 6 === 0).map(p => Math.round(p.x / 8) + ',' + Math.round(p.y / 8)).join(';');
      if (marks.last.get(a.id) === key) continue;
      marks.last.set(a.id, key);
      if (marks.keys.has(key)) continue;
      marks.keys.add(key);
      const path = new Path2D();
      pts.forEach((p, k) => k ? path.lineTo(p.x, p.y) : path.moveTo(p.x, p.y));
      marks.scars.push(path);
    }
    const imp = sim.impacts || [];
    while (marks.cursor < imp.length) bakeCrater(imp[marks.cursor++]);
  }
  // A shell hole: thrown-up grey spoil, a dark pit, and clods scattered round it.
  function bakeCrater(h) {
    const g = marks.g, k = MARK_RES, r = Math.max(7, Math.min(60, h.r || 45) * 0.4) * k, x = h.x * k, y = h.y * k;
    let sd = (Math.abs(h.x * 73.1 + h.y * 19.7) | 0) + 1;
    const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
    g.save(); g.translate(x, y); g.rotate(rnd() * 6.3);
    const blob = (rad, jag) => {
      g.beginPath();
      for (let i = 0; i <= 14; i++) { const an = i / 14 * Math.PI * 2, rr = rad * (1 - jag + rnd() * jag * 2); i ? g.lineTo(Math.cos(an) * rr, Math.sin(an) * rr) : g.moveTo(rr, 0); }
      g.closePath(); g.fill();
    };
    g.fillStyle = 'rgba(136,134,124,0.3)'; blob(r * 1.25, 0.22);          // spoil ring
    g.fillStyle = 'rgba(108,106,100,0.45)'; blob(r * 0.85, 0.15);
    g.fillStyle = 'rgba(64,63,60,0.6)'; blob(r * 0.48, 0.12);            // the pit
    g.fillStyle = 'rgba(96,94,88,0.7)';
    for (let i = 0; i < 9; i++) { const an = rnd() * 6.3, d = r * (1.2 + rnd() * 0.9), s = 0.8 + rnd() * 1.8 * k; g.fillRect(Math.cos(an) * d, Math.sin(an) * d, s, s); }
    g.restore();
  }
  function drawMarks() {
    if (!marks) return;
    if (!marks.scars.length) return;
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(118,86,48,0.5)'; ctx.lineWidth = 11;            // churned earth either side
    for (const p of marks.scars) ctx.stroke(p);
    ctx.strokeStyle = 'rgba(78,54,28,0.85)'; ctx.lineWidth = 4;              // the cut itself
    for (const p of marks.scars) ctx.stroke(p);
    ctx.lineCap = 'butt';
  }
  function drawTerrain() {
    if (!terrain) return;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(terrain.cv, 0, 0, C.W, C.H);
    noteMarks();
    if (marks) ctx.drawImage(marks.cv, 0, 0, C.W, C.H);               // craters sit under the contours so hill heights stay readable
    ctx.lineCap = 'round';
    terrain.lines.forEach((path, k) => {
      const index = k % 3 === 2;                                    // every third contour is drawn heavier
      ctx.strokeStyle = index ? 'rgba(84,58,26,0.9)' : 'rgba(96,70,36,0.62)';
      ctx.lineWidth = Math.max(index ? 2.2 : 1.3, (index ? 1.4 : 0.8) / cam.scale);
      ctx.stroke(path);
    });
    ctx.fillStyle = 'rgba(62,42,18,0.92)'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const u = Math.max(1, 1 / cam.scale);
    ctx.font = 'italic ' + (17 * u) + 'px Georgia, serif';
    for (const t of terrain.tops) {
      ctx.beginPath(); ctx.moveTo(t.x, t.y - 7 * u); ctx.lineTo(t.x + 6 * u, t.y + 4 * u); ctx.lineTo(t.x - 6 * u, t.y + 4 * u); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(214,226,186,0.8)'; ctx.lineWidth = 3.5 * u; ctx.lineJoin = 'round';   // pale halo so heights read over craters
      ctx.strokeText(t.m + ' m', t.x, t.y + 18 * u);
      ctx.fillText(t.m + ' m', t.x, t.y + 18 * u);
    }
    ctx.lineCap = 'butt';
  }

  /* ---------- camera ---------- */
  function resize() {
    const r = canvas.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    cw = r.width; ch = r.height;
    canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr);
  }
  function fit() { cam.scale = Math.min(cw / C.W, ch / C.H) * 0.97 || 0.3; cam.x = C.W / 2; cam.y = C.H / 2; }
  const toWorld = (sx, sy) => ({ x: (sx - cw / 2) / cam.scale + cam.x, y: (sy - ch / 2) / cam.scale + cam.y });
  const toScreen = (wx, wy) => ({ x: (wx - cam.x) * cam.scale + cw / 2, y: (wy - cam.y) * cam.scale + ch / 2 });
  function zoomAt(sx, sy, f) {
    const before = toWorld(sx, sy);
    const min = Math.min(cw / C.W, ch / C.H) * 0.6;
    cam.scale = Math.max(min, Math.min(3, cam.scale * f));
    const after = toWorld(sx, sy);
    cam.x += before.x - after.x; cam.y += before.y - after.y;
    clampCam();
  }
  function clampCam() { cam.x = Math.max(0, Math.min(C.W, cam.x)); cam.y = Math.max(0, Math.min(C.H, cam.y)); }

  /* ---------- drawing ---------- */
  function stateText(a) {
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
  function drawTrench(g, p, alpha, colour) {
    if (p <= 0) return;
    ctx.strokeStyle = colour || COL.trench; ctx.lineWidth = Math.max(2.4, 1.6 / cam.scale); ctx.lineJoin = 'round'; ctx.globalAlpha = alpha;
    ctx.beginPath();
    trenchPts(g, p).forEach((q, k) => k ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y));
    ctx.stroke(); ctx.globalAlpha = 1;
  }
  // Closest point on an army's line (or its column head) to a world point.
  function nearOn(a, x, y) {
    if (a.mode !== 'line') return { x: a.x, y: a.y };
    const rx = -Math.sin(a.facing), ry = Math.cos(a.facing);
    const s = Math.max(-a.width / 2, Math.min(a.width / 2, (x - a.x) * rx + (y - a.y) * ry)), o = Sim.bendAt(a, s);
    return { x: a.x + rx * s + Math.cos(a.facing) * o, y: a.y + ry * s + Math.sin(a.facing) * o };
  }

  /* ---------- artillery ---------- */
  function drawGuns(now) {
    const u = 1 / cam.scale;
    // Shells in flight, and the flash and smoke where they burst. (Lasting craters are drawn with the ground.)
    for (const sh of sim.shells) {
      if (sh.side !== 0 && !canSee(sh.x0 + (sh.x - sh.x0) * Math.min(1, (sim.time - sh.t0) / (sh.t1 - sh.t0)), sh.y0 + (sh.y - sh.y0) * Math.min(1, (sim.time - sh.t0) / (sh.t1 - sh.t0)))) continue;
      const f = Math.min(1, (sim.time - sh.t0) / (sh.t1 - sh.t0)), L = Math.hypot(sh.x - sh.x0, sh.y - sh.y0);
      const x = sh.x0 + (sh.x - sh.x0) * f, y = sh.y0 + (sh.y - sh.y0) * f - Math.sin(Math.PI * f) * L * 0.18;
      ctx.fillStyle = 'rgba(30,28,24,0.9)'; ctx.beginPath(); ctx.arc(x, y, Math.max(2.5, 2 * u), 0, 7); ctx.fill();
    }
    for (let i = sim.impacts.length - 1; i >= 0; i--) {
      const im = sim.impacts[i], age = sim.time - im.t; if (age > 2.5) break; if (age < 0 || !canSee(im.x, im.y)) continue;
      if (age < 0.35) { const f = age / 0.35; ctx.fillStyle = 'rgba(255,214,130,' + (0.9 * (1 - f)) + ')'; ctx.beginPath(); ctx.arc(im.x, im.y, im.r * (0.4 + 0.8 * f), 0, 7); ctx.fill(); }
      const f = age / 2.5; ctx.fillStyle = 'rgba(70,68,62,' + (0.5 * (1 - f)) + ')'; ctx.beginPath(); ctx.arc(im.x, im.y - age * 14, im.r * (0.5 + 0.9 * f), 0, 7); ctx.fill();
    }
    for (const g of sim.guns) if (g.alive && shown(g)) {
      const sel = selected.has(g.id), s = Math.max(10, 7 * u), hx = Math.cos(g.heading), hy = Math.sin(g.heading);
      if (sel) {
        ctx.save(); ctx.setLineDash([10 * u, 8 * u]); ctx.lineWidth = 1.5 * u; ctx.strokeStyle = 'rgba(242,194,48,0.75)';
        ctx.beginPath(); ctx.arc(g.x, g.y, C.GUN_RANGE, 0, 7); ctx.stroke();
        ctx.strokeStyle = 'rgba(242,194,48,0.4)'; ctx.beginPath(); ctx.arc(g.x, g.y, C.GUN_MIN, 0, 7); ctx.stroke();
        if (g.order) { ctx.strokeStyle = COL.sel; ctx.beginPath(); ctx.moveTo(g.x, g.y); for (const w of g.order.path || []) ctx.lineTo(w.x, w.y); ctx.lineTo(g.order.x, g.order.y); ctx.stroke(); }
        ctx.restore();
        ctx.strokeStyle = COL.sel; ctx.lineWidth = 2.5 * u; ctx.beginPath(); ctx.arc(g.x, g.y, g.state === 'limbered' ? s * 1.6 : s * 3.2, 0, 7); ctx.stroke();
      }
      // How well it has ranged in: a ring round the spot it is shelling, the size of where its shells land.
      // It starts wide and amber and draws in, turning green, as the gunners range in. Your own batteries only.
      if (g.side === 0 && g.state === 'deployed' && g.aimPt && sim.time - (g.shotAt || -99) < 12) {
        const f = Math.min(1, g.laid / C.GUN_ZERO_TIME), r = g.aimPt.sd * 1.3 + C.GUN_BLAST * 0.5;
        const col = f >= 1 ? '72,150,70' : f > 0.5 ? '200,170,40' : '220,120,40';
        ctx.save(); ctx.strokeStyle = 'rgba(' + col + ',0.85)'; ctx.fillStyle = 'rgba(' + col + ',0.08)'; ctx.lineWidth = 2 * u; ctx.setLineDash([6 * u, 5 * u]);
        ctx.beginPath(); ctx.arc(g.aimPt.x, g.aimPt.y, r, 0, 7); ctx.fill(); ctx.stroke();
        ctx.setLineDash([]); ctx.lineWidth = 3 * u; ctx.beginPath(); ctx.arc(g.aimPt.x, g.aimPt.y, r + 6 * u, -Math.PI / 2, -Math.PI / 2 + f * Math.PI * 2); ctx.stroke();
        ctx.restore();
      }
      // Where it is shooting: a thin line to the target for your own selected guns.
      const t = g.side === 0 && sel ? g.aim || (g.state === 'deployed' && g.target) : null;
      if (t) {
        const o = t.gun != null ? sim.guns.find(q => q.id === t.gun && q.alive) : t.army != null ? sim.armies.find(q => q.id === t.army && q.alive) : t;
        if (o) { ctx.save(); ctx.strokeStyle = 'rgba(200,60,40,0.7)'; ctx.lineWidth = 1.5 * u; ctx.setLineDash([3 * u, 6 * u]); ctx.beginPath(); ctx.moveTo(g.x, g.y); ctx.lineTo(o.x, o.y); ctx.stroke(); ctx.restore();
          if (t.x != null) { ctx.strokeStyle = 'rgba(200,60,40,0.8)'; ctx.lineWidth = 2 * u; ctx.beginPath(); ctx.arc(t.x, t.y, C.GUN_BLAST, 0, 7); ctx.moveTo(t.x - 10 * u, t.y); ctx.lineTo(t.x + 10 * u, t.y); ctx.moveTo(t.x, t.y - 10 * u); ctx.lineTo(t.x, t.y + 10 * u); ctx.stroke(); } }
      }
      const up = g.state === 'deployed' || g.state === 'setup' || g.state === 'packing';
      const rx = -hy, ry = hx;
      // One field gun: carriage, wheels and barrel, in the side's colour, at (x, y) pointing along (hx, hy).
      const oneGun = (x, y, k, laid) => {
        ctx.fillStyle = '#2b2a26';
        for (const sg of [-1, 1]) { ctx.beginPath(); ctx.arc(x + rx * sg * k * 0.62, y + ry * sg * k * 0.62, k * 0.34, 0, 7); ctx.fill(); }
        ctx.strokeStyle = COL.side[g.side]; ctx.lineCap = 'round';
        ctx.lineWidth = k * 0.42; ctx.beginPath(); ctx.moveTo(x - hx * k * 0.7, y - hy * k * 0.7); ctx.lineTo(x + hx * k * (laid ? 1.35 : 0.9), y + hy * k * (laid ? 1.35 : 0.9)); ctx.stroke();
        if (!laid) { ctx.lineWidth = k * 0.25; ctx.beginPath(); ctx.moveTo(x - hx * k * 0.7, y - hy * k * 0.7); ctx.lineTo(x - hx * k * 1.6, y - hy * k * 1.6); ctx.stroke(); }   // limber pole
        ctx.lineCap = 'butt';
      };
      if (up) {
        // A gun position: an earth bank, four guns side by side, and the crews' tents and ammunition behind.
        const k = s * 0.75, n = Math.max(1, Math.ceil(4 * g.hp / C.GUN_HP));     // guns knocked out are gone from the picture
        ctx.strokeStyle = 'rgba(96,70,38,0.85)'; ctx.lineWidth = k * 0.55; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(g.x + hx * k * 1.9 - rx * k * 4, g.y + hy * k * 1.9 - ry * k * 4); ctx.quadraticCurveTo(g.x + hx * k * 2.6, g.y + hy * k * 2.6, g.x + hx * k * 1.9 + rx * k * 4, g.y + hy * k * 1.9 + ry * k * 4); ctx.stroke();
        ctx.lineCap = 'butt';
        for (const sg of [-1.4, 1.4]) {          // tents
          const tx = g.x - hx * k * 2.6 + rx * sg * k * 1.6, ty = g.y - hy * k * 2.6 + ry * sg * k * 1.6;
          ctx.fillStyle = '#cfc4a0'; ctx.strokeStyle = '#6b5f40'; ctx.lineWidth = 1 * u;
          ctx.beginPath(); ctx.moveTo(tx + hx * k * 0.9, ty + hy * k * 0.9); ctx.lineTo(tx - hx * k * 0.6 + rx * k * 0.8, ty - hy * k * 0.6 + ry * k * 0.8); ctx.lineTo(tx - hx * k * 0.6 - rx * k * 0.8, ty - hy * k * 0.6 - ry * k * 0.8); ctx.closePath(); ctx.fill(); ctx.stroke();
        }
        ctx.fillStyle = '#5a4a2a'; ctx.fillRect(g.x - hx * k * 2.6 - k * 0.4, g.y - hy * k * 2.6 - k * 0.4, k * 0.8, k * 0.8);   // shell stack
        for (let i = 0; i < 4; i++) {
          const off = (i - 1.5) * k * 2.1, x = g.x + rx * off, y = g.y + ry * off;
          if (i < n) oneGun(x, y, k, true); else { ctx.fillStyle = 'rgba(40,36,30,0.6)'; ctx.beginPath(); ctx.arc(x, y, k * 0.6, 0, 7); ctx.fill(); }
          if (i < n && g.state === 'deployed' && sim.time - (g.shotAt || -99) < 0.25) { ctx.fillStyle = 'rgba(255,230,150,0.95)'; ctx.beginPath(); ctx.arc(x + hx * k * 1.8, y + hy * k * 1.8, k * 0.5, 0, 7); ctx.fill(); }
        }
      } else oneGun(g.x, g.y, s, false);
      if (g.state === 'setup' || g.state === 'packing') {
        const f = 1 - g.t / (g.state === 'setup' ? C.GUN_SETUP : C.GUN_TEARDOWN);
        ctx.strokeStyle = COL.sel; ctx.lineWidth = 2.5 * u; ctx.beginPath(); ctx.arc(g.x, g.y, s * 3.2, -Math.PI / 2, -Math.PI / 2 + f * Math.PI * 2); ctx.stroke();
      }
      if (g.hp < C.GUN_HP) {
        const w = s * 2.4, y = g.y + s * (g.state === 'limbered' ? 1.5 : 2.9);
        ctx.fillStyle = 'rgba(22,27,23,0.8)'; ctx.fillRect(g.x - w / 2, y, w, 3.5 * u + 2);
        ctx.fillStyle = g.hp > 40 ? '#7fb069' : '#d8594d'; ctx.fillRect(g.x - w / 2 + 1, y + 1, (w - 2) * g.hp / C.GUN_HP, 3.5 * u);
      }
    }
  }
  function gunLabels() {
    for (const g of sim.guns) if (g.alive && shown(g)) {
      const rng = g.side === 0 ? (g.laid >= C.GUN_ZERO_TIME ? ' · ranged in' : ' · ranging ' + Math.round(g.laid / C.GUN_ZERO_TIME * 100) + '%') : '';
      const st = g.state === 'setup' ? 'unlimbering' : g.state === 'packing' ? 'limbering up' : g.state === 'deployed' ? (g.ammo < 1 ? 'out of shells' : (g.firing ? 'firing' : 'deployed') + rng) : g.order ? 'marching' : 'limbered';
      const text = g.name.replace(' Battery', ' Bty') + ' · ' + st;
      const p = toScreen(g.x, g.y), s = Math.max(10, 7 / cam.scale) * cam.scale, by = p.y - s * (g.state === 'limbered' ? 2 : 3.4) - 10;
      const w = ctx.measureText(text).width + 10;
      ctx.fillStyle = 'rgba(22,27,23,0.75)'; ctx.beginPath(); ctx.roundRect(p.x - w / 2, by - 8, w, 16, 3); ctx.fill();
      ctx.fillStyle = g.side === 0 ? '#bcd3f2' : '#f3c0b8'; ctx.textAlign = 'center'; ctx.fillText(text, p.x, by + 0.5);
    }
  }

  /* ---------- fog of war ---------- */
  let vis = null, visAt = -1, fogCv = null;
  const spot = new Set();             // enemy units you can see this frame
  const lastSeen = new Map();         // when each enemy unit was last in sight
  const canSee = (x, y) => !vis || Sim.seen(vis, x, y);
  function updateFog() {
    if (vis && Math.abs(sim.time - visAt) < 0.2 && visAt <= sim.time) return;
    visAt = sim.time; vis = Sim.vision(sim, 0, vis);
    if (!fogCv || fogCv.width !== vis.nx) { fogCv = document.createElement('canvas'); fogCv.width = vis.nx; fogCv.height = vis.ny; }
    const g = fogCv.getContext('2d'), img = g.createImageData(vis.nx, vis.ny);
    // Soften the edge: each square's fog is the average of the squares round it, twice over.
    const nx = vis.nx, ny = vis.ny; let A = new Float32Array(vis.v.length);
    for (let i = 0; i < A.length; i++) A[i] = vis.v[i] ? 0 : 1;
    for (let pass = 0; pass < 2; pass++) {
      const B = new Float32Array(A.length);
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        let t = 0, n = 0;
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const x = i + di, y = j + dj; if (x >= 0 && y >= 0 && x < nx && y < ny) { t += A[y * nx + x]; n++; } }
        B[j * nx + i] = t / n;
      }
      A = B;
    }
    for (let i = 0; i < A.length; i++) { img.data[i * 4] = 24; img.data[i * 4 + 1] = 30; img.data[i * 4 + 2] = 27; img.data[i * 4 + 3] = Math.round(A[i] * 160); }
    g.putImageData(img, 0, 0);
  }
  // Last known positions: an enemy unit that slips back into the fog leaves a fading ghost where it was last seen.
  // The ghost goes at once when that spot is seen again, or when the unit itself is spotted.
  const GHOST_LIFE = 60;                // seconds of battle time for a ghost to fade away
  const ghosts = new Map();             // unit id -> { name, side, pts, x, y, t, kind }
  let prevSpot = new Set();
  function snapshot(u) {
    const pts = u.dots ? u.dots.filter((_, i) => i % 2 === 0).map(d => ({ x: d.x, y: d.y })) : [{ x: u.x, y: u.y }];
    let x = 0, y = 0; pts.forEach(p => { x += p.x; y += p.y; });
    return { name: u.name, side: u.side, pts, x: x / pts.length, y: y / pts.length, t: sim.time, kind: u.plane ? 'plane' : u.gun ? 'gun' : 'army' };
  }
  function updateGhosts() {
    const units = [...sim.armies, ...sim.guns, ...sim.planes];
    for (const id of prevSpot) if (!spot.has(id)) { const u = units.find(o => o.id === id); if (u && u.alive) ghosts.set(id, snapshot(u)); }
    for (const [id, g] of ghosts) {
      if (spot.has(id) || sim.time - g.t > GHOST_LIFE || sim.time < g.t) { ghosts.delete(id); continue; }
      // Seen again: most of the ghost's ground is back in sight.
      let seen = 0; const step = Math.max(1, Math.floor(g.pts.length / 12)), n = Math.ceil(g.pts.length / step);
      for (let i = 0; i < g.pts.length; i += step) if (canSee(g.pts[i].x, g.pts[i].y)) seen++;
      if (seen > n * 0.5) ghosts.delete(id);
    }
    prevSpot = new Set(spot);
  }
  function drawGhosts(dot) {
    for (const g of ghosts.values()) {
      const f = 1 - (sim.time - g.t) / GHOST_LIFE;
      ctx.globalAlpha = 0.85 * f;
      ctx.fillStyle = '#e0675a';
      const d = dot * 1.3;
      if (g.kind === 'army') for (const p of g.pts) ctx.fillRect(p.x - d / 2, p.y - d / 2, d, d);
      else { ctx.strokeStyle = COL.side[g.side]; ctx.lineWidth = 2 / cam.scale; ctx.setLineDash([4 / cam.scale, 3 / cam.scale]); ctx.beginPath(); ctx.arc(g.x, g.y, 14 / cam.scale + 6, 0, 7); ctx.stroke(); ctx.setLineDash([]); }
    }
    ctx.globalAlpha = 1;
  }
  function ghostLabels() {
    ctx.font = '600 11px "IBM Plex Sans", system-ui, sans-serif'; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
    for (const g of ghosts.values()) {
      const f = 1 - (sim.time - g.t) / GHOST_LIFE, ago = Math.floor(sim.time - g.t);
      const text = shortName(g) + ' · last seen ' + (ago < 60 ? ago + ' s' : Math.floor(ago / 60) + ' min') + ' ago';
      const p = toScreen(g.x, g.y), w = ctx.measureText(text).width + 10, by = p.y - 22;
      ctx.globalAlpha = Math.max(0.25, f);
      ctx.fillStyle = 'rgba(22,27,23,0.7)'; ctx.beginPath(); ctx.roundRect(p.x - w / 2, by - 8, w, 16, 3); ctx.fill();
      ctx.fillStyle = '#e8b4ab'; ctx.font = 'italic 600 11px "IBM Plex Sans", system-ui, sans-serif'; ctx.fillText(text, p.x, by + 0.5);
      ctx.font = '600 11px "IBM Plex Sans", system-ui, sans-serif';
    }
    ctx.globalAlpha = 1;
  }
  function spotEnemies() {
    spot.clear();
    for (const a of sim.armies) if (a.alive && a.side !== 0) { for (let i = 0; i < a.dots.length; i += 4) if (canSee(a.dots[i].x, a.dots[i].y)) { spot.add(a.id); break; } }
    for (const g of sim.guns) if (g.alive && g.side !== 0 && canSee(g.x, g.y)) spot.add(g.id);
    for (const p of sim.planes) if (p.alive && p.side !== 0 && canSee(p.x, p.y)) spot.add(p.id);
    for (const id of spot) lastSeen.set(id, sim.time);
    updateGhosts();
  }
  const shown = u => u.side === 0 || spot.has(u.id);
  function drawFog() {
    ctx.save(); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(fogCv, 0, 0, vis.nx * vis.st, vis.ny * vis.st); ctx.restore();
  }

  /* ---------- aircraft ---------- */
  const smoke = [];
  let smokeAt = 0;
  function drawPlanes(now) {
    const u = 1 / cam.scale, dt = Math.max(0, sim.time - smokeAt); smokeAt = sim.time;
    // Smoke from damaged aircraft: the worse the damage, the thicker and darker the trail.
    for (const p of sim.planes) if (p.alive && p.state !== 'landed' && shown(p)) {
      const max = (p.kind === 'scout' ? C.SCOUT : C.FIGHTER).hp, dmg = 1 - p.hp / max;
      if (dmg < 0.08) continue;
      p.smokeAcc = (p.smokeAcc || 0) + dt * dmg * 26;
      while (p.smokeAcc >= 1) { p.smokeAcc -= 1; smoke.push({ x: p.x - Math.cos(p.heading) * 10 + (Math.random() - 0.5) * 6, y: p.y - Math.sin(p.heading) * 10 + (Math.random() - 0.5) * 6, t: sim.time, d: dmg }); }
    }
    while (smoke.length && sim.time - smoke[0].t > 3) smoke.shift();
    for (const q of smoke) {
      const age = sim.time - q.t; if (age < 0) continue;
      const shade = Math.round(150 - 110 * q.d);
      ctx.fillStyle = 'rgba(' + shade + ',' + shade + ',' + shade + ',' + (0.55 * (1 - age / 3) * (0.5 + q.d)).toFixed(3) + ')';
      ctx.beginPath(); ctx.arc(q.x, q.y - age * 6, 4 + age * 7 * (0.6 + q.d), 0, 7); ctx.fill();
    }
    for (const p of sim.planes) if (p.alive && p.state !== 'landed' && shown(p)) {   // one off the map for repairs is on its tile, not here
      const sel = selected.has(p.id), s = Math.max(13, 10 * u), hx = Math.cos(p.heading), hy = Math.sin(p.heading), rx = -hy, ry = hx;
      if (sel) {
        ctx.save(); ctx.setLineDash([10 * u, 8 * u]); ctx.lineWidth = 1.5 * u;
        if (p.order && p.state === 'air') { ctx.strokeStyle = 'rgba(242,194,48,0.8)'; ctx.beginPath(); ctx.arc(p.order.x, p.order.y, C.ORBIT, 0, 7); ctx.stroke(); }
        if (p.state !== 'landed') { ctx.strokeStyle = 'rgba(242,194,48,0.35)'; ctx.beginPath(); ctx.arc(p.x, p.y, p.kind === 'scout' ? C.VIS_SCOUT : C.VIS_FIGHTER, 0, 7); ctx.stroke(); }
        ctx.restore();
        ctx.strokeStyle = COL.sel; ctx.lineWidth = 2.5 * u; ctx.beginPath(); ctx.arc(p.x, p.y, s * 1.5, 0, 7); ctx.stroke();
      }
      // Machine-gun fire at the aircraft it is shooting.
      if (p.firing && !paused) {
        const q = sim.planes.find(o => o.id === p.firingAt);
        if (q) { ctx.strokeStyle = 'rgba(255,240,170,0.95)'; ctx.lineWidth = 1.6 * u; ctx.beginPath();
          for (let k = 0; k < 3; k++) { const t0 = Math.random() * 0.7, t1 = t0 + 0.18; ctx.moveTo(p.x + (q.x - p.x) * t0, p.y + (q.y - p.y) * t0); ctx.lineTo(p.x + (q.x - p.x) * t1, p.y + (q.y - p.y) * t1); }
          ctx.stroke(); }
      }
      const air = p.state !== 'landed';
      if (air) { ctx.fillStyle = 'rgba(20,20,20,0.18)'; ctx.beginPath(); ctx.ellipse(p.x + 14, p.y + 22, s * 0.9, s * 0.35, p.heading, 0, 7); ctx.fill(); }   // shadow on the ground
      // A biplane seen from above: fuselage, wings, tail. Fighters have short wings, scouts long ones.
      const wing = p.kind === 'scout' ? 1.25 : 0.95;
      ctx.strokeStyle = COL.side[p.side]; ctx.lineCap = 'round';
      ctx.lineWidth = s * 0.34; ctx.beginPath(); ctx.moveTo(p.x - hx * s, p.y - hy * s); ctx.lineTo(p.x + hx * s * 0.9, p.y + hy * s * 0.9); ctx.stroke();
      ctx.lineWidth = s * 0.32; ctx.beginPath(); ctx.moveTo(p.x + hx * s * 0.25 - rx * s * wing, p.y + hy * s * 0.25 - ry * s * wing); ctx.lineTo(p.x + hx * s * 0.25 + rx * s * wing, p.y + hy * s * 0.25 + ry * s * wing); ctx.stroke();
      ctx.lineWidth = s * 0.22; ctx.beginPath(); ctx.moveTo(p.x - hx * s * 0.85 - rx * s * 0.42, p.y - hy * s * 0.85 - ry * s * 0.42); ctx.lineTo(p.x - hx * s * 0.85 + rx * s * 0.42, p.y - hy * s * 0.85 + ry * s * 0.42); ctx.stroke();
      ctx.lineCap = 'butt';
      if (p.kind === 'fighter') { ctx.fillStyle = '#f2ead2'; ctx.beginPath(); ctx.arc(p.x + hx * s * 0.25, p.y + hy * s * 0.25, s * 0.14, 0, 7); ctx.fill(); }
      const max = (p.kind === 'scout' ? C.SCOUT : C.FIGHTER).hp;
      if (p.hp < max) {
        const w = s * 2.2, y = p.y + s * 1.3;
        ctx.fillStyle = 'rgba(22,27,23,0.8)'; ctx.fillRect(p.x - w / 2, y, w, 3.5 * u + 2);
        ctx.fillStyle = p.hp > max * C.PLANE_LOW ? '#7fb069' : '#d8594d'; ctx.fillRect(p.x - w / 2 + 1, y + 1, (w - 2) * p.hp / max, 3.5 * u);
      }
    }
  }
  const planeState = p => {
    const max = (p.kind === 'scout' ? C.SCOUT : C.FIGHTER).hp;
    if (p.state === 'landed') return p.hp < max ? 'repairing, ready in ' + Math.ceil((max - p.hp) / max * C.PLANE_REPAIR) + ' s' + (p.next ? ', then takes off' : '') : 'ready to fly';
    if (p.state === 'returning') return 'heading home';
    if (p.target) return 'dogfighting';
    if (p.order && Math.hypot(p.x - p.order.x, p.y - p.order.y) < C.ORBIT * 1.7) return 'circling';
    return 'flying out';
  };
  function planeLabels() {
    for (const p of sim.planes) if (p.alive && p.state !== 'landed' && shown(p)) {
      const text = p.name + ' · ' + planeState(p).replace(/, then takes off/, '');
      const q = toScreen(p.x, p.y), s = Math.max(13, 10 / cam.scale) * cam.scale, by = q.y - s * 1.6 - 10;
      const w = ctx.measureText(text).width + 10;
      ctx.fillStyle = 'rgba(22,27,23,0.75)'; ctx.beginPath(); ctx.roundRect(q.x - w / 2, by - 8, w, 16, 3); ctx.fill();
      ctx.fillStyle = p.side === 0 ? '#bcd3f2' : '#f3c0b8'; ctx.textAlign = 'center'; ctx.fillText(text, q.x, by + 0.5);
    }
  }

  function draw(now) {
    updateFog(); spotEnemies();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#161b17'; ctx.fillRect(0, 0, cw, ch);
    ctx.save();
    ctx.translate(cw / 2, ch / 2); ctx.scale(cam.scale, cam.scale); ctx.translate(-cam.x, -cam.y);

    ctx.fillStyle = COL.field; ctx.fillRect(0, 0, C.W, C.H);
    drawTerrain();
    ctx.strokeStyle = COL.grid; ctx.lineWidth = 1 / cam.scale; ctx.beginPath();
    for (let x = 200; x < C.W; x += 200) { ctx.moveTo(x, 0); ctx.lineTo(x, C.H); }
    for (let y = 200; y < C.H; y += 200) { ctx.moveTo(0, y); ctx.lineTo(C.W, y); }
    ctx.stroke();
    // Supply roads, with a marker at each end showing whether that side's supply still gets through.
    ctx.lineCap = 'round';
    for (const r of sim.roads) {
      ctx.beginPath();
      for (let x = 0; x <= C.W; x += 40) { const y = Sim.roadY(r, x); x ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
      ctx.strokeStyle = 'rgba(122,100,62,0.55)'; ctx.lineWidth = 9; ctx.stroke();
      ctx.strokeStyle = 'rgba(226,214,176,0.9)'; ctx.lineWidth = 4.5; ctx.stroke();
      for (const side of [0, 1]) {
        const x = side === 0 ? 0 : C.W, y = Sim.roadY(r, x), u = Math.max(13, 8 / cam.scale);
        ctx.fillStyle = COL.side[side]; ctx.strokeStyle = COL.side[side]; ctx.lineWidth = Math.max(4, 2.5 / cam.scale);
        // Filled: open to every army. Ring: one or more armies have lost it. Crossed ring: cut for all of them.
        const own = sim.armies.filter(a => a.alive && a.side === side && !a.parent && a.roads);
        const lost = own.filter(a => !a.roads.includes(r)).length;
        if (lost && lost < own.length) { ctx.fillStyle = COL.field; ctx.beginPath(); ctx.arc(x, y, u, 0, 7); ctx.fill(); ctx.stroke(); }
        else if (lost) {
          ctx.fillStyle = COL.field; ctx.beginPath(); ctx.arc(x, y, u, 0, 7); ctx.fill(); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(x - u * 0.55, y - u * 0.55); ctx.lineTo(x + u * 0.55, y + u * 0.55); ctx.moveTo(x + u * 0.55, y - u * 0.55); ctx.lineTo(x - u * 0.55, y + u * 0.55); ctx.stroke();
        } else { ctx.beginPath(); ctx.arc(x, y, u, 0, 7); ctx.fill(); }
      }
    }
    ctx.lineCap = 'butt';
    drawMarks();
    ctx.strokeStyle = COL.edge; ctx.lineWidth = 3 / cam.scale; ctx.strokeRect(0, 0, C.W, C.H);

    const dot = Math.max(1.5 / cam.scale, Math.min(3.6, 4.4 / Math.sqrt(cam.scale) * 0.5));
    // The fallen stay on the field for a while, so you can see where the fighting was.
    for (const c of sim.corpses) {
      if (c.side !== 0 && !canSee(c.x, c.y)) continue;
      const age = sim.time - c.t;
      ctx.globalAlpha = Math.max(0.18, 0.7 - age / 120);
      ctx.fillStyle = COL.dead[c.side];
      ctx.fillRect(c.x - dot / 2, c.y - dot / 2, dot, dot);
    }
    ctx.globalAlpha = 1;

    const live = sim.armies.filter(a => a.alive);
    for (const a of live) {
      if (!shown(a)) continue;
      const sel = selected.has(a.id);
      const fx = Math.cos(a.facing), fy = Math.sin(a.facing), rx = -fy, ry = fx;
      if (sel) {
        ctx.strokeStyle = COL.sel; ctx.fillStyle = 'rgba(242,194,48,0.13)'; ctx.lineWidth = 2 / cam.scale;
        if (a.mode === 'line') {
          ctx.save(); ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(242,194,48,0.30)'; ctx.lineWidth = a.depth + 26;
          ctx.beginPath();
          for (let k = 0; k <= 32; k++) {
            const s = (k / 32 - 0.5) * a.width, o = Sim.bendAt(a, s);
            const x = a.x + rx * s + fx * o, y = a.y + ry * s + fy * o;
            k ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
          }
          ctx.stroke(); ctx.restore();
        } else if (a.ranks.length) {
          ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(242,194,48,0.30)'; ctx.lineWidth = 46;
          ctx.beginPath(); ctx.moveTo(a.ranks[0].x, a.ranks[0].y);
          for (let k = 1; k < a.ranks.length; k += 2) ctx.lineTo(a.ranks[k].x, a.ranks[k].y);
          ctx.lineTo(a.ranks[0].x + 0.01, a.ranks[0].y); ctx.stroke(); ctx.restore();
        }
        if (a.order) {
          ctx.save(); ctx.strokeStyle = COL.sel; ctx.lineWidth = 1.5 / cam.scale; ctx.setLineDash([8 / cam.scale, 6 / cam.scale]);
          ctx.beginPath(); ctx.moveTo(a.x, a.y); for (const w of (a.mode === 'column' && a.order.path) || []) ctx.lineTo(w.x, w.y); ctx.lineTo(a.order.x, a.order.y); ctx.stroke(); ctx.setLineDash([]);
          ctx.beginPath();
          if (a.order.entrench) {                 // a little zigzag marks a dig-in destination
            const u = 5 / cam.scale;
            for (let k = -3; k <= 3; k++) { const x = a.order.x + (k % 2 ? u : -u), y = a.order.y + k * u * 1.4; k === -3 ? ctx.moveTo(x, y) : ctx.lineTo(x, y); }
            ctx.lineWidth = 2.5 / cam.scale;
          } else if (attackOrders.has(a.order)) {
            ctx.stroke(); ctx.beginPath(); reticle(a.order.x, a.order.y, 9 / cam.scale, 0); ctx.strokeStyle = '#e0453a'; ctx.lineWidth = 2 / cam.scale;
          } else ctx.arc(a.order.x, a.order.y, 6 / cam.scale, 0, 7);
          ctx.stroke(); ctx.restore();
        }
        const q = queue.get(a.id);
        if (q && q.length) {
          ctx.save(); ctx.strokeStyle = 'rgba(242,194,48,0.75)'; ctx.lineWidth = 1.5 / cam.scale; ctx.setLineDash([4 / cam.scale, 6 / cam.scale]);
          const from = a.order || a;
          ctx.beginPath(); ctx.moveTo(from.x, from.y); q.forEach(w => ctx.lineTo(w.x, w.y)); ctx.stroke(); ctx.setLineDash([]);
          q.forEach((w, k) => {
            ctx.beginPath(); ctx.arc(w.x, w.y, 8 / cam.scale, 0, 7); ctx.fillStyle = 'rgba(22,27,23,0.85)'; ctx.fill(); ctx.strokeStyle = COL.sel; ctx.stroke();
            ctx.fillStyle = COL.sel; ctx.font = '700 ' + (10 / cam.scale) + 'px "IBM Plex Sans", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillText(w.dig ? '⛏' : String(k + 1), w.x, w.y + 0.5 / cam.scale);
          });
          ctx.restore();
        }
      }
      if (a.mode === 'line') {
        const front = a.depth / 2 + 7;
        const cx = a.x + fx * front, cy = a.y + fy * front;
        if (a.charge) {
          drawTrench(a.charge.home, a.charge.home.entrenched ? 1 : 0, 0.55);        // the trench it left, waiting for it
        } else if (a.entrenched || a.digging || a.leaving > 0) {
          drawTrench(a, a.entrenched ? 1 : a.digging ? a.dig : 1, a.leaving > 0 ? 0.45 : 1);
        } else {
          ctx.strokeStyle = COL.side[a.side]; ctx.globalAlpha = 0.35; ctx.lineWidth = 1.2 / cam.scale;
          ctx.beginPath(); ctx.moveTo(cx - rx * a.width / 2, cy - ry * a.width / 2); ctx.lineTo(cx + rx * a.width / 2, cy + ry * a.width / 2); ctx.stroke();
          ctx.globalAlpha = 1;
        }
      }
      ctx.fillStyle = COL.side[a.side];
      const dots = a.dots;
      if (a.side === 0) for (let i = 0; i < dots.length; i++) ctx.fillRect(dots[i].x - dot / 2, dots[i].y - dot / 2, dot, dot);
      else for (let i = 0; i < dots.length; i++) if (canSee(dots[i].x, dots[i].y)) ctx.fillRect(dots[i].x - dot / 2, dots[i].y - dot / 2, dot, dot);

      // Rifle fire: glowing tracers towards every army it is shooting at, muzzle flashes, and dirt kicked up where rounds land.
      if (a.firing && !paused && dots.length) {
        const tl = (a.targets || []).map(t => sim.armies.find(b => b.id === t.id)).filter(b => b && b.alive && b.dots.length);
        if (!tl.length && a.near && a.near.alive && a.near.dots.length) tl.push(a.near);
        if (tl.length) {
          // Full fire only where someone is charging or going over the top. Lines trading fire in the open
          // are steadier, and two sides sitting in trenches just take the odd pot shot at each other.
          const hot = !!a.charge || tl.some(b => b.charge);
          const dugIn = q => q.entrenched || (q.digging && !q.digAt);
          const full = Math.max(2, Math.round(dots.length / 55 * (a.mode === 'line' ? a.formed : 0.25)));
          const shots = hot ? full : dugIn(a) || tl.every(dugIn) ? (Math.random() < 0.07 ? 1 : 0) : Math.max(1, Math.round(full * 0.4));
          const u = 1 / cam.scale, lw = Math.max(1.6, 1.3 * u), seg = [];
          for (let s = 0; s < shots; s++) {
            const e = tl[s % tl.length], p = dots[(Math.random() * dots.length) | 0], q = e.dots[(Math.random() * e.dots.length) | 0];
            const d = Math.hypot(q.x - p.x, q.y - p.y) || 1, len = Math.min(0.35, 55 / d), t0 = Math.random() * (1 - len), t1 = t0 + len;
            seg.push([p, q, t0, t1]);
          }
          const path = new Path2D();
          for (const [p, q, t0, t1] of seg) { path.moveTo(p.x + (q.x - p.x) * t0, p.y + (q.y - p.y) * t0); path.lineTo(p.x + (q.x - p.x) * t1, p.y + (q.y - p.y) * t1); }
          ctx.lineCap = 'round';
          ctx.strokeStyle = 'rgba(255,176,40,0.38)'; ctx.lineWidth = lw * 3.2; ctx.stroke(path);
          ctx.strokeStyle = 'rgba(255,252,215,0.95)'; ctx.lineWidth = lw; ctx.stroke(path);
          ctx.lineCap = 'butt';
          ctx.fillStyle = 'rgba(255,214,110,0.95)'; ctx.beginPath();
          for (let s = 0; s < seg.length; s += hot ? 2 : 1) { const p = seg[s][0]; ctx.moveTo(p.x + 2.6 * u, p.y); ctx.arc(p.x, p.y, 2.6 * u, 0, 7); }
          ctx.fill();
          ctx.fillStyle = 'rgba(232,222,190,0.6)'; ctx.beginPath();
          for (let s = 1; s < seg.length; s += 3) { const q = seg[s][1], jx = (Math.random() - 0.5) * 18, jy = (Math.random() - 0.5) * 18; ctx.moveTo(q.x + jx + 3 * u, q.y + jy); ctx.arc(q.x + jx, q.y + jy, 3 * u, 0, 7); }
          ctx.fill();
        }
      }
    }
    // Who is fighting whom: a marching dashed line from each firing army to its target.
    ctx.lineCap = 'butt';
    for (const a of live) if (shown(a)) for (const tg of (a.firing && a.targets) || []) {
      const q = tg.t, p = tg.s;
      let dx = q.x - p.x, dy = q.y - p.y; const L = Math.hypot(dx, dy); if (L < 20) continue;
      dx /= L; dy /= L;
      const off = (a.side === 0 ? 5 : -5) / cam.scale, px = -dy * off, py = dx * off;     // each side's arrow sits beside the other's
      const u = 1 / cam.scale, x0 = p.x + px + dx * 10, y0 = p.y + py + dy * 10, x1 = q.x + px - dx * 14, y1 = q.y + py - dy * 14;
      ctx.strokeStyle = ctx.fillStyle = a.side === 0 ? 'rgba(20,70,150,0.85)' : 'rgba(165,35,25,0.85)';
      ctx.lineWidth = 2.5 * u; ctx.setLineDash([9 * u, 6 * u]); ctx.lineDashOffset = paused ? 0 : -(now / 40) % 15 * u;
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); ctx.setLineDash([]);
      const h = 9 * u;
      ctx.beginPath(); ctx.moveTo(x1 + dx * h, y1 + dy * h); ctx.lineTo(x1 - dy * h * 0.6, y1 + dx * h * 0.6); ctx.lineTo(x1 + dy * h * 0.6, y1 - dx * h * 0.6); ctx.closePath(); ctx.fill();
    }
    drawGuns(now);
    drawPlanes(now);
    drawFog();
    drawGhosts(dot);
    // March and dig: show where each trench would be laid before the click.
    if (armed === 'dig' && hover) {
      const list = selArmies();
      let cx = 0, cy = 0; list.forEach(a => { cx += a.x; cy += a.y; }); cx /= list.length || 1; cy /= list.length || 1;
      for (const a of list) {
        const pv = Sim.previewDig(sim, a, hover.x + (a.x - cx), hover.y + (a.y - cy));
        if (pv) drawTrench(pv, 1, 0.9, COL.sel);
      }
    }
    if (drag && drag.stroke) {
      ctx.strokeStyle = COL.sel; ctx.lineWidth = 3 / cam.scale; ctx.lineJoin = 'round'; ctx.beginPath();
      drag.stroke.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.stroke();
    }
    // Handles for reshaping the selected trench.
    const ha = handleArmy();
    if (ha) {
      const dragging = drag && drag.handle != null && drag.army === ha;
      const b = ha.bend;
      if (dragging && drag.moved) {
        // The trench as it would be dug: gold if it can go there, a red line through the handles if the enemy is too close.
        if (drag.geom) drawTrench(drag.geom, 1, 0.95, COL.sel);
        else {
          ctx.strokeStyle = '#c0392b'; ctx.lineWidth = 2.5 / cam.scale; ctx.setLineDash([7 / cam.scale, 5 / cam.scale]); ctx.beginPath();
          drag.pts.forEach((p, k) => k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
          ctx.stroke(); ctx.setLineDash([]);
        }
      }
      for (let k = 0; k < b.length; k++) {
        const p = dragging ? { x: drag.pts[k].x + drag.off.x, y: drag.pts[k].y + drag.off.y } : handlePos(ha, k, b);
        ctx.beginPath(); ctx.arc(p.x, p.y, 6 / cam.scale, 0, 7);
        ctx.fillStyle = dragging && drag.handle === k ? '#fff' : COL.sel; ctx.fill();
        ctx.strokeStyle = '#3a2c08'; ctx.lineWidth = 1.5 / cam.scale; ctx.stroke();
      }
    }
    ctx.restore();

    // Labels in screen space so they stay readable at any zoom.
    ctx.font = '600 11px "IBM Plex Sans", system-ui, sans-serif'; ctx.textBaseline = 'middle';
    for (const a of live) {
      if (!shown(a)) continue;
      const own = a.side === 0;
      const st = shortState(a);
      let text = shortName(a);
      if (own || showEnemyNumbers) text += ' · ' + (a.dots.length * C.MEN_PER_DOT / 1000).toFixed(1) + 'k';
      if (st) text += (text ? ' · ' : '') + st;
      if (a.firing && !st) text += (text ? ' · ' : '') + 'engaged';
      if (a.hgt > 0.25) text += (text ? ' · ' : '') + '▲';
      if (a.rear) text += (text ? ' · ' : '') + 'hit from the rear';
      else if (a.flanked) text += (text ? ' · ' : '') + 'flanked';
      if (a.short > 0.5) text += (text ? ' · ' : '') + 'cut off';
      if (!text) continue;
      const mid = a.mode === 'line' ? Sim.bendAt(a, 0) : 0;
      const p = toScreen(a.x + Math.cos(a.facing) * mid, a.y + Math.sin(a.facing) * mid);
      const off = (a.mode === 'line' ? a.depth / 2 + 16 : 20) * cam.scale + 12;
      const bx = a.mode === 'line' ? p.x - Math.cos(a.facing) * off : p.x;
      const by = a.mode === 'line' ? p.y - Math.sin(a.facing) * off : p.y - off;
      const w = ctx.measureText(text).width + 10;
      const danger = own && dangerOf(a);
      ctx.fillStyle = danger ? 'rgba(120,28,20,' + (0.78 + 0.18 * Math.sin(now / 160)) + ')' : 'rgba(22,27,23,0.82)';
      ctx.beginPath(); ctx.roundRect(bx - w / 2, by - 8, w, 16, 3); ctx.fill();
      if (danger) {                                   // a warning badge beside the label
        const r = 8, ix = bx - w / 2 - r - 3;
        ctx.fillStyle = '#d8594d'; ctx.beginPath(); ctx.arc(ix, by, r * (1 + 0.12 * Math.sin(now / 160)), 0, 7); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.font = '700 12px "IBM Plex Sans", system-ui, sans-serif'; ctx.fillText('!', ix, by + 0.5);
        ctx.font = '600 11px "IBM Plex Sans", system-ui, sans-serif';
      }
      ctx.fillStyle = danger ? '#ffe3de' : own ? '#bcd3f2' : '#f3c0b8'; ctx.textAlign = 'center';
      ctx.fillText(text, bx, by + 0.5);
      if (a.charge) {                                  // charge morale
        const mw = Math.max(w, 44);
        ctx.fillStyle = 'rgba(22,27,23,0.82)'; ctx.fillRect(bx - mw / 2, by + 10, mw, 6);
        ctx.fillStyle = a.charge.morale > 0.35 ? '#f2c230' : '#d8594d'; ctx.fillRect(bx - mw / 2 + 1, by + 11, (mw - 2) * a.charge.morale, 4);
      }
    }

    gunLabels(); planeLabels(); ghostLabels();
    drawMarkers(now);
    if (drag && drag.box) {
      ctx.strokeStyle = COL.sel; ctx.fillStyle = 'rgba(242,194,48,0.10)'; ctx.lineWidth = 1;
      const x = Math.min(drag.sx, drag.cx), y = Math.min(drag.sy, drag.cy), w = Math.abs(drag.cx - drag.sx), h = Math.abs(drag.cy - drag.sy);
      ctx.fillRect(x, y, w, h); ctx.strokeRect(x + 0.5, y + 0.5, w, h);
    }
  }

  // Trench handles: one per control point, drawn on the front of the trench.
  function handleArmy() {
    const list = selArmies();
    return list.length === 1 && list[0].bend && list[0].mode === 'line' && list[0].leaving <= 0 ? list[0] : null;
  }
  function handlePos(a, k, b) {
    const fx = Math.cos(a.facing), fy = Math.sin(a.facing);
    const lat = (k / (b.length - 1) - 0.5) * a.width, o = b[k] + a.depth / 2 + 7;
    return { x: a.x - fy * lat + fx * o, y: a.y + fx * lat + fy * o };
  }

  /* ---------- click feedback ---------- */
  // A crosshair: a ring with four ticks, the ticks turned by spin.
  function reticle(x, y, r, spin) {
    ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, 7);
    for (let k = 0; k < 4; k++) {
      const t = spin + k * Math.PI / 2, c = Math.cos(t), s = Math.sin(t);
      ctx.moveTo(x + c * r * 0.45, y + s * r * 0.45); ctx.lineTo(x + c * r * 1.45, y + s * r * 1.45);
    }
  }
  function mark(kind, x, y, target) { markers.push({ kind, x, y, target, t0: performance.now() }); if (markers.length > 24) markers.shift(); }
  const MARK_LIFE = { move: 900, way: 900, dig: 1000, attack: 1300, fire: 1300, no: 900 };
  function drawMarkers(now) {
    for (let i = markers.length - 1; i >= 0; i--) {
      const m = markers[i], f = (now - m.t0) / MARK_LIFE[m.kind];
      if (f >= 1) { markers.splice(i, 1); continue; }
      let x = m.x, y = m.y;
      if (m.target) {                                         // an attack marker rides on the unit it marks
        const t = m.target;
        if (t.alive && t.dots && t.dots.length) { const d = t.dots.reduce((b, q) => (q.x - m.x) ** 2 + (q.y - m.y) ** 2 < (b.x - m.x) ** 2 + (b.y - m.y) ** 2 ? q : b, t.dots[0]); x = d.x; y = d.y; }
        else if (t.alive && t.x != null) { x = t.x; y = t.y; }
      }
      const p = toScreen(x, y), fade = f < 0.7 ? 1 : 1 - (f - 0.7) / 0.3;
      ctx.save(); ctx.globalAlpha = fade; ctx.lineCap = 'round';
      if (m.kind === 'move' || m.kind === 'way') {
        // A ring that closes in on the spot, with a chevron dropping onto it.
        const r = 26 - 16 * Math.min(1, f * 2.2), drop = 14 * Math.max(0, 1 - f * 3);
        ctx.strokeStyle = 'rgba(22,27,23,0.6)'; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7); ctx.stroke();
        ctx.strokeStyle = m.kind === 'way' ? '#f7dc85' : COL.sel; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7); ctx.stroke();
        ctx.fillStyle = COL.sel; ctx.beginPath(); ctx.arc(p.x, p.y, 3, 0, 7); ctx.fill();
        ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(22,27,23,0.7)';
        const cy = p.y - 16 - drop;
        ctx.beginPath(); ctx.moveTo(p.x - 7, cy - 6); ctx.lineTo(p.x, cy); ctx.lineTo(p.x + 7, cy - 6); ctx.stroke();
        ctx.lineWidth = 2; ctx.strokeStyle = COL.sel; ctx.stroke();
      } else if (m.kind === 'attack' || m.kind === 'fire') {
        // A red crosshair that snaps tight onto the target and turns.
        const r = 30 - 14 * Math.min(1, f * 2.5), spin = f * 1.2 + Math.PI / 4;
        ctx.strokeStyle = 'rgba(22,27,23,0.65)'; ctx.lineWidth = 5; ctx.beginPath(); reticle(p.x, p.y, r, spin); ctx.stroke();
        ctx.strokeStyle = m.kind === 'fire' ? '#ff9a3c' : '#ff4a3d'; ctx.lineWidth = 2.5; ctx.beginPath(); reticle(p.x, p.y, r, spin); ctx.stroke();
        ctx.fillStyle = ctx.strokeStyle; ctx.beginPath(); ctx.arc(p.x, p.y, 3, 0, 7); ctx.fill();
        ctx.font = '700 11px "IBM Plex Sans", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        const word = m.kind === 'fire' ? 'SHELL' : 'ATTACK', tw = ctx.measureText(word).width + 10;
        ctx.fillStyle = 'rgba(22,27,23,0.85)'; ctx.beginPath(); ctx.roundRect(p.x - tw / 2, p.y + r + 10, tw, 16, 3); ctx.fill();
        ctx.fillStyle = m.kind === 'fire' ? '#ffb877' : '#ff8a80'; ctx.fillText(word, p.x, p.y + r + 18.5);
      } else if (m.kind === 'dig') {
        const r = 24 - 12 * Math.min(1, f * 2.2);
        ctx.strokeStyle = 'rgba(22,27,23,0.6)'; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7); ctx.stroke();
        ctx.strokeStyle = COL.sel; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7); ctx.stroke();
        ctx.beginPath(); for (let k = -3; k <= 3; k++) { const zx = p.x + k * 4, zy = p.y + (k % 2 ? 4 : -4); k === -3 ? ctx.moveTo(zx, zy) : ctx.lineTo(zx, zy); } ctx.stroke();
      } else if (m.kind === 'no') {
        // Order refused: a grey cross that shakes.
        const sx = Math.sin(f * 40) * 4 * (1 - f), r = 9;
        ctx.strokeStyle = 'rgba(22,27,23,0.7)'; ctx.lineWidth = 6;
        ctx.beginPath(); ctx.moveTo(p.x + sx - r, p.y - r); ctx.lineTo(p.x + sx + r, p.y + r); ctx.moveTo(p.x + sx + r, p.y - r); ctx.lineTo(p.x + sx - r, p.y + r); ctx.stroke();
        ctx.strokeStyle = '#d6d0bd'; ctx.lineWidth = 3; ctx.stroke();
      }
      ctx.restore();
    }
  }

  /* ---------- roster, warnings and the battle log ---------- */
  const shortName = u => u.name.replace(' Army', '').replace(' Battery', ' Bty');
  // Every warning that applies to one of your units: [kind, text, severity]. 'bad' ones turn the card and label red.
  function warningsOf(u) {
    const w = [];
    if (u.gun) {
      if (u.ammo < 1) w.push(['shells', 'Out of shells', 'bad']); else if (u.ammo < C.GUN_AMMO * 0.25) w.push(['shellsLow', 'Low on shells', 'mild']);
      if (u.hp < C.GUN_HP * 0.4) w.push(['hp', 'Badly damaged', 'bad']); else if (u.hp < C.GUN_HP) w.push(['hpMild', 'Damaged', 'mild']);
      if (u.underFire) w.push(['fire', 'Under rifle fire', 'bad']); else if (sim.time - (u.shelled || -99) < 5) w.push(['shelled', 'Under shellfire', 'mild']);
      if (u.supply === 0) w.push(['supply', 'No shells getting through', 'mild']);
      return w;
    }
    if (u.plane) {
      const max = (u.kind === 'scout' ? C.SCOUT : C.FIGHTER).hp;
      if (u.state !== 'landed' && u.hp < max * C.PLANE_LOW) w.push(['hp', 'Badly hit', 'bad']);
      else if (u.hit) w.push(['fire', 'Under fire', 'mild']);
      return w;
    }
    const det = Sim.detOf(sim, u), total = u.dots.length + (det ? det.dots.length : 0);
    if (u.rear) w.push(['rear', 'Hit from the rear', 'bad']);
    else if (u.flanked) w.push(['flank', 'Flanked', 'bad']);
    if (u.mode === 'column' && u.firing) w.push(['column', 'Caught in column', 'bad']);
    if (total < u.n0 * 0.3) w.push(['low', 'Close to breaking', 'bad']);
    else if (total < C.MAX_ARMY * 0.4) w.push(['lowMild', 'Low on men', 'mild']);
    if (u.roads && u.roads.length === 0 && sim.roads.length) w.push(['cut', 'Cut off', 'bad']);
    else if (u.roads && u.roads.length < sim.roads.length) w.push(['roads', 'Supply ' + u.roads.length + ' of ' + sim.roads.length + ' roads', 'mild']);
    if (u.entrenched && u.trench < 0.6) w.push(['trench', 'Trench wrecked', 'mild']);
    if (u.supp >= 0.4) w.push(['pinned', 'Pinned down by shellfire', 'mild']);
    if (u.routed && sim.time - u.routed < C.ROUT_TIME) w.push(['routed', 'Driven out of its trench', 'bad']);
    return w;
  }
  const dangerOf = u => warningsOf(u).some(x => x[2] === 'bad');
  const ALERT_TEXT = { rear: ' is being hit from the rear', flank: ' is being flanked', column: ' is caught in column under fire', low: ' is close to breaking', cut: ' is cut off from supply', shells: ' is out of shells', hp: ' is badly damaged' };
  function addLog(side, text, opts) {
    const o = opts || {};
    logItems.push({ t: sim.time, side, text, cls: o.cls || '', x: o.x, y: o.y });
    const li = document.createElement('li');
    li.className = (side === 0 ? 'blue' : side === 1 ? 'red' : '') + ' ' + (o.cls || '') + ' fresh';
    const t = Math.floor(sim.time);
    li.innerHTML = '<time>' + Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0') + '</time>';
    li.appendChild(document.createTextNode(text.charAt(0).toUpperCase() + text.slice(1)));
    if (o.x != null) { li.dataset.x = o.x; li.dataset.y = o.y; li.title = 'Show on the map'; }
    const log = $('log'); log.prepend(li);
    while (log.children.length > 60) log.lastChild.remove();
  }
  // Where an event happened: the unit it names, if you can see it.
  function placeOf(text, side) {
    const units = [...sim.armies, ...sim.guns, ...sim.planes].filter(u => u.side === side && text.includes(u.name)).sort((a, b) => b.name.length - a.name.length);
    const u = units[0]; if (!u) return null;
    if (side !== 0 && u.alive && !spot.has(u.id)) return null;
    if (u.dots && u.dots.length) { let x = 0, y = 0; u.dots.forEach(d => { x += d.x; y += d.y; }); return { x: x / u.dots.length, y: y / u.dots.length }; }
    return u.x != null ? { x: u.x, y: u.y } : null;
  }
  const QUIET = /reinforcements:|is ready to fly|has landed for repairs|is entrenched$|is coming up/;
  // An enemy event reaches the log only if you could see the unit it happened to.
  function witnessed(ev) {
    if (ev.side === 0) return true;
    const u = [...sim.armies, ...sim.guns, ...sim.planes].filter(o => o.side === ev.side && ev.text.includes(o.name)).sort((a, b) => b.name.length - a.name.length)[0];
    return !!u && sim.time - (lastSeen.get(u.id) || -99) < 2.5;
  }
  function logEvent(ev) {
    if (!witnessed(ev)) return;
    const text = (ev.side === 0 ? 'your ' : 'enemy ') + ev.text;
    const at = placeOf(ev.text, ev.side);
    addLog(ev.side, text, { cls: ev.big ? 'big' : ev.side !== 0 || QUIET.test(ev.text) ? 'quiet' : '', x: at && at.x, y: at && at.y });
    if (ev.big) toast(text.charAt(0).toUpperCase() + text.slice(1), ev.side === 0 ? 'blue' : 'red');
  }
  // New warnings go in the log once (again only after a quiet spell) and pop up briefly.
  function checkAlerts() {
    for (const u of [...sim.armies, ...sim.guns, ...sim.planes]) {
      if (!u.alive || u.side !== 0 || u.parent) continue;
      for (const [kind, , sev] of warningsOf(u)) {
        if (sev !== 'bad' || !ALERT_TEXT[kind]) continue;
        const key = u.id + ':' + kind, last = alerts.get(key);
        alerts.set(key, sim.time);
        if (last != null && sim.time - last < 30) continue;
        const at = placeOf(u.name, 0), text = 'your ' + u.name + ALERT_TEXT[kind];
        addLog(0, text, { cls: 'alert', x: at && at.x, y: at && at.y });
        toast('⚠ ' + text.charAt(0).toUpperCase() + text.slice(1), 'red');
      }
    }
  }
  function centreOn(x, y) { cam.x = x; cam.y = y; if (cam.scale < 0.55) cam.scale = Math.min(0.75, Math.max(cam.scale, Math.min(cw / C.W, ch / C.H) * 1.8)); clampCam(); }
  function findUnit(u) {
    if (u.dots && u.dots.length) { let x = 0, y = 0; u.dots.forEach(d => { x += d.x; y += d.y; }); centreOn(x / u.dots.length, y / u.dots.length); }
    else centreOn(u.x, u.y);
  }
  // Aircraft tiles, top right of the map: one per aircraft, in the air or away for repairs.
  let hangarKey = '';
  function refreshHangar() {
    const box = $('hangar'); if (!box) return;
    const list = sim.planes.filter(p => p.alive && p.side === 0);
    box.hidden = !list.length;
    const key = list.map(p => p.id).join(',');
    if (key !== hangarKey) {
      hangarKey = key;
      box.innerHTML = list.map(p => '<button type="button" class="tile" data-id="' + p.id + '"><span class="nm">' + p.name + '</span><span class="st"></span><span class="bar"><i></i></span></button>').join('');
    }
    for (const el of box.children) {
      const p = list.find(o => o.id === Number(el.dataset.id)); if (!p) continue;
      const max = (p.kind === 'scout' ? C.SCOUT : C.FIGHTER).hp, away = p.state === 'landed', ready = away && p.hp >= max;
      el.querySelector('.st').textContent = ready ? 'Ready · click to launch' : away ? 'Repairing · ' + Math.ceil((max - p.hp) / max * C.PLANE_REPAIR) + ' s' + (p.next ? ' · then launches' : '') : planeState(p).replace(/^./, c => c.toUpperCase());
      el.querySelector('i').style.width = Math.round(p.hp / max * 100) + '%';
      el.className = 'tile' + (ready ? ' ready' : away ? ' repair' : '') + (selected.has(p.id) ? ' sel' : '') + (!away && p.hp < max * C.PLANE_LOW ? ' danger' : '');
      el.dataset.tip = ready ? 'Click to bring it on to the map. It flies to your front and circles; right click the map to send it elsewhere.' : away ? (p.next ? 'It will launch as soon as it is repaired.' : 'Being repaired off the map. Click to launch it as soon as it is ready.') : 'Click to select it. Q sends it off the map for free repairs.';
    }
  }
  // Where an aircraft goes when launched from its tile: over the middle of your armies, a little forward.
  function launchSpot() {
    const mine = sim.armies.filter(a => a.alive && a.side === 0 && !a.parent);
    let x = 0, y = 0; for (const a of mine) { x += a.x; y += a.y; }
    return mine.length ? { x: x / mine.length + 250, y: y / mine.length } : { x: 600, y: C.H / 2 };
  }
  const rosterEls = new Map();
  function groupOf(id) { const g = []; for (const [n, set] of groups) if (set.has(id)) g.push(n); return g.join(''); }
  function refreshRoster() {
    const box = $('roster'); if (!box || box.offsetParent === null) return;
    const units = [
      ['Armies', sim.armies.filter(a => a.alive && a.side === 0 && !a.parent)],
      ['Artillery', sim.guns.filter(g => g.alive && g.side === 0)]
    ];
    refreshHangar();
    const want = [];
    for (const [title, list] of units) { if (!list.length) continue; want.push('h:' + title); list.forEach(u => want.push(u.id)); }
    const order = want.join(',');
    if (box.dataset.order !== order) {                       // only rebuild when units come or go, so clicks land
      box.innerHTML = ''; rosterEls.clear();
      for (const [title, list] of units) {
        if (!list.length) continue;
        const h = document.createElement('div'); h.className = 'sub'; h.textContent = title; box.appendChild(h);
        for (const u of list) {
          const el = document.createElement('button'); el.type = 'button'; el.className = 'unit'; el.dataset.id = u.id;
          el.innerHTML = '<span class="top"><span class="nm"></span><span class="n"></span><span class="gp" title="Group key"></span></span><span class="bar"><i></i></span><span class="st"></span><span class="wn"></span>';
          box.appendChild(el); rosterEls.set(u.id, el);
        }
      }
      box.dataset.order = order;
    }
    for (const [, list] of units) for (const u of list) {
      const el = rosterEls.get(u.id); if (!el) continue;
      let n, frac, st;
      if (u.gun) { n = Math.ceil(u.hp) + ' hp'; frac = u.hp / C.GUN_HP; st = gunState(u) + (u.state === 'deployed' ? ' · ' + Math.floor(u.ammo) + ' shells' : ''); }
      else if (u.plane) { const max = (u.kind === 'scout' ? C.SCOUT : C.FIGHTER).hp; n = Math.ceil(u.hp) + ' hp'; frac = u.hp / max; st = planeState(u); }
      else {
        const det = Sim.detOf(sim, u), tot = u.dots.length + (det ? det.dots.length : 0);
        n = men(tot); frac = tot / C.MAX_ARMY;
        st = (det ? 'Half charging · ' : '') + stateText(u) + (u.hgt > 0.25 ? ' · ▲ hill' : '');
        const q = queue.get(u.id); if (q && q.length) st += ' · ' + q.length + (q.length === 1 ? ' stop' : ' stops') + ' to go';
      }
      const ws = warningsOf(u), wn = ws.map(x => '<span class="' + (x[2] === 'bad' ? '' : 'mild') + '">' + x[1] + '</span>').join('');
      const set = (sel, v, prop) => { const c = el.querySelector(sel); if (c[prop || 'textContent'] !== v) c[prop || 'textContent'] = v; };
      set('.nm', u.name); set('.n', n); set('.st', st); set('.wn', wn, 'innerHTML'); set('.gp', groupOf(u.id));
      const bw = Math.round(Math.max(0, Math.min(1, frac)) * 100) + '%'; const bar = el.querySelector('.bar i'); if (bar.style.width !== bw) bar.style.width = bw;
      el.classList.toggle('sel', selected.has(u.id));
      el.classList.toggle('danger', ws.some(x => x[2] === 'bad'));
      el.title = st;
    }
  }

  /* ---------- HUD ---------- */
  function refreshBar() {
    // The enemy's side of the bar counts only what you can see through the fog right now, never their true total.
    const b = Sim.strength(sim, 0), over = sim.winner !== null;
    const r = over ? Sim.strength(sim, 1) : sim.armies.reduce((n, a) => n + (a.alive && a.side !== 0 && spot.has(a.id) ? a.dots.length : 0), 0);
    const tell = over || showEnemyNumbers;
    $('blueMen').textContent = men(b); $('redMen').textContent = !tell ? '?' : over ? men(r) : r ? men(r) + ' in sight' : 'none in sight';
    $('redMen').title = over ? '' : tell ? 'Enemy troops you can see right now. The rest are hidden in the fog.' : 'Tick "Enemy numbers" to count the enemy troops you can see.';
    $('balance').style.setProperty('--blue', (tell && r ? b / (b + r) * 100 : 50) + '%');
    $('balance').style.opacity = tell && r ? 1 : 0.45;
    const t = Math.floor(sim.time);
    $('clock').textContent = Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
    const wait = Math.max(0, Math.ceil(sim.nextReinf - sim.time)), open = sim.roadsOpen[0];
    const shortOf = sim.armies.filter(a => a.alive && a.side === 0 && !a.parent && a.roads && a.roads.length < sim.roads.length).length;
    $('supply').textContent = 'Reinforcements in ' + wait + ' s · ' + (shortOf ? shortOf + (shortOf === 1 ? ' army has' : ' armies have') + ' roads cut' : (sim.roads.length === 1 ? 'the road is open' : (sim.roads.length === 2 ? 'both' : 'all ' + sim.roads.length) + ' roads open'));
    $('supply').classList.toggle('warn', shortOf > 0);
    const pts = Math.floor(sim.points[0]);
    $('points').textContent = pts.toLocaleString('en-US');
    const any = STORE.some(s => !Sim.cantBuy(sim, 0, s.item));
    $('storeBtn').classList.toggle('ready', any);
    refreshStore();
    $('pause').textContent = paused ? 'Resume' : 'Pause';
    $('pause').setAttribute('aria-pressed', paused);
    document.querySelectorAll('[data-speed]').forEach(el => el.setAttribute('aria-pressed', Number(el.dataset.speed) === speedIdx));
  }

  function selArmies() {
    // An assault party that has rejoined its army hands the selection back to that army.
    for (const id of [...selected]) { const a = sim.armies.find(o => o.id === id); if (a && !a.alive && a.mergedInto) { selected.delete(id); selected.add(a.mergedInto); } }
    return sim.armies.filter(a => a.alive && selected.has(a.id));
  }

  // Your batteries in the selection, and the battery (or enemy battery) under a point on the map.
  function selPlanes() { return sim.planes.filter(p => p.alive && p.side === 0 && selected.has(p.id)); }
  function planeAt(wx, wy, side) {
    let best = null, bd = Math.max(22, 18 / cam.scale) ** 2;
    for (const p of sim.planes) if (p.alive && p.side === (side || 0) && (p.side === 0 || spot.has(p.id))) { const q = (p.x - wx) ** 2 + (p.y - wy) ** 2; if (q < bd) { bd = q; best = p; } }
    return best;
  }
  function planePanel(p, foe) {
    const max = (p.kind === 'scout' ? C.SCOUT : C.FIGHTER).hp;
    $('pTitle').textContent = (foe ? 'Enemy ' : '') + p.name;
    $('pBody').innerHTML = (p.kind === 'scout' ? 'Scout: sees far, takes pot shots at aircraft' : 'Fighter: hunts enemy aircraft') + ' · health <b>' + Math.ceil(p.hp) + '</b> / ' + max + ' · ' + planeState(p) +
      (p.hit ? ' · <span class="warn">under fire</span>' : '');
  }
  function selGuns() { return sim.guns.filter(g => g.alive && g.side === 0 && selected.has(g.id)); }
  function gunAt(wx, wy, side) {
    let best = null, bd = Math.max(18, 16 / cam.scale) ** 2;
    for (const g of sim.guns) if (g.alive && g.side === (side || 0) && shown(g)) { const q = (g.x - wx) ** 2 + (g.y - wy) ** 2; if (q < bd) { bd = q; best = g; } }
    return best;
  }
  const gunState = g => g.state === 'setup' ? 'Unlimbering, ready in ' + Math.ceil(g.t) + ' s' : g.state === 'packing' ? 'Limbering up, can move in ' + Math.ceil(g.t) + ' s'
    : g.state === 'deployed' ? (g.firing ? 'Deployed, firing' : 'Deployed, nothing in reach') : g.order ? (g.order.deploy ? 'Marching to deploy' : 'On the march') : 'Limbered';
  function gunTargetText(g) {
    const t = g.aim || (g.state === 'deployed' && g.target);
    if (!t) return '';
    const who = t.gun != null ? sim.guns.find(o => o.id === t.gun) : t.army != null ? sim.armies.find(o => o.id === t.army) : null;
    const name = who ? (who.side === g.side ? 'your ' : 'enemy ') + who.name : 'a spot on the map';
    return (g.aim ? ' · ordered to shell ' : ' · shelling ') + name;
  }
  function gunPanel(g, foe) {
    $('pTitle').textContent = (foe ? 'Enemy ' : '') + g.name;
    $('pBody').innerHTML = 'Artillery · health <b>' + Math.ceil(g.hp) + '</b> / ' + C.GUN_HP + (g.hp < C.GUN_HP ? ' (fires ' + Math.round(C.GUN_RELOAD / Sim.gunReload(g) * 100) + '% as fast)' : '') + ' · ' + gunState(g) + gunTargetText(g) +
      (foe ? '' : ' · shells <b>' + Math.floor(g.ammo) + '</b> / ' + C.GUN_AMMO + (g.supply < 1 ? ' · <span class="warn">' + (g.supply === 0 ? 'no shells getting through: supply roads cut' : 'supply roads partly cut') + '</span>' : '') +
        (g.ammo < 1 ? ' · <span class="warn">out of shells</span>' : '') +
        (g.state === 'deployed' ? ' · ranging in ' + Math.round(Math.min(1, g.laid / C.GUN_ZERO_TIME) * 100) + '%' : '')) +
      (g.underFire ? ' · <span class="warn">under rifle fire</span>' : sim.time - (g.shelled || -99) < 5 ? ' · <span class="warn">under shellfire</span>' : '') +
      (foe ? '' : ' · range ' + C.GUN_MIN + ' to ' + C.GUN_RANGE);
  }

  function refreshPanel() {
    const list = selArmies();
    const panel = $('panel');
    const guns = selGuns(), planes = selPlanes();
    $('aActions').hidden = !planes.length;
    if (planes.length) offIf($('aHome'), planes.every(p => p.state !== 'air') ? 'Already landed or on the way home.' : '');
    if (!list.length && !guns.length && planes.length) {
      $('panel').classList.remove('enemy'); $('gActions').hidden = true;
      if (planes.length === 1) planePanel(planes[0]);
      else { $('pTitle').textContent = planes.length + ' aircraft selected'; $('pBody').innerHTML = planes.map(p => p.name + ': ' + planeState(p)).join(' · '); }
      $('pActions').hidden = true; $('pTip').hidden = true; $('hint').hidden = !armed; return;
    }
    const foePlane = !list.length && !guns.length && inspected ? sim.planes.find(p => p.id === inspected && p.alive && spot.has(p.id)) : null;
    if (foePlane) { $('panel').classList.add('enemy'); planePanel(foePlane, true); $('pActions').hidden = true; $('gActions').hidden = true; $('pTip').hidden = true; $('hint').hidden = true; return; }
    $('gActions').hidden = !guns.length;
    if (guns.length) {
      const allUp = guns.every(g => g.state === 'deployed' || g.state === 'setup');
      $('gDeploy').textContent = allUp ? 'Limber up (E)' : 'Deploy here (E)';
      offIf($('gDeploy'), guns.every(g => g.state === 'packing') ? 'Already limbering up.' : '');
      $('gFire').hidden = $('gFree').hidden = !guns.some(g => g.state === 'deployed' || g.state === 'setup');
      offIf($('gFree'), !guns.some(g => g.aim) ? 'The guns already pick their own targets.' : '');
    }
    if (!list.length && guns.length) {
      $('panel').classList.remove('enemy');
      if (guns.length === 1) gunPanel(guns[0]);
      else { $('pTitle').textContent = guns.length + ' batteries selected'; $('pBody').innerHTML = guns.map(g => g.name.replace(' Battery', '') + ': ' + gunState(g).toLowerCase()).join(' · '); }
      $('pActions').hidden = true; $('pTip').hidden = true; $('hint').hidden = !armed; return;
    }
    const foeGun = !list.length && inspected ? sim.guns.find(g => g.id === inspected && g.alive && spot.has(g.id)) : null;
    if (foeGun) { $('panel').classList.add('enemy'); gunPanel(foeGun, true); $('pActions').hidden = true; $('pTip').hidden = true; $('hint').hidden = true; if (armed) arm(null); return; }
    const foe = !list.length && inspected ? sim.armies.find(a => a.id === inspected && a.alive && spot.has(a.id)) : null;
    $('panel').classList.toggle('enemy', !!foe);
    if (foe) {
      $('pTitle').textContent = 'Enemy ' + foe.name;
      $('pBody').innerHTML = (showEnemyNumbers ? '<b>' + men(foe.dots.length) + '</b> troops · ' : 'Strength unknown: judge it by the dots, or tick Enemy numbers · ') + stateText(foe) +
        (foe.charge ? ' · charge morale <b>' + Math.round(foe.charge.morale * 100) + '%</b>' : '') + (foe.firing && foe.near ? ' · firing on your ' + foe.near.name : '');
      $('pActions').hidden = true; $('pTip').hidden = true; $('hint').hidden = true; if (armed) arm(null); return;
    }
    if (!list.length) {
      $('pTitle').textContent = 'No army selected';
      $('pBody').textContent = 'Click one of your blue armies, or drag a box around several.';
      $('pActions').hidden = true; $('pTip').hidden = true; $('hint').hidden = false; if (armed) arm(null); return;
    }
    $('pActions').hidden = false;
    if (list.length === 1) {
      const a = list[0];
      $('pTitle').textContent = a.name;
      $('pBody').innerHTML = '<b>' + men(a.dots.length) + '</b> / ' + men(C.MAX_ARMY) + ' troops' + ' · ' + stateText(a) +
        (a.rear ? ' · <span class="warn">hit from the rear</span>' : a.flanked ? ' · <span class="warn">flanked</span>' : '') +
        (a.charge ? ' · charge morale <b>' + Math.round(a.charge.morale * 100) + '%</b>' : '') +
        (Sim.detOf(sim, a) ? ' · half the army is out on a charge (morale <b>' + Math.round(Sim.detOf(sim, a).charge.morale * 100) + '%</b>)' : '') +
        (a.entrenched && a.trench < 0.95 ? ' · <span class="warn">trench wrecked to ' + Math.round(a.trench * 100) + '%</span>' : '') +
        (a.short > 0 ? ' · <span class="warn">losing men to short supply</span>' : '') +
        (a.firing && a.targets && a.targets.length > 1 ? ' · firing on ' + a.targets.length + ' enemy armies' : a.firing && a.near ? ' · firing on enemy ' + a.near.name : '') +
        (a.roads && a.roads.length < sim.roads.length ? ' · <span class="warn">supply ' + a.roads.length + ' of ' + sim.roads.length + ' roads</span>' : '') +
        (a.hgt > 0.25 ? ' · on high ground (' + Math.round(a.hgt * 120 / 5) * 5 + ' m): more range and cover against anyone lower' + (a.entrenched ? ', more again dug in' : '') : '') +
        (a.entrenched || a.digging || a.charge ? '' : ' · speed ' + Math.round(Sim.speedOf(a.dots.length) * (a.order ? a.pace || 1 : 1)) + (a.order && a.pace > 1.2 ? ' (on a road)' : a.order && a.pace < 0.85 ? ' (uphill)' : ''));
    } else {
      const n = list.reduce((s, a) => s + a.dots.length, 0);
      $('pTitle').textContent = list.length + ' armies selected';
      $('pBody').innerHTML = '<b>' + men(n) + '</b> troops · ' + list.map(a => a.name.replace(' Army', '')).join(', ');
    }
    if (guns.length) $('pBody').innerHTML += ' · with ' + guns.length + (guns.length === 1 ? ' battery' : ' batteries');
    const allIn = list.every(a => a.entrenched), anyDig = list.some(a => a.digging);
    $('marchDig').hidden = list.every(a => a.entrenched || a.charge);
    $('bend').hidden = !list.some(a => a.bend && a.leaving <= 0);
    $('pTip').hidden = !handleArmy();
    $('hint').hidden = !armed;
    $('connect').hidden = $('drawShape').hidden = !handleArmy();
    const charging = list.some(a => a.charge || Sim.detOf(sim, a));
    const canGo = list.some(a => a.mode === 'line' && a.leaving <= 0 && !a.parent && a.near && a.nearDist < C.CHARGE_RANGE);
    $('charge').hidden = false;
    const waits = list.filter(a => a.mode === 'line' && !a.parent).map(a => Sim.chargeWait(sim, a)), wait = waits.length ? Math.min(...waits) : 0;
    $('charge').textContent = charging ? 'Fall back (T)' : wait > 0 && canGo ? 'Reorganising ' + Math.ceil(wait) + ' s' : 'Over the top (T)';
    offIf($('charge'), charging ? '' : !list.some(a => a.mode === 'line') ? 'Deploy or dig in first: an army in column cannot charge.'
      : !canGo ? 'No enemy within reach (' + C.CHARGE_RANGE + '). Get closer first.' : wait > 0 ? 'Still reorganising after the last charge: ready in ' + Math.ceil(wait) + ' s.' : '');
    $('charge').dataset.tip = charging ? 'Call the chargers back to their own line.' : 'Half the army leaves the line and charges the nearest enemy. Heavy losses crossing open ground; the other half holds the trench.';
    $('entrench').hidden = $('halt').hidden = list.every(a => a.charge);
    $('entrench').textContent = allIn ? 'Leave trench (E)' : anyDig && list.length === 1 ? 'Stop digging (E)' : 'Entrench (E)';
  }

  // Grey a button out but keep it hoverable, so its tip can say why it cannot be used.
  function offIf(el, why) {
    if (why) { el.setAttribute('aria-disabled', 'true'); el.dataset.why = why; }
    else { el.removeAttribute('aria-disabled'); delete el.dataset.why; }
  }
  function toast(text, cls) {
    toasts.push({ text, cls, until: performance.now() + 4500 });
    renderToasts();
  }
  function renderToasts() {
    const now = performance.now();
    while (toasts.length && toasts[0].until < now) toasts.shift();
    const el = $('toasts');
    const html = toasts.slice(-3).map(t => '<div class="toast ' + (t.cls || '') + '">' + t.text + '</div>').join('');
    if (el.innerHTML !== html) el.innerHTML = html;
  }

  /* ---------- commands from the player ---------- */
  function moveGuns(wx, wy, deploy) {
    const gl = selGuns(); if (!gl.length) return;
    let cx = 0, cy = 0; gl.forEach(g => { cx += g.x; cy += g.y; }); cx /= gl.length; cy /= gl.length;
    const packing = gl.filter(g => g.state !== 'limbered').length;
    for (const g of gl) Sim.gunMove(sim, g, wx + (g.x - cx) * 0.6, wy + (g.y - cy) * 0.6, deploy);
    if (packing) toast((packing === 1 && gl.length === 1 ? gl[0].name + ' limbers up' : packing + ' batteries limber up') + ' first. That takes ' + C.GUN_TEARDOWN + ' seconds.');
  }
  // foe: the enemy unit that was right clicked, if any; the march becomes an attack on it.
  function cmdMove(wx, wy, digIn, skipGuns, foe) {
    if (!skipGuns) moveGuns(wx, wy, digIn);
    selPlanes().forEach((p, i) => Sim.planeTo(sim, p, wx + i * 60, wy + i * 40));
    const list = selArmies();
    if (!list.length) { if ((!skipGuns && selGuns().length) || selPlanes().length) mark(digIn ? 'dig' : 'move', wx, wy); refreshPanel(); return; }
    let cx = 0, cy = 0; list.forEach(a => { cx += a.x; cy += a.y; }); cx /= list.length; cy /= list.length;
    let blocked = 0;
    for (const a of list) {
      queue.delete(a.id);
      // Attacking: every army heads for the enemy itself, not a spot offset like a march in formation.
      const tx = foe ? wx + (a.x - cx) * 0.3 : wx + (a.x - cx), ty = foe ? wy + (a.y - cy) * 0.3 : wy + (a.y - cy);
      const ok = Sim.orderMove(sim, a, tx, ty, digIn);
      if (!ok) blocked++;
      else if (foe && a.order) attackOrders.add(a.order);
    }
    if (blocked === list.length && !list.some(a => a.charge)) mark('no', wx, wy);
    else mark(foe ? 'attack' : digIn ? 'dig' : 'move', wx, wy, foe);
    if (blocked && !list.some(a => a.charge)) toast(blocked === 1 && list.length === 1 ? list[0].name + ' is entrenched and cannot move. Leave the trenches first.' : blocked + ' entrenched ' + (blocked === 1 ? 'army' : 'armies') + ' stayed put. Leave the trenches first.');
    refreshPanel();
  }
  // Shift + right click: add a stop after the current march (or start one).
  function cmdWaypoint(wx, wy, digIn) {
    const list = selArmies().filter(a => !a.entrenched && !a.charge && a.leaving <= 0);
    if (!list.length) { cmdMove(wx, wy, digIn); return; }
    let cx = 0, cy = 0; list.forEach(a => { cx += a.x; cy += a.y; }); cx /= list.length; cy /= list.length;
    for (const a of list) {
      const x = wx + (a.x - cx), y = wy + (a.y - cy);
      const q = queue.get(a.id) || [];
      if (!a.order && !q.length) Sim.orderMove(sim, a, x, y, digIn);
      else {
        if (q.length && q[q.length - 1].dig) q[q.length - 1].dig = false;   // only the last stop can be a dig-in
        q.push({ x, y, dig: !!digIn }); queue.set(a.id, q);
        if (a.order) a.order.entrench = false;
      }
    }
    mark('way', wx, wy); refreshPanel();
  }
  // Walk each army on to its next stop when it arrives; contact with the enemy drops the rest of the route.
  function runQueues() {
    for (const [id, q] of queue) {
      const a = sim.armies.find(o => o.id === id);
      if (!a || !a.alive || a.charge || a.entrenched || a.digging || !q.length) { queue.delete(id); continue; }
      if (a.order) continue;
      if (a.firing || (a.near && a.nearDist < C.RELEASE)) { queue.delete(id); addLog(0, 'your ' + a.name + ' met the enemy and dropped the rest of its route', { cls: '', x: a.x, y: a.y }); continue; }
      const w = q.shift();
      Sim.orderMove(sim, a, w.x, w.y, w.dig);
      if (!q.length) queue.delete(id);
    }
  }
  function cmdEntrench() {
    const gl = selGuns();
    selArmies().forEach(a => queue.delete(a.id));
    if (gl.length) {
      const allUp = gl.every(g => g.state === 'deployed' || g.state === 'setup');
      gl.forEach(g => allUp ? Sim.gunPack(sim, g) : Sim.gunDeploy(sim, g));
    }
    const list = selArmies(); if (!list.length) { refreshPanel(); return; }
    const allIn = list.every(a => a.entrenched);
    for (const a of list) {
      if (allIn) Sim.entrench(sim, a);
      else if (list.length === 1 || (!a.entrenched && !a.digging)) Sim.entrench(sim, a);
    }
    refreshPanel();
  }
  function cmdBend() { selArmies().forEach(a => Sim.bendToEnemy(sim, a)); refreshPanel(); }
  const ARM_HINT = {
    dig: 'Click the map where the army should march and dig in · the gold line shows where the trench will go · Esc cancels',
    connect: 'Click the friendly trench to connect this one to · Esc cancels',
    draw: 'Drag along the map to draw the shape of the trench · Esc cancels',
    fire: 'Click an enemy army, an enemy battery or a spot on the map for the guns to shell · Esc cancels'
  };
  const ARM_TITLE = { dig: 'MARCH & DIG', connect: 'CONNECT', draw: 'DRAW TRENCH', fire: 'PICK A TARGET' };
  function refreshBanner() {
    const el = $('banner'); let html = '', cls = '';
    if (armed) html = '<b>' + ARM_TITLE[armed] + '</b>' + ARM_HINT[armed];
    else if (started && paused && $('intro').hidden && $('end').hidden) { html = '<b>PAUSED</b>Space or Resume to carry on · you can still give orders'; cls = 'paused'; }
    if (el.innerHTML !== html) el.innerHTML = html;
    el.hidden = !html; el.className = cls;
  }
  function arm(mode) {
    if (mode && !selArmies().length && !selGuns().length) mode = null;
    if (mode === 'fire' && !selGuns().some(g => g.state === 'deployed' || g.state === 'setup')) mode = null;
    if (mode === armed) mode = null;                      // pressing the same button again cancels
    armed = mode;
    $('marchDig').setAttribute('aria-pressed', armed === 'dig');
    $('gMarch').setAttribute('aria-pressed', armed === 'dig'); $('gFire').setAttribute('aria-pressed', armed === 'fire');
    $('connect').setAttribute('aria-pressed', armed === 'connect');
    $('drawShape').setAttribute('aria-pressed', armed === 'draw');
    canvas.style.cursor = armed ? 'cell' : '';
    $('hint').textContent = armed ? ARM_HINT[armed] : HINT;
    refreshBanner();
  }
  function cmdCharge() {
    const list = selArmies(); if (!list.length) return;
    const charging = list.filter(a => a.charge || Sim.detOf(sim, a));
    if (charging.length) charging.forEach(a => Sim.fallBack(sim, a));
    else {
      let sent = 0; list.forEach(a => { if (Sim.charge(sim, a)) sent++; });
      if (!sent) toast(list.some(a => Sim.chargeWait(sim, a) > 0) ? 'That army is still reorganising after its last charge. It needs a minute between charges.' : 'That army cannot charge now. It must be deployed or dug in, with an enemy in sight and no charge already under way.');
    }
    refreshPanel();
  }
  const NO_SHAPE = 'The trench cannot go there. It would come too close to the enemy, turn its back on its front, or leave the map.';
  // Turn a freehand stroke into the trench's shape. The stretch of trench the stroke runs along is replaced
  // by the stroke; a stroke that carries on past an end of the trench extends it that way.
  function applyStroke(a, pts) {
    const fx = Math.cos(a.facing), fy = Math.sin(a.facing), front = a.depth / 2 + 7;
    const lat = p => -(p.x - a.x) * fy + (p.y - a.y) * fx;
    let st = pts.map(p => ({ x: p.x - fx * front, y: p.y - fy * front }));
    if (lat(st[st.length - 1]) < lat(st[0])) st.reverse();
    const thin = [st[0]];
    for (const p of st) { const l = thin[thin.length - 1]; if (Math.hypot(p.x - l.x, p.y - l.y) >= 35) thin.push(p); }
    if (thin.length < 2) { toast('Draw along the length of the trench to reshape it.'); return; }
    const lo = Math.min(...thin.map(lat)), hi = Math.max(...thin.map(lat));
    const own = a.bend.map((v, k) => { const c = handlePos(a, k, a.bend); return { x: c.x - fx * front, y: c.y - fy * front }; });
    const shape = own.filter(p => lat(p) < lo - 30).concat(thin, own.filter(p => lat(p) > hi + 30));
    if (!Sim.shapeTo(sim, a, shape)) toast(NO_SHAPE);
  }
  function cmdHalt() { selArmies().forEach(a => { Sim.halt(sim, a); queue.delete(a.id); }); selGuns().forEach(g => { g.order = null; g.next = null; }); refreshPanel(); }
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
  function cmdHome() { selPlanes().forEach(p => Sim.planeHome(sim, p)); refreshPanel(); }
  // Point the selected deployed batteries at an enemy army, an enemy battery or a spot on the map.
  function cmdFire(wx, wy) {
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
  function cmdFreeFire() { selGuns().forEach(g => Sim.gunTarget(sim, g, null)); refreshPanel(); }

  function armyAt(wx, wy, side) {
    let best = null, bd = (18 / cam.scale) ** 2;
    for (const a of sim.armies) if (a.alive && a.side === (side || 0) && shown(a)) {
      for (const d of a.dots) { const q = (d.x - wx) ** 2 + (d.y - wy) ** 2; if (q < bd) { bd = q; best = a; } }
    }
    return best;
  }

  /* ---------- pointer input ---------- */
  let drag = null, hover = null;      // hover: where the mouse is on the map, for the dig preview
  const pointers = new Map();
  let pinch = null;
  const local = e => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };

  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('pointerdown', e => {
    if (!started) return;
    canvas.setPointerCapture(e.pointerId);
    const p = local(e);
    pointers.set(e.pointerId, p);
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) }; drag = null; return;
    }
    drag = { sx: p.x, sy: p.y, cx: p.x, cy: p.y, button: e.button, touch: e.pointerType !== 'mouse', moved: false, box: false, shift: e.shiftKey, alt: e.altKey, camx: cam.x, camy: cam.y, handle: null };
    const ha = handleArmy();
    if (ha && armed === 'draw' && e.button === 0) { drag.stroke = [toWorld(p.x, p.y)]; drag.army = ha; return; }
    if (ha && e.button === 0) {
      const grab = drag.touch ? 22 : 12;
      for (let k = 0; k < ha.bend.length; k++) {
        const h = handlePos(ha, k, ha.bend), q = toScreen(h.x, h.y);
        if (Math.hypot(q.x - p.x, q.y - p.y) < grab) {
          // Work on the points of the trench's own line; the handles are drawn a little in front of it.
          const front = ha.depth / 2 + 7; drag.off = { x: Math.cos(ha.facing) * front, y: Math.sin(ha.facing) * front };
          drag.handle = k; drag.army = ha; drag.geom = null;
          drag.pts = ha.bend.map((v, j) => { const c = handlePos(ha, j, ha.bend); return { x: c.x - drag.off.x, y: c.y - drag.off.y }; });
          break;
        }
      }
    }
  });
  canvas.addEventListener('pointerleave', () => { hover = null; });
  canvas.addEventListener('pointermove', e => {
    const p = local(e);
    hover = e.pointerType === 'touch' ? null : toWorld(p.x, p.y);
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, p);
    if (pinch && pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch.d > 0) zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, d / pinch.d);
      pinch.d = d; return;
    }
    if (!drag) return;
    drag.cx = p.x; drag.cy = p.y;
    if (!drag.moved && Math.hypot(p.x - drag.sx, p.y - drag.sy) > 6) drag.moved = true;
    if (drag.stroke) { drag.stroke.push(toWorld(p.x, p.y)); return; }
    if (drag.handle != null) {
      const w = toWorld(p.x, p.y);
      drag.pts[drag.handle] = { x: w.x - drag.off.x, y: w.y - drag.off.y };      // any direction
      drag.geom = Sim.shapeTo(sim, drag.army, drag.pts, true);
      return;
    }
    if (drag.moved) {
      if (drag.touch || drag.button !== 0) {
        cam.x = drag.camx - (p.x - drag.sx) / cam.scale; cam.y = drag.camy - (p.y - drag.sy) / cam.scale; clampCam();
      } else drag.box = true;
    }
  });
  const endPointer = e => {
    pointers.delete(e.pointerId);
    if (pinch) { if (pointers.size < 2) pinch = null; drag = null; return; }
    if (!drag) return;
    const d = drag; drag = null;
    const w = toWorld(d.cx, d.cy);
    if (d.handle != null) { if (d.moved && d.army.alive && !Sim.shapeTo(sim, d.army, d.pts)) toast(NO_SHAPE); refreshPanel(); return; }
    if (d.stroke) { if (d.stroke.length > 2 && d.army.alive) applyStroke(d.army, d.stroke); arm(null); refreshPanel(); return; }
    if (d.box) {
      const a = toWorld(Math.min(d.sx, d.cx), Math.min(d.sy, d.cy)), b = toWorld(Math.max(d.sx, d.cx), Math.max(d.sy, d.cy));
      if (!d.shift) selected.clear();
      for (const arm of sim.armies) if (arm.alive && arm.side === 0 && arm.dots.some(q => q.x >= a.x && q.x <= b.x && q.y >= a.y && q.y <= b.y)) selected.add(arm.id);
      for (const g of sim.guns) if (g.alive && g.side === 0 && g.x >= a.x && g.x <= b.x && g.y >= a.y && g.y <= b.y) selected.add(g.id);
      for (const p of sim.planes) if (p.alive && p.side === 0 && p.state !== 'landed' && p.x >= a.x && p.x <= b.x && p.y >= a.y && p.y <= b.y) selected.add(p.id);
      refreshPanel(); return;
    }
    if (d.moved) return;                                    // it was a pan
    if (armed === 'fire' && (d.button === 0 || d.button === 2)) { cmdFire(w.x, w.y); arm(null); return; }
    if (armed === 'dig' && (d.button === 0 || d.button === 2)) { cmdMove(w.x, w.y, true); arm(null); return; }
    if (!$('store').hidden && d.button === 0) toggleStore(false);
    if (armed === 'connect' && d.button === 0) {
      const a = selArmies()[0], b = armyAt(w.x, w.y);
      if (a && b && b !== a) { if (!Sim.connect(sim, a, b)) toast('Those two trenches cannot be joined. Both must be dug in, with their ends within reach of each other.'); }
      else toast('Click another of your dug-in armies to connect to it.');
      arm(null); refreshPanel(); return;
    }
    if (d.button === 2) {
      if (d.shift) { cmdWaypoint(w.x, w.y, d.alt); return; }
      // Right click on an enemy with deployed guns selected: shell it, don't move the guns.
      const foe = armyAt(w.x, w.y, 1) || gunAt(w.x, w.y, 1);
      const onFoe = selGuns().some(g => g.state === 'deployed' || g.state === 'setup') && foe;
      if (onFoe) cmdFire(w.x, w.y);
      if (onFoe && !selArmies().length) { refreshPanel(); return; }
      cmdMove(w.x, w.y, d.alt, !!onFoe, foe && !d.alt ? foe : null); return;
    }
    if (d.button !== 0) return;
    const hit = planeAt(w.x, w.y, 0) || armyAt(w.x, w.y) || gunAt(w.x, w.y, 0);
    if (hit) {
      if (d.shift) { selected.has(hit.id) ? selected.delete(hit.id) : selected.add(hit.id); }
      else { selected.clear(); selected.add(hit.id); }
      inspected = null;
    } else {
      const foe = planeAt(w.x, w.y, 1) || armyAt(w.x, w.y, 1) || gunAt(w.x, w.y, 1);
      if (foe) { inspected = foe.id; if (!d.shift) selected.clear(); refreshPanel(); return; }
      if (d.touch && selected.size) { cmdMove(w.x, w.y); return; }
      inspected = null;
      if (!d.shift) selected.clear();
    }
    refreshPanel();
  };
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);
  canvas.addEventListener('wheel', e => { e.preventDefault(); const p = local(e); zoomAt(p.x, p.y, Math.exp(-e.deltaY * 0.0015)); }, { passive: false });

  /* ---------- buttons and keys ---------- */
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('button[aria-disabled="true"]');
    if (b) { e.stopImmediatePropagation(); e.preventDefault(); if (b.dataset.why) toast(b.dataset.why); }
  }, true);
  // Hover tips: what a button does, and why it is greyed out.
  let tipEl = null;
  function showTip(el) {
    const tip = $('tip'); tipEl = el;
    if (!el) { tip.hidden = true; return; }
    tip.innerHTML = ''; tip.appendChild(document.createTextNode(el.dataset.tip));
    if (el.dataset.why) { const w = document.createElement('span'); w.className = 'why'; w.textContent = el.dataset.why; tip.appendChild(w); }
    tip.hidden = false;
    const r = el.getBoundingClientRect(), t = tip.getBoundingClientRect();
    let x = Math.max(6, Math.min(window.innerWidth - t.width - 6, r.left + r.width / 2 - t.width / 2));
    let y = r.top - t.height - 8; if (y < 6) y = r.bottom + 8;
    tip.style.left = x + 'px'; tip.style.top = y + 'px';
  }
  document.addEventListener('pointerover', e => { if (e.pointerType === 'touch') return; const el = e.target.closest && e.target.closest('[data-tip]'); if (el !== tipEl) showTip(el); });
  document.addEventListener('pointerdown', () => showTip(null));
  // Keep a tip in step with the button under it (the reason can change while you hover).
  setInterval(() => { if (tipEl) { if (!tipEl.isConnected || tipEl.offsetParent === null) showTip(null); else showTip(tipEl); } }, 400);
  $('roster').addEventListener('click', e => {
    const el = e.target.closest('.unit'); if (!el || !started) return;
    const id = Number(el.dataset.id), now = performance.now();
    const u = [...sim.armies, ...sim.guns, ...sim.planes].find(o => o.id === id); if (!u) return;
    if (e.shiftKey) { selected.has(id) ? selected.delete(id) : selected.add(id); }
    else { selected.clear(); selected.add(id); }
    inspected = null;
    if (el.dataset.last && now - Number(el.dataset.last) < 400) findUnit(u);
    el.dataset.last = now;
    refreshPanel(); refreshRoster(); el.blur();
  });
  $('roster').addEventListener('dblclick', e => e.preventDefault());
  $('hangar').addEventListener('click', e => {
    const el = e.target.closest('.tile'); if (!el || !started) return;
    const p = sim.planes.find(o => o.id === Number(el.dataset.id) && o.alive); if (!p) return;
    if (p.state === 'landed' && !p.next) { const at = launchSpot(); Sim.planeTo(sim, p, at.x, at.y); toast(p.name + (p.state === 'landed' ? ' will launch when repaired' : ' is taking off'), 'blue'); }
    if (!e.shiftKey) selected.clear();
    selected.add(p.id); inspected = null;
    refreshPanel(); refreshRoster(); el.blur();
  });
  $('log').addEventListener('click', e => { const li = e.target.closest('li[data-x]'); if (li) { centreOn(Number(li.dataset.x), Number(li.dataset.y)); mark('way', Number(li.dataset.x), Number(li.dataset.y)); } });
  function toggleKeys(open) {
    const el = $('keys'); el.hidden = open === undefined ? !el.hidden : !open;
    $('keysBtn').setAttribute('aria-expanded', !el.hidden);
    if (!el.hidden) toggleStore(false);
  }
  $('keysBtn').addEventListener('click', () => toggleKeys());
  $('keysClose').addEventListener('click', () => toggleKeys(false));
  function setSpeed(i) { speedIdx = Math.max(0, Math.min(SPEEDS.length - 1, i)); refreshBar(); }
  function setPaused(v) { paused = v; refreshBar(); refreshBanner(); }
  // A battle always opens paused, so the player can look the field over first. Back from the help, it carries on.
  function start() { const first = !started; started = true; $('intro').hidden = true; setPaused(first ? true : false); canvas.focus(); }
  $('start').addEventListener('click', start);
  $('pause').addEventListener('click', () => { if (started) setPaused(!paused); });
  document.querySelectorAll('[data-speed]').forEach(el => el.addEventListener('click', () => { speedIdx = Number(el.dataset.speed); refreshBar(); }));
  $('entrench').addEventListener('click', cmdEntrench);
  $('halt').addEventListener('click', cmdHalt);
  $('marchDig').addEventListener('click', () => arm('dig'));
  $('connect').addEventListener('click', () => arm('connect'));
  $('drawShape').addEventListener('click', () => arm('draw'));
  $('charge').addEventListener('click', cmdCharge);
  $('storeBtn').addEventListener('click', () => { if (started) toggleStore(); });
  $('storeClose').addEventListener('click', () => toggleStore(false));
  $('storeItems').addEventListener('click', e => { const b = e.target.closest('[data-buy]'); if (b && !b.disabled) buyItem(b.dataset.buy); });
  $('aHome').addEventListener('click', cmdHome);
  $('gDeploy').addEventListener('click', cmdEntrench);
  $('gMarch').addEventListener('click', () => arm('dig'));
  $('gFire').addEventListener('click', () => arm('fire'));
  $('gFree').addEventListener('click', cmdFreeFire);
  $('gHalt').addEventListener('click', cmdHalt);
  $('bend').addEventListener('click', cmdBend);
  $('fit').addEventListener('click', fit);
  $('help').addEventListener('click', () => { $('intro').hidden = false; $('start').textContent = started ? 'Back to the battle' : 'Begin'; setPaused(true); });
  $('again').addEventListener('click', () => { newGame(); setPaused(true); });
  $('restart').addEventListener('click', () => { newGame(); setPaused(true); });
  $('enemyNumbers').addEventListener('change', e => { showEnemyNumbers = e.target.checked; });

  const keys = new Set();
  window.addEventListener('keydown', e => {
    if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) && e.target.type !== 'checkbox') return;
    const k = e.key.toLowerCase();
    if (k === ' ') { e.preventDefault(); if (!started) start(); else if (!$('intro').hidden) start(); else setPaused(!paused); return; }
    if (!started || !$('intro').hidden) return;              // no orders from behind the help page
    const digit = /^Digit[1-9]$/.test(e.code) ? Number(e.code.slice(5)) : /^Numpad[1-9]$/.test(e.code) ? Number(e.code.slice(6)) : 0;
    if (digit && (e.shiftKey || e.ctrlKey || e.metaKey)) {
      // Save the selection as a group.
      e.preventDefault();
      const ids = [...selected].filter(id => [...sim.armies, ...sim.guns, ...sim.planes].some(u => u.id === id && u.side === 0 && u.alive));
      if (!ids.length) { groups.delete(digit); toast('Group ' + digit + ' cleared.'); }
      else { for (const set of groups.values()) ids.forEach(id => set.delete(id)); groups.set(digit, new Set(ids)); toast('Group ' + digit + ' saved: press ' + digit + ' to select it, twice to find it.'); }
      refreshRoster(); return;
    }
    if (digit) {
      const set = groups.get(digit);
      if (!set) { toast('No group ' + digit + ' yet. Select some units and press Shift + ' + digit + ' to save one.'); return; }
      const alive = [...sim.armies, ...sim.guns, ...sim.planes].filter(u => set.has(u.id) && u.alive);
      selected.clear(); alive.forEach(u => selected.add(u.id)); inspected = null;
      const now = performance.now();
      if (lastGroup.n === digit && now - lastGroup.t < 450 && alive.length) {
        let x = 0, y = 0; alive.forEach(u => { x += u.x; y += u.y; }); centreOn(x / alive.length, y / alive.length);
      }
      lastGroup = { n: digit, t: now };
      refreshPanel(); refreshRoster(); return;
    }
    if (e.key === '?' || (k === '/' && e.shiftKey)) { toggleKeys(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;         // browser shortcuts (Ctrl+R, Ctrl+F...) are not game orders
    if (e.key === '+' || e.key === '=' || e.code === 'NumpadAdd') setSpeed(speedIdx + 1);
    else if (e.key === '-' || e.key === '_' || e.code === 'NumpadSubtract') setSpeed(speedIdx - 1);
    else if (k === 'b') toggleStore();
    else if (k === 'q') cmdHome();
    else if (k === 'x') arm('fire');
    else if (k === 'e') cmdEntrench();
    else if (k === 'h') cmdHalt();
    else if (k === 'g') arm('dig');
    else if (k === 'l') { if (handleArmy()) arm('connect'); }
    else if (k === 'r') { if (handleArmy()) arm('draw'); }
    else if (k === 't') cmdCharge();
    else if (k === 'c') cmdBend();
    else if (k === 'f') fit();
    else if (k === 'escape') { if (!$('keys').hidden) toggleKeys(false); else if (!$('store').hidden) toggleStore(false); else if (armed) arm(null); else { selected.clear(); inspected = null; refreshPanel(); } }
    else if (k === 'tab') {
      e.preventDefault();
      const own = sim.armies.filter(a => a.alive && a.side === 0 && !a.parent); if (!own.length) return;
      const cur = own.findIndex(a => selected.has(a.id));
      selected.clear(); selected.add(own[(cur + 1) % own.length].id); refreshPanel(); refreshRoster();
    }
    else if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'w', 'a', 's', 'd'].includes(k)) { keys.add(k); e.preventDefault(); }
  });
  window.addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
  window.addEventListener('blur', () => keys.clear());

  /* ---------- main loop ---------- */
  const DT = 1 / 30;
  let last = performance.now(), acc = 0, hudClock = 0;
  function frame(now) {
    const real = Math.min(0.1, (now - last) / 1000); last = now;
    const pan = 700 * real / cam.scale * 0.5;
    if (keys.has('arrowleft') || keys.has('a')) cam.x -= pan;
    if (keys.has('arrowright') || keys.has('d')) cam.x += pan;
    if (keys.has('arrowup') || keys.has('w')) cam.y -= pan;
    if (keys.has('arrowdown') || keys.has('s')) cam.y += pan;
    if (keys.size) clampCam();

    if (!paused && sim.winner === null) {
      acc += real * SPEEDS[speedIdx];
      let steps = 0;
      while (acc >= DT && steps < 16) { AI.update(ai, DT); Sim.step(sim, DT); runQueues(); acc -= DT; steps++; }
      if (steps === 16) acc = 0;
      if (sim.winner !== null) endGame();
    }
    while (eventCursor < sim.events.length) logEvent(sim.events[eventCursor++]);   // also while paused: orders given then report at once
    draw(now);
    hudClock += real;
    if (hudClock > 0.2) { hudClock = 0; refreshBar(); refreshPanel(); renderToasts(); refreshRoster(); if (!paused && sim.winner === null) checkAlerts(); }
    requestAnimationFrame(frame);
  }

  function endGame() {
    const won = sim.winner === 0;
    $('endTitle').textContent = won ? 'Victory' : sim.winner === 1 ? 'Defeat' : 'Mutual ruin';
    const t = Math.floor(sim.time);
    $('endBody').textContent = (won ? 'The enemy army is destroyed. You have ' + men(Sim.strength(sim, 0)) + ' troops left standing'
      : sim.winner !== 1 ? 'Both armies are destroyed. Nobody is left standing'
      : 'Your army is destroyed. The enemy has ' + men(Sim.strength(sim, 1)) + ' troops left standing') +
      ' after ' + Math.floor(t / 60) + ' min ' + (t % 60) + ' s.';
    $('end').hidden = false; refreshBar(); refreshBanner();
  }

  new ResizeObserver(() => { resize(); if (sim) draw(performance.now()); }).observe(canvas);   // redraw at once: resizing wipes the canvas
  resize(); newGame();
  requestAnimationFrame(frame);
  window.__game = { cam, get sim() { return sim; }, start, Sim, toScreen, select: id => { selected.add(id); refreshPanel(); }, queue, groups, markers, ghosts };
})();
