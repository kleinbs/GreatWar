const { chromium } = require('playwright');
(async () => { const b = await chromium.launch(); const p = await b.newPage(); const errs=[]; p.on('pageerror', e => errs.push(e.message));
 await p.goto('file://'+process.argv[2]); await p.waitForTimeout(800);
 await p.evaluate(() => { for (const b of document.querySelectorAll('button')) if (/begin/i.test(b.textContent) && b.offsetParent) b.click(); });
 for (const won of [false,true]) console.log(await p.evaluate(won => { const g = window.__game, s = g.sim; s.reports.push({ side: 1, won, kind: won ? 'won' : 'failed', result: won ? 'won' : 'failed: the assault was beaten off', target: '2nd Army', mine: 1800, theirs: 900, shells: 40, time: 140, x: 1000, y: 800, t: s.time, tired: ['1st 50%'], forecast: 'good', sent: 2, front: { menMine: 2100, menTheirs: 1200, gunsMine: 0, gunsTheirs: 1, armiesMine: 0, armiesTheirs: 0, planesMine: 0, planesTheirs: 0, earned: 200, targetFate: won ? 'driven out' : 'held', assaultNames: ['1st Army', '3rd Army'] } }); g.refreshAll(); return document.getElementById('planReport').innerText; }, won));
 console.log('errors', JSON.stringify(errs)); await b.close(); })();
