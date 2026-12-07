// Right click an old trench to occupy it. node occupy.js <index.html> <outdir>
const { chromium } = require('playwright');
(async () => {
  const out = process.argv[3];
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 2 });
  await p.addInitScript(() => { let x = 16; Math.random = () => { x = (x * 16807) % 2147483647; return x / 2147483647; }; });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto('file://' + process.argv[2]); await p.waitForTimeout(800);
  await p.evaluate(() => { for (const b of document.querySelectorAll('button')) if (/begin/i.test(b.textContent) && b.offsetParent) b.click(); });
  await p.waitForTimeout(300);
  await p.evaluate(() => {
    const g = window.__game;
    window.put = (army, x, y) => { const dx = x - army.x, dy = y - army.y; army.x = x; army.y = y; army.order = null; army.entering = false; army.trail = army.trail.map(q => ({ x: q.x + dx, y: q.y + dy })); army.dots.forEach(d => { d.x += dx; d.y += dy; }); };
    window.run = secs => { for (let i = 0; i < secs * 30; i++) g.Sim.step(g.sim, 1 / 30); g.refreshAll(); };
  });
  const setup = await p.evaluate(() => {
    const g = window.__game, s = g.sim, S = g.Sim;
    const reds = s.armies.filter(a => a.side === 1), blues = s.armies.filter(a => a.side === 0);
    reds.forEach((a, i) => window.put(a, 3300, 500 + i * 250));
    blues.forEach((a, i) => window.put(a, 700, 500 + i * 250));
    const A = blues[0], B = blues[1];
    window.put(A, 1150, 1000); window.put(B, 800, 1300);
    window.run(3); S.entrench(s, A); window.run(25);
    const dug = A.entrenched; S.entrench(s, A); window.run(8);        // climb out: leaves an old trench
    S.orderMove(s, A, 750, 850); window.run(30);
    window.scene = { A: A.id, B: B.id };
    g.cam.x = 1000; g.cam.y = 1000; g.cam.scale = 1;
    g.select(A.id); g.refreshAll();
    const w = s.works[s.works.length - 1];
    return { dug, works: s.works.length, w: w && { x: w.x, y: w.y, width: w.width, f: w.facing, cam: [g.cam.x, g.cam.y, g.cam.scale], scr: g.toScreen(w.x, w.y) }, A: [A.x, A.y, A.entrenched] };
  });
  console.log('setup', JSON.stringify(setup));
  const box = await p.locator('canvas').first().boundingBox();
  const scr = (x, y) => p.evaluate(([x, y]) => window.__game.toScreen(x, y), [x, y]);
  const off = await scr(setup.w.x - 300, setup.w.y);       // away from the trench
  await p.mouse.move(box.x + off.x, box.y + off.y); await p.waitForTimeout(200);
  const cur0 = await p.evaluate(() => document.querySelector('canvas').style.cursor);
  const on = await scr(setup.w.x, setup.w.y);
  await p.mouse.move(box.x + on.x, box.y + on.y, { steps: 5 }); await p.waitForTimeout(500);
  const cur1 = await p.evaluate(() => document.querySelector('canvas').style.cursor);
  // Headless screenshots leave the mouse pointer out: draw the canvas cursor where the mouse is.
  await p.evaluate(([x, y]) => { const c = document.querySelector('canvas').style.cursor, m = c.match(/url\("(.*)"\)/); if (!m) return; const img = document.createElement('img'); img.id = 'fakeCursor'; img.src = m[1]; Object.assign(img.style, { position: 'fixed', left: (x - 16) + 'px', top: (y - 18) + 'px', width: '32px', height: '32px', zIndex: 99, pointerEvents: 'none' }); document.body.appendChild(img); }, [box.x + on.x, box.y + on.y]);
  await p.waitForTimeout(200);
  await p.screenshot({ path: out + '/occupy-hover.png' });
  await p.evaluate(() => document.getElementById('fakeCursor') && document.getElementById('fakeCursor').remove());
  await p.mouse.click(box.x + on.x, box.y + on.y, { button: 'right' }); await p.waitForTimeout(200);
  const order = await p.evaluate(() => { const a = window.__game.sim.armies.find(a => a.id === window.scene.A); return a.order && { occupy: a.order.occupy, entrench: a.order.entrench }; });
  const res = await p.evaluate(() => { window.run(40); const s = window.__game.sim, a = s.armies.find(a => a.id === window.scene.A); return { entrenched: a.entrenched, digging: a.digging, how: a.how, works: s.works.length }; });
  await p.waitForTimeout(500); await p.screenshot({ path: out + '/occupy-done.png' });
  // Two armies share one old trench: climb out again and send A and B together.
  const two = await p.evaluate(() => {
    const g = window.__game, s = g.sim, S = g.Sim, A = s.armies.find(a => a.id === window.scene.A), B = s.armies.find(a => a.id === window.scene.B);
    S.entrench(s, A); window.run(8); S.orderMove(s, A, 750, 800); window.run(30);
    g.select(B.id); g.select(A.id); g.refreshAll(); const w = s.works[s.works.length - 1]; return { w: { x: w.x, y: w.y } };
  });
  const on2 = await scr(two.w.x, two.w.y);
  await p.mouse.move(box.x + on2.x, box.y + on2.y, { steps: 4 }); await p.waitForTimeout(200);
  await p.mouse.click(box.x + on2.x, box.y + on2.y, { button: 'right' });
  const res2 = await p.evaluate(() => { window.run(60); const s = window.__game.sim; return [window.scene.A, window.scene.B].map(id => { const a = s.armies.find(a => a.id === id); return { e: a.entrenched, how: a.how, x: a.x | 0, y: a.y | 0, w: a.width | 0 }; }); });
  // Off the trench, a right click still just marches.
  const plain = await p.evaluate(() => { const g = window.__game; return g.sim.armies.filter(a => a.side === 0).length; });
  console.log(JSON.stringify({ cur0, cur1: cur1.slice(0, 40), order, res, res2, errs }));
  await b.close();
})();
