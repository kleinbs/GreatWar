# Empire of the Infantry — source

Plain JavaScript, no framework. `sh build.sh` joins the files below into one page, `index.html`,
which is what gets published. Edit the files in `sim/`, `ai/`, `ui/` and `shell.html`;
`sim.js`, `ai.js`, `ui.js` and `index.html` are build outputs (the headless checks read them).

`VERSION` holds the alpha version number (e.g. `0.1.0-alpha`). `build.sh` stamps it, plus the
short commit hash and date, into the page: `{{VERSION}}` and `{{BUILD}}` in `shell.html` are
replaced, and `window.GAME_VERSION` / `window.GAME_BUILD` are set before the game scripts run.

## Three modules

| Folder | Module | Rule |
|---|---|---|
| `sim/` | `Sim` — the game rules | No DOM, no canvas, no drawing. Deterministic from the seed. |
| `ai/`  | `AI` — the computer opponent | Reads the sim under the same fog as the player and only gives the orders a player can, through `Sim.command`. |
| `ui/`  | the page — drawing and controls | Reads the sim and gives orders through `Sim.command`; never changes rules. |

Each module is one closure split across files: `begin.js` opens it, `end.js` (or the last file)
closes it, and the files in between are joined in the order listed in `files.json`. Every function
in a module can call every other function in the same module without imports. Only what
`sim/end.js` returns is visible to `ai/` and `ui/` as `Sim.something`.

Every file starts with a `// FILE` line that says what it holds.

## Seats and orders (`sim/seats.js`)

A **seat** is one commander, a person or the computer, and fights for one side: `sim.seats[n].side`.
Today there are two seats, seat 0 on side 0 (west, blue) and seat 1 on side 1 (east, red). Every
army, battery and aircraft carries `seat`, the seat that commands it; units bought with `buy` belong
to the seat that bought them.

Every order goes through one front door: `Sim.command(sim, seat, order)`, where `order` is
`{ type, unit, ... }` with `unit` an id, never a live object. It checks that the seat commands that
unit (or, for side-wide orders such as `buy` and the offensive orders, that the seat exists), then
calls the same rule function as before (`orderMove`, `entrench`, `gunMove`, ...) and returns what it
returns, or `false` when the order is refused. The order names are the keys of `ORDERS` in
`sim/seats.js` (`Sim.ORDER_TYPES`). The UI sends its orders with `sendOrder(type, unit, fields)` in
`ui/begin.js` as seat `mySeat`; the computer with `sendOrder` in `ai/begin.js` as its own seat. This
is what a network game needs: a player's orders can then come over the wire as plain data and be
checked in one place.

The UI shows everything from the point of view of `mySide` (`ui/begin.js`): what is "yours", what
fog you see, whose points. Colours stay by side (west blue, east red). `?side=1` in the address plays
the east side against the computer, which tests all of this in single player.

The old order functions are still exported for the headless checks, but new UI and AI code should
only use `Sim.command`.

## Network play (`../server/`, `ui/net.js`)

Multiplayer runs on a small Node server in `server/` at the repo root (see `server/README.md` and the
wire protocol in `server/PROTOCOL.md`). It loads the built `sim.js` and `ai.js`, so a rule change here
changes the server too: rebuild, and restart the server, whenever `VERSION` changes. The server runs the
battle; each player's page gets a view of what its side may see and sends its orders as the same plain
`{ type, unit, ... }` data `Sim.command` takes. `ui/net.js` is the page's side of that protocol (`Net`);
single player never uses it.

## Where things live

- **Tuning numbers:** all in `sim/tuning.js` (the `C` block). Change balance there first.
- **A battle tick:** `sim/step.js` calls each system in order; start there to follow a frame.
- **Systems:** armies and formations (`formations.js`, `army-update.js`, `combat.js`), trenches
  (`trench-shape.js`, `trench-works.js`), charges and retreats, artillery, shell convoys,
  offensives, aircraft, supply roads and the road network (`roads.js`: side roads, engineer roads,
  broken stretches, supply along any open route), engineers (`engineers.js`, and `ai/engineers.js` for the
  computer's), rivers, streams and bridges (`rivers.js`: the water grid, bridges, pontoons, who holds each bridge; `ai/tactics.js` `pickBridge` for the computer), railway and towns, trains (`trains.js`: supply trains that can be shot up, armoured trains), hills, forests, routes, fog, the store.
  The `ui/` and `ai/` files use the same names for the same systems.

## Adding a new system (for example, tanks)

1. `sim/tuning.js`: add its numbers to `C`.
2. New `sim/tanks.js` with its state, commands and `updateTanks(sim, dt)`; list it in
   `files.json` before `sim/step.js`.
3. `sim/setup.js` `create()`: add its starting state (for example `sim.tanks = []`).
4. `sim/step.js`: call `updateTanks(sim, dt)`.
5. `sim/seats.js`: add each new order to `ORDERS`, so the player and the computer can give it through
   `Sim.command` (and later over the network). `sim/end.js`: export any queries the UI needs.
6. New `ui/tanks.js` to draw it (call it from `draw()` in `ui/draw-frame.js`) and, if needed,
   `ai/tanks.js` for the computer. List both in `files.json`.

## Checks

- `node test.js aivai|turtle|rush|idle` — headless matches.
- `node cross.js` — lines and trenches never cross the enemy.
- `node review-checks.js`, `checks3/`, `checks4/`, `checks5/` — targeted rule checks.
- `node fingerprint.js [dir] [seeds] [seconds]` — hashes the battle state every 60 s for fixed
  seeds. Run it before and after a change that should not alter play (a refactor); the outputs
  must match exactly. It hashes values only, so renaming a field or variable keeps the hash. It leaves
  out `seat` and `seats` (who commands what), which are bookkeeping, not play.

## Naming

Use plain English names: `army`, `enemy`, `gun`, `plan`, `bestDist`, `score`, not `a`, `e`, `g`,
`p`, `bd`, `sc`. Short names are fine only for coordinates and loop indices (`x`, `y`, `dx`,
`dy`, `i`, `j`, `k`), `dt`, `sim`, `C`, `ctx` and `cam`.
