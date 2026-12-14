// The server's own numbers: limits, timings and the addresses it trusts. Each can be set from an environment
// variable (named in capitals beside it), so the deployed server can be tuned without a code change.
// These are server numbers, not game rules: every game rule stays in src/sim/tuning.js.

const number = (name, fallback) => {
  const value = process.env[name];
  return value !== undefined && value !== '' && isFinite(+value) ? +value : fallback;
};
const list = (name, fallback) => {
  const value = process.env[name];
  return value ? value.split(',').map(item => item.trim()).filter(Boolean) : fallback;
};

module.exports = {
  port: number('PORT', 8080),
  // Web pages allowed to open a game connection. The published page lives on GitHub Pages.
  allowedOrigins: list('ALLOWED_ORIGINS', ['https://kleinbs.github.io']),
  // Pages on this computer (http://localhost:..., http://127.0.0.1:...) and pages opened from a file (Origin "null").
  allowLocalOrigins: process.env.ALLOW_LOCAL_ORIGINS !== '0',
  // Behind a proxy (Fly.io) the player's address is in a header, not on the socket.
  trustProxy: process.env.TRUST_PROXY === '1',

  // Every battle runs on the server's one thread: a 1x battle of two people takes about 12% of a core, a 4x one
  // four times that (server/README.md, "Load"). Raise this only on a bigger machine.
  maxRooms: number('MAX_ROOMS', 8),
  maxConnectionsPerAddress: number('MAX_CONNECTIONS_PER_IP', 6),
  maxMessageBytes: number('MAX_MESSAGE_BYTES', 16 * 1024),
  maxNameLength: 24,
  // A room nobody has done anything in (no lobby change, no order, no pause) for this long is closed. A battle someone
  // is still connected to (playing or watching) is never closed for being quiet: a stalemate, waiting out a claim or
  // watching the computer play are all play. Once everyone has gone, the time counts from when the last one left.
  roomIdleSeconds: number('ROOM_IDLE_SECONDS', 10 * 60),
  // How often rooms are looked at for closing and for load. Test-only shorter.
  sweepSeconds: number('SWEEP_SECONDS', 15),
  // ...but a battle that runs this long is closed anyway, so a tab left open for days cannot keep a room busy (guess).
  maxBattleSeconds: number('MAX_BATTLE_SECONDS', 3 * 60 * 60),
  // A finished battle stays open this long, so players can read the result, then the room closes.
  roomEndLingerSeconds: number('ROOM_END_LINGER_SECONDS', 60),
  countdownSeconds: number('COUNTDOWN_SECONDS', 3),
  // Seats in a room, both sides together (co-op, 2v2, 3v3, 2v1...), and people who may watch beyond them.
  maxSeats: number('MAX_SEATS', 6),
  maxSpectators: number('MAX_SPECTATORS', 4),

  // Orders: a burst of this many at once, refilled at this many a second.
  orderBurst: 40, ordersPerSecond: 20,
  // Every message (orders included): a larger allowance. A connection far past it is closed.
  messageBurst: 80, messagesPerSecond: 40,

  // Views a second at each match speed. A view carries the battle's state, not its ticks, so a faster match can send
  // fewer of them: the page eases the men between views. At 4x ten a second came to about 58 KB a second a player;
  // these keep every speed under about 40 KB a second (server/README.md, "Load"). Test speeds use the last entry.
  viewsPerSecondAtSpeed: { 0.5: 10, 1: 10, 2: 6, 4: 3 },

  // Keeping up (rooms.js, checkLoad). Every battle runs on the server's one thread, and the Fly machine
  // (shared-cpu-1x) can count on only part of a core. Looked at every 15 s: a battle that dropped more than this share
  // of its ticks (it could not keep up with its speed), or the busiest-fastest battle when all of them together kept
  // the thread busier than the budget, steps down one speed, never below 1x; and nobody may raise a battle's speed
  // when that would take the server past the budget. Both guesses (multiplayer playtest, 12-14: a tick costs 4.6 to
  // 7 ms in mid game, so one 4x battle needs 55 to 85% of a core).
  load: {
    cpuBudget: number('CPU_BUDGET', 0.8),
    droppedTickShare: number('DROPPED_TICK_SHARE', 0.05),
  },

  ticksPerSecond: 30,
  // A battle loop that has fallen behind catches up at most this many ticks at a time, then lets the rest go.
  maxTicksPerWake: 10,
  wakeEveryMs: 10,
  viewsPerSecond: 10,
  speeds: [0.5, 1, 2, 4],
  // Test-only: TEST_SPEEDS=8,16 lets the headless tests play faster than any real match.
  testSpeeds: list('TEST_SPEEDS', []).map(Number).filter(speed => speed > 0 && speed <= 64),
  // Test-only: also build (but never send) the view for computer seats, so a load test of computer-only
  // rooms measures the full cost a room of people would have.
  measureComputerViews: process.env.MEASURE_COMPUTER_VIEWS === '1',
  // How often each room writes its tick and view numbers to the log.
  logEverySeconds: number('LOG_EVERY_SECONDS', 60),
  heartbeatSeconds: 30,

  // The match rules of a network battle (single player keeps its free pause and four speeds). The page is told
  // these in the start message, so it never keeps copies of its own. The tests shorten them with the variables.
  match: {
    pausesPerPlayer: number('PAUSES_PER_PLAYER', 3),
    // A pause ends by itself after this long; any player may end someone else's pause once it is this old.
    pauseSeconds: number('PAUSE_SECONDS', 60),
    pauseEndableAfterSeconds: number('PAUSE_ENDABLE_AFTER_SECONDS', 15),
    // A speed change asked for mid-match lapses if not everyone accepts it within this long.
    speedProposalSeconds: number('SPEED_PROPOSAL_SECONDS', 20),
    // A player drops: the battle waits this long for them, paused, then the computer takes their seat.
    dropWaitSeconds: number('DROP_WAIT_SECONDS', 60),
    // A player gone this long (counted from the drop) lets the other side claim the win.
    claimWinAfterSeconds: number('CLAIM_WIN_AFTER_SECONDS', 5 * 60),
  },
};
const viewTable = module.exports.viewsPerSecondAtSpeed;
module.exports.viewsPerSecondFor = speed => viewTable[speed] || viewTable[Math.max(...Object.keys(viewTable).map(Number).filter(key => key <= speed))] || module.exports.viewsPerSecond;
