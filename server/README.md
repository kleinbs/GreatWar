# The game server

A small Node program that runs multiplayer battles. The page stays a static page on GitHub Pages; when two
people play each other, both pages connect here. The server runs the battle with the game's own rules (the
built `src/sim.js` and `src/ai.js`, loaded the way `src/fingerprint.js` loads them), one battle per room, at
30 ticks a second, plays any computer seat with the game's own computer opponent, carries out the orders
each player sends (only for their own seat's units), and sends each player what their side may see about
10 times a second (fewer at faster speeds). It also keeps the match rules: pauses, speed changes, players who
drop and come back. The wire protocol is in [PROTOCOL.md](PROTOCOL.md).

The deployed server is **https://empire-of-the-infantry.fly.dev** (the page connects to
`wss://empire-of-the-infantry.fly.dev`, `DEFAULT_SERVER` in `src/ui/net.js`); see "Deploy" below.

## Run it on your computer

Needs Node 18 or newer, and the game built (`src/sim.js` and `src/ai.js` exist; `cd src && sh build.sh`
rebuilds them).

```sh
cd server
npm install
node index.js
```

It listens on port 8080: `http://localhost:8080/health` answers
`{"ok":true,"version":"0.9.0-alpha","rooms":0}`. The server reads the version from `src/VERSION`, and
turns away a page of any other version with "refresh the page to update", so rebuild and restart the
server whenever the version changes.

## Files

- `index.js`: the HTTP server (`/health`, `/stats`), the WebSocket, the checks at the door (allowed pages,
  connections per address, message size and rate) and the hello with its version check.
- `rooms.js`: rooms, codes, players and seats, the lobby, ready and countdown, starting and ending battles,
  orders and pause, closing idle rooms (never a battle someone is still in), and slowing battles down when the
  server cannot keep up (`checkLoad`).
- `battle.js`: one battle: the sim and computer players, the tick loop with catch-up, the views, the end.
- `protocol.js`: reading and checking client messages and orders; rate limits.
- `codes.js`: room codes and rejoin tokens. `settings.js`: every limit and timing, from the environment.
- `game-code.js`: loads the built game rules into a sealed context for each room.
- `analytics.js`: sends anonymous play statistics to PostHog (only when `POSTHOG_KEY` is set), in batches, never in the
  battle's way. `match-stats.js`: what is sent and when (rooms, matches and their results and heat maps, drops,
  rejoins, takeovers, pauses, lag, load); see the README's "Play statistics".
- `test/two-clients.js`, `test/full-match.js`, `test/match-rules.js`, `test/load.js`, `test/helpers.js`: the tests below.
- `Dockerfile` (with `fly.toml` and `.dockerignore` at the repo root): the image deployed to Fly.io.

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
| `MAX_SEATS` | 6 | Seats in a room, both sides together (co-op, 2v2, 3v3, 2v1...). |
| `MAX_SPECTATORS` | 4 | People who may be in a room beyond its seats, watching. |
| `LOG_EVERY_SECONDS` | 60 | How often each battle logs its tick and view numbers. |
| `TEST_SPEEDS` | none | Tests only: extra speeds a room may use, e.g. `8,16`. |
| `MEASURE_COMPUTER_VIEWS` | off | Tests only: build (not send) views for computer seats too, to measure their cost. |
| `PAUSES_PER_PLAYER` | 3 | Pauses each player has in a battle. |
| `PAUSE_SECONDS` | 60 | A pause ends by itself after this long. |
| `PAUSE_ENDABLE_AFTER_SECONDS` | 15 | Another player may end someone's pause once it is this old (the one who paused, at any time). |
| `SPEED_PROPOSAL_SECONDS` | 20 | A speed change asked for mid-battle lapses if not everyone accepts it in this time. |
| `DROP_WAIT_SECONDS` | 60 | A player drops: the battle waits this long, paused, then the computer takes their seat. |
| `POSTHOG_KEY` | none | The PostHog project key: set, the server sends play statistics (`fly.toml` sets it; tests and local runs send nothing). |
| `POSTHOG_HOST` | `https://us.i.posthog.com` | PostHog's address (`https://eu.i.posthog.com` for the EU cloud). |
| `CLAIM_WIN_AFTER_SECONDS` | 300 | When every player of a side has been gone this long (from each drop), the other side may claim the win. |

