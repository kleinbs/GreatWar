  // FILE sim/stats.js : the battle's tally: what each side lost and to what, and which unit did the
  // killing. Feeds the offensive report and the end-of-battle stats. Counts only; it changes no rule.
  const LOSS_CAUSES = ['rifles', 'shells', 'air', 'train', 'supply', 'caught'];
  function newTally() {
    const byCause = {}; for (const cause of LOSS_CAUSES) byCause[cause] = 0;
    return { men: 0, byCause, armies: 0, engineers: 0, guns: 0, planes: 0, supplyTrains: 0, armoured: 0, convoys: 0, reinforced: 0, charges: 0, chargesWon: 0, offensives: 0, offensivesWon: 0, spent: 0 };
  }
  function newStats(points) { return { lost: [newTally(), newTally()], units: {}, startPoints: points.slice() }; }

  // A unit's record of what it has destroyed. Assault parties count for the army they came from.
  function unitKey(sim, unit, kind) {
    if (!unit) return null;
    if (kind === 'army') { const parent = unit.parent ? armyById(sim, unit.parent) : null; return 'army' + (parent || unit).id; }
    return kind + unit.id;
  }
  function unitRecord(sim, unit, kind) {
    const key = unitKey(sim, unit, kind); if (!key) return null;
    let record = sim.stats.units[key];
    if (!record) {
      const owner = kind === 'army' && unit.parent ? armyById(sim, unit.parent) || unit : unit;
      const type = kind === 'army' ? (owner.engineer ? 'engineers' : 'army') : kind === 'plane' ? owner.kind : kind === 'train' ? 'armoured train' : kind;
      record = sim.stats.units[key] = { key, kind, type, id: owner.id, side: owner.side, name: owner.name || (kind === 'train' ? 'Armoured train' : 'Unit'), men: 0, armies: 0, guns: 0, planes: 0, trains: 0 };
    }
    return record;
  }
  function credit(sim, unit, kind, what, amount) {
    const record = unitRecord(sim, unit, kind); if (record) record[what] += amount === undefined ? 1 : amount;
  }
  // Who an id written on a shell belongs to: a battery, or an armoured train ('train' + id).
  function shellOwner(sim, from) {
    if (typeof from === 'string' && from.startsWith('train')) { const train = sim.trains.find(t => t.id === Number(from.slice(5))); return train ? { unit: train, kind: 'train' } : null; }
    const gun = sim.guns.find(g => g.id === from); return gun ? { unit: gun, kind: 'gun' } : null;
  }
  function creditShell(sim, from, what, amount) { const owner = shellOwner(sim, from); if (owner) credit(sim, owner.unit, owner.kind, what, amount); }
  // A man killed: on his side's tally by cause, and (when known) to the killer's credit.
  function tallyDeath(sim, army, cause) {
    const tally = sim.stats.lost[army.side]; tally.men++; tally.byCause[cause]++;
  }
  // The other units each side lost. `side` is the side that lost it.
  function tallyLoss(sim, side, what) { sim.stats.lost[side][what]++; }
  // A copy of both sides' counts, for working out what happened between two moments.
  function statsNow(sim) {
    return sim.stats.lost.map((tally, side) => ({ men: tally.men, armies: tally.armies + tally.engineers, guns: tally.guns, planes: tally.planes, earned: sim.points[side] + tally.spent }));
  }
  function spend(sim, side, cost) { sim.stats.lost[side].spent += cost; }
  // Points a side has earned over the battle: what it has now plus what it spent, less what it started with.
  const pointsEarned = (sim, side) => Math.round(sim.points[side] + sim.stats.lost[side].spent - sim.stats.startPoints[side]);
  // Each side's units ranked by men killed, with other kills worth a set number of men (guesses).
  const KILL_WORTH = { armies: 500, guns: 300, planes: 200, trains: 100 };
  function unitScore(record) { return record.men * C.MEN_PER_DOT + record.armies * KILL_WORTH.armies + record.guns * KILL_WORTH.guns + record.planes * KILL_WORTH.planes + record.trains * KILL_WORTH.trains; }
  function battleStats(sim) {
    const ranked = [0, 1].map(side => Object.values(sim.stats.units).filter(record => record.side === side && unitScore(record) > 0)
      .map(record => ({ ...record, men: Math.round(record.men * C.MEN_PER_DOT / 10) * 10, score: Math.round(unitScore(record)), alive: unitAlive(sim, record) }))
      .sort((a, b) => b.score - a.score));
    return { lost: sim.stats.lost.map(tally => ({ ...tally, men: tally.men * C.MEN_PER_DOT, reinforced: tally.reinforced * C.MEN_PER_DOT, byCause: Object.fromEntries(LOSS_CAUSES.map(cause => [cause, tally.byCause[cause] * C.MEN_PER_DOT])) })),
      earned: [0, 1].map(side => pointsEarned(sim, side)), standing: [0, 1].map(side => strength(sim, side) * C.MEN_PER_DOT), ranked, time: sim.time };
  }
  function unitAlive(sim, record) {
    const list = record.kind === 'army' ? sim.armies : record.kind === 'gun' ? sim.guns : record.kind === 'plane' ? sim.planes : sim.trains;
    const unit = list.find(u => u.id === record.id); return !!(unit && unit.alive);
  }
