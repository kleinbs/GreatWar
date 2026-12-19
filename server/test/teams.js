// Several commanders a side, through the server (milestone 5). Two matches, each player a scripted page that keeps its
// own copy of the map (Sim.create(seed, { seats, points })) and lays every view over it, as the page does:
//
// 1. Co-op: two people on the west against a computer seat on the east, with a spectator watching the east. The host
//    builds the seats in the lobby (add a seat, make one the computer, take one away again). Checks: each player is
//    dealt their own starting armies and sees the teammate's (shared sight); an order to a teammate's unit is refused;
//    the spectator gets the east's view only, cannot order or pause; one of the two teammates drops and takes the seat
//    back with the rejoin token; the match runs to a winner (or the time limit) with no NaN; the end reaches everyone.
// 2. 2v2 with separate points: four people. Each buys from their own purse: a buy takes the points from the buyer
//    alone, and the teammate's purse is untouched; the enemy's purses never show.
//   cd server && node test/teams.js        (SPEED=16, MAX_GAME_SECONDS=3600, SEED=11; SHOW_SERVER_LOG=1 to watch)
const fs = require('fs'), path = require('path');
const { startServer, Client, sleep } = require('./helpers');
const { loadRules } = require('../game-code');

const VERSION = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'VERSION'), 'utf8').trim();
const SPEED = +process.env.SPEED || 16, MAX_GAME_SECONDS = +process.env.MAX_GAME_SECONDS || 3600, SEED = +process.env.SEED || 11;
const failures = [];
const check = (ok, what) => { console.log((ok ? '  ok    ' : '  FAIL  ') + what); if (!ok) failures.push(what); };

function notANumber(copy) {
  for (const list of [copy.armies, copy.guns, copy.planes]) for (const unit of list) {
    if (!Number.isFinite(unit.x) || !Number.isFinite(unit.y)) return 'unit ' + unit.id;
    if (unit.dots) for (const dot of unit.dots) if (!Number.isFinite(dot.x) || !Number.isFinite(dot.y)) return 'a dot of unit ' + unit.id;
  }
  return Number.isFinite(copy.time) ? null : 'the clock';
}

// A scripted page: keeps its copy of the map, lays every view over it, counts acks.
function page(client, label) {
  const player = { client, label, copy: null, views: 0, problems: [], acks: new Map(), end: null, seat: null, side: null, watch: null, starts: 0, rules: loadRules(), errors: [] };
  player.listen = () => {
    player.client.onMessage = message => {
      try {
        if (message.type === 'start') {
          player.starts++; player.seat = message.seat; player.side = message.side; player.watch = message.watch; player.start = message;
          player.copy = player.rules.Sim.create(message.seed, { seats: message.seats.map(seat => ({ side: seat.side })), points: message.points, front: message.front, month: message.month });
        } else if (message.type === 'view' && player.copy) {
          player.views++;
          const view = message.view, side = player.side != null ? player.side : player.watch;
          if (view.side !== side) player.problems.push('a view of side ' + view.side + ' for a page of side ' + side);
          if (!view.over) {
            if (view.points[1 - side] !== null) player.problems.push('enemy points in the view');
            if (view.seatPoints && view.seatPoints.some((points, seat) => points !== null && player.start.seats[seat].side !== side)) player.problems.push('an enemy purse in the view');
            if ((view.plans || []).some(plan => plan.side !== side)) player.problems.push('an enemy plan in the view');
          }
          player.rules.Sim.applyView(player.copy, view);
          const bad = notANumber(player.copy);
          if (bad && player.problems.length < 10) player.problems.push('NaN at ' + view.time.toFixed(0) + ' s: ' + bad);
          if (player.onView) player.onView(view);
        } else if (message.type === 'end' && player.copy) {
          player.end = message;
          player.rules.Sim.applyView(player.copy, message.reveal[player.side != null ? player.side : player.watch]);
        } else if (message.type === 'ack') player.acks.set(message.id, message);
        else if (message.type === 'error') player.errors.push(message);
      } catch (problem) { player.problems.push('page failed: ' + (problem && problem.stack || problem)); }
    };
  };
  player.listen();
  return player;
}

let nextId = 1;
const order = (player, givenOrder) => { const id = nextId++; player.client.send({ type: 'order', id, order: givenOrder }); return id; };
async function ackOf(player, id) { for (let i = 0; i < 50 && !player.acks.has(id); i++) await sleep(50); return player.acks.get(id); }

