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
By default there are two seats, seat 0 on side 0 (west, blue) and seat 1 on side 1 (east, red).
`Sim.create(seed, { seats: [{ side: 0 }, { side: 0 }, { side: 1 }], points: 'separate' })` gives a side several
seats (co-op, 2v2, 3v3, 2v1: any number, each side at least one). Every army, battery and aircraft carries `seat`,
the seat that commands it:

- Each side's starting armies are dealt out between its seats in turn, in the order they were made
  (`dealStartingArmies`). Units bought with `buy` belong to the seat that bought them; an assault party takes its
  parent's seat. No unit appears by the rules alone (reinforcements top up existing armies), so nothing else needs a
  seat; anything that ever does falls back to the side's first seat (`firstSeat`).
- Teammates share their side's sight (`viewFor` goes by side), its offensives (a plan may hold only the seat's own
  units, but any seat of the side may hold, start or cancel it; `plan.seat` says who laid it) and its points.
- **Points**: `shared` (the default) keeps one purse a side, `sim.points[side]`. `separate` adds `sim.seatPoints`, a
  purse a seat: what the side earns is split evenly between its seats (`shareSeatPoints`, each tick and before each
  order), and every price is paid from the seat's own purse (`pointsFor`, `pay`, `repay`). `sim.points[side]` stays the
  side's total, so every rule that reads it is unchanged, and the default battle has no `seatPoints` at all (the
  fingerprint is unchanged).
- The computer plays one seat (`AI.create(sim, side, seat)`) and works only its own seat's units (`ownedBy` in
  `ai/begin.js`), so two computer teammates never fight over an army; with one seat a side that is every unit of
  the side, as before.

Every order goes through one front door: `Sim.command(sim, seat, order)`, where `order` is
`{ type, unit, ... }` with `unit` an id, never a live object. It checks that the seat commands that
unit (or, for side-wide orders such as `buy` and the offensive orders, that the seat exists), then
calls the same rule function as before (`orderMove`, `entrench`, `gunMove`, ...) and returns what it
returns, or `false` when the order is refused. The order names are the keys of `ORDERS` in
`sim/seats.js` (`Sim.ORDER_TYPES`). The UI sends its orders with `sendOrder(type, unit, fields)` in
`ui/begin.js` as seat `mySeat`; the computer with `sendOrder` in `ai/begin.js` as its own seat. This
is what a network game needs: a player's orders can then come over the wire as plain data and be
checked in one place.

