// End-to-end test of the game server: two scripted players make and join a room, get ready, and fight about three
// minutes of game time at 4x speed, giving ordinary orders by unit id. Along the way it checks the version check,
// bad and malformed messages, orders for the enemy's units, rate limits, pause, the fog in every view, and that the
// battle carries on when one player drops. Exits non-zero if anything failed.
//   cd server && node test/two-clients.js            (GAME_SECONDS=60 for a shorter run; SHOW_SERVER_LOG=1 to watch the server)
const fs = require('fs'), path = require('path');
const { startServer, getJson, Client, sleep } = require('./helpers');
const { loadRules } = require('../game-code');

const VERSION = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'VERSION'), 'utf8').trim();
const GAME_SECONDS = +process.env.GAME_SECONDS || 180;
const SPEED = 4;
const failures = [];
const check = (ok, what) => { console.log((ok ? '  ok    ' : '  FAIL  ') + what); if (!ok) failures.push(what); };

// Each player lays every view over its own copy of the map (Sim.create(seed)), as the page does, and the checks read
// that copy: a view leaves out what the player already has (unchanged fields, dots sent as small moves).
// Could this side see a unit at (x, y)? Dots travel to half a unit, so one on a square's edge counts either side.
function inSight(sight, x, y) {
  for (const offsetX of [-0.3, 0.3]) for (const offsetY of [-0.3, 0.3]) {
    const i = Math.floor((x + offsetX) / sight.st), j = Math.floor((y + offsetY) / sight.st);
    if (i >= 0 && j >= 0 && i < sight.nx && j < sight.ny && sight.v[j * sight.nx + i] > 0) return true;
  }
  return false;
}
const allUnits = copy => [].concat(copy.armies, copy.guns, copy.planes);

// Checks a player's copy, just after a view was laid over it, against what its side may know. Returns a list of problems.
function viewProblems(copy, view, side, seat) {
  const problems = [];
  if (view.side !== side) problems.push('view for side ' + view.side);
  const sight = copy.viewSight, over = view.winner !== null;
  for (const unit of allUnits(copy)) {
    if (unit.side === side) { if (unit.alive && unit.seat !== seat) problems.push('unit ' + unit.id + ' shown as mine but is seat ' + unit.seat); continue; }
    if (over || unit.alive === false) continue;     // the end lifts the fog; a dead stub lets an enemy go
    if (unit.order != null) problems.push('enemy unit ' + unit.id + ' shows its orders');
    const points = unit.dots && unit.dots.length ? unit.dots.map(dot => [dot.x, dot.y]) : [[unit.x, unit.y]];
    if (!points.some(([x, y]) => inSight(sight, x, y))) problems.push('enemy unit ' + unit.id + ' shown while out of sight');
    if (unit.dots && unit.dots.some(dot => !inSight(sight, dot.x, dot.y))) problems.push('enemy army ' + unit.id + ' shows a man out of sight');
  }
  if (!over && copy.plans.some(plan => plan.side !== side)) problems.push('enemy plans in view');
  if (!over && (copy.points[1 - side] !== null || !Number.isFinite(copy.points[side]))) problems.push('points: ' + JSON.stringify(copy.points) + ' (only your own may show)');
  if ((view.events || []).some(event => event.side !== side && event.secret)) problems.push('an enemy secret event in view');
  return problems;
}

