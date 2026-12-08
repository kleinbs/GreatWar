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
| `ai/`  | `AI` — the computer opponent | Reads the sim under the same fog as the player and only issues the orders a player can (`Sim.*`). |
| `ui/`  | the page — drawing and controls | Reads the sim and calls `Sim.*` orders; never changes rules. |

Each module is one closure split across files: `begin.js` opens it, `end.js` (or the last file)
closes it, and the files in between are joined in the order listed in `files.json`. Every function
in a module can call every other function in the same module without imports. Only what
`sim/end.js` returns is visible to `ai/` and `ui/` as `Sim.something`.

Every file starts with a `// FILE` line that says what it holds.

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
5. `sim/end.js`: export the commands the player and the computer use.
6. New `ui/tanks.js` to draw it (call it from `draw()` in `ui/draw-frame.js`) and, if needed,
   `ai/tanks.js` for the computer. List both in `files.json`.

## Checks

- `node test.js aivai|turtle|rush|idle` — headless matches.
- `node cross.js` — lines and trenches never cross the enemy.
- `node review-checks.js`, `checks3/`, `checks4/`, `checks5/` — targeted rule checks.
- `node fingerprint.js [dir] [seeds] [seconds]` — hashes the battle state every 60 s for fixed
  seeds. Run it before and after a change that should not alter play (a refactor); the outputs
  must match exactly. It hashes values only, so renaming a field or variable keeps the hash.

## Naming

Use plain English names: `army`, `enemy`, `gun`, `plan`, `bestDist`, `score`, not `a`, `e`, `g`,
`p`, `bd`, `sc`. Short names are fine only for coordinates and loop indices (`x`, `y`, `dx`,
`dy`, `i`, `j`, `k`), `dt`, `sim`, `C`, `ctx` and `cam`.
