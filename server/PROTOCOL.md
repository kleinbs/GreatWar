# The game server's wire protocol

The page talks to the server over one WebSocket. Every message, both ways, is one JSON object with a
`type`. The page's side of it is `src/ui/net.js`; the server's is `server/protocol.js` (checking what
comes in), `server/rooms.js` (rooms and the lobby) and `server/battle.js` (the battle).

The server is the only judge: it runs the battle, decides what each player may see, and carries out or
refuses every order. The page sends requests and draws what it is told.

Words used below:

- **room**: one battle and the people in it, found by a short **code** such as `K7QF` (4 to 6 of the
  letters `ACDEFGHJKMNPQRTWXY34679`: no look-alikes). Codes are not case sensitive.
- **player**: one connection in a room, with a display name and a number (`player`). Nothing is stored.
- **seat**: one commander in the battle: `sim.seats[n]`, fighting for `side` (0 west, blue; 1 east, red).
  A seat's `kind` is `person` (a player), `computer` or `empty`. A new room has two seats, seat 0 on
  side 0 and seat 1 on side 1; the host can add seats to either side (co-op, 2v2, 3v3, 2v1), up to `maxSeats` (6)
  in all, each side keeping at least one. Always go by the `seats` list. Each seat commands its own units; the
  seats of a side share its sight, its offensives and (with `points: "shared"`) its points.
- **spectator**: a player in the room with no seat. They watch one side (`watch`, 0 or 1): they get that side's
  views and the end, and can give no order, pause or speed vote. Up to `maxSpectators` (4) beyond the seats.
- **host**: the player who made the room. Only the host changes the settings and the seats.

A room goes through four states: `lobby`, `countdown`, `battle`, `ended`; then it closes.

## Limits

- Messages are at most 16 KB. A bigger one closes that connection (WebSocket close code 1009).
- At most 80 messages at once, refilled at 40 a second; past that a message gets
  `{ "type": "error", "code": "rate" }`, and a connection that keeps flooding is closed.
- Orders: at most 40 at once, refilled at 20 a second; past that the order's ack says
  `"why": "Too many orders at once"`.
- At most 6 connections from one address and 8 rooms on the server (both set by environment variables,
  see README.md). A full server answers `create` with error `full`.
- Web pages may connect only from `https://kleinbs.github.io`, `http://localhost:...`,
  `http://127.0.0.1:...` or a file (Origin `null`); others are refused at the door (HTTP 403).
- A lobby nobody has done anything in for 10 minutes is closed. A battle stays open, however quiet, while anyone
  (a commander or a spectator) is connected; it closes once everyone has left it for 2 minutes, after 3 hours in
  any case, and 60 seconds after its end.

## Page to server

### hello (first, always)

```json
{ "type": "hello", "version": "0.8.0-alpha", "name": "Brian" }
```

`version` is the page's `window.GAME_VERSION`. It must equal the server's `src/VERSION`, or the answer is
an error with code `version` and the connection closes:

```json
{ "type": "error", "code": "version", "serverVersion": "0.8.0-alpha", "message": "This page is version 0.7.3-alpha but the server runs 0.8.0-alpha. Refresh the page to update." }
```

The page and the server are published separately, so for a minute after a release they can differ: the page
compares `serverVersion` with its own (`Net.versionAdvice`) and says "the server is updating, try again in a
minute" when the server is older, "refresh the page" when the page is older.

Otherwise the answer is

```json
{ "type": "welcome", "version": "0.9.0-alpha", "speeds": [0.5, 1, 2, 4] }
```

Anything sent before hello gets error `hello-first`. `name` is optional here (create and join take one too).
`analyticsId` is optional: the anonymous ID the page made for play statistics (8 to 64 letters, digits and dashes;
left out or null when the player turned statistics off). The server ties its PostHog events about this player to it
(server/match-stats.js) and to nothing else.

### create: make a room

```json
{ "type": "create", "name": "Brian", "settings": { "seed": 123456, "speed": 1, "opponent": "computer" } }
```

