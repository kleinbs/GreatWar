// FILE ai/begin.js : opens the AI module (the computer opponent). It only reads the sim and issues the same orders a player can.
/* ============================================================
   COMPUTER OPPONENT — reads the simulation and issues the same
   commands a player can. Knows nothing about drawing.
   ============================================================ */
const AI = (() => {
  const C = Sim.C;
  let SIM = null;                // the battle the computer is thinking about just now

  function create(sim, side) {
    return { sim, side, clock: 0, idle: 0, stale: 0, refFoe: 0, refMine: 0 };
  }

