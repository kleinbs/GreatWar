const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: Number(process.argv[4] || 1) });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.addInitScript(() => { let x = 777; Math.random = () => { x = (x * 16807) % 2147483647; return x / 2147483647; }; });
  await p.goto('file://' + process.argv[2]); await p.waitForTimeout(800);
  await p.evaluate(() => { for (const b of document.querySelectorAll('button')) if (/begin/i.test(b.textContent) && b.offsetParent) b.click(); });
  await p.evaluate(() => { window.__me = window.__game.AI.create(window.__game.sim, 0); });
  const run = secs => p.evaluate(secs => { const g = window.__game, S = g.Sim; for (let i = 0; i < secs * 30; i++) { g.AI.update(g.ai, 1 / 30); g.AI.update(window.__me, 1 / 30); S.step(g.sim, 1 / 30); } g.refreshAll(); return { t: g.sim.time | 0, reports: g.sim.reports.length, w: g.sim.winner }; }, secs);
  let shot = false, info;
  for (let i = 0; i < 80; i++) {
    info = await run(15);
    const r = await p.evaluate(() => { const el = document.getElementById('planReport'); return el.hidden ? null : el.innerText; });
    if (r && !shot) { shot = true; console.log('REPORT at', info.t, '\n' + r); await p.evaluate(() => { const el = document.getElementById('planReport'); const g = window.__game; g.centreOn(+el.dataset.x, +el.dataset.y); g.refreshAll(); }); await p.waitForTimeout(300); await p.screenshot({ path: process.argv[3] + '-report.png' }); }
    if (shot && info.t > 700) break;
    if (info.w !== null) break;
  }
  console.log('info', JSON.stringify(info));
  await p.keyboard.press('i'); await p.waitForTimeout(300);
  console.log('STATS\n' + await p.evaluate(() => document.getElementById('stats').innerText));
  await p.screenshot({ path: process.argv[3] + '-stats.png' });
  await p.keyboard.press('i'); await p.waitForTimeout(200);
  console.log('closed', await p.evaluate(() => document.getElementById('stats').hidden));
  await p.evaluate(() => { const s = window.__game.sim; for (const a of s.armies) if (a.side === 1) { a.alive = false; a.dots.length = 0; } });
  await p.evaluate(() => { for (const b of document.querySelectorAll('button')) if (/resume/i.test(b.textContent) && b.offsetParent) b.click(); });
  await p.waitForTimeout(800);
  console.log('END\n' + await p.evaluate(() => document.getElementById('end').innerText));
  await p.screenshot({ path: process.argv[3] + '-end.png' });
  console.log('errors', JSON.stringify(errs)); await b.close();
})();
