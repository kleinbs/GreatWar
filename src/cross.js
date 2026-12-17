// Headless check: do any opposing trench centre lines intersect, and do trenches front their enemy?
// A charge going through an enemy trench is allowed (Brian 12-17, at a punishing cost) and is counted apart.
const fs = require('fs'), vm = require('vm');
const src = fs.readFileSync(__dirname + '/sim.js', 'utf8') + '\n' + fs.readFileSync(__dirname + '/ai.js', 'utf8') + '\nthis.Sim=Sim;this.AI=AI;';
const ctx = {}; vm.createContext(ctx); vm.runInContext(src, ctx);
const { Sim, AI } = ctx;
const ccw = (a, b, c) => (c.y - a.y) * (b.x - a.x) > (b.y - a.y) * (c.x - a.x);
const hit = (a, b, c, d) => ccw(a, c, d) !== ccw(b, c, d) && ccw(a, b, c) !== ccw(a, b, d);
const kinds = {}, seen = {};
let crossTicks = 0, chargeTicks = 0, away = 0, digs = 0, ticks = 0;
const linesHit = (p, q) => { for (let i = 0; i + 1 < p.length; i++) for (let j = 0; j + 1 < q.length; j++) if (hit(p[i], p[i + 1], q[j], q[j + 1])) return true; return false; };
for (let seed = 1; seed <= 8; seed++) {
  const sim = Sim.create(seed), ais = [AI.create(sim, 1), AI.create(sim, 0)];
  const wasDig = new Map();
  while (sim.winner === null && sim.time < 600) {
    // extra chaos: blue entrenches whenever in contact
    for (const a of sim.armies) if (a.alive && a.side === 0 && a.mode === 'line' && a.firing && !a.entrenched && !a.digging && a.leaving <= 0) Sim.entrench(sim, a);
    for (const ai of ais) AI.update(ai, 1 / 30);
    Sim.step(sim, 1 / 30); ticks++;
    const live = sim.armies.filter(a => a.alive && a.mode === 'line');
    for (const a of live) {
      const d = a.digging || a.entrenched;
      if (d && !wasDig.get(a.id) && a.near && a.nearDist < 400) {
        digs++;
        const p = a.near.mode === 'line' ? a.near : a.nearPt;
        const rx = -Math.sin(a.facing), ry = Math.cos(a.facing);
        const t = Math.max(-a.width / 2, Math.min(a.width / 2, (p.x - a.x) * rx + (p.y - a.y) * ry));
        const ox = a.x + rx * t, oy = a.y + ry * t;
        if (Math.cos(Math.atan2(p.y - oy, p.x - ox) - a.facing) < 0.5) { away++; if (away <= 4) console.log('away', sim.time.toFixed(1), a.side, a.name, 'pin', JSON.stringify(a.pin), 'w', a.width | 0, 'nearDist', a.nearDist | 0, 'ang', (Math.acos(Math.cos(Math.atan2(p.y - oy, p.x - ox) - a.facing)) * 57.3) | 0); }
      }
      wasDig.set(a.id, d);
    }
    let x = false;
    // (Brian 12-17) A charge may go through an enemy trench, at a punishing cost (CHARGE_THROUGH_LOSS): counted apart, not a failure.
    if (live.some(a => a.charge && live.some(b => b.side !== a.side && (b.entrenched || b.digging) && linesHit(a.body, b.body)))) chargeTicks++;
    for (const a of live) if (a.side === 0 && !a.charge) for (const b of live) if (b.side === 1 && !b.charge && (a.entrenched || a.digging || b.entrenched || b.digging))
      for (let i = 0; i + 1 < a.body.length && !x; i++) for (let j = 0; j + 1 < b.body.length; j++) if (hit(a.body[i], a.body[i + 1], b.body[j], b.body[j + 1])) { x = true; const k = [a, b].map(q => (q.entrenched ? 'E' : q.digging ? (q.digAt ? 'Dwalk' : 'D') : 'l') + (q.charge ? 'C' + q.charge.phase : '') + (q.parent ? 'P' : '')).join(' x '); kinds[k] = (kinds[k] || 0) + 1; if (a.entrenched && b.entrenched) { const key = seed + ':' + a.id + '-' + b.id; if (!seen[key]) { seen[key] = 1; if (Object.keys(seen).length <= 8) console.log('ExE', seed, sim.time | 0, a.how, 'bend', a.bend && a.bend.map(v => v | 0).join(','), '|', b.how, 'bend', b.bend && b.bend.map(v => v | 0).join(',')); } } break; }
    if (x) crossTicks++;
  }
}
console.log(kinds);
console.log({ ticks, crossTicks, chargeThroughTrenchTicks: chargeTicks, digsInContact: digs, facingAway: away });