// One scripted commander: works only its own seat's armies (march on the nearest enemy it can see, charge when close)
// and buys what its purse allows.
function command(player, cycle) {
  const copy = player.copy, Sim = player.rules.Sim, C = Sim.C; if (!copy || player.end || player.seat == null) return;
  const mine = copy.armies.filter(army => army.alive && army.seat === player.seat && !army.parent && !army.rout);
  const enemies = copy.armies.filter(army => army.alive && army.side !== player.side && army.dots && army.dots.length);
  const enemyEdge = player.side === 0 ? C.W - 250 : 250;
  for (const army of mine) {
    if (army.charge) continue;
    let nearest = null, bestDistance = Infinity;
    for (const enemy of enemies) { const distance = Math.hypot(enemy.x - army.x, enemy.y - army.y); if (distance < bestDistance) { bestDistance = distance; nearest = enemy; } }
    if (nearest && bestDistance < C.OPEN_CHARGE_RANGE && cycle % 3 === 0) order(player, { type: 'charge', unit: army.id });
    else if (army.entrenched && cycle % 6 === 0) order(player, { type: 'entrench', unit: army.id });
    else if (!army.order || cycle % 5 === 0) order(player, nearest ? { type: 'orderMove', unit: army.id, x: nearest.x, y: nearest.y } : { type: 'orderMove', unit: army.id, x: enemyEdge, y: army.y });
  }
  if (player.buys !== false && !Sim.cantBuy(copy, player.side, 'army', player.seat)) order(player, { type: 'buy', item: 'army' });
}

async function connect(port, name) {
  const client = new Client(port, name);
  await client.hello(VERSION, name);
  return client;
}
const lastLobby = client => [...client.messages].reverse().find(message => message.type === 'lobby');