The UI shows everything from the point of view of `mySide` (`ui/begin.js`): what fog you see, the side's plans and
log. What may be selected and ordered goes by `mySeat`: `mine(unit)` (your seat's) and `allied(unit)` (a teammate's:
drawn a shade lighter, labelled with the commander's name, listed under Allies, never selected). `myPoints()` is
your purse. A spectator (`watching`) has `mySeat` null and orders nothing. Colours stay by side (west blue, east red). `?side=1` in the address plays
the east side against the computer, which tests all of this in single player.

The old order functions are still exported for the headless checks, but new UI and AI code should
only use `Sim.command`.

## The view: what one side may know (`sim/view.js`)

`Sim.viewFor(sim, side, memory)` returns plain JSON-safe data holding only what that side may know
at this moment; `Sim.applyView(target, view)` merges it into a battle copy made with
`Sim.create(seed)` so the drawing and helper code can read it as if it were a battle. This is what a
network game sends each client. `viewFor` never changes the battle (the fingerprint shows it).

- **Own units** (armies, batteries, aircraft, trains, convoys, offensives): every field except the
  computer's notes and the rules' scratch fields (`ai`, `intel`, `trail`, `px`, `pending`, ...).
- **Enemy units**: only while in this side's sight, and only what can be seen from outside: where
  they are, their shape, whether they are dug in, firing, charging or running. Never their orders,
  plans, points, fall-back lines, supply, stamina or true numbers. An enemy army sends only the men
  that stand in sight. A unit that leaves sight drops out of the view (one dead stub is sent so the
  UI can let go of it).
- **Map state**: towns and depots as last seen, bridges as known, enemy trench works and broken
  roads as last seen, enemy engineer roads only where seen, shell craters, corpses, ruins and
  burnt forest only where seen, the side's own sight grid (`sight`), and the cut roads.
- **Events and reports**: only the ones this side witnessed, each with a stable index `i`.
- At the end of the match (`winner` set) everything is revealed.

`memory` is an object the caller keeps per viewer (start with `{}`, and start again with `{}` on a
reconnect): it lets the view leave out what has not changed and remember what the side saw before. A view
with memory sends marks and events once, lists unchanged parts (`view.same`) and unchanged unit fields (a
unit's `same`) instead of sending them, and sends army dots that moved a little as each man's small step
(`{ moves }`) from what the viewer already has; dots travel to half a unit. So a view must be laid over the
same copy as every view before it, in order (`seq` counts them; laying one twice changes nothing).
`applyView` keeps every unit the same object while its id stays in the view, so selections survive.

**The UI reads only the shown view, never the battle.** In `ui/begin.js` the real battle is
`battle`, touched only by the main loop (`Sim.step`, the computer) and `sendOrder`; `sim` is the
shown view, rebuilt by `refreshShown()` after each step and each order. Single player works the same
way as a network game will. `?wire=1` sends each view through `JSON.stringify` and `JSON.parse` to
prove it survives the wire. `node checks13/view-leaks.js . 600 1 2 3` checks that no view carries
what the side must not know.

## Fronts, months and the map (`sim/nations.js`, `sim/setup.js`, `sim/marshes.js`)

`Sim.create(seed, { front, month })` makes a battle on a front (`western`, `eastern`, `italian`; `FRONTS` in
`sim/nations.js` lists which nations hold its west and east) in a month (1 to 12, `sim.month`, no effect yet). The
front picks the ground through `C.FRONT_LAND` (`landOf` in `sim/setup.js` gives `sim.land`: hills, forests, roads,
extra towns, city chance, marshes). A front with no entry (Italian, for now) and a battle made with no front at all
(every headless check) get the standard map, exactly as before. A page and the server must make their copies with the
same front, or the views will not fit the map. `Sim.battleFrom` puts a whole setup right (front, `[west, east]`
nations on their own sides, month). In the UI, `pickedSide()` (ui/nations.js) is the side your nation holds, and
`armyColour` draws each army in its nation's primary or alternate colour (`NATION_COLOURS`).

## Network play (`../server/`, `ui/net.js`, `ui/lobby.js`)

Two people play each other through a small Node server in `server/` at the repo root (see `server/README.md`
and the wire protocol in `server/PROTOCOL.md`). It loads the built `sim.js` and `ai.js`, so a rule change here
changes the server too: rebuild, and restart the server, whenever `VERSION` changes (the server turns away a
page of another version). The server runs the battle and the computer; each page gets its side's views and
sends its orders as the same plain `{ type, unit, ... }` data `Sim.command` takes.

- `ui/net.js` is the page's side of the protocol (`Net`). The server's address comes from `?server=` in the
  page's address, else `DEFAULT_SERVER` (the deployed server, `wss://empire-of-the-infantry.fly.dev`).
  `Net.connectWaking` tries a few times, so a sleeping server has time to wake; `Net.versionAdvice` says whether
  the server or the page is behind when their versions differ.
- `ui/lobby.js` is "Play a friend": the lobby card (name, invite link `?room=CODE`, sides, the host's map,
  speed, side swap and computer opponent, ready, the countdown) and the network battle. On `start`,
  `newGame(seed, { seat, side })` sets `networkGame`: then there is no `battle` and no computer on the page;
  `sim` is the map copy and each view from the server is laid over it. `sendOrder` sends the order to the
  server and returns `NETWORK_ORDER` at once (callers that count refusals take it as done); a refusal comes
  back as a toast, and callers that need the result (buy, planOffensive, shapeTo, planGo, gunStorm) pass an
  `answer` function, which single player calls at once with the same result as before. Pause and speed belong
  to the server: every match message (`Net.on.match`: paused, seatLeft, takenOver, seatBack, claimable,
  speedProposal, speedProposalEnded, speedChanged) carries the whole match state, which `takeMatch` keeps;
  `networkBanner` and `networkPauseLabel` show it, `togglePause` and `proposeNetworkSpeed` ask the server, and
  the `#netPrompt` card answers a speed request or claims the win. The end lays the reveal over the copy and
  shows the end card.
- Taking a seat back: `joined` gives a token, kept in `sessionStorage` (this tab: a reload rejoins at start-up,
  `startFromAddress`) and in `localStorage` by room code (the invite link rejoins from any tab of the browser).
  A lost connection mid-battle reconnects by itself (`reconnectBattle`); the server answers with `start`
  (`rejoined: true`) and the page makes its copy again from the seed (`newGame`); the next view is whole.
- `ui/smooth.js` eases the men between a network game's views (fewer views a second at faster speeds): each
  view's places are reached over about the time to the next view; before the next view is laid, everything goes
  back to exactly where the last view put it (`easeCapture`, `easeBegin`, `easeFrame`).
- The battle log is written from the point of view of the side each event happened to; `eventText` in
  `ui/roster-log.js` turns it round for the side reading it ("enemy 1st Scout is strafing your column"), so the
  battle's own text (and the fingerprint) is unchanged.
- Single player never touches the network: it still runs `battle` and the computer on the page.

## Where things live

- **Tuning numbers:** all in `sim/tuning.js` (the `C` block). Change balance there first.
- **A battle tick:** `sim/step.js` calls each system in order; start there to follow a frame.
- **Systems:** armies and formations (`formations.js`, `army-update.js`, `combat.js`), trenches
  (`trench-shape.js`, `trench-works.js`), charges and retreats, artillery, shell convoys,
  offensives, aircraft, supply roads and the road network (`roads.js`: side roads, engineer roads,
  broken stretches, supply along any open route), engineers (`engineers.js`, and `ai/engineers.js` for the
  computer's), rivers, streams and bridges (`rivers.js`: the water grid, bridges, pontoons, who holds each bridge; `ai/tactics.js` `pickBridge` for the computer), railway and towns, trains (`trains.js`: supply trains that can be shot up, armoured trains), hills, forests, routes, fog, the store.
  The `ui/` and `ai/` files use the same names for the same systems.
- **Play statistics and heat maps:** `sim/metrics.js` reads a battle into one match's totals and its heat map (a
  coarse grid of men killed, shell bursts and charging), with a tracker the caller keeps beside the battle (never
  in it, so the fingerprint is unchanged). `ui/analytics.js` sends the page's events to PostHog (settings in
  `analytics.json`, stamped in by `build.sh`; nothing is sent from a local copy, a test or an automated browser) and
  tracks a single-player match; `ui/heat-map.js` draws the end card's heat map; `../server/analytics.js` and
  `../server/match-stats.js` are the server's side. `heat-maps-shell.html` is the heat-map viewer: `build.sh` puts
  `sim.js` into it as `heat-maps.html` so it can make each map again from its seed. Commit the rebuilt root
  `heat-maps.html` beside `index.html`.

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
7. `sim/view.js`: add its entry to the view, saying which fields the owner sees and which fields
   an enemy sees while the unit is in sight (only what can be seen from outside, never orders or
   plans), teach `applyView` to merge it, and add it to `checks13/view-leaks.js`. The UI draws it
   from the view, never from the battle, and gives its orders only through `sendOrder`.

## Checks

- `node test.js aivai|turtle|rush|idle` — headless matches.
- `node cross.js` — lines and trenches never cross the enemy.
- `node review-checks.js`, `checks3/`, `checks4/`, `checks5/` — targeted rule checks.
- `node checks13/view-leaks.js . 600 1 2 3` — no side's view carries enemy orders, plans, unseen units,
  unseen marks or unwitnessed events; the view survives JSON; making views does not change the battle.
- `node fingerprint.js [dir] [seeds] [seconds]` — hashes the battle state every 60 s for fixed
  seeds. Run it before and after a change that should not alter play (a refactor); the outputs
  must match exactly. It hashes values only, so renaming a field or variable keeps the hash. It leaves
  out `seat` and `seats` (who commands what), which are bookkeeping, not play.

## Naming

Use plain English names: `army`, `enemy`, `gun`, `plan`, `bestDist`, `score`, not `a`, `e`, `g`,
`p`, `bd`, `sc`. Short names are fine only for coordinates and loop indices (`x`, `y`, `dx`,
`dy`, `i`, `j`, `k`), `dt`, `sim`, `C`, `ctx` and `cam`.