All settings are optional: `seed` (a whole number from 1; left out = a random one), `speed` (one of
0.5, 1, 2, 4; default 1), `opponent: "computer"` puts the computer in seat 1 (otherwise seat 1 waits
for a friend), `points` (`"shared"`, the default, or `"separate"`), `nations` (`[west, east]`, see settings), `front` and `month` (see settings), and `seats`, a whole seat list
`[{ "side": 0 }, { "side": 0 }, { "side": 1, "kind": "computer" }]` (2 to `maxSeats` seats, each side at least one;
`kind` `computer` or left out for an empty seat). The maker is the host and sits in the first empty seat. Answer:
`joined`, then `lobby`.

### join: join a room by its code

```json
{ "type": "join", "code": "K7QF", "name": "Anna" }
```

The player takes the first empty seat (a guest: seat 1, east). If there is none they join as a spectator
(watching the west) until they sit in a seat that comes free or the host seats them. Answer: `joined`, then `lobby` to everyone; or an error: `no-room`
("There is no battle with that code"), `started` (the battle has begun), `room-full`, `in-room`.

### settings (host, lobby only)

```json
{ "type": "settings", "seed": 98765, "speed": 2, "points": "separate" }
```

Any field may be left out. `points`: `shared` (one purse a side, any commander of it spends it) or `separate` (what a
side earns is split evenly between its seats; each commander spends only their own: `seatPoints` in the views). `"seed": null` asks for a new random seed. `front`: `"western"`, `"eastern"` or `"italian"`, the front whose ground the map grows (the default: `"western"`, or the front the nations met on); a new front brings its usual pair of nations unless the same message names a pair that fought there. `month`: 1 to 12, the time of year (the default 7; kept for weather to come, it changes nothing yet); anything else is ignored. `nations`: `[west, east]`, two of `britain`, `france`, `russia`, `italy`, `germany`, `austria` that fought each other, each on its own side of the room's front (Western: Britain or France west, Germany east; Eastern: Germany or Austria-Hungary west, Russia east; Italian: Italy, Britain or France west, Austria-Hungary or Germany east: `Sim.nationsFrom(list, front)`); any other pair is ignored. The default is the front's usual pair, `["britain", "germany"]` on the Western Front. The page makes its copy of the map with `Sim.create(seed, { front, month, ... })`, so it must use the room's front. Everyone's ready is cleared.

### seat (host, lobby only): who sits where

```json
{ "type": "seat", "seat": 1, "kind": "computer" }
{ "type": "seat", "seat": 0, "kind": "person", "player": 2 }
{ "type": "seat", "seat": 1, "kind": "empty" }
```

`person` moves that player into the seat (out of the one they had, which becomes empty). Swapping sides is
two of these. Everyone's ready is cleared.

### addSeat, removeSeat (host, lobby only)

```json
{ "type": "addSeat", "side": 0 }
{ "type": "removeSeat", "seat": 3 }
```

