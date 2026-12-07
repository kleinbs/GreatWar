// Engineer job queue with real mouse and keys. node queue.js <index.html> <outdir>
const { chromium } = require('playwright');
(async () => {
  const out = process.argv[3];
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 2 });
  await p.addInitScript(() => { let x = 16; Math.random = () => { x = (x * 16807) % 2147483647; return x / 2147483647; }; });
  const errs = []; p.on('pageerror', e => errs.push(e.stack)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto('file://' + require('path').resolve(process.argv[2])); await p.waitForTimeout(800);
  await p.evaluate(() => { for (const b of document.querySelectorAll('button')) if (/begin/i.test(b.textContent) && b.offsetParent) b.click(); });
  await p.waitForTimeout(300);
  const setup = await p.evaluate(() => {
    const g = window.__game, s = g.sim, S = g.Sim;
    window.put = (army, x, y) => { const dx = x - army.x, dy = y - army.y; army.x = x; army.y = y; army.order = null; army.entering = false; army.trail = army.trail.map(q => ({ x: q.x + dx, y: q.y + dy })); army.dots.forEach(d => { d.x += dx; d.y += dy; }); };
    window.run = secs => { for (let i = 0; i < secs * 30; i++) S.step(s, 1 / 30); g.refreshAll(); };
    s.armies.filter(a => a.side === 1).forEach((a, i) => window.put(a, 3300, 400 + i * 400));
    s.armies.filter(a => a.side === 0).forEach((a, i) => window.put(a, 500, 400 + i * 400));
    s.points[0] = 1000;
    const eng = S.buy(s, 0, 'engineers'); window.run(3);
    const road = s.roads[0], x0 = 900, y0 = S.roadY(road, x0);
    window.put(eng, x0, y0 + 40); window.run(2);
    g.cam.x = 1150; g.cam.y = y0 + 120; g.cam.scale = 0.9;
    g.select(eng.id); g.refreshAll();
    window.scene = { eng: eng.id, y0 };
    return { y0, x0 };
  });
  const box = await p.locator('canvas').first().boundingBox();
  const scr = async (x, y) => { const q = await p.evaluate(([x, y]) => window.__game.toScreen(x, y), [x, y]); return { x: box.x + q.x, y: box.y + q.y }; };
  const drag = async (a, b2, shift) => { if (shift) await p.keyboard.down('Shift'); await p.mouse.move(a.x, a.y); await p.mouse.down(); await p.mouse.move(b2.x, b2.y, { steps: 8 }); await p.mouse.up(); if (shift) await p.keyboard.up('Shift'); await p.waitForTimeout(150); };
  const click = async (a, shift) => { if (shift) await p.keyboard.down('Shift'); await p.mouse.click(a.x, a.y); if (shift) await p.keyboard.up('Shift'); await p.waitForTimeout(150); };
  const y0 = setup.y0;
  // 1. Reserve trench (now), 2. wire on it (queued), 3. a road from the main road (queued), 4. a road on from the end of that road (queued).
  await p.keyboard.press('u'); await drag(await scr(1100, y0 + 150), await scr(1100, y0 + 450), true);
  await p.keyboard.press('w'); await click(await scr(1100, y0 + 300), true);
  await p.keyboard.press('n'); await drag(await scr(1300, y0), await scr(1300, y0 + 400), true);
  await drag(await scr(1300, y0 + 400), await scr(1500, y0 + 550), true);
  await p.keyboard.press('Escape');
  const after = await p.evaluate(() => { const s = window.__game.sim, e = s.armies.find(a => a.id === window.scene.eng); return { job: e.job && e.job.kind, queue: (e.jobQueue || []).map(q => q.kind), text: document.getElementById('pBody') && document.getElementById('pBody').textContent.slice(0, 120), points: s.points[0] }; });
  await p.mouse.move(box.x + 50, box.y + 50); await p.waitForTimeout(300);
  await p.screenshot({ path: out + '/queue-planned.png' });
  const log = [];
  for (let k = 0; k < 40; k++) {
    const st = await p.evaluate(() => { window.run(10); const s = window.__game.sim, e = s.armies.find(a => a.id === window.scene.eng); return [Math.round(s.time), e.job ? e.job.kind + ':' + e.job.state : '-', (e.jobQueue || []).length, e.jobWait || '']; });
    log.push(st.join(' ')); if (st[1] === '-' && st[2] === 0) break;
  }
  const end = await p.evaluate(() => { const s = window.__game.sim, works = s.works.filter(w => w.reserve), eng = s.lanes.filter(l => l.kind === 'engineer'); return { reserve: works.map(w => ({ wire: w.wire })), roads: eng.map(l => [l.built | 0, l.pts.length]), events: s.events.filter(e => /Engineers/.test(e.text)).map(e => e.text), points: s.points[0] }; });
  await p.screenshot({ path: out + '/queue-done.png' });
  // A march order clears the queue.
  const cleared = await p.evaluate(() => { const g = window.__game, s = g.sim, S = g.Sim, e = s.armies.find(a => a.id === window.scene.eng); S.queueJob(s, e, 'trench', 1000, window.scene.y0 + 600); S.queueJob(s, e, 'trench', 1000, window.scene.y0 + 800); const before = [e.job && e.job.kind, e.jobQueue.length]; return before; });
  const sp = await scr(800, y0 + 100); await p.mouse.click(sp.x, sp.y, { button: 'right' }); await p.waitForTimeout(100);
  const cleared2 = await p.evaluate(() => { const e = window.__game.sim.armies.find(a => a.id === window.scene.eng); return [e.job && e.job.kind, e.jobQueue.length]; });
  console.log(JSON.stringify({ after, log, end, cleared, cleared2, errs }, null, 1));
  await b.close();
})();
