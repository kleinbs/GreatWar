// Clean screenshots: an armoured train fighting, a supply train shot up and burning. node trainshots.js <index.html> <outdir>
const { chromium } = require('playwright');
(async () => {
  const out = process.argv[3];
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 2 });
  await p.addInitScript(() => { let x = 16; Math.random = () => { x = (x * 16807) % 2147483647; return x / 2147483647; }; });
  const errs = []; p.on('pageerror', e => errs.push(e.stack));
  await p.goto('file://' + require('path').resolve(process.argv[2])); await p.waitForTimeout(800);
  await p.evaluate(() => { for (const b of document.querySelectorAll('button')) if (/begin/i.test(b.textContent) && b.offsetParent) b.click(); });
  await p.waitForTimeout(300);
  const info = await p.evaluate(() => {
    const g = window.__game, s = g.sim, S = g.Sim, C = S.C;
    const put = (army, x, y) => { const dx = x - army.x, dy = y - army.y; army.x = x; army.y = y; army.order = null; army.entering = false; army.trail = army.trail.map(q => ({ x: q.x + dx, y: q.y + dy })); army.dots.forEach(d => { d.x += dx; d.y += dy; }); };
    const run = secs => { for (let i = 0; i < secs * 30; i++) S.step(s, 1 / 30); g.refreshAll(); };
    const reds = s.armies.filter(a => a.side === 1), blues = s.armies.filter(a => a.side === 0);
    reds.forEach((a, i) => put(a, 3000, 300 + i * 450)); blues.forEach((a, i) => put(a, 400, 300 + i * 450));
    // Scene 1 (north half): a blue army dug in 230 west of the track; a red armoured train comes down from the north.
    const y1 = 650, A = blues[0]; put(A, S.railX(s, y1) - 260, y1); run(2); S.entrench(s, A); run(20);
    s.armouredNext = [1e9, s.time]; run(1);
    const t = s.trains.find(t => t.kind === 'armoured');
    for (let k = 0; k < 400 && !(t.target && s.time - (t.shotAt || -9) < 0.1 && t.hp < 330); k++) run(0.2);
    window.shot1 = { x: t.x - 120, y: t.y + 40 };
    return { hp: t.hp | 0, y: t.y | 0, lost: A.lost, time: s.time | 0 };
  });
  await p.evaluate(() => { const g = window.__game; g.cam.x = window.shot1.x; g.cam.y = window.shot1.y; g.cam.scale = 1.4; g.refreshAll(); });
  await p.waitForTimeout(500); await p.screenshot({ path: out + '/armoured-train.png' });
  const info2 = await p.evaluate(() => {
    const g = window.__game, s = g.sim, S = g.Sim, C = S.C;
    s.trains.filter(t => t.kind === 'armoured').forEach(t => { t.gone = true; }); s.armouredNext = [1e9, 1e9];
    const put = (army, x, y) => { const dx = x - army.x, dy = y - army.y; army.x = x; army.y = y; army.order = null; army.entering = false; army.trail = army.trail.map(q => ({ x: q.x + dx, y: q.y + dy })); army.dots.forEach(d => { d.x += dx; d.y += dy; }); };
    const run = secs => { for (let i = 0; i < secs * 30; i++) S.step(s, 1 / 30); g.refreshAll(); };
    // Scene 2 (south half): red holds the south depot; a blue army waits by the track between it and the south edge.
    const south = s.depots[s.depots.length - 1], reds = s.armies.filter(a => a.side === 1), B = s.armies.filter(a => a.side === 0)[1];
    put(reds[2], S.railX(s, south.y) + 60, south.y); s.depots.forEach(d => { if (d !== south) d.owner = -1; });
    const yb = (south.y + C.H) / 2; put(B, S.railX(s, yb) - 230, yb); run(2); S.entrench(s, B);
    // Wait for the red supply train to come in past it and be shot up.
    let hit = null;
    for (let k = 0; k < 900; k++) { run(0.2); const t = s.trains.find(t => t.kind === 'supply' && t.side === 1 && t.alive && t.hp < 55 && t.end === C.H); if (t) { hit = t; break; } }
    window.shot2 = hit ? { x: hit.x - 110, y: hit.y + 40 } : { x: B.x, y: B.y };
    return { hit: hit && { hp: hit.hp | 0, y: hit.y | 0 }, held: s.rail.held, time: s.time | 0 };
  });
  await p.evaluate(() => { const g = window.__game; g.cam.x = window.shot2.x; g.cam.y = window.shot2.y; g.cam.scale = 1.4; g.refreshAll(); });
  await p.waitForTimeout(500); await p.screenshot({ path: out + '/supply-train-hit.png' });
  const info3 = await p.evaluate(() => { const g = window.__game, s = g.sim; for (let k = 0; k < 60 && !s.trainWrecks.length; k++) { for (let i = 0; i < 6; i++) g.Sim.step(s, 1 / 30); } g.refreshAll(); const w = s.trainWrecks[0]; if (w) { g.cam.x = w.x - 110; g.cam.y = w.y + 40; g.refreshAll(); } return { wrecks: s.trainWrecks.length, ev: s.events.filter(e => /train/.test(e.text)).map(e => (e.t | 0) + ' ' + e.side + ' ' + e.text) }; });
  await p.waitForTimeout(500); await p.screenshot({ path: out + '/supply-train-wrecked.png' });
  console.log(JSON.stringify({ info, info2, info3, errs }, null, 1));
  await b.close();
})();