async function coop(port) {
  console.log('\nco-op: two people against the computer, a spectator watching the east');
  const hostClient = await connect(port, 'Anna'), mateClient = await connect(port, 'Ben'), watcherClient = await connect(port, 'Cleo');
  hostClient.send({ type: 'create', name: 'Anna', settings: { seed: SEED, speed: SPEED } });
  const joined = await hostClient.waitFor(message => message.type === 'joined');
  // The host builds the seats: a second west seat, the computer in the east; a third east seat added and taken away.
  hostClient.send({ type: 'addSeat', side: 0 });
  hostClient.send({ type: 'seat', seat: 1, kind: 'computer' });
  hostClient.send({ type: 'addSeat', side: 1 });
  await hostClient.waitFor(message => message.type === 'lobby' && message.seats.length === 4);
  hostClient.send({ type: 'removeSeat', seat: 3 });
  await hostClient.waitFor(message => message.type === 'lobby' && message.seats.length === 3);
  const lastSeatRefusal = hostClient.messages.length;
  hostClient.send({ type: 'removeSeat', seat: 1 });
  const refusal = await hostClient.waitFor(message => message.type === 'error', 3000, lastSeatRefusal);
  check(refusal.code === 'last-seat', 'the host cannot take away the last seat of a side (' + refusal.code + ')');
  mateClient.send({ type: 'join', code: joined.code, name: 'Ben' });
  const mateJoined = await mateClient.waitFor(message => message.type === 'joined');
  watcherClient.send({ type: 'join', code: joined.code, name: 'Cleo' });
  await watcherClient.waitFor(message => message.type === 'joined');
  watcherClient.send({ type: 'watch', side: 1 });
  const lobby = await hostClient.waitFor(message => message.type === 'lobby' && message.players.length === 3 && message.players.some(player => player.name === 'Cleo' && player.watch === 1));
  check(lobby.seats.map(seat => seat.side + ':' + seat.kind).join(' ') === '0:person 1:computer 0:person' && lobby.seats[2].name === 'Ben',
    'lobby: Anna and Ben on the west, the computer on the east, Cleo watching (' + lobby.seats.map(seat => seat.side + ':' + seat.kind + ':' + seat.name).join(' ') + ')');

  const host = page(hostClient, 'Anna'), mate = page(mateClient, 'Ben'), watcher = page(watcherClient, 'Cleo');
  hostClient.send({ type: 'ready', ready: true }); mateClient.send({ type: 'ready', ready: true });
  await Promise.all([host, mate, watcher].map(player => player.client.waitFor(message => message.type === 'start', 8000)));
  await sleep(800);
  check(host.seat === 0 && mate.seat === 2 && watcher.seat === null && watcher.watch === 1, 'start: Anna seat 0, Ben seat 2, Cleo watches side 1 with no seat');
  const ownArmies = player => player.copy.armies.filter(army => army.alive && army.seat === player.seat).length;
  check(ownArmies(host) === 2 && ownArmies(mate) === 2, 'the west\'s four starting armies are dealt two to each teammate (' + ownArmies(host) + ' and ' + ownArmies(mate) + ')');
  check(host.copy.armies.filter(army => army.alive && army.seat === 2).length === 2, 'Anna sees Ben\'s armies (shared sight)');
  // An order to the teammate's army is refused; to her own, carried out.
  const theirs = host.copy.armies.find(army => army.alive && army.seat === 2), hers = host.copy.armies.find(army => army.alive && army.seat === 0);
  const refused = await ackOf(host, order(host, { type: 'halt', unit: theirs.id }));
  const carried = await ackOf(host, order(host, { type: 'orderMove', unit: hers.id, x: hers.x + 50, y: hers.y }));
  check(refused && refused.ok === false && carried && carried.ok === true, 'an order to a teammate\'s army is refused (' + (refused && refused.why) + '); one to her own is carried out');
  // The spectator cannot order or pause.
  const enemyArmy = watcher.copy.armies.find(army => army.alive && army.side === 1);
  const watcherOrder = await ackOf(watcher, order(watcher, { type: 'halt', unit: enemyArmy.id }));
  check(watcherOrder && watcherOrder.ok === false, 'the spectator\'s order is refused (' + (watcherOrder && watcherOrder.why) + ')');
  const errorsBefore = watcher.errors.length;
  watcherClient.send({ type: 'pause', paused: true });
  await sleep(400);
  check(watcher.errors.slice(errorsBefore).some(error => error.code === 'not-seated'), 'the spectator cannot pause');
  check(watcher.views > 0 && watcher.copy.armies.some(army => army.alive && army.side === 1), 'the spectator gets the east\'s view (' + watcher.views + ' views so far)');

  let cycle = 0, dropped = false, back = false;
  const startedAt = Date.now();
  while (!(host.end && mate.end) && host.copy.time < MAX_GAME_SECONDS && Date.now() - startedAt < 15 * 60 * 1000) {
    [host, mate].forEach(player => command(player, cycle)); cycle++;
    await sleep(1000);
    if (!dropped && host.copy.time > 120) {
      // Ben's connection drops; he takes his seat back with his token on a new connection.
      dropped = true;
      mate.client.close();
      const left = await hostClient.waitFor(message => message.type === 'seatLeft', 5000).catch(() => null);
      check(left && left.seat === 2 && left.name === 'Ben', 'Anna is told Ben dropped (seat ' + (left && left.seat) + ')');
      const again = await connect(port, 'Ben');
      mate.client = again; mate.copy = null; mate.listen();
      again.send({ type: 'rejoin', code: joined.code, tokens: [mateJoined.token] });
      const restart = await again.waitFor(message => message.type === 'start', 5000).catch(() => null);
      const seatBack = await hostClient.waitFor(message => message.type === 'seatBack', 5000).catch(() => null);
      await sleep(800);
      back = !!(restart && restart.seat === 2 && seatBack && seatBack.seat === 2 && mate.copy && ownArmies(mate) > 0);
      check(back, 'Ben takes his seat back after the drop, and commands his own armies again (' + (mate.copy ? ownArmies(mate) : 0) + ')');
    }
  }
  await sleep(1500);
  console.log('  stopped at game time ' + host.copy.time.toFixed(0) + ' s; winner ' + (host.end ? host.end.winner : 'none yet'));
  for (const player of [host, mate, watcher]) check(player.problems.length === 0, player.label + ': ' + player.views + ' views with no NaN and nothing the side may not know' + (player.problems.length ? ' (' + player.problems.slice(0, 3).join('; ') + ')' : ''));
  check(host.end && mate.end && watcher.end, 'the end reaches both teammates and the spectator');
  if (host.end) {
    check(host.end.winner === 0 || host.end.winner === 1 || host.end.winner === -1, 'the match has a winner (' + host.end.winner + (host.end.winner === 0 ? ': the two people beat the computer' : '') + ')');
    // With the fog lifted the spectator's copy holds every west unit still standing (none, when the east destroyed them).
    const west = watcher.copy.armies.filter(army => army.side === 0 && army.alive).length;
    check(watcher.copy.winner === host.end.winner && (host.end.winner === 1 ? watcher.rules.Sim.strength(watcher.copy, 0) === 0 : west > 0), 'the spectator\'s copy shows the winner and, with the fog lifted, the west as it stands (' + west + ' armies)');
  }
  [hostClient, mate.client, watcherClient].forEach(client => client.close());
}

