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
  A seat's `kind` is `person` (a player), `computer` or `empty`. Today a room has two seats, seat 0 on
  side 0 and seat 1 on side 1. Nothing in the protocol assumes two: always go by the `seats` list.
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
- A room nobody has done anything in for 10 minutes is closed; so is a battle everyone has left for 2
  minutes; a finished battle closes 60 seconds after its end.

## Page to server

### hello (first, always)

```json
{ "type": "hello", "version": "0.8.0-alpha", "name": "Brian" }
```

`version` is the page's `window.GAME_VERSION`. It must equal the server's `src/VERSION`, or the answer is
an error with code `version` and the connection closes:

```json
{ "type": "error", "code": "version", "message": "This page is version 0.7.3-alpha but the server runs 0.8.0-alpha. Refresh the page to update." }
```

Otherwise the answer is

```json
{ "type": "welcome", "version": "0.8.0-alpha", "speeds": [0.5, 1, 2, 4] }
```

Anything sent before hello gets error `hello-first`. `name` is optional here (create and join take one too).

### create: make a room

```json
{ "type": "create", "name": "Brian", "settings": { "seed": 123456, "speed": 1, "opponent": "computer" } }
```

All settings are optional: `seed` (a whole number from 1; left out = a random one), `speed` (one of
0.5, 1, 2, 4; default 1), `opponent: "computer"` puts the computer in seat 1 (otherwise seat 1 waits
for a friend). The maker is the host and sits in seat 0. Answer: `joined`, then `lobby`.

### join: join a room by its code

```json
{ "type": "join", "code": "K7QF", "name": "Anna" }
```

The player takes the first empty seat (a guest: seat 1, east). If there is none they wait in the room
unseated until the host seats them. Answer: `joined`, then `lobby` to everyone; or an error: `no-room`
("There is no battle with that code"), `started` (the battle has begun), `room-full`, `in-room`.

### settings (host, lobby only)

```json
{ "type": "settings", "seed": 98765, "speed": 2 }
```

Either field may be left out. `"seed": null` asks for a new random seed. Everyone's ready is cleared.

### seat (host, lobby only): who sits where

```json
{ "type": "seat", "seat": 1, "kind": "computer" }
{ "type": "seat", "seat": 0, "kind": "person", "player": 2 }
{ "type": "seat", "seat": 1, "kind": "empty" }
```

`person` moves that player into the seat (out of the one they had, which becomes empty). Swapping sides is
two of these. Everyone's ready is cleared.

### ready (lobby only)

```json
{ "type": "ready", "ready": true }
```

When every seat is filled and every person in a seat is connected and ready, the countdown starts. In a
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

### pause (battle only)

```json
{ "type": "pause", "paused": true }
```

For now any seated player may pause or resume, as often as they like (**milestone 4** brings limits: a
number of pauses each, a longest pause, who may resume). Everyone gets `paused`. Orders while paused are
refused.

### leave

```json
{ "type": "leave" }
```

In the lobby the player leaves the room (if the host leaves, the next player becomes host; an empty room
closes). In a battle it is the same as dropping the connection (see below).

### ping

```json
{ "type": "ping", "at": 1702490000000 }
```

Answer: `{ "type": "pong", "at": 1702490000000 }`, for measuring the round trip. The server also sends
WebSocket pings every 30 s and closes connections that stop answering.

## Server to page

### joined

```json
{ "type": "joined", "code": "K7QF", "player": 2, "host": false, "token": "q3J8...", "seed": 123456, "version": "0.8.0-alpha" }
```

`token` is this player's secret for taking their seat back after a dropped connection (**milestone 4**:
a `rejoin` message with `code` and `token`). Keep it (for example in `sessionStorage`); never show it.

### lobby (whenever anything in the lobby changes)

```json
{ "type": "lobby", "code": "K7QF", "state": "lobby", "host": 1, "seed": 123456, "speed": 1, "version": "0.8.0-alpha",
  "seats": [
    { "seat": 0, "side": 0, "kind": "person", "player": 1, "name": "Brian", "ready": true, "connected": true },
    { "seat": 1, "side": 1, "kind": "person", "player": 2, "name": "Anna", "ready": false, "connected": true }
  ],
  "players": [ { "id": 1, "name": "Brian", "seat": 0, "ready": true, "connected": true },
               { "id": 2, "name": "Anna", "seat": 1, "ready": false, "connected": true } ] }
```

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
{ "type": "start", "seed": 123456, "seat": 1, "side": 1, "speed": 1, "ticksPerSecond": 30, "viewsPerSecond": 10,
  "version": "0.8.0-alpha", "seats": [ ...as in lobby... ] }
```

Sent to every player at the same moment. The page makes the static map itself with `Sim.create(seed)` (the
ground, roads, rivers, woods and towns come from the seed and never change), sets its own seat and side
from `seat` and `side`, and from then on takes everything that moves from the views. A player not in a
seat gets `"seat": null, "side": null` and no views (spectators: **milestone 5**).

### view (about 10 a second, to each connected person in a seat)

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

The server keeps a `memory` for each seat (a new `{}` at the start, and again whenever that player connects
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

A view is about 12 KB of JSON at 1x (about 3.5 KB once the socket deflates it, so about 35 KB a second a player;
about 58 KB a second at 4x): see README.md, "Load".

### paused

```json
{ "type": "paused", "paused": true, "by": "Anna", "time": 312.4 }
```

### seatLeft (a player in a seat dropped during the battle)

```json
{ "type": "seatLeft", "seat": 1, "player": 2, "name": "Anna" }
```

For now their seat stays theirs and their units stand idle while the battle goes on. **Milestone 4**: the
computer takes the seat over after a short wait, and the player can rejoin with their token (and take it
back); a `seatBack` message will say so.

### end

```json
{ "type": "end", "winner": 0, "time": 1534.2, "strength": [812, 0], "stats": { ...Sim.battleStats(sim)... },
  "reveal": [ { ...view of side 0... }, { ...view of side 1... } ] }
```

Sent once, after the last view, when `sim.winner` is no longer null (`0` west, `1` east, `-1` if
both armies were destroyed: whatever the sim writes). `stats` is `Sim.battleStats(sim)` for the end
screen; `reveal` is each side's view with the fog lifted (for a side with a person in it, it goes on from that
person's own view memory, so the page lays `reveal[mySide]` over its copy like any view). The room closes 60
seconds later.

### closed

```json
{ "type": "closed", "why": "Nobody did anything for 10 minutes" }
```

The room is gone; the connection stays open (the player can create or join another).

### error

```json
{ "type": "error", "code": "no-room", "message": "There is no battle with that code. Check the code, or ask for a new invite." }
```

`message` is a sentence to show the player. Codes: `version`, `hello-first`, `bad-message` (not JSON, not
an object, unknown type, no such seat), `rate`, `full`, `no-room`, `started`, `room-full`, `in-room`,
`not-in-room`, `not-host`, `not-seated`, `wrong-state`, `server`.

## Later milestones

- **Milestone 4**: dropped players (the computer takes the seat after a wait; `rejoin` with the token from
  `joined`; `seatBack`), pause limits and who may resume, a match clock shown to both.
- **Milestone 5**: several seats a side (2v2, co-op: more entries in `seats`, each seat commanding its own
  units; `Sim.command` already checks the seat), spectators (players with no seat get a view of both sides
  or a chosen side, with a delay), and speed changes during play.