## The match rules

Single player keeps its free pause and four speeds; a network battle has these rules (numbers in `settings.js`,
`match`, each with its variable above; the page is told them in the start message):

- **Speed**: the one picked in the lobby. A player may ask for another mid-battle (`speed`); it changes only when
  every person at their screen accepts (`speedAnswer`); a refusal or no answer in 20 s leaves it. With nobody
  else connected it changes at once. Faster speeds send fewer views a second (`viewsPerSecondAtSpeed`).
- **Pauses**: 3 each, 60 s each at most; the one who paused may end it at any time, anyone else after 15 s.
  Orders are refused while paused.
- **Drops**: a player in a seat drops: the battle pauses for everyone (nobody's pauses are used) and waits 60 s.
  Then the computer (`AI.create(sim, side, seat)`, the game's own computer opponent, under the same fog and
  orders) takes the seat and the battle goes on. A player who leaves on purpose (`leave`) hands over at once. If
  nobody is left at a screen, the battle stays paused instead (until someone comes back or the room closes).
- **Coming back**: `rejoin` with the room code and the token from `joined` (the page keeps it): the computer hands
  the seat back, the player's view memory starts again from nothing and their next view is whole. A reload does
  the same; the old connection, if the server still has it, is let go.
- **The long absence**: 5 minutes after the drop the other side may claim the win (`claimWin`), or keep playing.
- **The end**: every player gets the stats and the whole field; one who comes back after the end gets them again.
- **Several commanders a side** (co-op, 2v2...): the host adds and removes seats in the lobby (`addSeat`, `removeSeat`)
  and picks shared or separate points. The battle is made with `Sim.create(seed, { seats, points })`: each side's
  starting armies are dealt out between its seats in turn; each seat orders only its own units (`Sim.command`
  checks), teammates get the same side's view (shared sight), and each computer seat (`AI.create(sim, side, seat)`)
  works only its own seat's units. Pauses are per seat, speed changes need every seated person at their screen, a
  drop is handled per seat, and the win can be claimed only when everyone on the other side has gone.
- **Spectators**: players with no seat get the views of the side they watch (`watch`), with their own view memory,
  and the end; they cannot order, pause or vote. They may switch sides mid-battle.
- **Restarts**: battles live in memory only. On SIGINT/SIGTERM (a deploy, or Fly stopping the machine) every room
  is closed with a message saying so; after a crash, a page that tries to rejoin hears there is no such room.
  Either way the page shows "the battle was lost".

## Deploy (Fly.io)

The server runs on [Fly.io](https://fly.io) as the app **`empire-of-the-infantry`**, on one small machine
(shared CPU, 256 MB) that sleeps when nobody is connected and wakes on the first connection (the page says
"Waking the game server…" and retries for a few seconds). Settings: `fly.toml` at the repo root (the app name is
set there, in `.github/workflows/server.yml`'s comments and in `DEFAULT_SERVER` in `src/ui/net.js`); the image:
`server/Dockerfile`, built from the repo root with only the server and the built `src/sim.js`, `src/ai.js` and
`src/VERSION` (`.dockerignore`). Fly checks `GET /health` every 30 s.

**Deploys happen by themselves**: `.github/workflows/server.yml` runs on every push to `main` that touches
`server/`, `src/sim/`, `src/ai/`, `src/VERSION`, `src/files.json`, `fly.toml`, `.dockerignore` or the workflow
(and by hand: Actions → "Deploy the game server to Fly.io" → Run workflow). It rebuilds the game rules, runs
`test/match-rules.js`, then `flyctl deploy --remote-only --ha=false` (the image is built on Fly's builders;
`--ha=false` keeps one machine: battles live in its memory, so a second machine would split the rooms). Without
the `FLY_API_TOKEN` secret it skips the deploy and passes with a notice.

The page (GitHub Pages) and the server deploy separately, so for a minute or two after a release they can run
different versions: the page then says the server is updating (server older) or asks for a refresh (page older).
A deploy restarts the server, which ends any battle being played.

First deploy, once:

1. Install flyctl (`curl -L https://fly.io/install.sh | sh`) and `fly auth login`.
2. If the app does not exist yet: `fly apps create empire-of-the-infantry` (or change the name in `fly.toml` and
   `DEFAULT_SERVER`).
3. A deploy token for GitHub: `fly tokens create deploy -a empire-of-the-infantry`; add it as the repository
   secret `FLY_API_TOKEN` (Settings → Secrets and variables → Actions → New repository secret).
4. Run the workflow (Actions → "Deploy the game server to Fly.io" → Run workflow), or deploy from your computer
   at the repo root: `sh src/build.sh && fly deploy --remote-only --ha=false`.
5. Check: `curl https://empire-of-the-infantry.fly.dev/health` answers `{"ok":true,"version":"…","rooms":0}`
   with the version in `src/VERSION`; `fly status` shows one machine. Then open the published page, **Play a
   friend**, make a room and open the invite link in another browser.

Watching it: `fly logs -a empire-of-the-infantry` (each room logs its start, drops, rejoins, end, and a line a
minute with its tick and view numbers); `fly status`; `curl https://empire-of-the-infantry.fly.dev/stats`. If
`fly status` ever shows two machines: `fly scale count 1`. Redeploy by hand: run the workflow again, or `fly
deploy --remote-only --ha=false`.

Cost: with `auto_stop_machines` and `min_machines_running = 0` the machine runs only while someone is connected
(and a few minutes after). A shared-cpu-1x with 256 MB costs about $2 a month if it ran all the time, so a few
evenings of play a month come to cents, plus a little for outbound data (a 1x battle is about 30–40 KB a second
a player, so roughly 150 MB an hour for two). Fly bills monthly and may waive tiny bills; check fly.io/pricing.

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
uses the deployed server's address in `DEFAULT_SERVER` in `src/ui/net.js` (`wss://empire-of-the-infantry.fly.dev`). An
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
node test/full-match.js         # a whole match, about a minute (SEED=11 SPEED=16 MAX_GAME_SECONDS=3600 RELOAD_AT=90)
node test/match-rules.js        # pauses, speed requests, drops, rejoin, claiming the win, restart: about 40 s
node test/teams.js              # co-op against the computer with a spectator, then 2v2 with separate points: about 5 minutes
node test/load.js 4 60          # 4 computer-against-computer rooms at 1x for 60 s
```

`two-clients.js` starts the server on a free port and plays two scripted players against each other for
three minutes of game time at 4x, giving ordinary orders by unit id (march, dig in, buy a battery, move it).
It checks the version check, the allowed-pages check, bad and too-big messages, orders before the battle,
orders for the enemy's units, unknown orders, strange fields, the order rate limit, pause (and orders while
paused, and another player ending a pause), that views come at the rate for the speed, that every view holds only the player's own units and enemy
units inside that side's sight, that the battle waits when one player drops and the computer takes the seat (timers shortened), and `src/ui/net.js` itself
against the server (when Node has a built-in WebSocket, Node 22). It exits non-zero if anything failed.
`SHOW_SERVER_LOG=1` prints the server's log as it goes. Each scripted player lays every view over its own
copy of the map (`Sim.create(seed)` and `Sim.applyView`, as the page does) and the fog checks read that copy.

`full-match.js` plays a whole match the same way, two scripted players giving orders only from their own copies
(march on the nearest enemy they can see, charge when close, buy armies and guns), at 16x until one side wins:
no crash, no NaN in either copy, nothing either side may not know, the end with its stats and a reveal that lifts
the fog. Part way through, the east page "reloads": a new connection takes the seat back with its token and a new
copy of the map, so the end is checked for a player who came back too. It also measures the bytes a view takes.

`match-rules.js` runs the server with its match timers shortened and checks every rule: pauses (who, how long,
how many, who may end one, ending by itself, orders refused), speed requests (accepted, declined, lapsed, one at a
time), a reload mid-match (the seat comes back, the old connection goes, the next view is whole), made-up and
other rooms' tokens refused, a drop (the wait, nobody's pauses used, the computer taking over, the clock), coming
back by the invite link (the computer hands the seat back), the long absence and claiming the win, the end shown
to a player who comes back after it, and a server restart (rejoining is refused: no such room).

`teams.js` plays two matches with several commanders a side. Co-op: the host builds the seats in the lobby (adds a
west seat, puts the computer in the east, adds and removes another, is refused taking a side's last seat), two people
on the west against the computer, and a spectator watching the east. It checks each teammate is dealt two of the
west's armies and sees the other's, an order to a teammate's army is refused, the spectator gets only the east's
view and can neither order nor pause, one teammate drops and takes the seat back with the token, and the match runs
to a winner with no NaN, the end reaching everyone. 2v2 with separate points: four people; a buy is paid from the
buyer's purse alone (the teammate's is untouched), the side's points are the sum of its purses, the unit bought is
the buyer's, and no view carries an enemy purse. `ONLY=coop` or `ONLY=2v2` runs one.

`load.js` reports the server's CPU use, milliseconds a tick, and the bytes a second each player would get.

## Load

**Keeping up.** The Fly machine (`shared-cpu-1x`) can count on only part of one core, and a 4x battle in mid game
needs 55 to 85% of one (multiplayer playtest, 12-14: 4.6 to 7 ms a tick). Every 15 s `rooms.js` (`checkLoad`) looks
at how busy each battle kept the thread (ticks and views, measured in wall time, so a throttled machine shows up as
busier): a battle that dropped more than `DROPPED_TICK_SHARE` (5%) of its ticks steps down one speed, and when all
battles together used more than `CPU_BUDGET` (0.8 of a core) the fastest one does; never below 1x, and everyone is
told why. A request for a faster speed that would take the server past the budget is refused (`server-busy`).
`node test/keep-up.js` checks it with a tiny budget. Both numbers are guesses.

Measured on the development machine (Node 22, 4 cores), with the real view (`Sim.viewFor`):

- One battle of two people: about 3 to 4 ms a tick, so about 10% of one core at 1x; building a view takes
  about 2 to 3 ms, ten a second for each person. The computer opponent adds about 1 ms a tick for each computer
  seat. A 4x battle costs four times as much.
- 4 computer-against-computer rooms at 1x for 60 s (`node test/load.js 4 60`, views built for every seat): about
  87% of one core, 4.2 ms a tick on average (worst single tick about 60 ms), 129 MB of memory.
- Making a battle (`Sim.create`) takes about a third of a second, during which the other rooms wait and then
  catch up (at most 10 ticks at once; a few ticks are dropped if they fell further behind).
- Views a second by speed (`viewsPerSecondAtSpeed`): 10 at ½x and 1x, 6 at 2x, 3 at 4x; the page eases the men
  between views (`src/ui/smooth.js`). Measured on the wire (deflated socket bytes, two scripted players marching
  and charging, seeds 11 and 7, 150 s each; the bytes the socket really read):

  | Speed | Views a second | Average a player | Worst 10 s |
  | --- | --- | --- | --- |
  | 1x | 10 | 30 KB/s | 39 KB/s |
  | 2x | 6 | 29–31 KB/s | 37–39 KB/s |
  | 4x | 3 | 23–25 KB/s | 28–30 KB/s |

  Earlier, with 10 views a second at every speed:
- A view is about 12 KB of JSON at 1x and about 3.5 KB once the socket deflates it (`permessage-deflate`, on
  for every message over 1 KB), so about **35 KB a second a player** at 10 views a second. At 4x the men move
  four times as far between views, and a view is about 16 KB (5.8 KB deflated): about 58 KB a second. (Before
  the view left out what the player already had, it was 22 KB, 9.5 KB deflated: about 95 KB a second.) Most of
  it is still the men's dots, sent as small moves from the player's last copy, to half a unit.

All battles share the server's one thread, so one core holds about 6 to 8 battles at 1x; `MAX_ROOMS`
defaults to 8. More would need a battle per worker thread or more machines.