async function main() {
  // The match rules shortened: another player may end a pause after 1 s; a dropped seat waits 2 s for its player.
  const server = await startServer({ COUNTDOWN_SECONDS: '1', LOG_EVERY_SECONDS: '15', PAUSE_ENDABLE_AFTER_SECONDS: '1', DROP_WAIT_SECONDS: '2' });
  const port = server.port;
  console.log('server on port ' + port + ', version ' + VERSION);
  let finished = false;
  server.child.on('exit', code => { if (!finished) { check(false, 'server process stayed up (exited ' + code + ')'); } });
  try {
    await run(port);
    const health = await getJson(port, '/health');
    check(health.ok === true && health.version === VERSION, 'GET /health still answers after everything (' + JSON.stringify(health) + ')');
    const stats = await getJson(port, '/stats');
    if (stats.battleNumbers[0]) {
      const numbers = stats.battleNumbers[0];
      console.log('\nmeasured: ' + numbers.msPerTick.toFixed(2) + ' ms a tick (worst ' + numbers.worstTickMs.toFixed(1) + '), ' + (numbers.viewBytes / 1024).toFixed(1) + ' KB a view, ' +
        (numbers.deflatedViewBytes / 1024).toFixed(1) + ' KB deflated, ' + numbers.msPerView.toFixed(2) + ' ms to build a view, ' + (numbers.bytesPerSecondPerPlayer / 1024).toFixed(1) + ' KB/s a player before deflate');
    }
  } catch (problem) {
    check(false, 'test ran to the end (' + (problem && problem.stack || problem) + ')');
  }
  finished = true;
  server.child.kill();
  console.log(failures.length ? '\n' + failures.length + ' FAILED' : '\nall passed');
  process.exit(failures.length ? 1 : 0);
}

