// Trains, armoured trains and strafing in a real browser. node trains.js <index.html> <outdir>
const { chromium } = require('playwright');
(async () => {
  const out = process.argv[3];
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 2 });
  await p.addInitScript(() => { let x = 16; Math.random = () => { x = (x * 16807) % 2147483647; return x / 2147483647; }; });
  const errs = []; p.on('pageerror', e => errs.push(e.stack)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto('file://' + require('path').resolve(process.argv[2])); await p.waitForTimeout(800);
  await p.evaluate(() => { for (const b of document.querySelectorAll('button')) if (/begin/i.test(b.textContent) && b.offsetParent) b.click(); });
  await p.waitForTimeout(300);
  const r = await p.evaluate(() => {
    const g = window.__game, s = g.sim, S = g.Sim, C = S.C;
    window.put = (army, x, y) => { const dx = x - army.x, dy = y - army.y; army.x = x; army.y = y; army.order = null; army.entering = false; army.trail = army.trail.map(q => ({ x: q.x + dx, y: q.y + dy })); army.dots.forEach(d => { d.x += dx; d.y += dy; }); };
    window.run = secs => { for (let i = 0; i < secs * 30; i++) S.step(s, 1 / 30); g.refreshAll(); };
    const reds = s.armies.filter(a => a.side === 1), blues = s.armies.filter(a => a.side === 0);
    // Red holds the depots; one blue army sits beside the track north of the middle depot, another out of the way.
    const mid = s.depots[1];
    reds.forEach((a, i) => window.put(a, S.railX(s, s.depots[i % s.depots.length].y) + 120, s.depots[i % s.depots.length].y + (i >= s.depots.length ? 200 : 0)));
    blues.forEach((a, i) => window.put(a, 500, 300 + i * 400));
    const B = blues[0]; window.put(B, S.railX(s, mid.y - 330) - 200, mid.y - 330);
    window.run(3); S.entrench(s, B); window.run(20);
    s.points[0] = 2000;
    window.scene = { B: B.id, mid: mid.id };
    return { depots: s.depots.map(d => d.owner), held: s.rail.held, nextReinf: s.nextReinf, time: s.time };
  });
  console.log('setup', JSON.stringify(r));
  // Run until a red supply train is on the map near the blue army.
  const seen = await p.evaluate(() => { const s = window.__game.sim; for (let k = 0; k < 60; k++) { window.run(1); const t = s.trains.find(t => t.side === 1 && t.kind === 'supply' && t.alive && t.shotBy); if (t) return { y: t.y | 0, hp: t.hp | 0, time: s.time | 0 }; } return null; });
  console.log('train under fire', JSON.stringify(seen));
  await p.evaluate(() => { const g = window.__game, s = g.sim, B = s.armies.find(a => a.id === window.scene.B); window.run(1.5); g.cam.x = B.x + 150; g.cam.y = B.y + 100; g.cam.scale = 1.1; g.refreshAll(); });
  await p.waitForTimeout(500); await p.screenshot({ path: out + '/1-train-under-fire.png' });
  const after = await p.evaluate(() => { const s = window.__game.sim; window.run(15); return s.events.filter(e => /train/.test(e.text)).map(e => (e.t | 0) + ' ' + e.side + ' ' + e.text); });
  // An armoured red train, and a blue battery + fighter.
  const arm = await p.evaluate(() => {
    const g = window.__game, s = g.sim, S = g.Sim, B = s.armies.find(a => a.id === window.scene.B);
    s.armouredNext[1] = s.time; s.depots.forEach(d => d.owner = 1);
    window.run(1);
    const t = s.trains.find(t => t.kind === 'armoured' && t.side === 1);
    for (let k = 0; k < 80 && !t.target; k++) window.run(1);
    window.run(6);
    g.cam.x = (t.x + B.x) / 2; g.cam.y = (t.y + B.y) / 2; g.cam.scale = 1.0; g.refreshAll();
    return { y: t.y | 0, state: t.state, hp: t.hp | 0, target: !!t.target, lost: B.lost, time: s.time | 0 };
  });
  await p.waitForTimeout(500); await p.screenshot({ path: out + '/2-armoured-train.png' });
  const arm2 = await p.evaluate(() => { const s = window.__game.sim; const t = s.trains.find(t => t.kind === 'armoured' && t.side === 1); window.run(60); return t ? { alive: t.alive, state: t.state, hp: t.hp | 0, stopped: t.stopped | 0 } : null; });
  // Strafing: a blue fighter sent over the red supply road.
  const st = await p.evaluate(() => {
    const g = window.__game, s = g.sim, S = g.Sim;
    const f = S.buy(s, 0, 'fighter'); const road = s.roads[0]; window.run(1); f.state = f.state; S.planeTo(s, f, 2900, S.roadY(road, 2900));
    for (let k = 0; k < 200 && !(f.strafing && s.time - f.strafing < 0.1); k++) window.run(0.5);
    g.cam.x = f.x; g.cam.y = f.y; g.cam.scale = 1.2; g.select(f.id); g.refreshAll();
    return { strafing: !!f.strafing, time: s.time | 0 };
  });
  await p.waitForTimeout(300); await p.screenshot({ path: out + '/3-strafing.png' });
  const ev = await p.evaluate(() => window.__game.sim.events.filter(e => /train|strafing|shot up/.test(e.text)).map(e => (e.t | 0) + ' ' + e.side + ' ' + e.text));
  console.log(JSON.stringify({ arm, arm2, st, ev, errs }, null, 1));
  await b.close();
})();
