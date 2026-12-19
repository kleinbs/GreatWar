// Takes the README screenshots of fronts: the new-battle card set up on the Eastern Front, and a battle on each front.
//   node checks16/fronts-shots.js <abs path to index.html> <out dir>
const { chromium } = require('playwright');
const [page_, out] = [process.argv[2], process.argv[3]];
async function battle(b, front, mine, seed, secs, scale, name, where) {
  const p = await b.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 2 });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + page_ + '?seed=' + seed); await p.waitForTimeout(700);
  await p.click('[data-front="' + front + '"]'); await p.waitForTimeout(400);
  await p.click('[data-mine="' + mine + '"]'); await p.waitForTimeout(400);
  if (!name) { await p.selectOption('#ngMonth', '1'); await p.waitForTimeout(200); await p.screenshot({ path: out + '/44-pick-a-front.jpg', type: 'jpeg', quality: 85 }); await p.close(); return errs; }
  await p.keyboard.press('Space'); await p.waitForTimeout(200);
  await p.evaluate(() => { window.__other = AI.create(__game.sim, 1 - __game.mySide); window.__mine = AI.create(__game.sim, __game.mySide); });
  await p.evaluate(s => { const g = __game, sim = g.sim; for (let i = 0; i < s * 30 && sim.winner === null; i++) { AI.update(window.__mine, 1 / 30); AI.update(g.ai, 1 / 30); Sim.step(sim, 1 / 30); } g.refreshAll(); }, secs);
  const c = where || await p.evaluate(() => { const list = __game.sim.armies.filter(a => a.alive && a.mode !== 'column'); return { x: list.reduce((t, a) => t + a.x, 0) / list.length, y: list.reduce((t, a) => t + a.y, 0) / list.length }; });
  await p.evaluate(([x, y, s]) => { const cam = __game.cam, C = Sim.C, cv = document.getElementById('map'), hw = cv.clientWidth / 2 / s, hh = cv.clientHeight / 2 / s; cam.scale = s; cam.x = Math.max(hw, Math.min(C.W - hw, x)); cam.y = Math.max(hh, Math.min(C.H - hh, y)); }, [c.x, c.y, scale]);
  await p.keyboard.press('Space'); await p.waitForTimeout(1500); await p.keyboard.press('Space'); await p.waitForTimeout(200);
  await p.screenshot({ path: out + '/' + name + '.jpg', type: 'jpeg', quality: 85 });
  await p.close(); return errs;
}
(async () => {
  const b = await chromium.launch();
  console.log('card', await battle(b, 'eastern', 'russia', 4242, 0, 1, null));
  console.log('western', await battle(b, 'western', 'britain', 777, 110, 1.0, '45-western-front'));
  console.log('eastern', await battle(b, 'eastern', 'russia', +process.argv[4] || 31, 120, +process.argv[5] || 0.75, '46-eastern-front'));
  await b.close();
})();
