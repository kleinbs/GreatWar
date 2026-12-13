# The game server

A small Node program that runs multiplayer battles. The page stays a static page on GitHub Pages; when two
people play each other, both pages connect here. The server runs the battle with the game's own rules (the
built `src/sim.js` and `src/ai.js`, loaded the way `src/fingerprint.js` loads them), one battle per room, at
30 ticks a second, plays any computer seat with the game's own computer opponent, carries out the orders
each player sends (only for their own seat's units), and sends each player what their side may see about
10 times a second. The wire protocol is in [PROTOCOL.md](PROTOCOL.md).

## Run it on your computer

Needs Node 18 or newer, and the game built (`src/sim.js` and `src/ai.js` exist; `cd src && sh build.sh`
rebuilds them).

```sh
cd server
npm install
node index.js
```

It listens on port 8080: `http://localhost:8080/health` answers
`{"ok":true,"version":"0.8.0-alpha","rooms":0}`. The server reads the version from `src/VERSION`, and
turns away a page of any other version with "refresh the page to update", so rebuild and restart the
server whenever the version changes.

## Files

- `index.js`: the HTTP server (`/health`, `/stats`), the WebSocket, the checks at the door (allowed pages,
  connections per address, message size and rate) and the hello with its version check.
- `rooms.js`: rooms, codes, players and seats, the lobby, ready and countdown, starting and ending battles,
  orders and pause, closing idle rooms.
- `battle.js`: one battle: the sim and computer players, the tick loop with catch-up, the views, the end.
- `protocol.js`: reading and checking client messages and orders; rate limits.
- `codes.js`: room codes and rejoin tokens. `settings.js`: every limit and timing, from the environment.
- `game-code.js`: loads the built game rules into a sealed context for each room.
- `test/two-clients.js`, `test/full-match.js`, `test/load.js`, `test/helpers.js`: the tests below.

## Environment variables

| Variable | Default | What it does |
| --- | --- | --- |
| `PORT` | 8080 | Port to listen on (0 = any free port; the log says which). |
| `ALLOWED_ORIGINS` | `https://kleinbs.github.io` | Comma-separated web pages allowed to connect (`*` = any). |
| `ALLOW_LOCAL_ORIGINS` | on | `0` refuses pages on localhost / 127.0.0.1 and pages opened from a file. |
| `TRUST_PROXY` | off | `1` takes the player's address from `Fly-Client-IP` or `X-Forwarded-For` (set it behind Fly.io). |
| `MAX_ROOMS` | 8 | Rooms open at once. |
| `MAX_CONNECTIONS_PER_IP` | 6 | Connections from one address. |
| `MAX_MESSAGE_BYTES` | 16384 | Largest message a client may send. |
| `ROOM_IDLE_SECONDS` | 600 | A room nobody does anything in for this long is closed. |
| `ROOM_END_LINGER_SECONDS` | 60 | A finished battle closes this long after its end. |
| `COUNTDOWN_SECONDS` | 3 | The countdown once everyone is ready. |
| `LOG_EVERY_SECONDS` | 60 | How often each battle logs its tick and view numbers. |
| `TEST_SPEEDS` | none | Tests only: extra speeds a room may use, e.g. `8,16`. |
| `MEASURE_COMPUTER_VIEWS` | off | Tests only: build (not send) views for computer seats too, to measure their cost. |

## Play a friend on your computer

```sh
cd server && npm install && node index.js        # leave it running
```

Open `index.html` (the built page at the repo root) in a browser with the server's address after it, for example
`file:///path/to/greatwar/index.html?server=localhost:8080` (or serve the folder and use
`http://localhost:8000/index.html?server=localhost:8080`). Press **Play a friend**, type a name, **Make a room**,
and open the invite link (it reads `...index.html?room=K7QF&server=localhost:8080`) in a second browser window or
tab: type another name, **Join the battle**, and press **Ready** in both. Pages opened from a file or from
`localhost` are let in by default (`ALLOW_LOCAL_ORIGINS`).

## How the page connects

The page finds the server from its address: `?server=wss://example.fly.dev` (or `?server=localhost:8080`
for a server on your computer; a bare host name gets `wss://`, a localhost one `ws://`). Without it, the page
uses the deployed server's address in `DEFAULT_SERVER` in `src/ui/net.js`, which stays empty until the server is
deployed (milestone 4): until then **Play a friend** says network play is not available without `?server=`. An
invite link is the page's address with `?room=CODE` (plus `?server=` when one was given): `Net.inviteLink(code)`
makes it and `Net.roomFromAddress()` reads it back.

The page's side of the protocol is `src/ui/net.js` (`Net.connect`, `Net.createRoom`, `Net.joinRoom`,
`Net.setReady`, `Net.sendOrder`, and callbacks `Net.on.lobby`, `Net.on.start`, `Net.on.view`,
`Net.on.end`, ...); `src/ui/lobby.js` is the lobby card and the network battle on top of it (in a network game the
page runs no battle and no computer of its own: it lays each view over its copy of the map and sends orders).

