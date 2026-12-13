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
  // A room nobody has done anything in (no lobby change, no order, no pause) for this long is closed.
  roomIdleSeconds: number('ROOM_IDLE_SECONDS', 10 * 60),
  // A finished battle stays open this long, so players can read the result, then the room closes.
  roomEndLingerSeconds: number('ROOM_END_LINGER_SECONDS', 60),
  countdownSeconds: number('COUNTDOWN_SECONDS', 3),

  // Orders: a burst of this many at once, refilled at this many a second.
  orderBurst: 40, ordersPerSecond: 20,
  // Every message (orders included): a larger allowance. A connection far past it is closed.
  messageBurst: 80, messagesPerSecond: 40,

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
};