`addSeat` adds an empty seat to a side, at the end of the list (error `seats-full` past `maxSeats`). `removeSeat` takes
a seat away (error `last-seat` if it is its side's last); whoever sat there becomes a spectator, and the seats after
it move up one (their numbers drop by one). Everyone's ready is cleared.

### sit (lobby only)

```json
{ "type": "sit", "seat": 2 }
```

Any player takes an empty seat themselves (leaving the one they had). Error `seat-taken`.

### watch

```json
{ "type": "watch", "side": 1 }
```

In the lobby: the player gives up their seat (it stands empty) and will watch that side. In a battle: a spectator
switches the side they watch; the answer is `{ "type": "watching", "side": 1 }`, and their next view is whole (lay it
over a fresh copy of the map). A commander cannot leave their seat this way mid-battle (`wrong-state`). Switching
sides lets a spectator see both sides' secrets during the battle; a spectator commands nothing, so this is allowed,
but a spectator could tell a player what they saw.

### ready (lobby only)

```json
{ "type": "ready", "ready": true }
```

When every seat is filled and every person in a seat is connected and ready, the countdown starts (spectators
need not be ready). In a
room with nobody seated (computer against computer, used by the load test) the host's ready starts it.
Taking ready back, any seat change or a player leaving during the countdown stops it.

### order (battle only)

```json
{ "type": "order", "id": 17, "order": { "type": "orderMove", "unit": 42, "x": 1500, "y": 800, "digIn": true } }
```

`order` is exactly what `Sim.command(sim, seat, order)` takes: `type` is one of `Sim.ORDER_TYPES`
(`orderMove`, `entrench`, `gunMove`, `buy`, `planOffensive`, ... see `src/sim/seats.js`), `unit` is a unit's
id (a number) and the rest are that order's fields. **The seat is never in the message**: the server uses
the seat of the player on that connection. `id` is any whole number the page picks; the ack carries it back.

Before the sim sees it, an order must be plain data: numbers finite and within ±1,000,000, strings up to 64
characters, booleans, null, arrays up to 200 items and objects up to 24 keys, nested at most 4 deep.

The answer is always an `ack`:

```json
{ "type": "ack", "id": 17, "ok": true }
{ "type": "ack", "id": 18, "ok": false, "why": "Refused" }
{ "type": "ack", "id": 19, "ok": false, "why": "Needs 200 points" }
{ "type": "ack", "id": 20, "ok": false, "why": "The battle is paused" }
```

```json
{ "type": "ack", "id": 21, "ok": true, "answer": { "unit": 57 } }
{ "type": "ack", "id": 22, "ok": true, "answer": { "plan": 3 } }
{ "type": "ack", "id": 23, "ok": true, "answer": { "joins": ["2nd Army"] } }
```

`ok` is false when the order was malformed, not this seat's unit, an unknown type, refused by the rules,
sent while paused, sent too fast, or sent outside a battle. `why` is a short sentence the page can show
("Refused" when the rules gave no reason; the page then says it its own way); for `buy` it is the store's own
reason, for `planOffensive` the planner's.

`answer`, on some successful orders only, names what the order made, all of it the player's own: `unit` the
army, battery or aircraft a `buy` brought (the page selects it), `plan` the offensive a `planOffensive` made,
`joins` the names of the player's trenches a `shapeTo` joined. Everything else an order does (an army
marching, the new battery itself) shows up in the next views, not in the ack.

### rejoin: take a seat back

```json
{ "type": "rejoin", "code": "K7QF", "tokens": ["q3J8..."], "name": "Anna", "takeOver": true }
```

After a lost connection or a page reload (any time after hello, not in a room). `tokens`: up to 8 tokens from
`joined` messages (the page keeps them per room). The server picks a player of that room with one of those
tokens whose connection is gone; with `"takeOver": true` (the same tab after a reload) also one it still thinks
is connected, whose old connection then gets `closed` and is shut. Answer: `joined` (with `"rejoined": true`),
then in a battle `start` (with `"rejoined": true`): the page makes its copy of the map again from the seed, the
seat is handed back from the computer if it had taken it (`seatBack` to everyone), the player's view memory starts
again from `{}` and their next view is whole. After the end: `start` (`"over": true`) and the `end` again, with a
whole reveal. In a lobby (where nobody keeps a seat) an unknown token simply joins, like `join`. Errors: `no-room`
("it has ended, or the server restarted"), `bad-token` (no player with that token in that room), `in-use` (the
player is still connected and `takeOver` was not set).

Orders to a teammate's unit are refused like any other unit not the seat's own (`"why": "Refused"`); a spectator's
get `"You are not commanding anyone"`. A `planOffensive` may name only the seat's own units; `planHold`, `planGo` and
`planCancel` work on any plan of the side, whoever laid it (the plan carries `seat`, who laid it). A `buy` with
separate points pays from the seat's own purse, and the unit belongs to the buyer's seat.

### pause (battle only)

```json
{ "type": "pause", "paused": true }
{ "type": "pause", "paused": false }
```

Each commander (each seat; spectators cannot pause) has `pauses` pauses a battle (3), each at most `pauseSeconds` (60): the pause then ends by itself.
The one who paused may end it at any time; another commander once it is `pauseEndableAfter` (15) seconds old. A
drop pause (below) cannot be ended this way. Refusals are errors carrying the match state: `paused` (already
paused), `no-pauses`, `too-soon` ("You can end Anna's pause in 9 s."), `waiting` (the battle waits for a dropped
player). Everyone gets `paused`. Orders while paused are refused.

### speed, speedAnswer (battle only): change the speed mid-battle

```json
{ "type": "speed", "speed": 2 }
{ "type": "speedAnswer", "accept": true }
```

