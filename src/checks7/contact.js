// March an army into an old trench in contact with an entrenched enemy. node contact.js <index.html>
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1600, height: 1000 } });
  await p.goto('file://' + require('path').resolve(process.argv[2] || '../index.html')); await p.waitForTimeout(800);
  await p.evaluate(() => { for (const b of document.querySelectorAll('button')) if (/begin/i.test(b.textContent) && b.offsetParent) b.click(); });
  const r = await p.evaluate(() => {
    const g = window.__game, s = g.sim, S = g.Sim, out = [];
    const put = (army, x, y) => { const dx = x - army.x, dy = y - army.y; army.x = x; army.y = y; army.order = null; army.entering = false; army.trail = army.trail.map(q => ({ x: q.x + dx, y: q.y + dy })); army.dots.forEach(d => { d.x += dx; d.y += dy; }); };
    const run = secs => { for (let i = 0; i < secs * 30; i++) S.step(s, 1 / 30); };
    const reds = s.armies.filter(a => a.side === 1), blues = s.armies.filter(a => a.side === 0);
    reds.forEach((a, i) => put(a, 3300, 300 + i * 450)); blues.forEach((a, i) => put(a, 500, 300 + i * 450));
    const A = blues[1], R = reds[1]; put(A, 1500, 1000); put(R, 1900, 1000); run(2);
    S.entrench(s, A); S.entrench(s, R); run(25);
    S.entrench(s, A); run(6); S.orderMove(s, A, 900, 1000); run(40);
    const w = s.works.find(w => w.side === 0);
    out.push({ Ax: A.x | 0, work: !!w, near: A.nearDist | 0, Rx: R.x | 0, Rdug: R.entrenched });
    const sp = S.closestOnLine(w, w.x, w.y); out.push(sp); S.orderOccupy(s, A, w, sp.x, sp.y);
    for (let t = 0; t < 12; t++) { run(5); out.push([A.x | 0, A.mode, !!A.order, A.entrenched || A.digging, A.how, A.dots.length]); }
    return out;
  });
  console.log(JSON.stringify(r));
  await b.close();
})();
