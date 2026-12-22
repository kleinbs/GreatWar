  // FILE sim/peaks.js : the Italian Front's named summits: high points worth holding.
  /* ---------- summits (the Isonzo) ---------- */
  // (Brian 12-19, playtest of the fronts) On the Isonzo both sides marched straight down to the river and left the ridges
  // empty: nothing up there was worth having. Each ridge now has named summits. A summit is held like a town (an army
  // beside it and no enemy as close), and whoever holds it gets three things:
  //   - an observation post: its batteries shoot as if a scout were spotting for them at anything within SUMMIT_SPOT,
  //   - a long view: it sees SUMMIT_SIGHT all round, over the crests (it is the top),
  //   - points: SUMMIT_POINTS with every convoy, like a town.
  // (Brian 12-22) Nobody holds a summit at the start: each has to be climbed and taken, by either side. (They used to
  // start with the side whose ridge they stood on, so each side just kept its own and they decided nothing.)
  const PEAK_NAMES = [['Monte Sabotino', 'Monte Santo', 'Monte Kuk', 'Monte Nero', 'Monte Vodice', 'Monte Cucco'],
    ['Monte San Michele', 'Monte Hermada', 'Monte San Gabriele', 'Monte Mrzli', 'Monte Podgora', 'Monte Sei Busi']];
  function makePeaks(sim, seed) {
    sim.peaks = [];
    if (!sim.passes) return;
    const random = seededRandom(((seed || 1) * 2654435761 + 97) >>> 0);   // its own roll, so the rest of the map is unchanged
    // The western ridge's highest summits, kept apart and off the passes; the eastern ridge's are the same ones turned.
    const tops = [];
    const mounds = sim.hills.filter(hill => hill.ridge && hill.x < C.W / 2 && hill.y > 220 && hill.y < C.H - 220)
      .sort((first, second) => heightAt(sim, second.x, second.y) - heightAt(sim, first.x, first.y));
    for (const mound of mounds) {
      if (tops.length >= C.PEAKS_PER_RIDGE) break;
      // The very top, near the mound's middle, that is not cliff.
      let best = null;
      for (let dy = -80; dy <= 80; dy += 10) for (let dx = -80; dx <= 80; dx += 10) {
        const x = mound.x + dx, y = mound.y + dy, height = heightAt(sim, x, y);
        if (waterAt(sim, x, y) || waterAt(sim, C.W - x, C.H - y)) continue;
        if (!best || height > best.h) best = { x, y, h: height };
      }
      if (!best || best.h < C.ROCK_LINE) continue;
      if (sim.passes.some(pass => Math.abs(pass.y - best.y) < pass.width * 1.5 && pass.side === 0)) continue;
      if (tops.some(top => dist(top.x, top.y, best.x, best.y) < C.PEAK_APART)) continue;
      tops.push(best);
    }
    const names = PEAK_NAMES.map(list => { const left = list.slice(); return () => left.splice(Math.floor(random() * left.length), 1)[0]; });
    tops.forEach((top, k) => {
      sim.peaks.push({ id: k * 2, name: names[0](), x: top.x, y: top.y, h: top.h, ridge: 0, owner: -1, isPeak: true });
      sim.peaks.push({ id: k * 2 + 1, name: names[1](), x: C.W - top.x, y: C.H - top.y, h: top.h, ridge: 1, owner: -1, isPeak: true });
    });
  }
  // Does this side's battery have a summit of its own looking down on (x, y)?
  const peakSpots = (sim, side, x, y) => (sim.peaks || []).some(peak => holderOf(peak) === side && dist(peak.x, peak.y, x, y) < C.SUMMIT_SPOT);
