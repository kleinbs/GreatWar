// A quiet battle is not closed while anyone is there, and a server that cannot keep up slows battles down
// (multiplayer playtest, 12-14). Through the real server with its timers shortened:
//   - a battle with no orders for longer than the idle time stays open while its player is connected, and closes
//     once everyone has left it long enough;
//   - with a tiny CPU budget, a 4x battle is stepped down to 2x and then 1x (never below), everyone is told why,
//     and asking for a faster speed is refused with server-busy.
// Exits non-zero if anything failed.
//   cd server && node test/keep-up.js           (about 30 seconds; SHOW_SERVER_LOG=1 to watch the server)
const fs = require('fs'), path = require('path');
const { startServer, Client, sleep } = require('./helpers');

const VERSION = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'VERSION'), 'utf8').trim();
const failures = [];
const check = (ok, what) => { console.log((ok ? '  ok    ' : '  FAIL  ') + what); if (!ok) failures.push(what); };

async function battleAgainstComputer(port, name, speed) {
  const host = new Client(port, name);
  await host.hello(VERSION, name);
  host.send({ type: 'create', name, settings: { seed: 5, speed, opponent: 'computer' } });
  await host.waitFor(message => message.type === 'joined');
  host.send({ type: 'ready', ready: true });
  await host.waitFor(message => message.type === 'start', 5000);
  return host;
}

async function quiet() {
  console.log('a quiet battle');
  const server = await startServer({ COUNTDOWN_SECONDS: '0', ROOM_IDLE_SECONDS: '3', SWEEP_SECONDS: '1', CPU_BUDGET: '100' });
  try {
    const host = await battleAgainstComputer(server.port, 'Brian', 1);
    await sleep(6000);
    check(!host.messages.some(message => message.type === 'closed'), 'no orders for twice the idle time, player connected: the battle is still open');
    const views = host.messages.filter(message => message.type === 'view').length;
    await sleep(1000);
    check(host.messages.filter(message => message.type === 'view').length > views, '... and still sends views');
    host.close();
    await sleep(1500);
    const lines = () => server.output.join('');
    check(!/closed: Nobody did anything/.test(lines()), 'just after the player leaves, the quiet time before is not held against the room (idle time counts from then)');
    await sleep(4500);
    check(/closed: (Nobody did anything|Everyone left)/.test(lines()), 'once everyone has been gone longer than the idle time, the room closes');
  } finally { server.child.kill(); }
}

async function busy() {
  console.log('\na server that cannot keep up');
  const server = await startServer({ COUNTDOWN_SECONDS: '0', SWEEP_SECONDS: '1', CPU_BUDGET: '0.0001' });
  try {
    const host = await battleAgainstComputer(server.port, 'Brian', 4);
    const first = await host.waitFor(message => message.type === 'speedChanged', 8000);
    check(first.speed === 2 && first.reason === 'server', 'a 4x battle over the budget steps down to 2x, reason server (' + first.speed + ', ' + first.reason + ')');
    const second = await host.waitFor(message => message.type === 'speedChanged' && message.speed !== 2, 8000);
    check(second.speed === 1, 'then to 1x (' + second.speed + ')');
    await sleep(3000);
    check(!host.messages.some(message => message.type === 'speedChanged' && message.speed < 1), 'never below 1x');
    const from = host.messages.length;
    host.send({ type: 'speed', speed: 4 });
    const refused = await host.waitFor(message => message.type === 'error' || message.type === 'speedChanged', 3000, from);
    check(refused.type === 'error' && refused.code === 'server-busy', 'asking for 4x on a busy server is refused (' + (refused.code || refused.type) + ': ' + refused.message + ')');
    host.close();
  } finally { server.child.kill(); }
}

(async () => {
  try { await quiet(); await busy(); }
  catch (problem) { check(false, 'test ran to the end (' + (problem && problem.stack || problem) + ')'); }
  console.log(failures.length ? '\n' + failures.length + ' FAILED' : '\nall passed');
  process.exit(failures.length ? 1 : 0);
})();
