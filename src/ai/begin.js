// FILE ai/begin.js : opens the AI module (the computer opponent). It only reads the sim and issues the same orders a player can.
/* ============================================================
   COMPUTER OPPONENT — reads the simulation and issues the same
   commands a player can. Knows nothing about drawing.
   ============================================================ */
const AI = (() => {
  const C = Sim.C;
  let SIM = null;                // the battle the computer is thinking about just now
  let SEAT = null;               // the seat the computer is playing just now (its orders go out in that seat's name)

  // seat: which seat this computer plays; by default the first seat of its side.
  function create(sim, side, seat) {
    return { sim, side, seat: seat != null ? seat : Sim.firstSeat(sim, side), clock: 0, idle: 0, stale: 0, refFoe: 0, refMine: 0 };
  }
  // A unit this computer commands: its side's and its own seat's. With teammates on the side (co-op, 2v2) each
  // computer seat works only its own units, so two computers never fight over the same army.
  const ownedBy = (ai, unit) => unit.side === ai.side && Sim.seatOf(ai.sim, unit) === ai.seat;
  // Every order goes through Sim.command, like a player's: the computer can only order its own seat's units.
  const sendOrder = (type, unit, fields) => Sim.command(SIM, SEAT, Object.assign({ type, unit: unit ? unit.id : undefined }, fields));