## Tests

```sh
cd server
node test/two-clients.js        # about 1.5 minutes; GAME_SECONDS=60 for a shorter one
node test/full-match.js         # a whole match, about a minute (SEED=11 SPEED=16 MAX_GAME_SECONDS=3600)
node test/load.js 4 60          # 4 computer-against-computer rooms at 1x for 60 s
```

`two-clients.js` starts the server on a free port and plays two scripted players against each other for
three minutes of game time at 4x, giving ordinary orders by unit id (march, dig in, buy a battery, move it).
It checks the version check, the allowed-pages check, bad and too-big messages, orders before the battle,
orders for the enemy's units, unknown orders, strange fields, the order rate limit, pause (and orders while
paused), that views come about 10 a second, that every view holds only the player's own units and enemy
units inside that side's sight, that the battle goes on when one player drops, and `src/ui/net.js` itself
against the server (when Node has a built-in WebSocket, Node 22). It exits non-zero if anything failed.
`SHOW_SERVER_LOG=1` prints the server's log as it goes. Each scripted player lays every view over its own
copy of the map (`Sim.create(seed)` and `Sim.applyView`, as the page does) and the fog checks read that copy.

`full-match.js` plays a whole match the same way, two scripted players giving orders only from their own copies
(march on the nearest enemy they can see, charge when close, buy armies and guns), at 16x until one side wins:
no crash, no NaN in either copy, nothing either side may not know, the end with its stats and a reveal that lifts
the fog. It also measures the bytes a view takes, raw and deflated.

`load.js` reports the server's CPU use, milliseconds a tick, and the bytes a second each player would get.

## Load

Measured on the development machine (Node 22, 4 cores), with the real view (`Sim.viewFor`):

- One battle of two people: about 3 to 4 ms a tick, so about 10% of one core at 1x; building a view takes
  about 2 to 3 ms, ten a second for each person. The computer opponent adds about 1 ms a tick for each computer
  seat. A 4x battle costs four times as much.
- 4 computer-against-computer rooms at 1x for 60 s (`node test/load.js 4 60`, views built for every seat): about
  87% of one core, 4.2 ms a tick on average (worst single tick about 60 ms), 129 MB of memory.
- Making a battle (`Sim.create`) takes about a third of a second, during which the other rooms wait and then
  catch up (at most 10 ticks at once; a few ticks are dropped if they fell further behind).
- A view is about 12 KB of JSON at 1x and about 3.5 KB once the socket deflates it (`permessage-deflate`, on
  for every message over 1 KB), so about **35 KB a second a player** at 10 views a second. At 4x the men move
  four times as far between views, and a view is about 16 KB (5.8 KB deflated): about 58 KB a second. (Before
  the view left out what the player already had, it was 22 KB, 9.5 KB deflated: about 95 KB a second.) Most of
  it is still the men's dots, sent as small moves from the player's last copy, to half a unit.

All battles share the server's one thread, so one core holds about 6 to 8 battles at 1x; `MAX_ROOMS`
defaults to 8. More would need a battle per worker thread or more machines.
