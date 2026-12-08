const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: Number(process.argv[4] || 1) });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.addInitScript(() => { let x = 4242; Math.random = () => { x = (x * 16807) % 2147483647; return x / 2147483647; }; });
  await p.goto('file://' + process.argv[2]); await p.waitForTimeout(800);
  await p.evaluate(() => { for (const b of document.querySelectorAll('button')) if (/begin/i.test(b.textContent) && b.offsetParent) b.click(); });
  await p.evaluate(() => { window.__me = window.__game.AI.create(window.__game.sim, 0); });
  const run = secs => p.evaluate(secs => { const g = window.__game, S = g.Sim; for (let i = 0; i < secs * 30; i++) { g.AI.update(g.ai, 1 / 30); if (window.__me) g.AI.update(window.__me, 1 / 30); S.step(g.sim, 1 / 30); } g.refreshAll(); }, secs);
  let info = null;
  for (let i = 0; i < 40 && !info; i++) { await run(15); info = await p.evaluate(() => { const g = window.__game, s = g.sim; const gun = s.guns.filter(x => x.alive && x.side === 0 && x.state === 'deployed').sort((a, b) => g.Sim.heightAt(s, b.x, b.y) - g.Sim.heightAt(s, a.x, a.y))[0]; if (!gun || g.Sim.heightAt(s, gun.x, gun.y) < 0.4) return null; return { id: gun.id, h: g.Sim.heightAt(s, gun.x, gun.y), t: s.time | 0 }; }); }
  console.log(JSON.stringify(info));
  if (info) { await p.evaluate(id => { const g = window.__game, gun = g.sim.guns.find(x => x.id === id); window.__me = null; g.select(id); g.cam.x = gun.x + 500; g.cam.y = gun.y; g.cam.scale = 0.55; g.refreshAll(); }, info.id); await p.waitForTimeout(400);
    console.log(await p.evaluate(() => document.getElementById('pBody').innerText)); await p.screenshot({ path: process.argv[3] + '-hillgun.png' }); }
  console.log('errors', JSON.stringify(errs)); await b.close();
})();
