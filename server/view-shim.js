// TEMPORARY stand-in for Sim.viewFor, used only while the game has none (milestone 2 adds the real one; delete this
// file then). It builds what one side may see: its own armies, batteries and aircraft in full, the enemy's only
// while that side's sight covers them, the time, the winner, the side's own points, its sight grid and the
// events written for it. Never the enemy's points, plans or orders.

// Run-length code for the sight grid: "value,count,value,count,...". Rows of 0, 1 and 2 pack small.
function packGrid(grid) {
  const runs = [];
  let value = grid[0], count = 0;
  for (let i = 0; i < grid.length; i++) {
    if (grid[i] === value) { count++; continue; }
    runs.push(value, count); value = grid[i]; count = 1;
  }
  runs.push(value, count);
  return runs.join(',');
}
const round = value => Math.round(value);
const flatDots = dots => { const flat = []; for (const dot of dots) flat.push(round(dot.x), round(dot.y)); return flat; };

function armyView(army, own) {
  const view = { id: army.id, side: army.side, name: army.name, x: round(army.x), y: round(army.y), heading: +army.heading.toFixed(2),
    mode: army.mode, entrenched: army.entrenched, digging: army.digging, firing: army.firing, alive: army.alive, dots: flatDots(army.dots),
    body: army.body.map(point => [round(point.x), round(point.y)]) };
  if (own) { view.seat = army.seat; view.order = army.order ? { x: round(army.order.x), y: round(army.order.y) } : null; view.stamina = army.stamina; }
  return view;
}
function gunView(gun, own) {
  const view = { id: gun.id, side: gun.side, name: gun.name, x: round(gun.x), y: round(gun.y), heading: +gun.heading.toFixed(2), state: gun.state, firing: gun.firing, alive: gun.alive, hp: gun.hp };
  if (own) { view.seat = gun.seat; view.ammo = gun.ammo; }
  return view;
}
function planeView(plane, own) {
  const view = { id: plane.id, side: plane.side, kind: plane.kind, name: plane.name, x: round(plane.x), y: round(plane.y), heading: +plane.heading.toFixed(2), state: plane.state, alive: plane.alive };
  if (own) { view.seat = plane.seat; view.hp = plane.hp; }
  return view;
}

// eventsFrom: the index of the first event this player has not had yet. Returns the view and the next index.
function viewFor(Sim, sim, side, eventsFrom) {
  // The sight the sim itself keeps (worked out twice a second); Sim.vision would also rewrite sim.roadSight.
  const sight = (sim.sight && sim.sight[side]) || Sim.vision(sim, side);
  const visible = unit => unit.side === side || (unit.alive && Sim.sees(sim, side, unit));
  const events = [];
  for (let index = eventsFrom || 0; index < sim.events.length; index++) {
    const event = sim.events[index];
    if (event.side === undefined || event.side === side) events.push(Object.assign({ index }, event));
  }
  return {
    shim: true, side, time: sim.time, winner: sim.winner, points: sim.points[side],
    armies: sim.armies.filter(army => (army.side === side ? army.alive : visible(army))).map(army => armyView(army, army.side === side)),
    guns: sim.guns.filter(gun => (gun.side === side ? gun.alive : visible(gun))).map(gun => gunView(gun, gun.side === side)),
    planes: sim.planes.filter(plane => (plane.side === side ? plane.alive : visible(plane))).map(plane => planeView(plane, plane.side === side)),
    sight: { cell: sight.st, cols: sight.nx, rows: sight.ny, runs: packGrid(sight.v) },
    events, eventsTo: sim.events.length,
  };
}

module.exports = { viewFor };
