const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: Number(process.argv[4] || 1) });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.addInitScript(() => { let x = 777; Math.random = () => { x = (x * 16807) % 2147483647; return x / 2147483647; }; });
  await p.goto('file://' + process.argv[2]); await p.waitForTimeout(800);
  await p.evaluate(() => { for (const b of document.querySelectorAll('button')) if (/begin/i.test(b.textContent) && b.offsetParent) b.click(); });
  await p.evaluate(() => { window.__me = window.__game.AI.create(window.__game.sim, 0); });
  const run = secs => p.evaluate(secs => { const g = window.__game, S = g.Sim; for (let i = 0; i < secs * 30; i++) { g.AI.update(g.ai, 1 / 30); g.AI.update(window.__me, 1 / 30); S.step(g.sim, 1 / 30); } g.refreshAll(); return { t: g.sim.time | 0 }; }, secs);
  await run(600);
  const st = await p.evaluate(() => { const s = window.__game.sim; return { title: document.querySelector('h1').textContent, guns: s.guns.filter(g => g.alive).map(g => [g.side, g.name, g.state, Math.round(g.ammo), g.stormReady ? 'stormed' : '']), storms: s.events.filter(e => /storm of steel/.test(e.text)).length, forest: s.forest ? 'y' : 'n' }; });
  console.log(JSON.stringify(st));
  // Select a deployed blue gun and storm it.
  const gid = await p.evaluate(() => { const g = window.__game, s = g.sim; const gun = s.guns.find(x => x.alive && x.side === 0 && x.state === 'deployed' && x.firing) || s.guns.find(x => x.alive && x.side === 0 && x.state === 'deployed'); if (!gun) return null; gun.stormReady = 0; gun.ammo = Math.max(gun.ammo, 60); g.select(gun.id); g.cam.x = gun.x + 300; g.cam.y = gun.y; g.cam.scale = 0.9; g.refreshAll(); return gun.id; });
  console.log('gun', gid, await p.evaluate(() => { const e = document.getElementById('gStorm'); return [e.hidden, e.disabled, e.textContent]; }));
  await p.keyboard.press('m'); await p.waitForTimeout(100);
  await run(8);
  await p.evaluate(id => { const g = window.__game, gun = g.sim.guns.find(x => x.id === id); g.cam.x = gun.x + 350; g.cam.y = gun.y; g.refreshAll(); }, gid);
  await p.waitForTimeout(400);
  console.log(await p.evaluate(id => { const gun = window.__game.sim.guns.find(x => x.id === id); return JSON.stringify({ ammo: gun.ammo, until: gun.stormUntil, t: window.__game.sim.time, panel: document.getElementById('pBody').innerText.slice(0, 200) }); }, gid));
  await p.screenshot({ path: process.argv[3] + '-storm.png' });
  console.log('errors', JSON.stringify(errs)); await b.close();
})();
