  // FILE sim/seats.js : seats (who commands what) and Sim.command, the one front door every order comes through.
  /* ---------- seats and the order front door ---------- */

  // A seat is one commander: a person or the computer. Each seat fights for one side. By default a battle has
  // two seats, one a side, and seat n fights for side n; Sim.create(seed, { seats }) can give a side several
  // seats (co-op against the computer, 2v2, 3v3, 2v1), each commanding its own units. Every army, battery and
  // aircraft carries the seat that commands it. Teammates share their side's sight, offensives and (unless the
  // battle keeps separate points) points.
  const defaultSeats = () => [{ side: 0 }, { side: 1 }];
  // The seats asked for: a list of { side } with every side holding at least one seat; anything else gets the default two.
  function seatsFrom(list) {
    if (!Array.isArray(list) || list.length < 2) return defaultSeats();
    const seats = list.map(seat => ({ side: seat && seat.side === 1 ? 1 : 0 }));
    return seats.some(seat => seat.side === 0) && seats.some(seat => seat.side === 1) ? seats : defaultSeats();
  }
  // The starting armies of each side are dealt out between that side's seats in turn, in the order they were
  // made, so each commander starts with their own. (With one seat a side every army stays that seat's.)
  function dealStartingArmies(sim) {
    for (const side of [0, 1]) {
      const seats = sideSeats(sim, side);
      sim.armies.filter(army => army.side === side).forEach((army, i) => { army.seat = seats[i % seats.length]; });
    }
  }
  const sideSeats = (sim, side) => (sim.seats || defaultSeats()).map((seat, index) => seat.side === side ? index : -1).filter(index => index >= 0);

  // Points. Shared (the default): a side's points are sim.points[side], and any commander of the side spends them.
  // Separate (Sim.create(seed, { points: 'separate' })): each seat has its own purse in sim.seatPoints[seat]; what
  // the side earns is split evenly between its seats, and each commander spends only their own. sim.points[side]
  // stays the side's total (the sum of its seats' purses), so every rule that reads it is unchanged.
  // The points a seat may spend: its own purse, or the side's when points are shared.
  function pointsFor(sim, side, seat) {
    if (!sim.seatPoints) return sim.points[side];
    if (seat == null || seatSide(sim, seat) !== side) seat = firstSeat(sim, side);
    return sim.seatPoints[seat];
  }
  // Pay for something: from the side's points and, when points are separate, from the seat's own purse.
  function pay(sim, side, seat, cost) {
    sim.points[side] -= cost; spend(sim, side, cost);
    if (sim.seatPoints) sim.seatPoints[seat == null || seatSide(sim, seat) !== side ? firstSeat(sim, side) : seat] -= cost;
  }
  // Money back (an engineer job called off): to the side and to the seat that paid.
  function repay(sim, side, seat, amount) {
    sim.points[side] += amount;
    if (sim.seatPoints) sim.seatPoints[seat == null || seatSide(sim, seat) !== side ? firstSeat(sim, side) : seat] += amount;
  }
  // Points the side earned since last time (kills, towns, trains) are split evenly between its seats.
  function shareSeatPoints(sim) {
    if (!sim.seatPoints) return;
    for (const side of [0, 1]) {
      const seats = sideSeats(sim, side);
      const earned = sim.points[side] - seats.reduce((total, seat) => total + sim.seatPoints[seat], 0);
      if (!earned || !seats.length) continue;
      for (const seat of seats) sim.seatPoints[seat] += earned / seats.length;
    }
  }
  // The seat that new units of a side belong to, when nobody in particular asked for them (starting armies,
  // armies split off for a charge take their parent's seat instead).
  function firstSeat(sim, side) {
    const seats = sim.seats || defaultSeats();
    for (let seat = 0; seat < seats.length; seat++) if (seats[seat].side === side) return seat;
    return side;
  }
  const seatSide = (sim, seat) => sim.seats && sim.seats[seat] ? sim.seats[seat].side : null;
  // Any army, battery or aircraft by its id (dead ones too: an order to a dead unit is turned away by the order itself).
  function unitById(sim, id) {
    if (id == null) return null;
    for (const list of [sim.armies, sim.guns, sim.planes]) for (const unit of list) if (unit.id === id) return unit;
    return null;
  }
  const seatOf = (sim, unit) => unit.seat != null ? unit.seat : firstSeat(sim, unit.side);
  // Does this seat command that unit?
  const commands = (sim, seat, unit) => !!unit && seatOf(sim, unit) === seat && unit.side === seatSide(sim, seat);

  // Every order a player or the computer can give, by name. Each takes the seat's side, the unit the order
  // is for (already checked to be the seat's own) and the order, and calls the same rule function as before.
  // `unit: 'army'` etc. says which kind of unit the order needs; orders with no unit are for the whole side.
  const ORDERS = {
    orderMove:    { unit: 'army',  run: (sim, side, army, order) => {
      const moved = orderMove(sim, army, order.x, order.y, order.digIn);
      if (moved && order.follow != null && army.order) army.order.gun = order.follow;   // an attack on a battery follows it if it moves off
      return moved;
    } },
    orderOccupy:  { unit: 'army',  run: (sim, side, army, order) => { const work = sim.works.find(other => other.id === order.work); return work ? orderOccupy(sim, army, work, order.x, order.y, order.share) : false; } },
    halt:         { unit: 'army',  run: (sim, side, army) => halt(sim, army) },
    dropDigIn:    { unit: 'army',  run: (sim, side, army) => dropDigIn(sim, army) },
    entrench:     { unit: 'army',  run: (sim, side, army, order) => entrench(sim, army, order.exact) },
    bendToEnemy:  { unit: 'army',  run: (sim, side, army) => bendToEnemy(sim, army) },
    shapeTo:      { unit: 'army',  run: (sim, side, army, order) => shapeTo(sim, army, order.points) },
    charge:       { unit: 'army',  run: (sim, side, army, order) => {
      if (order.target == null) return charge(sim, army);
      const target = unitById(sim, order.target);
      return target ? charge(sim, army, target) : false;
    } },
    fallBack:     { unit: 'army',  run: (sim, side, army) => fallBack(sim, army) },
    retreat:      { unit: 'army',  run: (sim, side, army) => retreat(sim, army) },
    setFallback:  { unit: 'army',  run: (sim, side, army, order) => setFallback(sim, army, order.x, order.y) },
    fortify:      { unit: 'army',  run: (sim, side, army, order) => fortify(sim, army, order.what) },
    engineerJob:  { unit: 'army',  run: (sim, side, army, order) => engineerJob(sim, army, order.kind, order.x, order.y, order.x2, order.y2) },
    queueJob:     { unit: 'army',  run: (sim, side, army, order) => queueJob(sim, army, order.kind, order.x, order.y, order.x2, order.y2) },
    cancelJob:    { unit: 'army',  run: (sim, side, army, order) => cancelJob(sim, army, order.quiet, order.keepQueue) },
    joinTrench:   { unit: 'army',  run: (sim, side, army, order) => { const host = unitById(sim, order.host); return host && host.side === side ? orderJoin(sim, army, host) : false; } },
    releaseEngineers: { unit: 'army', run: (sim, side, army) => releaseEngineers(sim, army) },
    gunMove:      { unit: 'gun',   run: (sim, side, gun, order) => gunMove(sim, gun, order.x, order.y, order.deploy) },
    gunDeploy:    { unit: 'gun',   run: (sim, side, gun) => gunDeploy(sim, gun) },
    gunPack:      { unit: 'gun',   run: (sim, side, gun) => gunPack(sim, gun) },
    gunTarget:    { unit: 'gun',   run: (sim, side, gun, order) => gunTarget(sim, gun, order.aim) },
    gunHalt:      { unit: 'gun',   run: (sim, side, gun) => gunHalt(sim, gun) },
    gunStorm:     { unit: 'gun',   run: (sim, side, gun) => gunStorm(sim, gun) },
    planeTo:      { unit: 'plane', run: (sim, side, plane, order) => planeTo(sim, plane, order.x, order.y) },
    planeHome:    { unit: 'plane', run: (sim, side, plane) => planeHome(sim, plane) },
    planDrop:     { unit: 'any',   run: (sim, side, unit) => planDrop(sim, unit.id) },
    buy:          { run: (sim, side, none, order, seat) => {
      if (!ownKey(COSTS, order.item)) return null;                  // only things the store sells
      const bought = buy(sim, side, order.item, seat);
      if (bought) bought.seat = seat;
      return bought;
    } },
    planOffensive: { run: (sim, side, none, order, seat) => {
      // Every unit named in the plan must be the seat's own.
      const spec = order.spec || {};
      if (spec.barrage != null && !ownKey(BARRAGES, spec.barrage)) return { ok: false, why: 'No such barrage' };
      const named = [].concat(spec.assault || [], spec.guns || [], spec.follow != null ? [spec.follow] : [], spec.scout != null ? [spec.scout] : []);
      if (named.some(id => !commands(sim, seat, unitById(sim, id)))) return { ok: false, why: 'Only your own units can take part' };
      const result = planOffensive(sim, side, spec);
      if (result && result.ok && result.plan) result.plan.seat = seat;     // who laid it (any commander of the side may hold, start or call it off)
      return result;
    } },
    planHold:     { run: (sim, side, none, order) => planHold(sim, side, order.on, order.plan) },
    planGo:       { run: (sim, side, none, order) => planGo(sim, side, order.plan) },
    planCancel:   { run: (sim, side, none, order) => planCancel(sim, side, order.why, order.plan) },
  };
  // A name that really is one of the table's own entries (not 'constructor' and the like).
  const ownKey = (table, key) => typeof key === 'string' && Object.prototype.hasOwnProperty.call(table, key);
  const KIND_OK = { army: unit => !!unit.dots, gun: unit => !!unit.gun, plane: unit => !!unit.plane, any: () => true };

  // The one front door for orders. seat: who is giving it. order: { type, unit (an id), ...what the order needs }.
  // Returns what the order itself returns, or false when the seat may not give it (not its unit, or no such order).
  // The UI, the computer and (later) the game server all send their orders through here, so the rule that
  // a commander can only order their own units is checked in one place.
  function command(sim, seat, order) {
    const side = seatSide(sim, seat), spec = order && ORDERS[order.type];
    if (side == null || !spec) return false;
    shareSeatPoints(sim);
    let unit = null;
    if (spec.unit) {
      unit = unitById(sim, order.unit);
      if (!unit || !KIND_OK[spec.unit](unit) || !commands(sim, seat, unit)) return false;
    }
    return spec.run(sim, side, unit, order, seat);
  }
