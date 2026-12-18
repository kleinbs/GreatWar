  // FILE ui/machine-guns.js : machine gun pits along a trench, and their fire sweeping no man's land.
  // (Brian 12-17) An army with machine gun crews shows several gun pits along its trench. Between quiet trenches
  // a gun now and then sweeps no man's land with a short burst; when the enemy comes over the top every gun
  // fires long bursts at the men crossing. The bursts are only a picture: the fire itself is in sim/combat.js.
  const MG_LOOK = {
    PIT_SPACING: 150, PIT_MIN: 2, PIT_MAX: 6,   // one pit for about every 150 of trench, at least 2, at most 6
    QUIET_GAP: [9, 24], QUIET_BURST: [1.1, 2.0], QUIET_SWEEP: 0.5,   // seconds of battle time between bursts, burst length, half the arc swept (radians)
    HEAVY_GAP: [0.15, 0.7], HEAVY_BURST: [1.6, 3.0], HEAVY_SWEEP: 0.18,
    HEAVY_FOR: 1.5,                             // seconds after the last fire at chargers that the guns keep firing hard
  };
  const gunPitTimers = new Map();               // army id -> one timer per pit; picture only, so it may use Math.random like the rifle tracers
  const clampTo = (value, low, high) => Math.max(low, Math.min(high, value));
  const between = ([low, high]) => low + Math.random() * (high - low);
  // Where the pits are: spread evenly along the front lip of the trench, a little forward of the bunkers.
  function gunPits(army) {
    const faceX = Math.cos(army.facing), faceY = Math.sin(army.facing), acrossX = -faceY, acrossY = faceX, front = (army.depth || C.TRENCH_DEPTH) / 2 + 7;
    const count = clampTo(Math.round(army.width / MG_LOOK.PIT_SPACING), MG_LOOK.PIT_MIN, MG_LOOK.PIT_MAX), pits = [];
    for (let i = 0; i < count; i++) {
      const along = ((i + 0.5) / count - 0.5) * army.width * 0.92, forward = Sim.bendAt(army, along) + front + 4;
      pits.push({ x: army.x + acrossX * along + faceX * forward, y: army.y + acrossY * along + faceY * forward });
    }
    return pits;
  }
  // A crescent of sandbags open to the rear, with the gun's barrel poking over it toward the enemy.
  function drawGunPits(army, alpha) {
    const size = Math.max(1.35, 0.8 / cam.scale);
    ctx.save(); ctx.globalAlpha = alpha;
    for (const pit of gunPits(army)) {
      ctx.save(); ctx.translate(pit.x, pit.y); ctx.rotate(army.facing); ctx.scale(size, size);
      ctx.fillStyle = 'rgba(20,18,16,0.45)'; ctx.beginPath(); ctx.arc(1, 1, 8.5, -Math.PI / 2, Math.PI / 2); ctx.lineTo(1, 1); ctx.fill();
      ctx.strokeStyle = '#b8a77c'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(0, 0, 7, -Math.PI / 2 - 0.25, Math.PI / 2 + 0.25); ctx.stroke();
      ctx.strokeStyle = '#6e6448'; ctx.lineWidth = 1; ctx.beginPath();
      for (const angle of [-1.0, -0.35, 0.35, 1.0]) { ctx.moveTo(Math.cos(angle) * 5.3, Math.sin(angle) * 5.3); ctx.lineTo(Math.cos(angle) * 8.7, Math.sin(angle) * 8.7); }
      ctx.stroke();
      ctx.fillStyle = '#26282a'; ctx.fillRect(-3.2, -2.2, 5, 4.4);          // the gun
      ctx.strokeStyle = '#26282a'; ctx.lineWidth = 1.6; ctx.lineCap = 'butt';
      ctx.beginPath(); ctx.moveTo(1, 0); ctx.lineTo(11, 0); ctx.stroke();    // its barrel
      ctx.restore();
    }
    ctx.restore();
  }
  // The guns' fire. Quiet: now and then one pit sweeps a short burst across no man's land toward the enemy line.
  // Under attack: every pit fires long bursts into the men coming across, sweeping only a little.
  function drawGunFire(army) {
    if (!Sim.gunsInTrench(army) || !army.firing || paused) return;
    const pits = gunPits(army), targets = (army.targets || []).map(shot => ({ shot, enemy: sim.armies.find(other => other.id === shot.id) })).filter(entry => entry.enemy && entry.enemy.alive && entry.enemy.dots.length);
    if (!targets.length) return;
    const heavy = sim.time - (army.mgHeavy == null ? -999 : army.mgHeavy) < MG_LOOK.HEAVY_FOR;
    const chargers = targets.filter(entry => entry.enemy.charge && entry.enemy.charge.phase === 'advance');
    let timers = gunPitTimers.get(army.id);
    if (!timers || timers.length !== pits.length) { timers = pits.map(() => ({ start: -1, until: -1, next: sim.time + between(MG_LOOK.QUIET_GAP) * Math.random() })); gunPitTimers.set(army.id, timers); }
    const size = 1 / cam.scale, tracerWidth = Math.max(1.4, 1.1 * size), path = new Path2D(), flashes = [], puffs = [];
    pits.forEach((pit, i) => {
      const timer = timers[i];
      if (timer.next > sim.time + 400) timer.next = sim.time;                     // a new battle restarted the clock
      if (heavy && timer.until < sim.time && timer.next > sim.time + MG_LOOK.HEAVY_GAP[1]) timer.next = sim.time + between(MG_LOOK.HEAVY_GAP);   // the enemy is coming: no more waiting
      if (timer.until < sim.time && sim.time >= timer.next) {
        // A new burst: what it fires at, and which way it sweeps.
        const pool = heavy && chargers.length ? chargers : targets, entry = pool[(Math.random() * pool.length) | 0];
        const aim = heavy && chargers.length ? entry.enemy.dots[(Math.random() * entry.enemy.dots.length) | 0] : entry.shot.t;
        const centre = Math.atan2(aim.y - pit.y, aim.x - pit.x), half = heavy ? MG_LOOK.HEAVY_SWEEP : MG_LOOK.QUIET_SWEEP, way = Math.random() < 0.5 ? 1 : -1;
        Object.assign(timer, { start: sim.time, until: sim.time + between(heavy ? MG_LOOK.HEAVY_BURST : MG_LOOK.QUIET_BURST), fromAngle: centre - half * way, toAngle: centre + half * way,
          reach: Math.hypot(aim.x - pit.x, aim.y - pit.y) * (heavy ? 1.05 : 0.8 + Math.random() * 0.25), heavy });
        timer.next = timer.until + between(heavy ? MG_LOOK.HEAVY_GAP : MG_LOOK.QUIET_GAP);
      }
      if (timer.until < sim.time) return;
      const progress = clampTo((sim.time - timer.start) / (timer.until - timer.start), 0, 1), angle = timer.fromAngle + (timer.toAngle - timer.fromAngle) * progress;
      // A stream of rounds along the line of fire, moving outward, so the burst reads as one gun sweeping.
      const dirX = Math.cos(angle), dirY = Math.sin(angle), rounds = timer.heavy ? 7 : 5, length = Math.min(28, timer.reach * 0.08), flow = (sim.time * 3.5 + i * 0.37) % 1;
      for (let k = 0; k < rounds; k++) {
        const wobble = (Math.random() - 0.5) * 0.03, roundX = Math.cos(angle + wobble), roundY = Math.sin(angle + wobble);
        const at = 12 + ((k + flow) / rounds) * (timer.reach - 12);
        path.moveTo(pit.x + roundX * at, pit.y + roundY * at); path.lineTo(pit.x + roundX * Math.min(timer.reach, at + length), pit.y + roundY * Math.min(timer.reach, at + length));
      }
      flashes.push({ x: pit.x + dirX * 10, y: pit.y + dirY * 10 });
      // A row of spurts where the sweep is hitting the ground.
      for (let k = 0; k < (timer.heavy ? 3 : 2); k++) { const spread = (Math.random() - 0.5) * 30; puffs.push({ x: pit.x + dirX * (timer.reach + spread) - dirY * (Math.random() - 0.5) * 20, y: pit.y + dirY * (timer.reach + spread) + dirX * (Math.random() - 0.5) * 20 }); }
    });
    if (!flashes.length) return;
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(255,150,30,0.4)'; ctx.lineWidth = tracerWidth * 3; ctx.stroke(path);
    ctx.strokeStyle = 'rgba(255,240,190,0.95)'; ctx.lineWidth = tracerWidth; ctx.stroke(path);
    ctx.lineCap = 'butt';
    ctx.fillStyle = 'rgba(255,220,120,0.95)'; ctx.beginPath();
    for (const flash of flashes) { const radius = (2.2 + Math.random() * 1.8) * size; ctx.moveTo(flash.x + radius, flash.y); ctx.arc(flash.x, flash.y, radius, 0, 7); }
    ctx.fill();
    ctx.fillStyle = 'rgba(214,200,160,0.55)'; ctx.beginPath();
    for (const puff of puffs) { const radius = 2.6 * size; ctx.moveTo(puff.x + radius, puff.y); ctx.arc(puff.x, puff.y, radius, 0, 7); }
    ctx.fill();
  }
