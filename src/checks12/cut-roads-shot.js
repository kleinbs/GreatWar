// Screenshot of a road glowing red because an enemy army sits across it behind your army.
// Usage (from src/, after sh build.sh): node checks12/cut-roads-shot.js <abs path to index.html> <out dir> [seed]
const { chromium } = require('playwright');
const [pagePath, out, seedArg] = process.argv.slice(2), seed = +seedArg || 1;
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.goto('file://' + pagePath + '?seed=' + seed); await page.waitForTimeout(800);
  await page.evaluate(() => __game.start()); await page.waitForTimeout(200);
  const centre = await page.evaluate(() => {
    const game = __game, sim = game.sim, Sim = game.Sim, C = Sim.C;
    const enemies = sim.armies.filter(army => army.side === 1 && !army.engineer), own = sim.armies.find(army => army.side === 0 && !army.engineer);
    const road = sim.roads[0];
    enemies.forEach((enemy, k) => { enemy.order = null; enemy.mode = 'line'; enemy.bend = null; enemy.facing = Math.PI; enemy.width = 500;
      if (k === 0) { enemy.x = 650; enemy.y = Sim.roadY(road, 650); } else { enemy.x = C.W - 400; enemy.y = C.H / 2 + (k - 2) * 300; }
      for (const dot of enemy.dots) { dot.x = enemy.x + (Math.random() - 0.5) * 30; dot.y = enemy.y + (Math.random() - 0.5) * 420; } });
    own.order = null; own.mode = 'line'; own.facing = 0; own.width = 400; own.x = 1300; own.y = Sim.roadY(road, 1300);
    for (const dot of own.dots) { dot.x = own.x + (Math.random() - 0.5) * 30; dot.y = own.y + (Math.random() - 0.5) * 360; }
    for (let i = 0; i < 30 * 3; i++) Sim.step(sim, 1 / 30);
    game.refreshAll();
    return { x: 1000, y: Sim.roadY(road, 1000) };
  });
  await page.evaluate(([x, y]) => { const cam = __game.cam; cam.scale = 0.55; cam.x = x; cam.y = y; }, [centre.x, centre.y]);
  await page.waitForTimeout(1300);
  await page.screenshot({ path: out + '/cut-road-red.png' });
  console.log('seed', seed, 'errors', errors);
  await browser.close();
})();
