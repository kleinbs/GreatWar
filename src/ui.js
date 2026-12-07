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
    vis = null; visAt = -1; spot.clear(); lastSeen.clear(); townSeen.clear(); townPlans.clear(); workSeen.clear(); smoke.length = 0; smokeAt = 0; drag = null; if (armed) arm(null);
    queue.clear(); groups.clear(); ghosts.clear(); prevSpot = new Set(); markers.length = 0; logItems.length = 0; alerts.clear(); rosterEls.clear();
    if ($('roster')) { $('roster').innerHTML = ''; delete $('roster').dataset.order; } if ($('log')) $('log').innerHTML = '';
    $('end').hidden = true; draft = null; reportsSeen = 0; trackSeen.clear(); reportHide = 0; if ($('planReport')) $('planReport').hidden = true;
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
  /* ---------- forests: trees on their own sheet, redrawn as shellfire strips them ---------- */
  const WOOD_RES = 0.5;                                    // pixels per world unit on the forest sheet
  let wood = null;
  function drawForest() {
    const f = sim.forest; if (!f) return;
    const now = performance.now();
    if (!wood || wood.f !== f) { const cv = document.createElement('canvas'); cv.width = Math.round(C.W * WOOD_RES); cv.height = Math.round(C.H * WOOD_RES); wood = { f, cv, g: cv.getContext('2d'), ver: -1, at: 0 }; }
    if (wood.ver !== f.ver && now - wood.at > 400) { paintForest(); wood.ver = f.ver; wood.at = now; }
    ctx.drawImage(wood.cv, 0, 0, C.W, C.H);
  }
  function paintForest() {
    const f = sim.forest, g = wood.g, k = WOOD_RES, st = f.st;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, wood.cv.width, wood.cv.height); g.setTransform(k, 0, 0, k, 0, 0);
    const hash = (i, j, s) => { let h = Math.imul(i * 374761393 + j * 668265263 + s * 2246822519, 1274126177); h ^= h >>> 13; h = Math.imul(h, 1103515245); return ((h >>> 8) & 65535) / 65535; };
    // The forest floor: dark green where it stands, churned brown where it has been shot away.
    for (let j = 0; j < f.ny; j++) for (let i = 0; i < f.nx; i++) {
      const o = f.d0[j * f.nx + i]; if (!o) continue;
      const d = f.d[j * f.nx + i], gone = o - d;
      g.fillStyle = 'rgba(58,92,42,' + (0.28 * d).toFixed(3) + ')'; g.fillRect(i * st, j * st, st + 0.5, st + 0.5);
      if (gone > 0.05) { g.fillStyle = 'rgba(104,84,56,' + (0.35 * gone).toFixed(3) + ')'; g.fillRect(i * st, j * st, st + 0.5, st + 0.5); }
    }
    // Trees: each square grew a fixed set of them; the thinner it is now, the fewer still stand, the rest are stumps.
    const stumps = [], shade = [], crown = [], light = [];
    for (let j = 0; j < f.ny; j++) for (let i = 0; i < f.nx; i++) {
      const o = f.d0[j * f.nx + i]; if (!o) continue;
      const d = f.d[j * f.nx + i], n = Math.max(1, Math.round(o * 2.2));
      for (let t = 0; t < n; t++) {
        const x = (i + hash(i, j, t * 3)) * st, y = (j + hash(i, j, t * 3 + 1)) * st, r = 6 + hash(i, j, t * 3 + 2) * 5;
        if (hash(j, i, t + 7) < d / o) { shade.push(x + 2, y + 2.5, r); crown.push(x, y, r); light.push(x - r * 0.3, y - r * 0.3, r * 0.45); }
        else stumps.push(x, y);
      }
    }
    const disks = (arr, col) => { g.fillStyle = col; g.beginPath(); for (let q = 0; q < arr.length; q += 3) { g.moveTo(arr[q] + arr[q + 2], arr[q + 1]); g.arc(arr[q], arr[q + 1], arr[q + 2], 0, 6.2832); } g.fill(); };
    g.fillStyle = 'rgba(70,50,30,0.85)';
    for (let q = 0; q < stumps.length; q += 2) g.fillRect(stumps[q] - 1.6, stumps[q + 1] - 1.6, 3.2, 3.2);
    disks(shade, 'rgba(30,48,22,0.35)');
    disks(crown, 'rgba(52,86,40,0.92)');
    disks(light, 'rgba(98,134,70,0.55)');
  }
  function drawTerrain() {
    if (!terrain) return;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(terrain.cv, 0, 0, C.W, C.H);
    noteMarks();
    if (marks) ctx.drawImage(marks.cv, 0, 0, C.W, C.H);               // craters sit under the contours so hill heights stay readable
    drawForest();                                                   // woods too: contours run over the trees, as on a staff map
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
      const rng = g.side === 0 ? (g.laid >= C.GUN_ZERO_TIME ? ' · ranged in' : ' · ranging ' + Math.round(g.laid / C.GUN_ZERO_TIME * 100) + '%') + (g.spotted && sim.time - (g.shotAt || -99) < 12 ? ' · scout spotting' : '') : '';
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
    // Thick woods you are not close enough to see into stay half fogged.
    for (let i = 0; i < A.length; i++) A[i] = vis.v[i] === 2 ? 0 : vis.v[i] === 1 ? (Sim.seen(vis, (i % nx + 0.5) * vis.st, (Math.floor(i / nx) + 0.5) * vis.st) ? 0 : 0.4) : 1;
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

  /* ---------- the railway, its trains and the towns ---------- */
  function drawRail() {
    const pts = sim.rail.pts, u = 1 / cam.scale;
    ctx.lineCap = 'butt';
    ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
    ctx.strokeStyle = 'rgba(60,52,40,0.55)'; ctx.lineWidth = 11; ctx.stroke();                 // the bed
    ctx.strokeStyle = 'rgba(40,34,28,0.9)'; ctx.lineWidth = 9; ctx.setLineDash([3, 9]); ctx.stroke(); ctx.setLineDash([]);   // sleepers
    ctx.strokeStyle = 'rgba(210,205,195,0.85)'; ctx.lineWidth = Math.max(1, 0.8 * u);
    for (const off of [-2.6, 2.6]) { ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p.x + off, p.y) : ctx.moveTo(p.x + off, p.y)); ctx.stroke(); }
    // The side that holds most of the depots runs the whole line, and it is picked out in that side's colour.
    for (const side of [0, 1]) {
      const h = sim.rail.held[side]; if (!h) continue;
      const y0 = 0, y1 = C.H;
      ctx.beginPath(); let first = true;
      for (let y = y0; y <= y1; y += 25) { const x = Sim.railX(sim, y) + (side === 0 ? -9 : 9); if (side !== 0 && !canSee(x, y)) { first = true; continue; } first ? ctx.moveTo(x, y) : ctx.lineTo(x, y); first = false; }
      ctx.strokeStyle = side === 0 ? 'rgba(45,105,190,0.75)' : 'rgba(190,60,48,0.75)'; ctx.lineWidth = Math.max(3, 2 * u); ctx.stroke();
    }
    // Rail depots: a long goods shed and a platform beside the track, with a siding.
    for (const d of sim.depots) {
      const ang = Math.atan2(40, Sim.railX(sim, d.y + 20) - Sim.railX(sim, d.y - 20));
      ctx.save(); ctx.translate(d.x, d.y); ctx.rotate(ang);
      ctx.strokeStyle = 'rgba(40,34,28,0.85)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-58, 0); ctx.quadraticCurveTo(-40, -12, -26, -12); ctx.lineTo(26, -12); ctx.quadraticCurveTo(40, -12, 58, 0); ctx.stroke();   // siding
      ctx.fillStyle = 'rgba(196,186,160,0.9)'; ctx.fillRect(-34, -22, 68, 7);                       // platform
      ctx.fillStyle = 'rgba(30,24,18,0.35)'; ctx.fillRect(-30, -40, 64, 20);                        // shadow
      ctx.fillStyle = '#4a4138'; ctx.fillRect(-32, -42, 64, 20);                                    // goods shed
      ctx.fillStyle = 'rgba(255,255,255,0.13)'; ctx.fillRect(-32, -42, 64, 10);
      ctx.fillStyle = '#2a2520'; for (const k of [-20, 0, 20]) ctx.fillRect(k - 4, -24, 8, 3);      // doors
      ctx.fillStyle = '#6b5a44'; ctx.fillRect(38, -38, 10, 10); ctx.fillRect(50, -36, 8, 8);        // stacked stores
      ctx.restore();
    }
    // Supply trains: an engine and four wagons run in from the map edge, stop at a depot, unload and go back.
    for (const t of sim.trains) {
      const T = C.TRAIN_TIME, dir = t.end === 0 ? 1 : -1;
      let f = sim.time <= t.t1 ? (sim.time - t.t0) / Math.max(1, t.t1 - t.t0) : sim.time < t.t1 + 5 ? 1 : 1 - (sim.time - t.t1 - 5) / T;
      f = Math.max(0, Math.min(1, f)); if (f <= 0 && sim.time > t.t1) continue;
      const head = t.end + (t.y - t.end) * f, back = sim.time > t.t1 + 5;
      for (let k = 0; k < 5; k++) {
        const y = head - dir * k * 37 * (back ? -1 : 1) - (back ? dir * 148 : 0), x = Sim.railX(sim, y);
        if (y < 0 || y > C.H || (t.side !== 0 && !canSee(x, y))) continue;
        const ang = Math.atan2(25, Sim.railX(sim, y + 25) - x), loco = back ? k === 4 : k === 0;
        ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
        ctx.fillStyle = loco ? '#1c1a18' : '#5a4630'; ctx.fillRect(-16, -8, 32, 16);
        ctx.fillStyle = COL.side[t.side]; ctx.fillRect(-16, -2.5, 32, 5);
        ctx.restore();
        if (loco && f > 0 && f < 1 && !paused) { ctx.fillStyle = 'rgba(235,235,230,0.5)'; for (let q = 0; q < 3; q++) { ctx.beginPath(); ctx.arc(x + (Math.random() - 0.5) * 14, y - dir * (back ? -1 : 1) * (14 + q * 12) + (Math.random() - 0.5) * 8, 5 + q * 2.5, 0, 7); ctx.fill(); } }
      }
    }
  }
  const townSeen = new Map();          // who you last saw holding each town
  // Each town's plan is worked out once: a main street along its road, a few side streets, houses
  // fronting them, thinning out towards the edges; at a junction a street and a station along the track.
  const townPlans = new Map();
  function townLayout(t) {
    if (townPlans.has(t.id)) return townPlans.get(t.id);
    let seed = (t.id + 1) * 7919 + Math.round(t.x) * 31 + Math.round(t.y);
    const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    let road = sim.roads[0];
    for (const r of sim.roads) if (Math.abs(Sim.roadY(r, t.x) - t.y) < Math.abs(Sim.roadY(road, t.x) - t.y)) road = r;
    const main = Math.atan2(Sim.roadY(road, t.x + 20) - Sim.roadY(road, t.x - 20), 40);
    const ROOFS = ['#8a5a44', '#7b6252', '#94705a', '#6f5546', '#857565'];
    const streets = [], houses = [];
    const clear = (x, y) => sim.roads.every(r => Math.abs(y - Sim.roadY(r, x)) > 9) && Math.abs(x - Sim.railX(sim, y)) > 13 && !houses.some(h => Math.hypot(h.x - x, h.y - y) < 13);
    // Houses down both sides of a street from (x, y) along angle a for len; `keep` thins them out.
    const row = (x, y, a, len, keep, drawn) => {
      const cx = Math.cos(a), cy = Math.sin(a);
      if (drawn) streets.push([x, y, x + cx * len, y + cy * len]);
      for (let s = 8; s < len; ) {
        const w = 11 + rnd() * 10;
        for (const side of [-1, 1]) {
          if (rnd() > keep * (1 - 0.55 * s / len)) continue;
          const d = 8 + rnd() * 6, off = side * (6 + d / 2 + rnd() * 2.5);
          const hx = x + cx * (s + w / 2) - cy * off, hy = y + cy * (s + w / 2) + cx * off;
          if (clear(hx, hy)) houses.push({ x: hx, y: hy, w, d, a: a + (rnd() - 0.5) * 0.08, c: ROOFS[Math.floor(rnd() * ROOFS.length)] });
        }
        s += w + 2 + rnd() * 5;
      }
    };
    const at = s => ({ x: t.x + s, y: Sim.roadY(road, t.x + s) });
    // The main street is the road itself, built up for a different distance each way.
    const east = 85 + rnd() * 75, west = 85 + rnd() * 75;
    row(t.x, t.y, main, east, 0.95, false); row(t.x, t.y, main + Math.PI, west, 0.95, false);
    // Side streets leave the road at uneven intervals, to one side or the other, at slightly different angles.
    const n = 3 + Math.floor(rnd() * 3);
    for (let k = 0; k < n; k++) {
      const p = at(-west * 0.8 + (east + west) * 0.8 * (k + 0.2 + rnd() * 0.6) / n);
      row(p.x, p.y, main + (rnd() < 0.5 ? 1 : -1) * (Math.PI / 2 + (rnd() - 0.5) * 0.5), 40 + rnd() * 75, 0.85, true);
    }
    if (t.junction) {
      // Station road beside the track, and the station building itself.
      const ra = Math.atan2(40, Sim.railX(sim, t.y + 20) - Sim.railX(sim, t.y - 20)), sg = rnd() < 0.5 ? 1 : -1;
      const sx = Sim.railX(sim, t.y + sg * 24) + 30, sy = t.y + sg * 24;
      row(sx, sy, ra * 1 + (sg < 0 ? Math.PI : 0), 70 + rnd() * 50, 0.8, true);
      const py = t.y + sg * 46;
      houses.push({ x: Sim.railX(sim, py) - 19, y: py, w: 34, d: 11, a: ra, c: '#5d5348' });
    }
    // A church a little back from the main street.
    let cp = at((rnd() - 0.5) * 50); const cs = rnd() < 0.5 ? 1 : -1;
    if (Math.abs(cp.x - Sim.railX(sim, cp.y)) < 45) cp = at(cp.x - t.x + (rnd() < 0.5 ? 60 : -60));     // not on the track
    const chx = cp.x - Math.sin(main) * cs * 34, chy = cp.y + Math.cos(main) * cs * 34;
    for (let i = houses.length - 1; i >= 0; i--) if (Math.hypot(houses[i].x - chx, houses[i].y - chy) < 20) houses.splice(i, 1);
    houses.push({ x: chx, y: chy, w: 24, d: 11, a: main, c: '#6a6a66' }, { x: chx + Math.cos(main) * 14, y: chy + Math.sin(main) * 14, w: 9, d: 9, a: main, c: '#4f4f4c' });
    const plan = { streets, houses };
    townPlans.set(t.id, plan); return plan;
  }
  // Drawn in two goes: the buildings with the ground, under the troops; the flag and name over them.
  function drawTowns(ground) {
    const u = 1 / cam.scale;
    const lone = ground ? [] : sim.depots.filter(d => d.town == null).map(d => ({ id: 'd' + d.id, name: d.name.replace(' depot', ''), x: d.x, y: d.y, owner: d.owner, isDepot: true }));
    for (const t of [...sim.towns, ...lone]) {
      if (t.owner === 0 || canSee(t.x, t.y)) townSeen.set(t.id, t.owner);
      const owner = townSeen.has(t.id) ? townSeen.get(t.id) : -1;
      // Streets and blocks of buildings, laid out along the road (and the railway, at a junction).
      const L = ground ? townLayout(t) : null;
      if (ground) {
      ctx.lineCap = 'round'; ctx.strokeStyle = 'rgba(226,214,176,0.8)'; ctx.lineWidth = 3;
      ctx.beginPath(); for (const s of L.streets) { ctx.moveTo(s[0], s[1]); ctx.lineTo(s[2], s[3]); } ctx.stroke(); ctx.lineCap = 'butt';
      for (const pass of [0, 1]) for (const h of L.houses) {
        ctx.save(); ctx.translate(h.x + (pass ? 0 : 1.8), h.y + (pass ? 0 : 1.8)); ctx.rotate(h.a);
        ctx.fillStyle = pass ? h.c : 'rgba(30,24,18,0.35)'; ctx.fillRect(-h.w / 2, -h.d / 2, h.w, h.d);
        if (pass) { ctx.fillStyle = 'rgba(255,255,255,0.13)'; ctx.fillRect(-h.w / 2, -h.d / 2, h.w, h.d / 2); }   // the lit side of the roof
        ctx.restore();
      }
      continue; }
      // With an army selected, a faint ring shows how close it must come to hold the town.
      if (selArmies().length) {
        ctx.strokeStyle = 'rgba(240,236,220,0.35)'; ctx.lineWidth = Math.max(1.5, 1.2 * u); ctx.setLineDash([6 * u, 9 * u]); ctx.beginPath(); ctx.arc(t.x, t.y, t.isDepot ? C.DEPOT_HOLD : C.TOWN_HOLD, 0, 7); ctx.stroke(); ctx.setLineDash([]);
      }
      const fx = t.x, fy = t.y - 44, fh = Math.max(26, 20 * u);
      ctx.strokeStyle = '#2a2520'; ctx.lineWidth = Math.max(1.5, 1.2 * u); ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(fx, fy - fh); ctx.stroke();
      ctx.fillStyle = owner < 0 ? '#e9e4d0' : COL.side[owner]; ctx.beginPath(); ctx.moveTo(fx, fy - fh); ctx.lineTo(fx + fh * 0.7, fy - fh * 0.78); ctx.lineTo(fx, fy - fh * 0.56); ctx.closePath(); ctx.fill();
      const text = t.name + (t.isDepot ? ' · rail depot' : sim.depots.some(d => d.town === t.id) ? ' · rail depot' : '') + (owner === 0 ? ' · yours' : owner === 1 ? ' · enemy' : '');
      ctx.font = '600 ' + Math.max(11, 11 * u) + 'px "IBM Plex Sans", system-ui, sans-serif'; ctx.textAlign = 'center';
      const w = ctx.measureText(text).width + 10 * u, hh = Math.max(15, 15 * u), ty = t.y + 44;
      ctx.fillStyle = 'rgba(22,27,23,0.78)'; ctx.fillRect(t.x - w / 2, ty, w, hh);
      ctx.fillStyle = '#e9e4d0'; ctx.textBaseline = 'middle'; ctx.fillText(text, t.x, ty + hh / 2 + 0.5); ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'start';
    }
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
    drawRail();
    drawTowns(true);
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
    drawTracks();
    drawWorks();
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
          if (!a.digAt) drawFort(a, a.wire, a.bunker, a.entrenched ? 1 : 0.5);
          // Your own trench shows its strength when it is selected or stretched thin.
          if (a.side === 0 && !a.digAt) { const h = Sim.trenchHold(a); if (h < C.THIN_OK || selected.has(a.id)) { drawTrench(a, a.entrenched ? 1 : a.dig, 0.95, holdColour(h)); } }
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
      const atGuns = (a.gunShots || []).filter(t => a.side === 0 || spot.has(t.id));
      if ((a.firing || atGuns.length) && !paused && dots.length) {
        const tl = (a.firing ? a.targets || [] : []).map(t => sim.armies.find(b => b.id === t.id)).filter(b => b && b.alive && b.dots.length);
        if (a.firing && !tl.length && a.near && a.near.alive && a.near.dots.length) tl.push(a.near);
        // Batteries it is shooting at: aim at the camp, scattered a little.
        for (const t of atGuns) tl.push({ gunTarget: true, dots: Array.from({ length: 6 }, () => ({ x: t.t.x + (Math.random() - 0.5) * 36, y: t.t.y + (Math.random() - 0.5) * 36 })) });
        if (tl.length) {
          // Full fire only where someone is charging or going over the top. Lines trading fire in the open
          // are steadier, and two sides sitting in trenches just take the odd pot shot at each other.
          const hot = !!a.charge || tl.some(b => b.charge || b.gunTarget);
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
    for (const a of live) if (shown(a)) for (const tg of [...((a.firing && a.targets) || []), ...(a.gunShots || [])]) {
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
    drawTowns(false);
    drawConvoys();
    drawGuns(now);
    drawPlanes(now);
    drawFog();
    drawGhosts(dot);
    // Fall-back lines of the selected armies: a dashed line back to a flag where they will run to and dig in.
    for (const a of selArmies()) if (a.fallback) {
      const f = a.fallback, u = 1 / cam.scale;
      ctx.strokeStyle = 'rgba(240,200,90,0.8)'; ctx.lineWidth = 1.6 * u; ctx.setLineDash([4 * u, 7 * u]);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(f.x, f.y); ctx.stroke(); ctx.setLineDash([]);
      ctx.beginPath(); ctx.moveTo(f.x, f.y); ctx.lineTo(f.x, f.y - 26 * u); ctx.stroke();
      ctx.fillStyle = 'rgba(240,200,90,0.95)'; ctx.fillRect(f.x, f.y - 26 * u, 15 * u, 10 * u);
      ctx.font = '600 ' + 11 * u + 'px "IBM Plex Sans", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillText(a.name.replace(' Army', '') + ' fall-back' + (f.work != null ? ' (old trench)' : ''), f.x, f.y + 14 * u); ctx.textAlign = 'start';
    }
    if (armed === 'fallback' && hover) {
      const w = Sim.workAt(sim, hover.x, hover.y, 110), u = 1 / cam.scale;
      if (w && workSeen.has(w.id)) drawTrench(w, 1, 0.95, COL.sel);
      else { ctx.strokeStyle = COL.sel; ctx.lineWidth = 2 * u; ctx.beginPath(); ctx.arc(hover.x, hover.y, 14 * u, 0, 7); ctx.stroke(); }
    }
    if (armed === 'dig' && hover) { const w = Sim.workAt(sim, hover.x, hover.y); if (w && workSeen.has(w.id)) drawTrench(w, 1, 0.95, COL.sel); }
    // March and dig: show where each trench would be laid before the click.
    if (armed === 'dig' && hover) {
      const list = selArmies();
      let cx = 0, cy = 0; list.forEach(a => { cx += a.x; cy += a.y; }); cx /= list.length || 1; cy /= list.length || 1;
      for (const a of list) {
        const pv = Sim.previewDig(sim, a, hover.x + (a.x - cx), hover.y + (a.y - cy));
        if (pv) { const h = Sim.trenchHold(pv, a.dots.length); drawTrench(pv, 1, 0.9, holdColour(h)); if (h < C.THIN_OK) holdTag(pv, h); }
      }
    }
    if (drag && drag.stroke) {
      ctx.strokeStyle = COL.sel; ctx.lineWidth = 3 / cam.scale; ctx.lineJoin = 'round'; ctx.beginPath();
      drag.stroke.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.stroke();
    }
    drawPlan(now);
    // Handles for reshaping the selected trench.
    const ha = handleArmy();
    if (ha) {
      const dragging = drag && drag.handle != null && drag.army === ha;
      const b = ha.bend;
      if (dragging && drag.moved) {
        // The trench as it would be dug: gold if it can go there, a red line through the handles if the enemy is too close.
        if (drag.geom) { const h = Sim.trenchHold(drag.geom, drag.army.dots.length); drawTrench(drag.geom, 1, 0.95, holdColour(h)); holdTag(drag.geom, h); }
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
      const tired = a.side === 0 || showEnemyNumbers ? Sim.stamina(sim, a) : 1;
      const st = [shortState(a), tired < 0.25 ? 'exhausted' : tired < 0.55 ? 'tired' : ''].filter(Boolean).join(' · ');
      let text = shortName(a);
      if (own || showEnemyNumbers) text += ' · ' + (a.dots.length * C.MEN_PER_DOT / 1000).toFixed(1) + 'k';
      if (st) text += (text ? ' · ' : '') + st;
      if (a.firing && !st) text += (text ? ' · ' : '') + 'engaged';
      if (a.hgt > 0.25) text += (text ? ' · ' : '') + '▲';
      if (a.wood > 0.3) text += (text ? ' · ' : '') + '♣';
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
    if (u.stamina < 0.25) w.push(['tired', 'Exhausted: fights much worse', 'mild']);
    else if (u.stamina < 0.55) w.push(['tired', 'Tired: fights worse', 'mild']);
    if (u.rout) w.push(['routed', 'Retreating: takes no orders', 'bad']); else if (Sim.disordered(sim, u)) w.push(['routed', 'Disordered', 'bad']);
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
    if (ev.secret) return false;                          // the enemy's plans are its own: you see only the shells
    if (ev.town != null) return canSee(ev.x, ev.y);
    const u = [...sim.armies, ...sim.guns, ...sim.planes].filter(o => o.side === ev.side && ev.text.includes(o.name)).sort((a, b) => b.name.length - a.name.length)[0];
    return !!u && sim.time - (lastSeen.get(u.id) || -99) < 2.5;
  }
  function logEvent(ev) {
    if (!witnessed(ev)) return;
    const text = (ev.side === 0 ? 'your ' : 'enemy ') + ev.text;
    const at = ev.x != null ? { x: ev.x, y: ev.y } : placeOf(ev.text, ev.side);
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
          el.innerHTML = '<span class="top"><span class="nm"></span><span class="n"></span><span class="gp" title="Group key"></span></span><span class="bar"><i></i></span>' + (u.dots ? '<span class="bar sta" title="Stamina: drains in sustained fighting, comes back in a quiet trench"><i></i></span>' : '') + '<span class="st"></span><span class="wn"></span>';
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
        st = (det ? 'Half charging · ' : '') + stateText(u) + (u.hgt > 0.25 ? ' · ▲ hill' : '') + (u.wood > 0.3 ? ' · ♣ woods' : '');
        const q = queue.get(u.id); if (q && q.length) st += ' · ' + q.length + (q.length === 1 ? ' stop' : ' stops') + ' to go';
      }
      const ws = warningsOf(u), wn = ws.map(x => '<span class="' + (x[2] === 'bad' ? '' : 'mild') + '">' + x[1] + '</span>').join('');
      const set = (sel, v, prop) => { const c = el.querySelector(sel); if (c[prop || 'textContent'] !== v) c[prop || 'textContent'] = v; };
      const role = planRole(u); if (role) st = '⚑ ' + role + ' · ' + st;
      el.classList.toggle('inplan', !!role);
      set('.nm', u.name); set('.n', n); set('.st', st); set('.wn', wn, 'innerHTML'); set('.gp', groupOf(u.id));
      const bw = Math.round(Math.max(0, Math.min(1, frac)) * 100) + '%'; const bar = el.querySelector('.bar i'); if (bar.style.width !== bw) bar.style.width = bw;
      const sta = el.querySelector('.sta i');
      if (sta) { const v = Sim.stamina(sim, u), w = Math.round(v * 100) + '%'; if (sta.style.width !== w) sta.style.width = w; sta.style.background = v < 0.25 ? '#d8594d' : v < 0.55 ? '#e0a23a' : '#7fb069'; }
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
    const myTowns = sim.towns.filter(t => t.owner === 0).length;
    $('supply').textContent += (' · rail depots ' + sim.depots.filter(d => d.owner === 0).length + ' of ' + sim.depots.length + (sim.rail.held[0] ? ': you run the railway, supplies doubled' : '')) + (myTowns ? ' · ' + myTowns + (myTowns === 1 ? ' town' : ' towns') + ' (+' + myTowns * C.TOWN_POINTS + ' points a convoy)' : '');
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
    : g.state === 'deployed' ? (g.planFire === 'hold' ? 'Deployed, holding fire for the offensive' : g.planFire === 'barrage' ? 'Barrage' + (g.firing ? ', drumfire' : ', out of shells') : g.planFire && g.firing ? 'Firing for the offensive' : g.firing ? 'Deployed, firing' : 'Deployed, nothing in reach') : g.order ? (g.order.deploy ? 'Marching to deploy' : 'On the march') : 'Limbered';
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
        (g.ammo < 1 ? ' · <span class="warn">out of shells</span>' : '') + (foe ? '' : (n => n ? ' · ' + n + ' shell ' + (n === 1 ? 'convoy' : 'convoys') + ' on the way' : '')(sim.convoys.filter(c => c.gun === g.id).length)) +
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
    if (foeGun) { $('panel').classList.add('enemy'); gunPanel(foeGun, true); $('pActions').hidden = true; $('pTip').hidden = true; $('hint').hidden = true; if (armed && armed !== 'plan') arm(null); return; }
    const foe = !list.length && inspected ? sim.armies.find(a => a.id === inspected && a.alive && spot.has(a.id)) : null;
    $('panel').classList.toggle('enemy', !!foe);
    if (foe) {
      $('pTitle').textContent = 'Enemy ' + foe.name;
      $('pBody').innerHTML = (showEnemyNumbers ? '<b>' + men(foe.dots.length) + '</b> troops · ' : 'Strength unknown: judge it by the dots, or tick Enemy numbers · ') + stateText(foe) +
        (foe.charge ? ' · charge morale <b>' + Math.round(foe.charge.morale * 100) + '%</b>' : '') + (foe.firing && foe.near ? ' · firing on your ' + foe.near.name : '');
      $('pActions').hidden = true; $('pTip').hidden = true; $('hint').hidden = true; if (armed && armed !== 'plan') arm(null); return;
    }
    if (!list.length) {
      $('pTitle').textContent = 'No army selected';
      $('pBody').textContent = 'Click one of your blue armies, or drag a box around several.';
      $('pActions').hidden = true; $('pTip').hidden = true; $('hint').hidden = false; if (armed && armed !== 'plan') arm(null); return;
    }
    $('pActions').hidden = false;
    if (list.length === 1) {
      const a = list[0];
      $('pTitle').textContent = a.name;
      $('pBody').innerHTML = '<b>' + men(a.dots.length) + '</b> / ' + men(C.MAX_ARMY) + ' troops' + ' · ' + stateText(a) +
        ' · stamina ' + Math.round(Sim.stamina(sim, a) * 100) + '%' + (Sim.stamina(sim, a) < 0.55 ? ' <span class="warn">(' + (Sim.stamina(sim, a) < 0.25 ? 'exhausted' : 'tired') + ')</span>' : '') +
        (a.rear ? ' · <span class="warn">hit from the rear</span>' : a.flanked ? ' · <span class="warn">flanked</span>' : '') +
        (a.charge ? ' · charge morale <b>' + Math.round(a.charge.morale * 100) + '%</b>' : '') +
        (Sim.detOf(sim, a) ? ' · half the army is out on a charge (morale <b>' + Math.round(Sim.detOf(sim, a).charge.morale * 100) + '%</b>)' : '') +
        (a.rout ? ' · <span class="warn">running for ' + (a.rout.line ? 'its fall-back line' : 'its road end') + '</span>' : Sim.disordered(sim, a) ? ' · <span class="warn">disordered: fires badly' + (a.entrenched ? '' : ' and is easy to hurt') + '</span>' : '') +
        (a.entrenched && Sim.trenchHold(a) < 0.995 ? ' · <span class="warn">trench ' + holdWord(Sim.trenchHold(a)) + ': ' + Math.round(Sim.trenchHold(a) * 100) + '% strength</span>' : '') +
        (a.entrenched && a.wire > 0.03 ? ' · wire ' + Math.round(a.wire * 100) + '%' : '') + (a.entrenched && a.bunker ? ' · bunkers' : '') + (a.fallback ? ' · fall-back line set' : '') +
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
    $('wire').hidden = $('bunker').hidden = !list.some(a => a.entrenched);
    const dug = list.filter(a => a.entrenched);
    offIf($('wire'), dug.length && dug.every(a => Sim.cantFortify(sim, a, 'wire')) ? Sim.cantFortify(sim, dug[0], 'wire') + '.' : '');
    offIf($('bunker'), dug.length && dug.every(a => Sim.cantFortify(sim, a, 'bunker')) ? Sim.cantFortify(sim, dug[0], 'bunker') + '.' : '');
    $('retreat').hidden = $('fallback').hidden = list.every(a => a.parent);
    offIf($('retreat'), list.every(a => a.rout) ? 'Already running: it takes orders again when it has rallied.' : list.every(a => a.charge) ? 'Call the charge off first.' : '');
    $('entrench').textContent = allIn ? 'Leave trench (E)' : anyDig && list.length === 1 ? 'Stop digging (E)' : 'Entrench (E)';
  }

  // Grey a button out but keep it hoverable, so its tip can say why it cannot be used.
  function offIf(el, why) {
    if (why) { el.setAttribute('aria-disabled', 'true'); el.dataset.why = why; }
    else { el.removeAttribute('aria-disabled'); delete el.dataset.why; }
  }
  function toast(text, cls) {
    // The same notice twice within a few seconds is shown once.
    const same = toasts.find(t => t.text === text);
    if (same) { same.until = performance.now() + 4500; renderToasts(); return; }
    toasts.push({ text, cls, until: performance.now() + 4500 });
    renderToasts();
  }
  function renderToasts() {
    const now = performance.now();
    while (toasts.length && toasts[0].until < now) toasts.shift();
    const el = $('toasts');
    const html = toasts.slice(-3).map(t => '<div class="toast ' + (t.cls || '') + '">' + t.text + '</div>').join('');
    if (el.innerHTML !== html) el.innerHTML = html;
    // Notices sit below the offensive bar and the mode banner, never over them.
    let top = 12;
    for (const id of ['planBar', 'banner']) { const b = $(id); if (b && !b.hidden && b.offsetHeight) top = Math.max(top, b.offsetTop + b.offsetHeight + 8); }
    const want = top + 'px'; if (el.style.top !== want) el.style.top = want;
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
    leavePlan([...selArmies(), ...(skipGuns ? [] : selGuns()), ...selPlanes()]);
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
      else if (foe && a.order) { attackOrders.add(a.order); if (foe.gun) a.order.gun = foe.id; }   // a battery is followed if it moves off
    }
    if (blocked === list.length && !list.some(a => a.charge)) mark('no', wx, wy);
    else mark(foe ? 'attack' : digIn ? 'dig' : 'move', wx, wy, foe);
    if (blocked && !list.some(a => a.charge)) toast(blocked === 1 && list.length === 1 ? list[0].name + ' is entrenched and cannot move. Leave the trenches first.' : blocked + ' entrenched ' + (blocked === 1 ? 'army' : 'armies') + ' stayed put. Leave the trenches first.');
    refreshPanel();
  }
  // Shift + right click: add a stop after the current march (or start one).
  function cmdWaypoint(wx, wy, digIn) {
    leavePlan(selArmies());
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
    leavePlan([...gl, ...selArmies()]);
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
    dig: 'Click the map where the army should march and dig in · the gold line shows where the trench will go · click an old trench to move into it · Esc cancels',
    fallback: 'Click an old trench, or any spot, for this army to fall back to and dig in when it is driven out or told to retreat · click the army itself to clear it · Esc cancels',
    connect: 'Click the friendly trench to connect this one to · Esc cancels',
    draw: 'Drag along the map to draw the shape of the trench · Esc cancels',
    fire: 'Click an enemy army, an enemy battery or a spot on the map for the guns to shell · Esc cancels',
    plan: 'Click an enemy trench you can see · drag along it to choose how much · Esc cancels'
  };
  const ARM_TITLE = { plan: 'PLANNING AN OFFENSIVE', fallback: 'FALL-BACK LINE', dig: 'MARCH & DIG', connect: 'CONNECT', draw: 'DRAW TRENCH', fire: 'PICK A TARGET' };
  function refreshBanner() {
    const el = $('banner'); let html = '', cls = '';
    if (armed === 'plan' && draft && draft.target != null) html = '<b>' + ARM_TITLE.plan + '</b>Click your units to add or remove them · Shift + click an army for the follow-up · 1 2 3 barrage · Enter confirms · Esc cancels';
    else if (armed) html = '<b>' + ARM_TITLE[armed] + '</b>' + ARM_HINT[armed];
    else if (started && paused && $('intro').hidden && $('end').hidden) { html = '<b>PAUSED</b>Space or Resume to carry on · you can still give orders'; cls = 'paused'; }
    if (el.innerHTML !== html) el.innerHTML = html;
    el.hidden = !html; el.className = cls;
  }
  function arm(mode) {
    if (mode && mode !== 'plan' && !selArmies().length && !selGuns().length) mode = null;
    if (armed === 'plan' && mode !== 'plan') planClear();
    if (mode === 'fire' && !selGuns().some(g => g.state === 'deployed' || g.state === 'setup')) mode = null;
    if (mode === armed) mode = null;                      // pressing the same button again cancels
    if (armed === 'plan' && !mode) planClear();
    armed = mode;
    $('planBtn').setAttribute('aria-pressed', armed === 'plan');
    $('marchDig').setAttribute('aria-pressed', armed === 'dig');
    $('gMarch').setAttribute('aria-pressed', armed === 'dig'); $('gFire').setAttribute('aria-pressed', armed === 'fire');
    $('connect').setAttribute('aria-pressed', armed === 'connect'); $('fallback').setAttribute('aria-pressed', armed === 'fallback');
    $('drawShape').setAttribute('aria-pressed', armed === 'draw');
    canvas.style.cursor = armed ? 'cell' : '';
    $('hint').textContent = armed ? ARM_HINT[armed] : HINT;
    refreshBanner();
  }
  function cmdRetreat() {
    const list = selArmies(); if (!list.length) return;
    leavePlan(list);
    let n = 0; list.forEach(a => { if (Sim.retreat(sim, a)) n++; });
    if (!n) toast('That army cannot retreat now: it is charging, or already running.');
    refreshPanel();
  }
  function cmdFortify(what) {
    const list = selArmies(); if (!list.length) return;
    let n = 0, why = '';
    list.forEach(a => { const c = Sim.cantFortify(sim, a, what); if (c) why = why || c; else if (Sim.fortify(sim, a, what)) n++; });
    if (!n) toast(why + '.');
    refreshPanel(); refreshBar();
  }
  function cmdCharge() {
    const list = selArmies(); if (!list.length) return;
    leavePlan(list);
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
  function cmdHalt() { leavePlan([...selArmies(), ...selGuns()]); selArmies().forEach(a => { Sim.halt(sim, a); queue.delete(a.id); }); selGuns().forEach(g => { g.order = null; g.next = null; }); refreshPanel(); }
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
  function cmdHome() { leavePlan(selPlanes()); selPlanes().forEach(p => Sim.planeHome(sim, p)); refreshPanel(); }
  // Point the selected deployed batteries at an enemy army, an enemy battery or a spot on the map.
  function cmdFire(wx, wy) {
    leavePlan(selGuns());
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
  function cmdFreeFire() { leavePlan(selGuns()); selGuns().forEach(g => Sim.gunTarget(sim, g, null)); refreshPanel(); }

  function armyAt(wx, wy, side) {
    let best = null, bd = (18 / cam.scale) ** 2;
    for (const a of sim.armies) if (a.alive && a.side === (side || 0) && shown(a)) {
      for (const d of a.dots) { const q = (d.x - wx) ** 2 + (d.y - wy) ** 2; if (q < bd) { bd = q; best = a; } }
    }
    return best;
  }

  /* ---------- shell convoys and the dirt tracks they wear ---------- */
  // Tracks are ground: you see one once any of your units has seen that square (the enemy's included).
  const trackSeen = new Set();
  function drawTracks() {
    const T = sim.track; if (!T) return;
    const u = 1 / cam.scale, min = C.TRACK_WEAR * 0.5;
    const worn = k => T.w[k] >= min && (trackSeen.has(k) || (canSee((k % T.nx + 0.5) * T.st, ((k / T.nx) | 0) * T.st + T.st / 2) && trackSeen.add(k)));
    // One track: each worn square joins the square the wagons went on to next, through where they really passed.
    const segs = [], at = k => ({ x: T.px[k] / T.w[k], y: T.py[k] / T.w[k] });
    for (const k of T.cells) {
      if (!worn(k)) continue;
      const n = T.next[k];
      if (n >= 0 && worn(n)) segs.push([k, n]);
    }
    ctx.lineCap = 'round';
    for (const [k, n] of segs) {
      const p = at(k), q = at(n), w = Math.min(T.w[k], T.w[n]), a = Math.min(1, w / C.TRACK_FULL);
      ctx.strokeStyle = 'rgba(150,118,72,' + (0.18 + 0.4 * a) + ')'; ctx.lineWidth = Math.max(9, 3 * u);
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
    }
    // Wheel ruts along the worn stretches, drawn after so the joins stay clean.
    for (const [k, n] of segs) {
      const w = Math.min(T.w[k], T.w[n]); if (w < C.TRACK_WEAR) continue;
      const p = at(k), q = at(n), a = Math.min(1, w / C.TRACK_FULL), L = Math.hypot(q.x - p.x, q.y - p.y) || 1, nx = -(q.y - p.y) / L, ny = (q.x - p.x) / L;
      ctx.strokeStyle = 'rgba(96,72,40,' + (0.2 + 0.35 * a) + ')'; ctx.lineWidth = Math.max(1.2, 0.8 * u);
      for (const o of [-2.6, 2.6]) { ctx.beginPath(); ctx.moveTo(p.x + nx * o, p.y + ny * o); ctx.lineTo(q.x + nx * o, q.y + ny * o); ctx.stroke(); }
    }
    ctx.lineCap = 'butt';
  }
  // A convoy: a short file of wagons with a crate of shells on each.
  function drawConvoys() {
    const u = Math.max(1.4, 1 / cam.scale);
    for (const c of sim.convoys) {
      if (c.side !== 0 && !canSee(c.x, c.y)) continue;
      const fx = Math.cos(c.heading), fy = Math.sin(c.heading);
      for (let k = 0; k < 3; k++) {
        const x = c.x - fx * k * 11 * u, y = c.y - fy * k * 11 * u;
        ctx.save(); ctx.translate(x, y); ctx.rotate(c.heading);
        ctx.fillStyle = '#5a4527'; ctx.fillRect(-4.5 * u, -3.2 * u, 9 * u, 6.4 * u);
        ctx.fillStyle = COL.side[c.side]; ctx.fillRect(-3 * u, -2 * u, 6 * u, 4 * u);
        ctx.fillStyle = '#2b2116'; ctx.fillRect(-3.5 * u, -4.2 * u, 2.2 * u, 1.2 * u); ctx.fillRect(1.3 * u, -4.2 * u, 2.2 * u, 1.2 * u); ctx.fillRect(-3.5 * u, 3 * u, 2.2 * u, 1.2 * u); ctx.fillRect(1.3 * u, 3 * u, 2.2 * u, 1.2 * u);
        ctx.restore();
      }
    }
  }

  /* ---------- planned offensives ---------- */
  // Planning is a mode (armed === 'plan') with its own draft. The draft becomes a plan in the rules on Confirm.
  let draft = null;              // { target, stretch, assault [], follow, followTo, guns [], scout, barrage }
  const PHASES = [['moving', 'Moving up'], ['barrage', 'Barrage'], ['zero', 'Zero hour'], ['assault', 'Assault'], ['exploit', 'Exploitation']];
  const BKEY = ['hurricane', 'standard', 'long'];
  const unitById = id => sim.armies.find(a => a.id === id && a.alive) || sim.guns.find(g => g.id === id && g.alive) || sim.planes.find(p => p.id === id && p.alive);
  const planTarget = () => draft && draft.target != null ? sim.armies.find(a => a.id === draft.target && a.alive) : null;
  function planStart() {
    if (!started) return;
    const block = Sim.planBlock(sim, 0);
    if (block) { toast(block + '.'); return; }
    if (armed === 'plan') { arm(null); return; }
    draft = { target: null, stretch: null, assault: [], follow: null, followTo: null, guns: [], scout: null, barrage: 'standard' };
    armed = null; arm('plan');
  }
  function planClear() { draft = null; refreshPlanPanel(); }
  // Choose the target: a stretch of an enemy trench you can see. A drag along it sets how much of it.
  function planPickTarget(f, a, b) {
    if (!f.entrenched && !f.digging) { toast('Pick a trench: that enemy army is not dug in.'); return; }
    const fresh = draft.target !== f.id;
    const pr = fresh ? Sim.planPropose(sim, 0, f.id) : null;
    if (fresh && !pr) { toast('Pick an enemy trench you can see.'); return; }
    if (pr) Object.assign(draft, { target: f.id, assault: pr.assault, guns: pr.guns, scout: pr.scout, follow: null, followTo: null });
    draft.stretch = Sim.makeStretch(f, a.x, a.y, b && b.x, b && b.y);
    if (fresh && !draft.assault.length) toast('None of your armies can go over the top at that trench yet: they must be dug in within ' + C.CHARGE_RANGE + ' of it and at least half rested.');
    refreshPlanPanel(); refreshBanner();
  }
  // A click on one of your own units while planning: add it or take it out. Shift + click an army: the follow-up.
  function planToggle(u, shift) {
    const t = planTarget(); if (!t) { toast('Pick the target first: click an enemy trench.'); return; }
    if ((u.gun || u.plane) && Sim.unitPlan(sim, u)) { toast(u.name + ' is in your other offensive.'); return; }
    if (u.gun) { draft.guns = draft.guns.includes(u.id) ? draft.guns.filter(i => i !== u.id) : draft.guns.concat(u.id); }
    else if (u.plane) {
      if (u.kind !== 'scout') { toast('Only a scout can spot for the barrage.'); return; }
      draft.scout = draft.scout === u.id ? null : u.id;
    } else if (shift) {
      if (draft.follow === u.id) { draft.follow = null; draft.followTo = null; }
      else { const why = Sim.planWhy(sim, 0, t, u, 'follow'); if (why) { toast(u.name + ' cannot be the follow-up: ' + why + ' (it must be within ' + C.PLAN_FOLLOW + ' of the target).'); return; } draft.follow = u.id; draft.assault = draft.assault.filter(i => i !== u.id); draft.followTo = null; }
    } else if (draft.assault.includes(u.id)) draft.assault = draft.assault.filter(i => i !== u.id);
    else {
      const why = Sim.planWhy(sim, 0, t, u, 'assault');
      if (why) { toast(u.name + ' cannot go over the top in this offensive: ' + why + '.'); return; }
      if (draft.assault.length >= C.PLAN_ASSAULT_MAX) { toast('At most ' + C.PLAN_ASSAULT_MAX + ' assault armies in one offensive.'); return; }
      draft.assault = draft.assault.concat(u.id); if (draft.follow === u.id) draft.follow = null;
    }
    refreshPlanPanel();
  }
  function planBarrage(k) { if (!draft) return; draft.barrage = k; refreshPlanPanel(); }
  function planConfirm() {
    if (!draft) return;
    const t = planTarget(); if (!t) { toast('Pick the target first: click an enemy trench.'); return; }
    const r = Sim.planOffensive(sim, 0, draft);
    if (!r.ok) { toast(r.why + '.'); return; }
    $('planReport').hidden = true; reportHide = 0;
    draft = null; arm(null); refreshPlanPanel(); refreshPlanBar();
  }
  // Each unit of the draft with its role, and why it cannot take part if it cannot.
  function draftRows() {
    const t = planTarget(), rows = [];
    if (!t) return rows;
    const own = sim.armies.filter(a => a.alive && a.side === 0 && !a.parent);
    for (const a of own) {
      const role = draft.assault.includes(a.id) ? 'assault' : draft.follow === a.id ? 'follow' : null;
      const why = role ? Sim.planWhy(sim, 0, t, a, role) : Sim.planWhy(sim, 0, t, a, 'assault');
      rows.push({ u: a, role, why });
    }
    for (const g of sim.guns.filter(g => g.alive && g.side === 0)) {
      const s = draft.stretch, ok = s && Sim.gunReach(g, s.x, s.y);
      rows.push({ u: g, role: draft.guns.includes(g.id) ? 'gun' : null, why: Sim.unitPlan(sim, g) ? 'in another offensive' : '', note: ok ? (g.state === 'deployed' ? 'in range' : 'will deploy') : 'will move up' });
    }
    for (const p of sim.planes.filter(p => p.alive && p.side === 0 && p.kind === 'scout')) rows.push({ u: p, role: draft.scout === p.id ? 'scout' : null, why: Sim.unitPlan(sim, p) ? 'in another offensive' : '' });
    return rows;
  }
  const ROLE = { assault: 'Assault', follow: 'Follow-up', gun: 'Barrage', scout: 'Spotting' };
  function refreshPlanPanel() {
    const el = $('planPanel'); if (!el) return;
    el.hidden = !draft;
    if (!draft) return;
    $('planReport').hidden = true; reportHide = 0;
    const t = planTarget();
    if (draft.target != null && !t) { draft.target = null; draft.stretch = null; }
    const fc = t ? Sim.planForecast(sim, 0, draft) : null;
    let html = '<div class="head"><h2>Plan an offensive</h2></div>';
    if (!t) html += '<p class="step">Click an enemy trench you can see. Drag along it to choose how much of it (up to ' + C.PLAN_STRETCH + ').</p>';
    else {
      html += '<p class="tgt">Target: enemy <b>' + t.name + '</b>, ' + Math.round(draft.stretch.half * 2) + ' of its trench' + (t.bunker ? ' · bunkers' : '') + ((t.wire || 0) > 0.03 ? ' · wire ' + Math.round(t.wire * 100) + '%' : ' · no wire') + ' · trench ' + Math.round(t.trench * 100) + '%</p>';
      html += '<ul class="units">' + draftRows().map(r => {
        const nm = r.u.name.replace(' Army', '').replace(' Battery', ' Bty');
        const tag = r.role ? '<span class="role ' + r.role + '">' + ROLE[r.role] + '</span>' : r.why ? '<span class="why">' + r.why + '</span>' : '<span class="why">not in</span>';
        return '<li data-id="' + r.u.id + '" class="' + (r.role ? 'in' : r.why ? 'off' : '') + '"><span class="nm">' + nm + '</span>' + tag + (r.note && r.role ? '<span class="note">' + r.note + '</span>' : '') + '</li>';
      }).join('') + '</ul>';
      html += '<p class="small">Click a unit (here or on the map) to add or remove it. Shift + click an army to make it the follow-up' + (draft.follow != null ? ', then Shift + click a spot, town or depot to send it there (now: ' + (draft.followTo ? 'that spot' : 'after the beaten defenders') + ')' : '') + '.</p>';
      html += '<div class="barr">' + BKEY.map((k, i) => '<button type="button" data-barrage="' + k + '" aria-pressed="' + (draft.barrage === k) + '" data-tip="' + Sim.BARRAGES[k].name + ' barrage: ' + Sim.BARRAGES[k].len + ' s of drumfire.">' + (i + 1) + ' · ' + Sim.BARRAGES[k].name + ' ' + Sim.BARRAGES[k].len + ' s</button>').join('') + '</div>';
      if (fc) html += '<div class="fc"><span>Wire at zero hour <b>' + (fc.wire0 < 0.03 ? 'none' : Math.round(fc.wire * 100) + '%') + '</b></span><span>Trench at zero hour <b>' + Math.round(fc.trench * 100) + '%</b></span><span>Pinned <b>' + Math.round(fc.pin * 100) + '%</b></span><span>Shells <b>' + fc.shells + '</b></span><span>Going over <b>' + men(fc.attackers) + '</b></span>'
        + '<span class="odds ' + fc.word + '">Odds <b>' + fc.word + '</b></span></div>'
        + (!fc.guns ? '<p class="small warn">No guns: the defenders will be in a whole trench and not pinned down.</p>' : fc.late ? '<p class="small warn">' + fc.late + ' of ' + fc.guns + ' batteries will not be up for the whole barrage: the forecast counts only the shells they can fire.</p>' : '');
    }
    html += '<div class="row"><button type="button" id="planGo" class="primary"' + (t && draft.assault.length ? '' : ' aria-disabled="true" data-why="Pick a target and at least one assault army first."') + '>Confirm (Enter)</button><button type="button" id="planCancelDraft">Cancel (Esc)</button></div>';
    if (el.innerHTML !== html) el.innerHTML = html;
  }
  // The countdown bar across the top of the map while your offensive runs.
  function refreshPlanBar() {
    const el = $('planBar'); if (!el) return;
    const ps = Sim.plansOf(sim, 0), block = Sim.planBlock(sim, 0);
    el.hidden = !ps.length;
    $('planBtn').textContent = ps.length && block ? (ps.length > 1 ? 'Two offensives under way' : 'Offensive under way') : ps.length ? 'Plan a second offensive (O)' : 'Plan offensive (O)';
    offIf($('planBtn'), block ? block + '.' : '');
    const bn = $('banner'), bt = ps.length ? (el.offsetHeight + 18) + 'px' : '';
    if (bn && bn.style.top !== bt) bn.style.top = bt;
    if (!ps.length) return;
    const html = ps.map(planBarRow).join('');
    if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; }
  }
  function planBarRow(p) {
    const cur = p.phase === 'assault' && sim.time - p.zeroAt < 3 ? 'zero' : p.phase;
    let left = '';
    if (p.phase === 'moving') left = 'guns moving up · ' + p.guns.filter(id => { const g = unitById(id); return g && g.state === 'deployed' && Sim.gunReach(g, (p.seen || p.stretch).x, (p.seen || p.stretch).y); }).length + ' of ' + p.guns.length + ' ready';
    else if (p.phase === 'barrage') left = 'zero hour in ' + Math.max(0, Math.ceil(p.zero - sim.time)) + ' s';
    else if (p.phase === 'assault') left = p.sent.length + ' going over';
    else if (p.phase === 'exploit') left = Math.max(0, Math.ceil(C.PLAN_EXPLOIT - (sim.time - p.exploitAt))) + ' s left';
    const steps = PHASES.map(([k, n]) => '<span class="ph' + (k === cur ? ' on' : '') + '">' + n + '</span>').join('<i>›</i>');
    const first = Sim.plansOf(sim, 0)[0] === p, key = s => first ? ' (' + s + ')' : '';
    return '<div class="pbrow' + (p.held ? ' held' : '') + '"><span class="nm">Offensive on ' + p.targetName.replace(' Army', '') + (p.held ? ' · <b>held</b>' : '') + '</span>' + steps + '<span class="left">' + left + '</span>'
      + (p.phase === 'moving' || p.phase === 'barrage' ? '<button type="button" data-plan="hold" data-id="' + p.id + '">' + (p.held ? 'Resume' : 'Hold') + key('P') + '</button><button type="button" data-plan="go" data-id="' + p.id + '">Go now' + key('Enter') + '</button>' : '')
      + '<button type="button" data-plan="off" data-id="' + p.id + '">Call off</button></div>';
  }
  // id: which offensive; without it the first one (the keys act on that).
  function planCmd(k, id) {
    const p = id != null ? Sim.planById(sim, id) : Sim.plansOf(sim, 0)[0]; if (!p || p.side !== 0) return;
    if (k === 'hold') { Sim.planHold(sim, 0, undefined, p.id); toast(p.held ? 'Countdown held. The guns keep up a slow fire.' : 'Countdown running again.'); }
    else if (k === 'go') { if (Sim.planGo(sim, 0, p.id)) toast('Zero hour now: the assault armies go without their full rehearsal.'); }
    else if (k === 'off') Sim.planCancel(sim, 0, undefined, p.id);
    refreshPlanBar();
  }
  // Your units in the live plan, or in the draft, for the gold flag on their cards.
  function planRole(u) {
    if (draft) return draft.assault.includes(u.id) ? 'assault' : draft.follow === u.id ? 'follow-up' : draft.guns.includes(u.id) ? 'barrage' : draft.scout === u.id ? 'spotting' : '';
    const p = Sim.unitPlan(sim, u); if (!p) return '';
    return p.assault.includes(u.id) ? 'assault' : p.follow === u.id ? 'follow-up' : p.guns.includes(u.id) ? 'barrage' : p.scout === u.id ? 'spotting' : '';
  }
  // Orders given by hand to a unit in the live plan take it out of the plan.
  function leavePlan(units) {
    const out = units.filter(u => { const p = Sim.unitPlan(sim, u); return p && !(u.dots && p.sent.length && p.assault.includes(u.id)); });
    for (const u of out) Sim.planDrop(sim, u.id);
    if (out.length) toast(out.map(u => u.name).join(', ') + (out.length === 1 ? ' has' : ' have') + ' left the offensive.');
  }
  // The report card after an offensive ends, yours or (if you saw it) the enemy's.
  let reportsSeen = 0, reportHide = 0;
  function showReports() {
    while (reportsSeen < sim.reports.length) {
      const r = sim.reports[reportsSeen++];
      if (r.side !== 0) continue;
      const el = $('planReport');
      const why = r.result.replace(/^[a-z ]+: ?/, '').replace(/^\(|\)$/g, '');
      const head = r.won ? (/barrage/.test(r.result) ? 'Barrage won it' : 'Trench taken') : r.kind === 'ended' ? 'Offensive ended early' : /^called off/.test(r.result) ? 'Offensive called off' : 'Trench not taken';
      el.innerHTML = '<b class="' + (r.won ? 'won' : r.kind === 'ended' ? 'ended' : 'lost') + '">' + head + '</b> · offensive on enemy ' + r.target + (r.won && !/barrage/.test(r.result) ? '' : ': ' + why) +
        '<br>Men lost by the armies in it: yours ' + r.mine.toLocaleString('en-US') + ', the defenders ' + r.theirs.toLocaleString('en-US') + ' · shells ' + r.shells + ' · ' + Math.floor(r.time / 60) + ' min ' + (r.time % 60) + ' s' +
        (r.tired.length ? '<br>Stamina after: ' + r.tired.join(', ') : '') + '<br><span class="small">Forecast was ' + r.forecast + ' · click to show the place · the next offensive can be planned in ' + (r.won ? C.PLAN_WAIT_WON : C.PLAN_WAIT) + ' s</span><button type="button" class="x" aria-label="Close">×</button>';
      el.dataset.x = r.x; el.dataset.y = r.y; el.dataset.t = r.t; el.hidden = false; reportHide = performance.now() + 25000;
    }
    // Gone after 25 s, or as soon as a newer offensive of yours is under way.
    if (reportHide && (performance.now() > reportHide || Sim.plansOf(sim, 0).some(p => p.t0 > +$('planReport').dataset.t))) { $('planReport').hidden = true; reportHide = 0; }
  }
  // On the map: the target stretch in gold, red arrows from the assault armies, a blue one from the follow-up,
  // thin arcs from the batteries and a dotted ring for the scout.
  function drawPlan(now) {
    for (const p of Sim.plansOf(sim, 0)) drawPlanOne(now, p);
    if (draft) drawPlanOne(now, null);
  }
  function drawPlanOne(now, p) {
    const d = p || draft; if (!d) return;
    const t = sim.armies.find(a => a.id === d.target && a.alive);
    const s = p ? (p.seen || p.stretch) : draft.stretch;
    const u = 1 / cam.scale;
    if (!p && armed === 'plan' && !draft.target) {
      // Every enemy trench you can see glows, to show what can be picked.
      for (const f of sim.armies) if (f.alive && f.side === 1 && f.entrenched && spot.has(f.id)) drawTrench(f, 1, 0.5 + 0.3 * Math.sin(now / 250), COL.sel);
      if (hover) { const f = armyAt(hover.x, hover.y, 1); if (f && f.entrenched) drawTrench(f, 1, 1, '#fff2b0'); }
      return;
    }
    if (!s) return;
    let st = s;
    if (!p && drag && drag.planFrom && drag.moved && t) { const w = toWorld(drag.cx, drag.cy); st = Sim.makeStretch(t, drag.planFrom.x, drag.planFrom.y, w.x, w.y); }
    const fx = t ? Math.cos(t.facing) : (s.fx || 1), fy = t ? Math.sin(t.facing) : (s.fy || 0), rx = -fy, ry = fx;
    const live = !!p;
    // The stretch: a gold band along the trench.
    ctx.lineCap = 'round';
    ctx.strokeStyle = live && p.phase === 'barrage' ? 'rgba(242,120,48,' + (0.45 + 0.2 * Math.sin(now / 120)) + ')' : 'rgba(242,194,48,0.55)';
    ctx.lineWidth = 34 * Math.max(1, u * 0.6);
    ctx.beginPath();
    for (let k = 0; k <= 12; k++) {
      const l = (k / 12 * 2 - 1) * st.half;
      let x = st.x + rx * l, y = st.y + ry * l;
      if (t && t.mode === 'line') { const c = Sim.segClosest(t, x, y); x = c.x; y = c.y; }
      k ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.stroke(); ctx.lineCap = 'butt';
    const arrow = (a, x, y, col, w) => {
      const dx = x - a.x, dy = y - a.y, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L, h = 18 * Math.max(1, u * 0.8);
      const ex = x - ux * 30, ey = y - uy * 30;
      ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = w * Math.max(1, u * 0.7);
      ctx.beginPath(); ctx.moveTo(a.x + ux * 30, a.y + uy * 30); ctx.lineTo(ex - ux * h * 0.6, ey - uy * h * 0.6); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(ex - ux * h - uy * h * 0.55, ey - uy * h + ux * h * 0.55); ctx.lineTo(ex - ux * h + uy * h * 0.55, ey - uy * h - ux * h * 0.55); ctx.closePath(); ctx.fill();
    };
    for (const id of d.assault) {
      const a = sim.armies.find(o => o.id === id && o.alive); if (!a) continue;
      const c = t && t.mode === 'line' ? Sim.segClosest(t, a.x, a.y) : st;
      arrow(a, c.x, c.y, 'rgba(200,48,36,0.85)', 5);
    }
    if (d.follow != null) {
      const a = sim.armies.find(o => o.id === d.follow && o.alive);
      if (a) {
        const g = d.followTo || { x: st.x - fx * 260, y: st.y - fy * 260 };
        ctx.setLineDash([12 * u, 8 * u]); arrow(a, g.x, g.y, 'rgba(60,110,200,0.9)', 4); ctx.setLineDash([]);
        if (d.followTo) { ctx.strokeStyle = 'rgba(60,110,200,0.9)'; ctx.lineWidth = 2 * u; ctx.beginPath(); ctx.arc(g.x, g.y, 16 * u, 0, 7); ctx.stroke(); }
      }
    }
    for (const id of d.guns) {
      const g = sim.guns.find(o => o.id === id && o.alive); if (!g) continue;
      const mx = (g.x + st.x) / 2 - (st.y - g.y) * 0.18, my = (g.y + st.y) / 2 + (st.x - g.x) * 0.18;
      ctx.strokeStyle = 'rgba(242,194,48,0.75)'; ctx.lineWidth = 1.6 * u; ctx.setLineDash([3 * u, 5 * u]);
      ctx.beginPath(); ctx.moveTo(g.x, g.y); ctx.quadraticCurveTo(mx, my, st.x, st.y); ctx.stroke(); ctx.setLineDash([]);
    }
    if (d.scout != null) {
      ctx.strokeStyle = 'rgba(242,194,48,0.7)'; ctx.lineWidth = 1.6 * u; ctx.setLineDash([2 * u, 6 * u]);
      ctx.beginPath(); ctx.arc(st.x, st.y, C.SPOT_RADIUS, 0, 7); ctx.stroke(); ctx.setLineDash([]);
    }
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
    if (armed === 'plan' && e.button === 0) {
      const w = toWorld(p.x, p.y), f = armyAt(w.x, w.y, 1);
      if (f && (f.entrenched || f.digging)) { drag.planFrom = w; drag.planFor = f.id; return; }
    }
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
    if (drag.planFrom) return;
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
    if (armed === 'plan' && draft && d.button === 0 && (d.planFrom || !d.moved)) {
      if (d.planFrom) { const f = sim.armies.find(a => a.id === d.planFor && a.alive); if (f) planPickTarget(f, d.planFrom, d.moved ? w : null); return; }
      const own = planeAt(w.x, w.y, 0) || armyAt(w.x, w.y) || gunAt(w.x, w.y, 0);
      if (own) { planToggle(own, d.shift); return; }
      if (armyAt(w.x, w.y, 1)) { toast('Pick a trench: that enemy army is not dug in.'); return; }
      if (d.shift && draft.follow != null) { draft.followTo = { x: w.x, y: w.y }; mark('dig', w.x, w.y); refreshPlanPanel(); return; }
      toast(draft.target == null ? 'Click an enemy trench you can see.' : 'Click your units to add or remove them, then Enter to confirm.'); return;
    }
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
    if (armed === 'fallback' && (d.button === 0 || d.button === 2)) {
      const list = selArmies(), on = armyAt(w.x, w.y);
      if (on && list.includes(on)) { list.forEach(a => Sim.setFallback(sim, a, null)); toast('Fall-back line cleared.'); }
      else {
        let cx = 0, cy = 0; list.forEach(a => { cx += a.x; cy += a.y; }); cx /= list.length || 1; cy /= list.length || 1;
        list.forEach(a => Sim.setFallback(sim, a, w.x + (list.length > 1 ? (a.x - cx) * 0.6 : 0), w.y + (list.length > 1 ? (a.y - cy) * 0.6 : 0)));
      }
      arm(null); refreshPanel(); return;
    }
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
    if (armed === 'plan' && draft && draft.target != null && u.alive) { planToggle(u, e.shiftKey); el.blur(); return; }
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
  $('retreat').addEventListener('click', cmdRetreat);
  $('fallback').addEventListener('click', () => arm('fallback'));
  $('wire').addEventListener('click', () => cmdFortify('wire'));
  $('bunker').addEventListener('click', () => cmdFortify('bunker'));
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
  $('planBtn').addEventListener('click', () => planStart());
  $('planPanel').addEventListener('click', e => {
    const b = e.target.closest('[data-barrage]'); if (b) { planBarrage(b.dataset.barrage); return; }
    if (e.target.closest('#planGo')) { planConfirm(); return; }
    if (e.target.closest('#planCancelDraft')) { arm(null); return; }
    const li = e.target.closest('li[data-id]'); if (li) { const u = unitById(Number(li.dataset.id)); if (u) planToggle(u, e.shiftKey); }
  });
  $('planBar').addEventListener('click', e => { const b = e.target.closest('[data-plan]'); if (b) { planCmd(b.dataset.plan, +b.dataset.id); b.blur(); } });
  $('planReport').addEventListener('click', e => {
    const el = $('planReport');
    if (e.target.closest('.x')) { el.hidden = true; reportHide = 0; return; }
    centreOn(Number(el.dataset.x), Number(el.dataset.y)); mark('way', Number(el.dataset.x), Number(el.dataset.y));
  });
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
    if (armed === 'plan' && draft && digit >= 1 && digit <= 3 && !e.shiftKey && !e.ctrlKey && !e.metaKey) { planBarrage(BKEY[digit - 1]); return; }
    if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (armed === 'plan' && draft) { e.preventDefault(); planConfirm(); return; }
      const p0 = Sim.plansOf(sim, 0)[0];
      if (p0 && (p0.phase === 'moving' || p0.phase === 'barrage')) { e.preventDefault(); planCmd('go'); return; }
    }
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
    else if (k === 'o') planStart();
    else if (k === 'p') { if (Sim.plansOf(sim, 0).length) planCmd('hold'); }
    else if (k === 'q') cmdHome();
    else if (k === 'x') arm('fire');
    else if (k === 'e') cmdEntrench();
    else if (k === 'h') cmdHalt();
    else if (k === 'g') arm('dig');
    else if (k === 'l') { if (handleArmy()) arm('connect'); }
    else if (k === 'r') { if (handleArmy()) arm('draw'); }
    else if (k === 't') cmdCharge();
    else if (k === 'v') cmdRetreat();
    else if (k === 'z') arm('fallback');
    else if (k === 'w') cmdFortify('wire');
    else if (k === 'k') cmdFortify('bunker');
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
    if (hudClock > 0.2) { hudClock = 0; refreshBar(); refreshPanel(); renderToasts(); refreshRoster(); refreshPlanBar(); refreshPlanPanel(); showReports(); if (!paused && sim.winner === null) checkAlerts(); }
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
  window.__game = { cam, get sim() { return sim; }, get ai() { return ai; }, centreOn, refreshAll: () => { refreshBar(); refreshPanel(); refreshRoster(); refreshPlanBar(); refreshPlanPanel(); showReports(); }, get draft() { return draft; }, get armed() { return armed; }, planStart, planPickTarget, planConfirm, start, Sim, toScreen, select: id => { selected.add(id); refreshPanel(); }, queue, groups, markers, ghosts };
})();
