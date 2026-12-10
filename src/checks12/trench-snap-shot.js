// Screenshots of a trench end being dragged onto another trench's end: the green ring preview, then the joined line.
// Usage (from src/, after sh build.sh): node checks12/trench-snap-shot.js <abs path to index.html> <out dir> [seed]
const { chromium } = require('playwright');
const [pagePath, out, seedArg] = process.argv.slice(2), seed = +seedArg || 3;
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.goto('file://' + pagePath + '?seed=' + seed); await page.waitForTimeout(800);
  await page.evaluate(() => __game.start()); await page.waitForTimeout(200);
  const setup = await page.evaluate(() => {
    const game = __game, sim = game.sim, Sim = game.Sim, C = Sim.C;
    const [first, second] = sim.armies.filter(army => army.side === 0 && !army.engineer);
    for (const [army, y, x] of [[first, C.H / 2 - 380, 760], [second, C.H / 2 + 380, 820]]) {
      army.x = x; army.y = y; army.facing = 0; army.order = null; army.mode = 'line'; army.width = 600;
      for (const dot of army.dots) { dot.x = army.x + (Math.random() - 0.5) * 40; dot.y = army.y + (Math.random() - 0.5) * 500; }
      Sim.entrench(sim, army);
    }
    for (let i = 0; i < 30 * 40; i++) Sim.step(sim, 1 / 30);
    game.select(first.id); game.refreshAll();
    const front = first.depth / 2 + 7, last = first.bend.length - 1;
    const handle = { x: first.x - Math.sin(first.facing) * first.width / 2 + Math.cos(first.facing) * (first.bend[last] + front), y: first.y + Math.cos(first.facing) * first.width / 2 + Math.sin(first.facing) * (first.bend[last] + front) };
    const end = { x: second.x + Math.sin(second.facing) * second.width / 2 + Math.cos(second.facing) * second.bend[0], y: second.y - Math.cos(second.facing) * second.width / 2 + Math.sin(second.facing) * second.bend[0] };
    return { handle, drop: { x: end.x + 60, y: end.y - 55 }, centre: { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 } };
  });
  await page.evaluate(([x, y]) => { const cam = __game.cam; cam.scale = 0.75; cam.x = x; cam.y = y; }, [setup.centre.x, setup.centre.y]);
  await page.waitForTimeout(200);
  const screen = await page.evaluate(([a, b]) => [__game.toScreen(a.x, a.y), __game.toScreen(b.x, b.y)], [setup.handle, setup.drop]);
  const box = await page.locator('#map').boundingBox();
  await page.mouse.move(box.x + screen[0].x, box.y + screen[0].y); await page.mouse.down();
  for (let k = 1; k <= 15; k++) await page.mouse.move(box.x + screen[0].x + (screen[1].x - screen[0].x) * k / 15, box.y + screen[0].y + (screen[1].y - screen[0].y) * k / 15);
  await page.waitForTimeout(400);
  await page.screenshot({ path: out + '/trench-snap-1-dragging.png' });
  await page.mouse.up(); await page.waitForTimeout(300);
  await page.evaluate(() => { const game = __game; for (let i = 0; i < 30 * 30; i++) game.Sim.step(game.sim, 1 / 30); game.refreshAll(); });
  await page.waitForTimeout(400);
  await page.screenshot({ path: out + '/trench-snap-2-joined.png' });
  console.log('seed', seed, 'errors', errors);
  await browser.close();
})();
