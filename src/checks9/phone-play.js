const { chromium, devices } = require('playwright');
(async () => {
  const out = process.argv[3], scale = Number(process.argv[4] || 1);
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone 13'], deviceScaleFactor: scale });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.addInitScript(() => { let x = 777; Math.random = () => { x = (x * 16807) % 2147483647; return x / 2147483647; }; });
  await p.goto('file://' + process.argv[2]); await p.waitForTimeout(800);
  await p.evaluate(() => { for (const b of document.querySelectorAll('button')) if (/begin/i.test(b.textContent) && b.offsetParent) b.click(); });
  await p.evaluate(() => { window.__me = window.__game.AI.create(window.__game.sim, 0); });
  const run = (secs, me) => p.evaluate(([secs, me]) => { const g = window.__game, S = g.Sim; for (let i = 0; i < secs * 30; i++) { g.AI.update(g.ai, 1 / 30); if (me) g.AI.update(window.__me, 1 / 30); S.step(g.sim, 1 / 30); } g.refreshAll(); return g.sim.time | 0; }, [secs, me]);
  const tapWorld = async (x, y) => { const s = await p.evaluate(([x, y]) => { const g = window.__game, q = g.toScreen(x, y), r = document.getElementById('map').getBoundingClientRect(); return { x: q.x + r.left, y: q.y + r.top }; }, [x, y]); await p.touchscreen.tap(s.x, s.y); await p.waitForTimeout(120); return s; };
  const tapEl = async sel => { await p.locator(sel).first().tap(); await p.waitForTimeout(200); };
  const shot = async name => { await p.evaluate(() => window.__game.refreshAll()); await p.waitForTimeout(350); await p.screenshot({ path: out + '-' + name + '.png' }); };
  await run(240, true);
  await shot('1-start');
  // More menu
  await tapEl('#menuBtn'); await shot('2-menu'); await tapEl('#menuBtn');
  // Units drawer, tap the first army, double tap to find it.
  await tapEl('#unitsBtn'); await shot('3-units');
  const army = await p.evaluate(() => { const s = window.__game.sim; const a = s.armies.find(a => a.alive && a.side === 0 && !a.entrenched && !a.engineer && !a.parent) || s.armies.find(a => a.alive && a.side === 0 && !a.engineer); return { id: a.id, x: a.x, y: a.y, name: a.name, ent: a.entrenched }; });
  console.log('army', JSON.stringify(army));
  const sel = '#roster .unit[data-id="' + army.id + '"]';
  await p.locator(sel).tap(); await p.waitForTimeout(300);
  console.log('drawer open after double tap:', await p.evaluate(() => document.body.classList.contains('units')), 'selected:', await p.evaluate(() => document.getElementById('pTitle').textContent));
  if (army.ent) await p.evaluate(id => { const g = window.__game, a = g.sim.armies.find(a => a.id === id); g.Sim.orderEntrench ? 0 : 0; }, army.id);
  await shot('4-selected');
  // Queue on, then three taps on open ground behind the army: march + 2 stops.
  await tapEl('#queueBtn');
  const pts = [[army.x - 150, army.y - 120], [army.x - 300, army.y - 40], [army.x - 200, army.y + 120]];
  for (const [x, y] of pts) await tapWorld(x, y);
  console.log('order', await p.evaluate(id => { const g = window.__game, a = g.sim.armies.find(a => a.id === id); return JSON.stringify({ order: a.order && [Math.round(a.order.x), Math.round(a.order.y)], stops: (g.queue.get(id) || []).length, entrenched: a.entrenched }); }, army.id));
  await p.evaluate(a => { const g = window.__game; g.centreOn(a.x - 150, a.y); g.cam.scale = 0.7; }, army); await shot('5-queued');
  await tapEl('#queueBtn');
  // Tap an enemy army: an attack order, not a deselect.
  const foe = await p.evaluate(() => { const g = window.__game, s = g.sim; const f = s.armies.find(a => a.alive && a.side === 1 && a.dots.length); return f && { x: f.dots[0].x, y: f.dots[0].y, id: f.id }; });
  await p.evaluate(f => { window.__game.centreOn(f.x, f.y); }, foe);
  await tapWorld(foe.x, foe.y);
  console.log('after enemy tap', await p.evaluate(id => { const g = window.__game, a = g.sim.armies.find(a => a.id === id); return JSON.stringify({ title: document.getElementById('pTitle').textContent, order: a.order && [Math.round(a.order.x), Math.round(a.order.y)] }); }, army.id));
  // Aircraft: put a ready plane off the map, the tile should show and launch on tap.
  await p.evaluate(() => { const g = window.__game, s = g.sim; s.points[0] += 2000; });
  await p.evaluate(() => { const g = window.__game, s = g.sim; const buy = g.Sim.buy || g.Sim.storeBuy; return Object.keys(g.Sim).filter(k => /buy|plane/i.test(k)).join(','); }).then(console.log);
  console.log('errors', JSON.stringify(errs));
  await ctx.close(); await b.close();
})();