A commander asks for another speed (one of the lobby's). It changes only when every commander at their screen
(every person in a seat, not the spectators) accepts; if anyone declines, or not all accept within `speedProposalSeconds` (20), it lapses. With nobody else
connected it changes at once. One request at a time. Everyone gets `speedProposal`, then `speedChanged` or
`speedProposalEnded`. Errors: `same-speed`, `proposal-open`, `server-busy` (the faster speed would take the server
past its budget, `load.cpuBudget`), `bad-message`.

The server can also slow a battle down by itself, one speed at a time and never below 1x, when it cannot keep up:
the battle dropped more than `load.droppedTickShare` of its ticks, or all battles together kept the server busier
than `load.cpuBudget` (then the fastest battle steps down). Everyone gets `speedChanged` with `reason: "server"`.

### claimWin (battle only)

```json
{ "type": "claimWin" }
```

When every person of the other side has been gone `claimWinAfter` seconds (300, counted from each one's drop), a
commander may end the battle as their side's win (one of two teammates leaving is not enough). The `end` says so (`claimed`). Error: `cannot-claim`.

### leave

```json
{ "type": "leave" }
```

In the lobby the player leaves the room (if the host leaves, the next player becomes host; an empty room
closes). In a battle the player's seat goes to the computer at once (`seatLeft` with `onPurpose`, then
`takenOver`); they can still take it back with `rejoin`.

### ping

```json
{ "type": "ping", "at": 1702490000000 }
```

Answer: `{ "type": "pong", "at": 1702490000000 }`, for measuring the round trip. The server also sends
WebSocket pings every 30 s and closes connections that stop answering.

## Server to page

### joined

```json
{ "type": "joined", "code": "K7QF", "player": 2, "host": false, "token": "q3J8...", "seed": 123456, "version": "0.9.0-alpha" }
```

`token` is this player's secret for taking their seat back after a dropped connection or a reload (`rejoin`).
Keep it (the page keeps it in `sessionStorage` for a reload and in `localStorage` by room code for the invite
link); never show it. A `joined` answering a `rejoin` has `"rejoined": true`.

### lobby (whenever anything in the lobby changes)

```json
{ "type": "lobby", "code": "K7QF", "state": "lobby", "host": 1, "seed": 123456, "speed": 1, "version": "0.10.0-alpha",
  "points": "shared", "nations": ["britain", "germany"], "front": "western", "month": 7, "maxSeats": 6, "maxSpectators": 4,
  "seats": [
    { "seat": 0, "side": 0, "kind": "person", "player": 1, "name": "Brian", "ready": true, "connected": true },
    { "seat": 1, "side": 1, "kind": "person", "player": 2, "name": "Anna", "ready": false, "connected": true }
  ],
  "players": [ { "id": 1, "name": "Brian", "seat": 0, "watch": 0, "ready": true, "connected": true },
               { "id": 2, "name": "Anna", "seat": 1, "watch": 1, "ready": false, "connected": true } ] }
```

A player with `"seat": null` is a spectator watching side `watch`.

A computer seat reads `"kind": "computer", "name": "Computer", "ready": true`; an empty one
`"kind": "empty", "player": null, "name": null`.

### countdown

```json
{ "type": "countdown", "seconds": 3 }
{ "type": "countdown", "seconds": null }
```

The battle starts `seconds` after the first; the second means the countdown was called off.

### start

```json
{ "type": "start", "seed": 123456, "seat": 1, "side": 1, "watch": null, "points": "shared", "nations": ["britain", "germany"], "front": "western", "month": 7, "speed": 1, "ticksPerSecond": 30, "viewsPerSecond": 10,
  "version": "0.9.0-alpha", "seats": [ ...as in lobby... ], "rejoined": false, "over": false,
  "rules": { "pauses": 3, "pauseSeconds": 60, "pauseEndableAfter": 15, "speedProposalSeconds": 20, "dropWaitSeconds": 60, "claimWinAfter": 300 },
  "match": { ...the match state, below... } }
```

`rules` are the match rules for the page to show (it keeps no numbers of its own). `viewsPerSecond` depends on the
speed (10 at ½x and 1x, 6 at 2x, 3 at 4x); the page eases the men between views.

Sent to every player at the same moment. The page makes the static map itself with `Sim.create(seed)` (the
ground, roads, rivers, woods and towns come from the seed and never change), sets its own seat and side
from `seat` and `side`, and from then on takes everything that moves from the views. With several seats the copy is
made with `Sim.create(seed, { seats: seats.map(seat => ({ side: seat.side })), points })`. A spectator gets
`"seat": null, "side": null, "watch": 0 or 1` and the views of the side it watches.

### view (`viewsPerSecond` a second: 10 at ½x and 1x, fewer at faster speeds; to each connected person in a seat and each spectator)

```json
{ "type": "view", "tick": 1830, "view": { "format": 2, "seq": 412, "side": 1, "time": 61.03, "winner": null, "over": false, "armies": [ ... ], ... } }
```

`view` is `Sim.viewFor(sim, side, memory)` for the player's side (`src/sim/view.js`; what it holds is listed in
`src/README.md`, "The view"): only what that side may see: its own units in full (never their `ai` notes),
enemy units only while seen and only what can be seen of them, never the enemy's points, plans or orders; marks
on the ground once seen; the battle clock, the winner; the side's sight grid; the log events and offensive
reports that side may know, each with its stable index `i`. When `winner` is set (`over`), everything is shown.
The page lays it over its own copy of the map with `Sim.applyView(copy, view)`, where the copy is
`Sim.create(seed)` made when the battle started. `tick` counts server ticks since the start.

