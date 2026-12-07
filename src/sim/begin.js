// FILE sim/begin.js : opens the Sim module. Every sim/*.js file shares this one scope, so any function can call any other.
/* ============================================================
   SIMULATION — game rules only. No DOM, no canvas, no drawing.
   The renderer and the computer opponent read this state and
   send commands through Sim.orderMove / Sim.entrench / Sim.halt.
   ============================================================ */
const Sim = (() => {