async function run(port) {
  console.log('\nconnecting');
  // A page of another version is turned away with a clear message.
  const old = new Client(port, 'old page');
  const oldAnswer = await old.hello('0.0.1-alpha', 'Old');
  check(oldAnswer.type === 'error' && oldAnswer.code === 'version' && /refresh/i.test(oldAnswer.message), 'a version mismatch is refused with "refresh to update"');
  await sleep(200); check(old.closed, 'the old page\'s connection is closed');

  // A page from a strange web site is refused at the door.
  const stranger = new Client(port, 'stranger', { Origin: 'https://evil.example.com' });
  const strangerRefused = await stranger.opened.then(() => false, () => true);
  check(strangerRefused, 'a connection from a web page not on the allowed list is refused');
  const pages = new Client(port, 'pages', { Origin: 'https://kleinbs.github.io' });
  check(await pages.opened.then(() => true, () => false), 'a connection from the GitHub Pages site is let in');
  pages.close();

  const host = new Client(port, 'host'), guest = new Client(port, 'guest');
  await host.opened;
  host.send({ type: 'create', name: 'Early' });
  const early = await host.waitFor(message => message.type === 'error');
  check(early.code === 'hello-first', 'anything before hello is refused');
  check((await host.hello(VERSION, 'Host')).type === 'welcome', 'host says hello');
  check((await guest.hello(VERSION, 'Guest')).type === 'welcome', 'guest says hello');

  console.log('\nlobby');
  host.send({ type: 'create', name: 'Brian', settings: { seed: 7, speed: SPEED } });
  const hostJoined = await host.waitFor(message => message.type === 'joined');
  check(/^[ACDEFGHJKMNPQRTWXY34679]{4,6}$/.test(hostJoined.code), 'the room has a short code with no look-alike letters (' + hostJoined.code + ')');
  check(typeof hostJoined.token === 'string' && hostJoined.token.length >= 16, 'the join reply carries a rejoin token');
  guest.send({ type: 'join', code: 'ZZZZ', name: 'Lost' });
  check((await guest.waitFor(message => message.type === 'error')).code === 'no-room', 'joining a code that does not exist is refused');
  guest.send({ type: 'join', code: hostJoined.code.toLowerCase(), name: 'Anna' });
  await guest.waitFor(message => message.type === 'joined');
  const lobby = await host.waitFor(message => message.type === 'lobby' && message.seats.every(seat => seat.kind === 'person'));
  check(lobby.seed === 7 && lobby.speed === SPEED, 'the host\'s seed and speed are kept');
  check(lobby.seats[0].name === 'Brian' && lobby.seats[0].side === 0 && lobby.seats[1].name === 'Anna' && lobby.seats[1].side === 1, 'host sits west (seat 0), guest east (seat 1)');
  check(!JSON.stringify(lobby).includes(hostJoined.token), 'the lobby never shows anyone\'s token');

  // Malformed messages: none of them may hurt the room.
  const before = guest.messages.length;
  guest.send('this is not json'); guest.send('[1,2,3]'); guest.send({ type: 'launchMissiles' }); guest.send({ type: 'seat', seat: 0, kind: 'computer' });
  guest.send({ type: 'order', id: 1, order: { type: 'orderMove', unit: 1, x: 10, y: 10 } });
  await sleep(300);
  const answers = guest.messages.slice(before);
  check(answers.filter(message => message.type === 'error' && message.code === 'bad-message').length === 3, 'not-JSON, a list and an unknown message type each get a bad-message error');
  check(answers.some(message => message.type === 'error' && message.code === 'not-host'), 'only the host may move seats');
  check(answers.some(message => message.type === 'ack' && message.ok === false), 'an order before the battle is refused');
  // A message bigger than the limit closes that connection, and only that one.
  const flooder = new Client(port, 'flooder');
  await flooder.hello(VERSION, 'Big');
  flooder.send(JSON.stringify({ type: 'ping', padding: 'x'.repeat(20000) }));
  await sleep(300);
  check(flooder.closed, 'a message over 16 KB closes the sender\'s connection');

  console.log('\nready');
  host.send({ type: 'ready', ready: true }); guest.send({ type: 'ready', ready: true });
  const countdown = await host.waitFor(message => message.type === 'countdown' && message.seconds > 0);
  check(countdown.seconds === 1, 'both ready starts the countdown');
  const [hostStart, guestStart] = await Promise.all([host.waitFor(message => message.type === 'start', 4000), guest.waitFor(message => message.type === 'start', 4000)]);
  check(hostStart.seed === 7 && hostStart.seat === 0 && hostStart.side === 0, 'host is told: seed 7, seat 0, west');
  check(guestStart.seed === 7 && guestStart.seat === 1 && guestStart.side === 1, 'guest is told: seed 7, seat 1, east');

  // Each player keeps their newest view and checks every view against the fog.
  const players = [{ client: host, side: 0, seat: 0 }, { client: guest, side: 1, seat: 1 }];
  for (const player of players) {
    player.views = 0; player.problems = []; player.acks = []; player.timesSeen = [];
    // The player's own copy of the map, which every view is laid over (player.view from here on).
    player.Sim = loadRules().Sim; player.view = player.Sim.create(7, { front: player.Sim.DEFAULT_FRONT });   // the room's front: the default
    player.client.onMessage = message => {
      if (message.type === 'view') {
        player.views++; player.timesSeen.push(message.view.time);
        try {
          player.Sim.applyView(player.view, message.view);
          for (const problem of viewProblems(player.view, message.view, player.side, player.seat)) if (player.problems.length < 20) player.problems.push(problem);
        } catch (problem) { player.problems.push('applyView failed: ' + (problem && problem.message)); }
      }
      if (message.type === 'ack') player.acks.push(message);
    };
  }
  // Views that came before these handlers were set go over the copies first, in order.
  for (const player of players) for (const message of player.client.messages.filter(message => message.type === 'view')) player.client.onMessage(message);
  await sleep(1000);
  const viewsBefore = host.messages.filter(message => message.type === 'view').length;
  await sleep(3000);
  const viewsPerSecond = (host.messages.filter(message => message.type === 'view').length - viewsBefore) / 3;
  const expectedViews = hostStart.viewsPerSecond;     // fewer at faster speeds (settings.viewsPerSecondAtSpeed)
  check(Math.abs(viewsPerSecond - expectedViews) <= expectedViews * 0.2, 'views arrive about ' + expectedViews + ' a second at ' + SPEED + 'x (' + viewsPerSecond.toFixed(1) + ')');
  check(players.every(player => player.views && player.view.armies.some(army => army.side === player.side && army.alive)), 'each player sees their own armies');

  // Ask for an answer to one order and wait for it.
  let nextId = 1000;
  const order = async (player, givenOrder) => {
    const id = nextId++;
    player.client.send({ type: 'order', id, order: givenOrder });
    return player.client.waitFor(message => message.type === 'ack' && message.id === id, 3000);
  };
  const ownArmies = player => player.view.armies.filter(army => army.side === player.side && army.seat === player.seat && army.alive);

  console.log('\nrefused orders');
  const enemyArmy = ownArmies(players[1])[0];
  check((await order(players[0], { type: 'orderMove', unit: enemyArmy.id, x: 100, y: 100 })).ok === false, 'an order for an enemy army\'s id is refused');
  check((await order(players[0], { type: 'gunDeploy', unit: ownArmies(players[0])[0].id })).ok === false, 'a battery order for an army is refused');
  check((await order(players[0], { type: 'nukeEverything', unit: ownArmies(players[0])[0].id })).ok === false, 'an unknown order type is refused');
  check((await order(players[0], { type: 'orderMove', unit: 'one', x: 1, y: 1 })).ok === false, 'a unit named by a string is refused');
  host.send('{"type":"order","id":7,"order":{"type":"orderMove","unit":' + ownArmies(players[0])[0].id + ',"x":1e400,"y":5}}');
  check((await host.waitFor(message => message.type === 'ack' && message.id === 7)).ok === false, 'a number too big to be finite is refused');
  check((await order(players[0], { type: 'shapeTo', unit: ownArmies(players[0])[0].id, points: [[[[[1]]]]] })).ok === false, 'a too-deep order is refused');
  check((await order(players[0], { type: 'orderMove', unit: ownArmies(players[0])[0].id, x: 'west', y: 5 })).ok !== undefined, 'a strange field is answered, not crashed on');
  check((await order(players[0], { type: 'buy', item: 'battleship' })).why === 'Nothing by that name is for sale', 'buying something not in the store is refused before the sim sees it');
  check((await order(players[0], { type: 'buy', item: 'constructor' })).ok === false, 'an item named like a built-in property is refused');
  check(Number.isFinite(players[0].view.points[0]), 'the player\'s points are still a number');
  // Too many orders at once: the extra ones are refused, the room goes on.
  const burstFrom = players[1].acks.length;
  for (let i = 0; i < 70; i++) guest.send({ type: 'order', id: 5000 + i, order: { type: 'halt', unit: ownArmies(players[1])[0].id } });
  await sleep(500);
  const burst = players[1].acks.slice(burstFrom);
  check(burst.some(ack => ack.why === 'Too many orders at once'), 'a burst of 70 orders runs into the rate limit (' + burst.filter(ack => ack.why === 'Too many orders at once').length + ' refused)');

  console.log('\npause');
  host.send({ type: 'pause', paused: true });
  await guest.waitFor(message => message.type === 'paused' && message.paused === true);
  await sleep(400);
  const pausedAt = players[1].view.time;
  check((await order(players[1], { type: 'halt', unit: ownArmies(players[1])[0].id })).why === 'The battle is paused', 'orders while paused are refused');
  await sleep(1000);
  check(players[1].view.time === pausedAt, 'the battle clock stands still while paused');
  guest.send({ type: 'pause', paused: false });     // the other player may end a pause once it is old enough (1 s here)
  await host.waitFor(message => message.type === 'paused' && message.paused === false);
  await sleep(600);
  check(players[0].view.time > pausedAt, 'the other player can end the pause once it is old enough');

  console.log('\nplaying ' + GAME_SECONDS + ' s of game time at ' + SPEED + 'x');
  const okOrders = [0, 0];
  const bought = [false, false], buyRefusals = [];
  const play = async player => {
    const view = player.view, centreX = 1600, target = player.side === 0 ? centreX - 260 : centreX + 260;
    const tries = [];
    for (const army of ownArmies(player)) {
      if (army.entrenched || army.digging) continue;
      if (Math.abs(army.x - target) < 80) tries.push({ type: 'entrench', unit: army.id });
      else if (!army.order) tries.push({ type: 'orderMove', unit: army.id, x: target, y: army.y });
    }
    if (!bought[player.side]) tries.push({ type: 'buy', item: 'gun' });
    for (const gun of view.guns.filter(gun => gun.side === player.side && gun.alive && !gun.order && gun.state !== 'deployed' && gun.state !== 'setup')) tries.push({ type: 'gunMove', unit: gun.id, x: target - (player.side === 0 ? 250 : -250), y: gun.y, deploy: true });
    for (const tried of tries) {
      const ack = await order(player, tried);
      if (ack.ok) { okOrders[player.side]++; if (tried.type === 'buy') { bought[player.side] = true; check(ack.answer && Number.isInteger(ack.answer.unit), 'a buy\'s ack names the unit bought (' + JSON.stringify(ack.answer) + ')'); } }
      if (tried.type === 'buy' && !ack.ok) buyRefusals.push(ack.why);
    }
  };
  do {
    await Promise.all(players.map(play));
    await sleep(1500);
  } while (Math.min(players[0].view.time, players[1].view.time) < GAME_SECONDS && players[0].view.winner === null);
  console.log('  game time ' + players[0].view.time.toFixed(0) + ' s; orders carried out: west ' + okOrders[0] + ', east ' + okOrders[1] + '; guns bought: ' + bought.join('/'));
  check(okOrders[0] > 3 && okOrders[1] > 3, 'ordinary orders for your own units are carried out');
  // A battery costs 200 points, more than three minutes usually earns: then the refusal must say why.
  check(bought.some(Boolean) || (buyRefusals.length && buyRefusals.every(why => /points|most allowed/.test(why))), 'buying a gun works, or is refused with the store\'s reason (bought ' + bought.join('/') + '; ' + (buyRefusals[0] || 'no refusals') + ')');
  check(players.every((player, side) => !bought[side] || player.view.guns.some(gun => gun.side === side && gun.seat === player.seat)), 'a bought gun shows up in its owner\'s view, in the buyer\'s seat');
  for (const player of players) {
    check(player.problems.length === 0, 'every view to side ' + player.side + ' shows only what that side may see (' + player.views + ' views' + (player.problems.length ? ': ' + player.problems.slice(0, 3).join('; ') : '') + ')');
    check(player.timesSeen.every(Number.isFinite), 'side ' + player.side + '\'s clock is always a number');
  }
  const enemiesSeen = players.map(player => player.view.armies.filter(army => army.side !== player.side && army.alive).length);
  console.log('  enemy armies in view at the end: west sees ' + enemiesSeen[0] + ', east sees ' + enemiesSeen[1]);

  console.log('\ndisconnect');
  guest.close();
  const leftNote = await host.waitFor(message => message.type === 'seatLeft', 3000).catch(() => null);
  check(leftNote && leftNote.seat === 1 && leftNote.match.paused, 'the host is told the guest dropped, and the battle waits');
  const takenOver = await host.waitFor(message => message.type === 'takenOver', 4000).catch(() => null);
  check(takenOver && takenOver.seat === 1, 'after the wait the computer takes the guest\'s seat');
  const timeAtDrop = players[0].view.time;
  await sleep(2000);
  check(players[0].view.time > timeAtDrop + 3, 'the battle goes on with the computer in the seat (' + timeAtDrop.toFixed(1) + ' -> ' + players[0].view.time.toFixed(1) + ')');
  const stillOk = await order(players[0], { type: 'halt', unit: ownArmies(players[0])[0].id });
  check(stillOk.ok !== undefined, 'the remaining player can still give orders');

  // The browser client (src/ui/net.js) against the real server, where this Node has a WebSocket of its own.
  if (typeof WebSocket === 'function') {
    console.log('\nsrc/ui/net.js');
    global.location = { search: '?server=127.0.0.1:' + port, href: 'http://localhost/?server=127.0.0.1:' + port };
    global.window = { GAME_VERSION: VERSION };
    const Net = new Function(fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'ui', 'net.js'), 'utf8') + '\nreturn Net;')();
    check(Net.serverAddress() === 'ws://127.0.0.1:' + port, 'net.js reads ?server= from the address');
    const welcome = await Net.connect(Net.serverAddress());
    check(welcome.version === VERSION, 'net.js connects and says hello');
    const lobbyFromNet = new Promise(resolve => { Net.on.lobby = resolve; });
    Net.createRoom('Net client', { speed: 1 });
    const netLobby = await Promise.race([lobbyFromNet, sleep(3000).then(() => null)]);
    check(netLobby && netLobby.seats[0].name === 'Net client', 'net.js creates a room and hears the lobby');
    const refused = await Net.sendOrder({ type: 'halt', unit: 1 });
    check(refused.ok === false, 'net.js gets the answer to an order (refused before the battle: ' + refused.why + ')');
    Net.close();
  }
  host.close();
}

main();