With separate points the view also carries `seatPoints`, one entry a seat: the purse of each seat of this side
(teammates see each other's), `null` for the enemy's (all of them at the end).

The server keeps a `memory` for each seat (and each spectator) (a new `{}` at the start, and again whenever that player connects
afresh), so each view leaves out what that player already has:

- `seq` counts the views to this player (laying the same view twice changes nothing).
- Marks (craters, the fallen, ruins, stripped woods, cart tracks) and events go once each.
- `same` at the top lists parts left out because they have not changed since they were last sent: any of
  `sight`, `stats`, `wrecks`, `works`, `towns`, `depots` (`stats` goes at most once a second of battle time).
- A unit's `same` lists its fields left out because they have not changed (`id`, `side`, `alive`, `seat`, `x`,
  `y` always come).
- Army `dots`, `ranks` and `body` are point lists packed as base64 text, two little-endian 16-bit numbers a
  point, x and y in half units plus 4096 each. When the list has as many points as the copy already holds and no
  point moved more than 15 units, it comes as `{ "moves": "..." }` instead: one letter a coordinate, its place in
  the base64 alphabet less 31 the half-unit steps it moved.
- `sight` is `{ "st": square size, "nx": squares across, "ny": squares down, "runs": [value, count, ...] }`
  row by row (0 unseen, 1 seen, 2 seen into woods).

A view is about 12 KB of JSON at 1x (about 3 KB once the socket deflates it, so about 30 KB a second a player).
Faster speeds send fewer views (6 a second at 2x, 3 at 4x), which keeps every speed under about 40 KB a second
(it was 58 KB a second at 4x with 10 views a second): see README.md, "Load".

### The match state, and the match messages

Every match message below carries `match`, the whole state of the match rules, so a page that missed one is right
again at the next (errors about pauses and speed carry it too). Countdowns are whole seconds from when it was sent.

```json
"match": { "speed": 1, "viewsPerSecond": 10, "paused": true,
  "pause": { "by": "Anna", "seat": 1, "endsIn": 58, "endableIn": 13 },
  "pausesLeft": [3, 2],
  "missing": [ { "seat": 1, "side": 1, "name": "Anna", "computer": false, "takeOverIn": 41, "claimable": false, "claimIn": 281 } ],
  "proposal": { "speed": 2, "by": "Brian", "seat": 0, "endsIn": 17, "accepted": [0] } }
```

`paused` is true while a player's pause runs or while the battle waits for a dropped player (`missing` with
`computer: false`). `pause` and `proposal` are null when there is none.

