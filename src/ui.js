/* ============================================================
   DRAWING AND CONTROLS — reads the simulation, never changes
   its rules. Swap this section to change how the game looks.
   ============================================================ */
(() => {
  const C = Sim.C;
  const $ = id => document.getElementById(id);
  const canvas = $('map'), ctx = canvas.getContext('2d');
  const COL = { field: '#d3cba6', grid: 'rgba(70,62,30,0.10)', edge: '#8c8459', side: ['#1d4f91', '#a82e25'], dead: ['#5d6b80', '#86605a'], trench: '#4a3a22', sel: '#f2c230' };
  const SPEEDS = [0.5, 1, 2, 4];
  const HINT = document.getElementById('hint').textContent;

  let sim, ai, seed = Math.floor(Math.random() * 1e6) + 1;
  let speedIdx = 1, paused = true, started = false, showEnemyNumbers = false;
  let selected = new Set();
  let armed = null;              // 'dig' | 'connect' | 'draw': what the next click or drag on the map will do
  const cam = { x: C.W / 2, y: C.H / 2, scale: 1 };
  let cw = 0, ch = 0, dpr = 1;
  const toasts = [];
  let eventCursor = 0;

  function newGame() {
    sim = Sim.create(seed++);
    ai = AI.create(sim, 1);
    selected.clear(); eventCursor = 0; toasts.length = 0;
    $('end').hidden = true;
    fit(); refreshPanel(); refreshBar();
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
    if (a.charge) return a.charge.phase === 'advance' ? 'Charging over open ground' : a.charge.phase === 'melee' ? 'Fighting at the enemy line' : 'Falling back to its own line';
    if (a.leaving > 0) return 'Leaving trenches';
    if (a.entrenched) return a.firing ? 'Entrenched, under attack' : 'Entrenched';
    if (a.digging) return 'Digging in ' + Math.round(a.dig * 100) + '%';
    if (a.formed < 0.9) return 'Deploying ' + Math.round(a.formed * 100) + '%';
    if (a.firing) return a.order ? 'Advancing in line' : 'Engaged';
    return 'Deployed in line';
  }
  const shortState = a => a.mode === 'column' ? '' : a.charge ? (a.charge.phase === 'retreat' ? 'falling back' : 'charging') : a.entrenched ? 'dug in' : a.digging ? 'digging' : a.formed < 0.9 ? 'deploying' : '';
  const men = n => (n * C.MEN_PER_DOT).toLocaleString('en-US');

  // Zigzag trench along the front of a line, growing from the centre while digging.
  function drawTrench(g, p, alpha) {
    if (p <= 0) return;
    const fx = Math.cos(g.facing), fy = Math.sin(g.facing), rx = -fy, ry = fx, front = g.depth / 2 + 7;
    const cx = g.x + fx * front, cy = g.y + fy * front, half = g.width / 2 * p + 4;
    ctx.strokeStyle = COL.trench; ctx.lineWidth = Math.max(2.4, 1.6 / cam.scale); ctx.lineJoin = 'round'; ctx.globalAlpha = alpha;
    ctx.beginPath();
    let k = 0;
    for (let s = -half; s <= half; s += 9, k++) {
      const z = (k % 2 ? 3.2 : -3.2), o = Sim.bendAt(g, s);
      const x = cx + rx * s + fx * (z + o), y = cy + ry * s + fy * (z + o);
      k ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.stroke(); ctx.globalAlpha = 1;
  }
  // Closest point on an army's line (or its column head) to a world point.
  function nearOn(a, x, y) {
    if (a.mode !== 'line') return { x: a.x, y: a.y };
    const rx = -Math.sin(a.facing), ry = Math.cos(a.facing);
    const s = Math.max(-a.width / 2, Math.min(a.width / 2, (x - a.x) * rx + (y - a.y) * ry)), o = Sim.bendAt(a, s);
    return { x: a.x + rx * s + Math.cos(a.facing) * o, y: a.y + ry * s + Math.sin(a.facing) * o };
  }

  function draw(now) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#161b17'; ctx.fillRect(0, 0, cw, ch);
    ctx.save();
    ctx.translate(cw / 2, ch / 2); ctx.scale(cam.scale, cam.scale); ctx.translate(-cam.x, -cam.y);

    ctx.fillStyle = COL.field; ctx.fillRect(0, 0, C.W, C.H);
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
        if (r.cut[side]) {
          ctx.fillStyle = COL.field; ctx.beginPath(); ctx.arc(x, y, u, 0, 7); ctx.fill(); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(x - u * 0.55, y - u * 0.55); ctx.lineTo(x + u * 0.55, y + u * 0.55); ctx.moveTo(x + u * 0.55, y - u * 0.55); ctx.lineTo(x - u * 0.55, y + u * 0.55); ctx.stroke();
        } else { ctx.beginPath(); ctx.arc(x, y, u, 0, 7); ctx.fill(); }
      }
    }
    ctx.lineCap = 'butt';
    ctx.strokeStyle = COL.edge; ctx.lineWidth = 3 / cam.scale; ctx.strokeRect(0, 0, C.W, C.H);

    const dot = Math.max(1.5 / cam.scale, Math.min(3.6, 4.4 / Math.sqrt(cam.scale) * 0.5));
    // The fallen stay on the field for a while, so you can see where the fighting was.
    for (const c of sim.corpses) {
      const age = sim.time - c.t;
      ctx.globalAlpha = Math.max(0.18, 0.7 - age / 120);
      ctx.fillStyle = COL.dead[c.side];
      ctx.fillRect(c.x - dot / 2, c.y - dot / 2, dot, dot);
    }
    ctx.globalAlpha = 1;

    const live = sim.armies.filter(a => a.alive);
    for (const a of live) {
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
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(a.order.x, a.order.y); ctx.stroke(); ctx.setLineDash([]);
          ctx.beginPath();
          if (a.order.entrench) {                 // a little zigzag marks a dig-in destination
            const u = 5 / cam.scale;
            for (let k = -3; k <= 3; k++) { const x = a.order.x + (k % 2 ? u : -u), y = a.order.y + k * u * 1.4; k === -3 ? ctx.moveTo(x, y) : ctx.lineTo(x, y); }
            ctx.lineWidth = 2.5 / cam.scale;
          } else ctx.arc(a.order.x, a.order.y, 6 / cam.scale, 0, 7);
          ctx.stroke(); ctx.restore();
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
      for (let i = 0; i < dots.length; i++) ctx.fillRect(dots[i].x - dot / 2, dots[i].y - dot / 2, dot, dot);

      // Rifle fire: a flicker of thin lines towards the enemy.
      if (a.firing && a.near && a.near.alive && !paused && a.near.dots.length) {
        const shots = Math.max(1, Math.round(dots.length / 70 * (a.mode === 'line' ? a.formed : 0.2)));
        ctx.strokeStyle = 'rgba(255,244,200,0.55)'; ctx.lineWidth = 1 / cam.scale; ctx.beginPath();
        for (let s = 0; s < shots; s++) {
          const p = dots[(Math.random() * dots.length) | 0], q = a.near.dots[(Math.random() * a.near.dots.length) | 0];
          const t0 = 0.1 + Math.random() * 0.3, t1 = t0 + 0.35;
          ctx.moveTo(p.x + (q.x - p.x) * t0, p.y + (q.y - p.y) * t0); ctx.lineTo(p.x + (q.x - p.x) * t1, p.y + (q.y - p.y) * t1);
        }
        ctx.stroke();
      }
    }
    // Who is fighting whom: a marching dashed line from each firing army to its target.
    ctx.lineCap = 'butt';
    for (const a of live) {
      if (!a.firing || !a.near || !a.near.alive) continue;
      const t = a.near;
      const q = nearOn(t, a.x, a.y), p = nearOn(a, q.x, q.y);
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
    if (drag && drag.stroke) {
      ctx.strokeStyle = COL.sel; ctx.lineWidth = 3 / cam.scale; ctx.lineJoin = 'round'; ctx.beginPath();
      drag.stroke.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.stroke();
    }
    // Handles for reshaping the selected trench.
    const ha = handleArmy();
    if (ha) {
      const dragging = drag && drag.handle != null && drag.army === ha;
      const b = dragging ? drag.preview : ha.bend;
      if (dragging) {
        const ghost = { width: ha.width, bend: b };
        const fx = Math.cos(ha.facing), fy = Math.sin(ha.facing), front = ha.depth / 2 + 7;
        ctx.strokeStyle = COL.sel; ctx.lineWidth = 2 / cam.scale; ctx.setLineDash([7 / cam.scale, 5 / cam.scale]); ctx.beginPath();
        for (let k = 0; k <= 40; k++) {
          const s = (k / 40 - 0.5) * ha.width, o = Sim.bendAt(ghost, s) + front;
          const x = ha.x - fy * s + fx * o, y = ha.y + fx * s + fy * o;
          k ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
        }
        ctx.stroke(); ctx.setLineDash([]);
      }
      for (let k = 0; k < b.length; k++) {
        const p = handlePos(ha, k, b);
        ctx.beginPath(); ctx.arc(p.x, p.y, 6 / cam.scale, 0, 7);
        ctx.fillStyle = dragging && drag.handle === k ? '#fff' : COL.sel; ctx.fill();
        ctx.strokeStyle = '#3a2c08'; ctx.lineWidth = 1.5 / cam.scale; ctx.stroke();
      }
    }
    ctx.restore();

    // Labels in screen space so they stay readable at any zoom.
    ctx.font = '600 11px "IBM Plex Sans", system-ui, sans-serif'; ctx.textBaseline = 'middle';
    for (const a of live) {
      const own = a.side === 0;
      const st = shortState(a);
      let text = own || showEnemyNumbers ? (a.dots.length * C.MEN_PER_DOT / 1000).toFixed(1) + 'k' : '';
      if (st) text += (text ? ' · ' : '') + st;
      if (a.firing && !st) text += (text ? ' · ' : '') + 'engaged';
      if (a.flanked && a.firing) text += (text ? ' · ' : '') + 'flanked';
      if (!text) continue;
      const mid = a.mode === 'line' ? Sim.bendAt(a, 0) : 0;
      const p = toScreen(a.x + Math.cos(a.facing) * mid, a.y + Math.sin(a.facing) * mid);
      const off = (a.mode === 'line' ? a.depth / 2 + 16 : 20) * cam.scale + 12;
      const bx = a.mode === 'line' ? p.x - Math.cos(a.facing) * off : p.x;
      const by = a.mode === 'line' ? p.y - Math.sin(a.facing) * off : p.y - off;
      const w = ctx.measureText(text).width + 10;
      ctx.fillStyle = 'rgba(22,27,23,0.82)';
      ctx.beginPath(); ctx.roundRect(bx - w / 2, by - 8, w, 16, 3); ctx.fill();
      ctx.fillStyle = own ? '#bcd3f2' : '#f3c0b8'; ctx.textAlign = 'center';
      ctx.fillText(text, bx, by + 0.5);
      if (a.charge) {                                  // charge morale
        const mw = Math.max(w, 44);
        ctx.fillStyle = 'rgba(22,27,23,0.82)'; ctx.fillRect(bx - mw / 2, by + 10, mw, 6);
        ctx.fillStyle = a.charge.morale > 0.35 ? '#f2c230' : '#d8594d'; ctx.fillRect(bx - mw / 2 + 1, by + 11, (mw - 2) * a.charge.morale, 4);
      }
    }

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

  /* ---------- HUD ---------- */
  function refreshBar() {
    const b = Sim.strength(sim, 0), r = Sim.strength(sim, 1);
    $('blueMen').textContent = men(b); $('redMen').textContent = men(r);
    $('balance').style.setProperty('--blue', (b + r ? b / (b + r) * 100 : 50) + '%');
    const t = Math.floor(sim.time);
    $('clock').textContent = Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
    const wait = Math.max(0, Math.ceil(sim.nextReinf - sim.time)), open = sim.roadsOpen[0];
    $('supply').textContent = 'Reinforcements in ' + wait + ' s · ' + open + ' of ' + sim.roads.length + ' roads open';
    $('supply').classList.toggle('warn', open < sim.roads.length);
    $('pause').textContent = paused ? 'Resume' : 'Pause';
    $('pause').setAttribute('aria-pressed', paused);
    document.querySelectorAll('[data-speed]').forEach(el => el.setAttribute('aria-pressed', Number(el.dataset.speed) === speedIdx));
  }

  function selArmies() { return sim.armies.filter(a => a.alive && selected.has(a.id)); }

  function refreshPanel() {
    const list = selArmies();
    const panel = $('panel');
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
        (a.flanked && a.firing ? ' · <span class="warn">flanked</span>' : '') +
        (a.charge ? ' · charge morale <b>' + Math.round(a.charge.morale * 100) + '%</b>' : '') +
        (a.firing && a.near ? ' · firing on enemy ' + a.near.name : '') +
        (a.entrenched || a.charge ? '' : ' · speed ' + Math.round(Sim.speedOf(a.dots.length)));
    } else {
      const n = list.reduce((s, a) => s + a.dots.length, 0);
      $('pTitle').textContent = list.length + ' armies selected';
      $('pBody').innerHTML = '<b>' + men(n) + '</b> troops · ' + list.map(a => a.name.replace(' Army', '')).join(', ');
    }
    const allIn = list.every(a => a.entrenched), anyDig = list.some(a => a.digging);
    $('marchDig').hidden = list.every(a => a.entrenched || a.charge);
    $('bend').hidden = !list.some(a => a.bend && a.leaving <= 0);
    $('pTip').hidden = !handleArmy();
    $('hint').hidden = !armed;
    $('connect').hidden = $('drawShape').hidden = !handleArmy();
    const charging = list.some(a => a.charge);
    $('charge').hidden = !charging && !list.some(a => a.mode === 'line' && a.leaving <= 0 && a.near && a.nearDist < C.CHARGE_RANGE);
    $('charge').textContent = charging ? 'Fall back (T)' : 'Over the top (T)';
    $('entrench').hidden = $('halt').hidden = charging;
    $('entrench').textContent = allIn ? 'Leave trench (E)' : anyDig && list.length === 1 ? 'Stop digging (E)' : 'Entrench (E)';
  }

  function toast(text, cls) {
    toasts.push({ text, cls, until: performance.now() + 5000 });
    renderToasts();
  }
  function renderToasts() {
    const now = performance.now();
    while (toasts.length && toasts[0].until < now) toasts.shift();
    const el = $('toasts');
    const html = toasts.slice(-4).map(t => '<div class="toast ' + (t.cls || '') + '">' + t.text + '</div>').join('');
    if (el.innerHTML !== html) el.innerHTML = html;
  }

  /* ---------- commands from the player ---------- */
  function cmdMove(wx, wy, digIn) {
    const list = selArmies(); if (!list.length) return;
    let cx = 0, cy = 0; list.forEach(a => { cx += a.x; cy += a.y; }); cx /= list.length; cy /= list.length;
    let blocked = 0;
    for (const a of list) {
      const ok = Sim.orderMove(sim, a, wx + (a.x - cx), wy + (a.y - cy), digIn);
      if (!ok) blocked++;
    }
    if (blocked && !list.some(a => a.charge)) toast(blocked === 1 && list.length === 1 ? list[0].name + ' is entrenched and cannot move. Leave the trenches first.' : blocked + ' entrenched ' + (blocked === 1 ? 'army' : 'armies') + ' stayed put. Leave the trenches first.');
    refreshPanel();
  }
  function cmdEntrench() {
    const list = selArmies(); if (!list.length) return;
    const allIn = list.every(a => a.entrenched);
    for (const a of list) {
      if (allIn) Sim.entrench(sim, a);
      else if (list.length === 1 || (!a.entrenched && !a.digging)) Sim.entrench(sim, a);
    }
    refreshPanel();
  }
  function cmdBend() { selArmies().forEach(a => Sim.bendToEnemy(sim, a)); refreshPanel(); }
  const ARM_HINT = {
    dig: 'Click the map where the army should march and dig in · Esc cancels',
    connect: 'Click the friendly trench to connect this one to · Esc cancels',
    draw: 'Drag along the map to draw the shape of the trench · Esc cancels'
  };
  function arm(mode) {
    if (mode && !selArmies().length) mode = null;
    if (mode === armed) mode = null;                      // pressing the same button again cancels
    armed = mode;
    $('marchDig').setAttribute('aria-pressed', armed === 'dig');
    $('connect').setAttribute('aria-pressed', armed === 'connect');
    $('drawShape').setAttribute('aria-pressed', armed === 'draw');
    canvas.style.cursor = armed ? 'cell' : '';
    $('hint').textContent = armed ? ARM_HINT[armed] : HINT;
  }
  function cmdCharge() {
    const list = selArmies(); if (!list.length) return;
    const charging = list.filter(a => a.charge);
    if (charging.length) charging.forEach(a => Sim.fallBack(sim, a));
    else {
      let sent = 0; list.forEach(a => { if (Sim.charge(sim, a)) sent++; });
      if (!sent) toast('No enemy close enough to charge. The army must be deployed or dug in with the enemy in sight.');
    }
    refreshPanel();
  }
  // Turn a freehand stroke into the trench's shape: each stretch the stroke passes takes its position.
  function applyStroke(a, pts) {
    const fx = Math.cos(a.facing), fy = Math.sin(a.facing), front = a.depth / 2 + 7;
    const q = pts.map(p => ({ l: -(p.x - a.x) * fy + (p.y - a.y) * fx, f: (p.x - a.x) * fx + (p.y - a.y) * fy - front }));
    const b = a.bend.slice(), K = b.length; let changed = false;
    for (let k = 0; k < K; k++) {
      const lat = (k / (K - 1) - 0.5) * a.width;
      for (let i = 0; i + 1 < q.length; i++) {
        const p0 = q[i], p1 = q[i + 1];
        if ((p0.l - lat) * (p1.l - lat) <= 0 && p0.l !== p1.l) { b[k] = p0.f + (p1.f - p0.f) * (lat - p0.l) / (p1.l - p0.l); changed = true; break; }
      }
    }
    if (changed) Sim.reshape(sim, a, b);
    else toast('Draw along the length of the trench to reshape it.');
  }
  function cmdHalt() { selArmies().forEach(a => Sim.halt(sim, a)); refreshPanel(); }

  function armyAt(wx, wy) {
    let best = null, bd = (18 / cam.scale) ** 2;
    for (const a of sim.armies) if (a.alive && a.side === 0) {
      for (const d of a.dots) { const q = (d.x - wx) ** 2 + (d.y - wy) ** 2; if (q < bd) { bd = q; best = a; } }
    }
    return best;
  }

  /* ---------- pointer input ---------- */
  let drag = null;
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
        if (Math.hypot(q.x - p.x, q.y - p.y) < grab) { drag.handle = k; drag.army = ha; drag.preview = ha.bend.slice(); break; }
      }
    }
  });
  canvas.addEventListener('pointermove', e => {
    const p = local(e);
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
      const a = drag.army, w = toWorld(p.x, p.y), b = drag.preview;
      const fx = Math.cos(a.facing), fy = Math.sin(a.facing);
      const lat = (drag.handle / (b.length - 1) - 0.5) * a.width;
      const fwd = (w.x - (a.x - fy * lat)) * fx + (w.y - (a.y + fx * lat)) * fy - a.depth / 2 - 7;
      b[drag.handle] = Math.max(-C.MAX_BEND, Math.min(C.MAX_BEND, fwd));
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
    if (d.handle != null) { if (d.moved && d.army.alive) Sim.reshape(sim, d.army, d.preview); refreshPanel(); return; }
    if (d.box) {
      const a = toWorld(Math.min(d.sx, d.cx), Math.min(d.sy, d.cy)), b = toWorld(Math.max(d.sx, d.cx), Math.max(d.sy, d.cy));
      if (!d.shift) selected.clear();
      for (const arm of sim.armies) if (arm.alive && arm.side === 0 && arm.dots.some(q => q.x >= a.x && q.x <= b.x && q.y >= a.y && q.y <= b.y)) selected.add(arm.id);
      refreshPanel(); return;
    }
    if (d.moved) return;                                    // it was a pan
    if (d.stroke) { if (d.stroke.length > 2 && d.army.alive) applyStroke(d.army, d.stroke); arm(null); refreshPanel(); return; }
    if (armed === 'dig' && (d.button === 0 || d.button === 2)) { cmdMove(w.x, w.y, true); arm(null); return; }
    if (armed === 'connect' && d.button === 0) {
      const a = selArmies()[0], b = armyAt(w.x, w.y);
      if (a && b && b !== a) { if (!Sim.connect(sim, a, b)) toast('Those two trenches cannot be joined. Both must be dug in, with their ends within reach of each other.'); }
      else toast('Click another of your dug-in armies to connect to it.');
      arm(null); refreshPanel(); return;
    }
    if (d.button === 2) { cmdMove(w.x, w.y, d.alt); return; }
    if (d.button !== 0) return;
    const hit = armyAt(w.x, w.y);
    if (hit) {
      if (d.shift) { selected.has(hit.id) ? selected.delete(hit.id) : selected.add(hit.id); }
      else { selected.clear(); selected.add(hit.id); }
    } else if (d.touch && selected.size) { cmdMove(w.x, w.y); return; }
    else if (!d.shift) selected.clear();
    refreshPanel();
  };
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);
  canvas.addEventListener('wheel', e => { e.preventDefault(); const p = local(e); zoomAt(p.x, p.y, Math.exp(-e.deltaY * 0.0015)); }, { passive: false });

  /* ---------- buttons and keys ---------- */
  function setPaused(v) { paused = v; refreshBar(); }
  function start() { started = true; $('intro').hidden = true; setPaused(false); canvas.focus(); }
  $('start').addEventListener('click', start);
  $('pause').addEventListener('click', () => { if (started) setPaused(!paused); });
  document.querySelectorAll('[data-speed]').forEach(el => el.addEventListener('click', () => { speedIdx = Number(el.dataset.speed); refreshBar(); }));
  $('entrench').addEventListener('click', cmdEntrench);
  $('halt').addEventListener('click', cmdHalt);
  $('marchDig').addEventListener('click', () => arm('dig'));
  $('connect').addEventListener('click', () => arm('connect'));
  $('drawShape').addEventListener('click', () => arm('draw'));
  $('charge').addEventListener('click', cmdCharge);
  $('bend').addEventListener('click', cmdBend);
  $('fit').addEventListener('click', fit);
  $('help').addEventListener('click', () => { $('intro').hidden = false; $('start').textContent = started ? 'Back to the battle' : 'Begin'; setPaused(true); });
  $('again').addEventListener('click', () => { newGame(); setPaused(false); });
  $('restart').addEventListener('click', () => { newGame(); if (started) setPaused(false); });
  $('enemyNumbers').addEventListener('change', e => { showEnemyNumbers = e.target.checked; });

  const keys = new Set();
  window.addEventListener('keydown', e => {
    if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) && e.target.type !== 'checkbox') return;
    const k = e.key.toLowerCase();
    if (k === ' ') { e.preventDefault(); if (!started) start(); else if (!$('intro').hidden) start(); else setPaused(!paused); return; }
    if (!started) return;
    if (k >= '1' && k <= '4') { speedIdx = Number(k) - 1; refreshBar(); }
    else if (k === 'e') cmdEntrench();
    else if (k === 'h') cmdHalt();
    else if (k === 'g') arm('dig');
    else if (k === 'l') { if (handleArmy()) arm('connect'); }
    else if (k === 'r') { if (handleArmy()) arm('draw'); }
    else if (k === 't') cmdCharge();
    else if (k === 'c') cmdBend();
    else if (k === 'f') fit();
    else if (k === 'escape') { if (armed) arm(null); else { selected.clear(); refreshPanel(); } }
    else if (k === 'tab') {
      e.preventDefault();
      const own = sim.armies.filter(a => a.alive && a.side === 0); if (!own.length) return;
      const cur = own.findIndex(a => selected.has(a.id));
      selected.clear(); selected.add(own[(cur + 1) % own.length].id); refreshPanel();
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
      while (acc >= DT && steps < 16) { AI.update(ai, DT); Sim.step(sim, DT); acc -= DT; steps++; }
      if (steps === 16) acc = 0;
      while (eventCursor < sim.events.length) {
        const ev = sim.events[eventCursor++];
        toast((ev.side === 0 ? 'Your ' : 'Enemy ') + ev.text, ev.side === 0 ? 'blue' : 'red');
      }
      if (sim.winner !== null) endGame();
    }
    draw(now);
    hudClock += real;
    if (hudClock > 0.2) { hudClock = 0; refreshBar(); refreshPanel(); renderToasts(); }
    requestAnimationFrame(frame);
  }

  function endGame() {
    const won = sim.winner === 0;
    $('endTitle').textContent = won ? 'Victory' : sim.winner === 1 ? 'Defeat' : 'Mutual ruin';
    const t = Math.floor(sim.time);
    $('endBody').textContent = (won ? 'The enemy army is destroyed. You have ' + men(Sim.strength(sim, 0)) + ' troops left standing'
      : 'Your army is destroyed. The enemy has ' + men(Sim.strength(sim, 1)) + ' troops left standing') +
      ' after ' + Math.floor(t / 60) + ' min ' + (t % 60) + ' s.';
    $('end').hidden = false; refreshBar();
  }

  new ResizeObserver(() => { resize(); }).observe(canvas);
  resize(); newGame();
  requestAnimationFrame(frame);
  window.__game = { get sim() { return sim; }, start, Sim, select: id => { selected.add(id); refreshPanel(); } };
})();
