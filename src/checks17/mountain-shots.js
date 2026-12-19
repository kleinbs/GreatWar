// Takes the README screenshots of the Italian Front's mountains: the whole valley at the start, and a battle in it.
//   node checks17/mountain-shots.js <abs path to index.html> <out dir> [seed] [seconds] [zoom]
const { chromium } = require('playwright');
const [page_, out] = [process.argv[2], process.argv[3]], seed = +process.argv[4] || 5, secs = +process.argv[5] || 240, zoom = +process.argv[6] || 0.8;
async function shot(b, name, seconds, scale, where) {
  const p = await b.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 2 });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + page_ + '?seed=' + seed); await p.waitForTimeout(700);
  await p.click('[data-front="italian"]'); await p.waitForTimeout(300);
  await p.click('[data-mine="italy"]'); await p.waitForTimeout(300);
  await p.keyboard.press('Space'); await p.waitForTimeout(200);
  if (seconds) {
    await p.evaluate(() => { window.__mine = AI.create(__game.sim, __game.mySide); });
    await p.evaluate(s => { const g = __game, sim = g.sim; for (let i = 0; i < s * 30 && sim.winner === null; i++) { AI.update(window.__mine, 1 / 30); AI.update(g.ai, 1 / 30); Sim.step(sim, 1 / 30); } g.refreshAll(); }, seconds);
  }
  const c = where || !scale ? { x: 0, y: 0 } : await p.evaluate(() => { const list = __game.sim.armies.filter(a => a.alive && a.mode !== 'column' && !a.engineer); return list.length ? { x: list.reduce((t, a) => t + a.x, 0) / list.length, y: list.reduce((t, a) => t + a.y, 0) / list.length } : { x: Sim.C.W / 2, y: Sim.C.H / 2 }; });
  await p.evaluate(([x, y, s]) => { const cam = __game.cam, C = Sim.C, cv = document.getElementById('map'); if (!s) { s = Math.min(cv.clientWidth / C.W, cv.clientHeight / C.H); x = C.W / 2; y = C.H / 2; } const hw = cv.clientWidth / 2 / s, hh = cv.clientHeight / 2 / s; cam.scale = s; cam.x = Math.max(hw, Math.min(C.W - hw, x)); cam.y = Math.max(hh, Math.min(C.H - hh, y)); }, [c.x, c.y, scale]);
  await p.keyboard.press('Space'); await p.waitForTimeout(1500); await p.keyboard.press('Space'); await p.waitForTimeout(200);
  await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  await p.screenshot({ path: out + '/' + name + '.jpg', type: 'jpeg', quality: 85 });
  await p.close(); return errs;
}
(async () => {
  const b = await chromium.launch();
  console.log('valley', await shot(b, '47-isonzo-valley', 0, 0, null));
  console.log('battle', await shot(b, '48-mountain-battle', secs, zoom, null));
  await b.close();
})();