async function twoAgainstTwo(port) {
  console.log('\n2v2 with separate points');
  const names = ['West A', 'West B', 'East A', 'East B'];
  const clients = [];
  for (const name of names) clients.push(await connect(port, name));
  clients[0].send({ type: 'create', name: names[0], settings: { seed: SEED + 1, speed: SPEED, points: 'separate', seats: [{ side: 0 }, { side: 0 }, { side: 1 }, { side: 1 }] } });
  const joined = await clients[0].waitFor(message => message.type === 'joined');
  for (let i = 1; i < 4; i++) { clients[i].send({ type: 'join', code: joined.code, name: names[i] }); await clients[i].waitFor(message => message.type === 'joined'); }
  const lobby = await clients[0].waitFor(message => message.type === 'lobby' && message.seats.every(seat => seat.kind === 'person'));
  check(lobby.points === 'separate' && lobby.seats.map(seat => seat.side).join('') === '0011', 'lobby: four people, two a side, separate points');
  const players = clients.map((client, i) => page(client, names[i]));
  clients.forEach(client => client.send({ type: 'ready', ready: true }));
  await Promise.all(players.map(player => player.client.waitFor(message => message.type === 'start', 8000)));
  check(players.map(player => player.seat + '/' + player.side).join(' ') === '0/0 1/0 2/1 3/1', 'each player has their own seat (' + players.map(player => player.seat + '/' + player.side).join(' ') + ')');
  // Nobody buys until West A has saved enough for an army: then she buys, and only her purse pays.
  players.forEach(player => { player.buys = false; });
  let cycle = 0, bought = false;
  const startedAt = Date.now();
  while (!players[0].end && players[0].copy.time < 400 && Date.now() - startedAt < 5 * 60 * 1000) {
    players.forEach(player => command(player, cycle)); cycle++;
    await sleep(500);
    const Sim = players[0].rules.Sim, copy = players[0].copy;
    if (process.env.DEBUG && cycle % 20 === 0) console.log('   ', copy.time.toFixed(0), JSON.stringify(copy.points), JSON.stringify(copy.seatPoints));
    if (!bought && copy.seatPoints && copy.seatPoints[0] >= Sim.COSTS.scout && !Sim.cantBuy(copy, 0, 'scout', 0)) {
      bought = true;
      const before = copy.seatPoints.slice(), sideBefore = copy.points[0], timeBefore = copy.time;
      const ack = await ackOf(players[0], order(players[0], { type: 'buy', item: 'scout' }));
      await sleep(400);
      const after = players[0].copy.seatPoints, own = after[0] - before[0], mate = after[1] - before[1];
      check(ack && ack.ok && ack.answer && ack.answer.unit != null, 'West A buys a scout from her own points');
      // Both earn the same share meanwhile, so her change less her teammate's is the price.
      check(Math.abs((own - mate) + Sim.COSTS.scout) < 1, 'only the buyer pays: her purse ' + before[0].toFixed(0) + ' -> ' + after[0].toFixed(0) + ', her teammate\'s ' + before[1].toFixed(0) + ' -> ' + after[1].toFixed(0) + ' (' + (players[0].copy.time - timeBefore).toFixed(1) + ' s apart)');
      check(Math.abs(players[0].copy.points[0] - (after[0] + after[1])) < 1 && sideBefore >= before[0], 'the side\'s points are the sum of its purses');
      const plane = players[0].copy.planes.find(other => other.id === ack.answer.unit);
      check(plane && plane.seat === 0, 'the scout bought belongs to the buyer\'s seat');
      // West B cannot spend more than his own purse.
      const poor = players[1].copy.seatPoints[1] < Sim.COSTS.army && players[1].copy.points[0] >= Sim.COSTS.army;
      const refusedBuy = await ackOf(players[1], order(players[1], { type: 'buy', item: 'army' }));
      if (poor) check(refusedBuy && refusedBuy.ok === false, 'West B, whose side has enough for an army but whose own purse has not, cannot buy one (' + (refusedBuy && refusedBuy.why) + ')');
      players.forEach(player => { player.buys = true; });
    }
  }
  check(bought, 'West A saved enough to buy (by game time ' + players[0].copy.time.toFixed(0) + ' s)');
  for (const player of players) check(player.problems.length === 0, player.label + ': ' + player.views + ' views with no NaN, no enemy purse' + (player.problems.length ? ' (' + player.problems.slice(0, 3).join('; ') + ')' : ''));
  clients.forEach(client => client.close());
}

async function main() {
  const server = await startServer({ COUNTDOWN_SECONDS: '1', LOG_EVERY_SECONDS: '600', TEST_SPEEDS: String(SPEED), DROP_WAIT_SECONDS: '5', MAX_CONNECTIONS_PER_IP: '20' });
  let finished = false;
  server.child.on('exit', code => { if (!finished) check(false, 'server process stayed up (exited ' + code + ')'); });
  const only = process.env.ONLY;
  try {
    if (!only || only === '2v2') await twoAgainstTwo(server.port);
    if (!only || only === 'coop') await coop(server.port);
  } catch (problem) { check(false, 'test ran to the end (' + (problem && problem.stack || problem) + ')'); }
  finished = true;
  server.child.kill();
  console.log(failures.length ? '\n' + failures.length + ' FAILED' : '\nall passed');
  process.exit(failures.length ? 1 : 0);
}

main();