```json
{ "type": "paused", "paused": true, "by": "Anna", "reason": "player", "time": 312.4, "match": { ... } }
{ "type": "paused", "paused": false, "by": null, "reason": "time", "time": 372.4, "match": { ... } }
{ "type": "seatLeft", "seat": 1, "player": 2, "name": "Anna", "onPurpose": false, "time": 401.0, "match": { ... } }
{ "type": "takenOver", "seat": 1, "name": "Anna", "match": { ... } }
{ "type": "seatBack", "seat": 1, "name": "Anna", "fromComputer": true, "match": { ... } }
{ "type": "claimable", "seat": 1, "name": "Anna", "match": { ... } }
{ "type": "speedProposal", "speed": 2, "by": "Brian", "seat": 0, "match": { ... } }
{ "type": "speedProposalEnded", "outcome": "declined", "speed": 2, "by": "Anna", "askedBy": "Brian", "match": { ... } }
{ "type": "speedChanged", "speed": 2, "by": "Brian", "viewsPerSecond": 6, "match": { ... } }
{ "type": "speedChanged", "speed": 2, "by": null, "reason": "server", "viewsPerSecond": 6, "match": { ... } }
```

- `paused`: `reason` `player` (someone paused or resumed) or `time` (the pause ran out).
- `seatLeft`: a commander's connection dropped (or they left, `onPurpose`). The battle pauses for everyone (no one's
  pauses are used) for `dropWaitSeconds`; a player pause running then gives way to it. A player who left on
  purpose is handed to the computer at once.
- `takenOver`: the wait is over; the computer plays the seat and the battle goes on. With nobody left at a screen
  it waits instead, and the computer takes over when someone is back.
- `seatBack`: the player took the seat back with `rejoin` (`fromComputer`: from the computer).
- `claimable`: the other side may now claim the win (`claimWin`).
- `speedProposalEnded`: `outcome` `declined` (by `by`), `lapsed` or `cancelled` (a player dropped).

### end

```json
{ "type": "end", "winner": 0, "time": 1534.2, "strength": [812, 0], "stats": { ...Sim.battleStats(sim)... },
  "claimed": null, "heat": { "cell": 50, "columns": 64, "rows": 40, "deaths": "1k.3,1l.12", "shells": "...", "charges": "..." }, "reveal": [ { ...view of side 0... }, { ...view of side 1... } ] }
```

`claimed` is `{ "side": 0, "by": "Brian", "bySeat": 0, "absent": "Anna" }` when the battle ended by `claimWin` (`absent` names
everyone of the other side who left: `"Anna and Lee"`). `heat` is the
battle's heat map for the end card: a grid of `columns` x `rows` cells `cell` world units square, each layer as
`Sim.encodeHeat` text (base-36 `cell.count` pairs for the cells that have any; `Sim.decodeHeat` reads it back).

Sent once, after the last view, when `sim.winner` is no longer null (`0` west, `1` east, `-1` if
both armies were destroyed: whatever the sim writes). `stats` is `Sim.battleStats(sim)` for the end
screen; `reveal` is each side's view with the fog lifted. Each recipient gets their own: their side's reveal goes on
from their own view memory (a spectator's: the side they watch), so the page lays `reveal[mySide]` over its copy like
any view; the other side's is whole. Spectators get the end too. The room closes 60
seconds later.

### closed

```json
{ "type": "closed", "why": "Nobody did anything for 10 minutes" }
```

The room is gone; the connection stays open (the player can create or join another). When the server stops (a
deploy, or Fly.io stopping the machine) every room gets `closed` with a `why` saying the server restarted and the
battle was lost; battles are not kept through a restart.

### error

```json
{ "type": "error", "code": "no-room", "message": "There is no battle with that code. Check the code, or ask for a new invite." }
```

`message` is a sentence to show the player. Codes: `version`, `hello-first`, `bad-message` (not JSON, not
an object, unknown type, no such seat), `rate`, `full`, `no-room`, `started`, `room-full`, `in-room`,
`not-in-room`, `not-host`, `not-seated`, `wrong-state`, `server`, `seats-full`, `last-seat`, `seat-taken`, and for the match rules `bad-token`, `in-use`,
`paused`, `no-pauses`, `too-soon`, `waiting`, `same-speed`, `proposal-open`, `server-busy`, `cannot-claim`.

## Later milestones

- Milestone 5 (several seats a side, co-op, 2v2, separate points, spectators) is done (0.10.0-alpha). Not done: a
  delay on spectators' views, and a lobby choice that stops a spectator switching sides mid-battle.
