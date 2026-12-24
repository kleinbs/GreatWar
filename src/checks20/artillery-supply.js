// (Brian 12-24) Shell convoys slow off the roads, worn tracks help, computer lays roads to guns that stay put, open-ground convoys strafed.
// Run from src/: node checks20/artillery-supply.js convoys   (then: ... ai, for computer v computer)
const fs = require('fs'), vm = require('vm');
let simSrc = fs.readFileSync(__dirname + '/../sim.js', 'utf8').replace('return { C,', 'return { sendConvoy, convoyTrip, convoyPace, C,');
const ctx = {}; vm.createContext(ctx); vm.runInContext(simSrc + '\n' + fs.readFileSync(__dirname + '/../ai.js', 'utf8') + '\nthis.Sim=Sim;this.AI=AI;', ctx);
const { Sim, AI } = ctx, C = Sim.C;
const part = process.argv[2] || 'convoys';
if (part === 'convoys') {
// 1. Convoy gap and trip by how far off the road the battery stands.
const sim = Sim.create(3);
sim.points[0] = 9999;
const gun = Sim.buyGun(sim, 0); Sim.step(sim, 0.1);
const road = sim.roads[0], x = 900;
for (const off of [0, 150, 300, 600]) {
  gun.x = x; gun.y = Sim.roadY(road, x) + off; gun.state = 'deployed'; gun.order = null; gun.ammo = 0; gun.convoyAt = 0; sim.convoys.length = 0;
  Sim.sendConvoy(sim, gun);
  const convoy = sim.convoys[0];
  let t = 0; while (sim.convoys.includes(convoy) && t < 300) { Sim.step(sim, 1 / 10); t += 0.1; gun.x = x; gun.y = Sim.roadY(road, x) + off; }
  console.log('off road', off, 'gap', gun.convoyGap && gun.convoyGap.toFixed(0), 's  open', Math.round(gun.convoyOpen || 0), ' trip', t.toFixed(0), 's');
}
// 2. A worn track over the open stretch: wear the squares and measure again.
{
  const off = 600; gun.y = Sim.roadY(road, x) + off; gun.convoyAt = 0; sim.convoys.length = 0; gun.ammo = 0;
  for (let k = 0; k < 25; k++) { gun.convoyAt = 0; gun.ammo = 0; sim.convoys.length = 0; Sim.sendConvoy(sim, gun); const convoy = sim.convoys[0]; let t = 0; while (sim.convoys.includes(convoy) && t < 300) { Sim.step(sim, 1 / 10); t += 0.1; gun.x = x; gun.y = Sim.roadY(road, x) + off; } if (k === 0 || k === 9 || k === 24) console.log('worn track, convoy', k + 1, 'gap', gun.convoyGap.toFixed(0), 's  open', Math.round(gun.convoyOpen), 'track', Math.round(gun.convoyTrack), 'trip', t.toFixed(0), 's'); }
}
}
if (part === 'ai') {
// 3. Computer v computer: roads laid to batteries, convoy gaps, convoys strafed.
let asked = 0, laidToGun = 0, gaps = [], openShare = [], lostAir = 0; // (unused)
for (let seed = 1; seed <= 4; seed++) {
  const match = Sim.create(seed), ais = [AI.create(match, 0), AI.create(match, 1)];
  while (match.winner === null && match.time < 900) {
    for (const ai of ais) AI.update(ai, 1 / 30);
    Sim.step(match, 1 / 30);
    if (Math.floor(match.time * 30) % 300 === 0) for (const g of match.guns) if (g.alive && g.state === 'deployed' && g.convoyGap) { gaps.push(g.convoyGap); }
  }
  for (const g of match.guns) if (g.ai.roadAsked) asked++;
  laidToGun += match.lanes.filter(lane => lane.kind === 'engineer' && match.guns.some(g => Sim.dist(lane.pts[lane.pts.length - 1].x, lane.pts[lane.pts.length - 1].y, g.x, g.y) < 80)).length;
  console.log('seed', seed, 'winner', match.winner, 't', match.time.toFixed(0), 'guns with a road asked', match.guns.filter(g => g.ai.roadAsked).length, 'of', match.guns.length);
}
gaps.sort((p, q) => p - q);
console.log('AI v AI: batteries a road was asked for', asked, ', engineer roads ending at a battery', laidToGun, ', convoy gap median', gaps[gaps.length >> 1] && gaps[gaps.length >> 1].toFixed(0), 's, 90th', gaps[Math.floor(gaps.length * 0.9)] && gaps[Math.floor(gaps.length * 0.9)].toFixed(0), 's, samples', gaps.length);
}
