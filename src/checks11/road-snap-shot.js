// Screenshots of a road being dragged to a pontoon bridge on a phone-sized screen: the route preview and the snap.
// Usage (from src/, after sh build.sh): node checks11/road-snap-shot.js <abs path to index.html> <out dir> [seed]
const { chromium } = require('playwright');
const [page_, out, seedArg] = process.argv.slice(2), seed = +seedArg || 2;
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 430, height: 860 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('file://' + page_ + '?seed=' + seed); await page.waitForTimeout(800);
  await page.evaluate(() => __game.start()); await page.waitForTimeout(200);   // close the help page; the battle stays paused
  // Engineers float a pontoon on their own half, well away from the bridges, then it is ready to be joined up.
  const setup = await page.evaluate(() => {
    const g = __game, sim = g.sim, Sim = g.Sim, C = Sim.C;
    sim.points[0] = 2000; const engineer = Sim.buy(sim, 0, 'engineers');
    for (let i = 0; i < 30; i++) Sim.step(sim, 1 / 30);
    let spot = null;
    for (let k = 0; k < 600 && !spot; k++) {
      const x = 200 + (k * 397) % (C.W - 400), y = 200 + (k * 613) % (C.H - 400);
      if (Sim.waterAt(sim, x, y) !== 2 || x > C.W * 0.45 || Sim.bridgeNear(sim, x, y, 350, true)) continue;
      const plan = Sim.planJob(sim, engineer, 'roadwork', x, y); if (plan.job && plan.job.kind === 'pontoon') spot = { x, y };
    }
    if (!spot) return null;
    Sim.engineerJob(sim, engineer, 'roadwork', spot.x, spot.y); const count = sim.bridges.length;
    for (let i = 0; i < 30 * 900 && sim.bridges.length === count && engineer.alive; i++) Sim.step(sim, 1 / 30);
    const pontoon = sim.bridges[sim.bridges.length - 1];
    if (pontoon.kind !== 'pontoon') return null;
    g.select(engineer.id); g.refreshAll();
    // A road point on one bank 300-600 from the pontoon's end there, and a drop spot 80 short of that end.
    for (const end of pontoon.ends) {
      const outX = end.x - pontoon.x, outY = end.y - pontoon.y, length = Math.hypot(outX, outY);
      const drop = { x: end.x + outX / length * 60 + outY / length * 55, y: end.y + outY / length * 60 - outX / length * 55 };
      if (Sim.waterAt(sim, drop.x, drop.y)) continue;
      const net = sim.net;
      for (let i = 0; i < net.xs.length; i++) { const d = Math.hypot(net.xs[i] - drop.x, net.ys[i] - drop.y); if (d > 300 && d < 600 && Math.hypot(net.xs[i] - pontoon.x, net.ys[i] - pontoon.y) > 300 && !Sim.waterBetween(sim, net.xs[i], net.ys[i], drop.x, drop.y)) return { from: { x: net.xs[i], y: net.ys[i] }, drop, end, pontoon: { x: pontoon.x, y: pontoon.y } }; }
    }
    return null;
  });
  if (!setup) { console.log('no pontoon spot on seed', seed); await browser.close(); return; }
  const centre = { x: (setup.from.x + setup.end.x) / 2, y: (setup.from.y + setup.end.y) / 2 };
  const span = Math.hypot(setup.from.x - setup.end.x, setup.from.y - setup.end.y);
  await page.evaluate(([x, y, s]) => { const c = __game.cam, C = __game.Sim.C, cv = document.getElementById('map'); c.scale = s; const hw = cv.clientWidth / 2 / s, hh = cv.clientHeight / 2 / s; c.x = Math.max(hw, Math.min(C.W - hw, x)); c.y = Math.max(hh, Math.min(C.H - hh, y)); }, [centre.x, centre.y, Math.min(0.9, 340 / span)]);
  await page.evaluate(() => document.getElementById('engRoad').click());
  await page.waitForTimeout(200);
  const screen = await page.evaluate(([a, b]) => [__game.toScreen(a.x, a.y), __game.toScreen(b.x, b.y)], [setup.from, setup.drop]);
  const box = await page.locator('#map').boundingBox();
  console.log('screen', JSON.stringify(screen), 'box', JSON.stringify(box), await page.evaluate(() => JSON.stringify({ x: __game.cam.x, y: __game.cam.y, s: __game.cam.scale })));
  // Drag with a pointer, pausing before letting go so the preview shows.
  await page.mouse.move(box.x + screen[0].x, box.y + screen[0].y); await page.mouse.down();
  for (let k = 1; k <= 12; k++) await page.mouse.move(box.x + screen[0].x + (screen[1].x - screen[0].x) * k / 12, box.y + screen[0].y + (screen[1].y - screen[0].y) * k / 12);
  await page.waitForTimeout(400);
  await page.screenshot({ path: out + '/road-snap-1-dragging.png' });
  await page.mouse.up(); await page.waitForTimeout(300);
  await page.screenshot({ path: out + '/road-snap-2-ordered.png' });
  // Let the road be built.
  await page.evaluate(() => { const g = __game, sim = g.sim; const engineer = sim.armies.find(a => a.engineer && a.side === 0 && a.alive); for (let i = 0; i < 30 * 400 && engineer && engineer.job; i++) g.Sim.step(sim, 1 / 30); g.refreshAll(); });
  await page.waitForTimeout(400);
  await page.screenshot({ path: out + '/road-snap-3-built.png' });
  console.log('seed', seed, 'from', setup.from, 'end', setup.end, 'errors', errors);
  await browser.close();
})();
