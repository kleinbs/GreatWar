// Captures the README screenshots: both sides played by the computer, camera moved to the action.
// Needs Playwright. Usage: node docs/screenshots/capture.js <abs path to index.html> <out dir> [tag]
const { chromium } = require('playwright');
const page_ = process.argv[2], out = process.argv[3], tag = process.argv[4] || 'c';
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 2 });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + page_); await p.waitForTimeout(600);
  await p.keyboard.press('Space'); await p.waitForTimeout(200);
  await p.evaluate(() => { window.__blue = AI.create(__game.sim, 0); });
  const run = secs => p.evaluate(s => { const g = __game, sim = g.sim; for (let i = 0; i < s * 30 && sim.winner === null; i++) { AI.update(window.__blue, 1 / 30); AI.update(g.ai, 1 / 30); Sim.step(sim, 1 / 30); } g.refreshAll(); return sim.time; }, secs);
  const live = async ms => { await p.keyboard.press('Space'); const t0 = Date.now(); while (Date.now() - t0 < ms) { await p.evaluate(() => AI.update(window.__blue, 0.1)); await p.waitForTimeout(100); } };
  const pause = () => p.keyboard.press('Space');
  const chrome = on => p.evaluate(on => { let s = document.getElementById('cine'); if (!s) { s = document.createElement('style'); s.id = 'cine'; document.head.appendChild(s); } s.textContent = on ? '' : 'header,#side,#panel,#banner,#toasts,#hangar,#planBar,#tip{display:none!important}'; }, on);
  const cam = (x, y, s) => p.evaluate(([x, y, s]) => { const c = __game.cam, C = Sim.C; const cv = document.getElementById('map'); const hw = cv.clientWidth / 2 / s, hh = cv.clientHeight / 2 / s;
    c.scale = s; c.x = Math.max(hw, Math.min(C.W - hw, x)); c.y = Math.max(hh, Math.min(C.H - hh, y)); }, [x, y, s]);
  const shot = async (name, x, y, s, ms = 1800) => { await cam(x, y, s); await live(ms); await cam(x, y, s); await p.waitForTimeout(150); await p.screenshot({ path: `${out}/${tag}-${name}.png` }); await pause(); };
  const find = fn => p.evaluate(`(${fn})(__game.sim)`);
  await chrome(false); await p.waitForTimeout(300);
  // 1. columns on the march
  await run(14);
  let c = await find(s => { const a = s.armies.filter(a => a.alive && a.side === 0 && a.mode === 'column'); if (!a.length) return null; const x = a.reduce((t, a) => t + a.x, 0) / a.length, y = a.reduce((t, a) => t + a.y, 0) / a.length; return { x, y }; });
  if (c) await shot('1-march', c.x, c.y, 1.4);
  // 2. first contact: lines deploy
  for (let i = 0; i < 20; i++) { c = await find(s => { let best = null; for (const a of s.armies) for (const e of s.armies) if (a.alive && e.alive && a.side === 0 && e.side === 1 && a.mode === 'line' && e.mode === 'line' && !a.entrenched) { const d = Math.hypot(a.x - e.x, a.y - e.y); if (d < 400 && (!best || d < best.d)) best = { d, x: (a.x + e.x) / 2, y: (a.y + e.y) / 2 }; } return best; }); if (c) break; await run(5); }
  if (c) await shot('2-contact', c.x, c.y, 1.3);
  // 3. a charge over the top
  let t = 0;
  for (let i = 0; i < 160; i++) { c = await find(s => { const a = s.armies.find(a => a.alive && a.charge && a.charge.phase === 'advance' && a.dots.length > 40 && a.charge.home && Math.hypot(a.x - a.charge.home.x, a.y - a.charge.home.y) > 90); return a ? { x: a.x, y: a.y, side: a.side, t: s.time } : null; }); if (c) break; await run(2); }
  if (c) { await shot('3-charge', c.x, c.y, 1.6, 700); console.log('charge at', c.t); }
  // 4. the trench line with guns and craters, wide
  c = await find(s => { const e = s.armies.filter(a => a.alive && a.entrenched); if (!e.length) return null; return { x: e.reduce((t, a) => t + a.x, 0) / e.length, y: e.reduce((t, a) => t + a.y, 0) / e.length }; });
  if (c) await shot('4-trenches', c.x, c.y, 0.62, 2200);
  // 5. guns in action
  c = await find(s => { const g = s.guns.find(g => g.alive && g.side === 0 && g.state === 'deployed') || s.guns.find(g => g.alive && g.state === 'deployed'); return g ? { x: g.x, y: g.y } : null; });
  if (c) await shot('5-guns', c.x + 250, c.y, 1.2, 2200);
  // 6. aircraft
  c = await find(s => { const q = s.planes.find(q => q.alive && q.state !== 'home' && q.x > 100 && q.x < 3100); return q ? { x: q.x, y: q.y } : null; });
  if (c) await shot('6-air', c.x, c.y, 1.5, 600);
  // 7. full interface
  await chrome(true); await p.waitForTimeout(400);
  c = await find(s => { const e = s.armies.filter(a => a.alive && a.entrenched && a.side === 0); return e.length ? { x: e[0].x + 200, y: e[0].y } : { x: 1600, y: 1000 }; });
  await shot('7-interface', c.x, c.y, 0.75, 2200);
  console.log('t', await p.evaluate(() => Math.round(__game.sim.time)), 'errors', errs.length, errs.slice(0, 3));
  await b.close();
})();
