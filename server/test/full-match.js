// A whole match through the server, as two pages would play it: two scripted players make and join a room, get
// ready, and fight until one side wins (or a time limit). Each keeps its own copy of the map made with
// Sim.create(seed) and lays every view over it with Sim.applyView, exactly as the page does, and gives its orders
// from that copy alone: march on the nearest enemy it can see (or toward the enemy's edge), charge when close, buy
// replacement armies. Checks: no crash, no NaN in any copy, the fog holds (no enemy secret, no enemy points), the end
// message comes with stats and a reveal that lifts the fog. Also measures the bytes a view takes, raw and deflated.
// Part way through, the east player's page "reloads": a new connection takes the seat back with the rejoin token and
// a new copy of the map, so the end and its reveal are checked for a player who came back too.
//   cd server && node test/full-match.js           (SEED=11, MAX_GAME_SECONDS=3600, SPEED=16; SHOW_SERVER_LOG=1 to watch)
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const { startServer, getJson, Client, sleep } = require('./helpers');
const { loadRules } = require('../game-code');

const VERSION = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'VERSION'), 'utf8').trim();
const RELOAD_AT = +process.env.RELOAD_AT || 90;
const SEED = +process.env.SEED || 11, MAX_GAME_SECONDS = +process.env.MAX_GAME_SECONDS || 3600, SPEED = +process.env.SPEED || 16;
const failures = [];
const check = (ok, what) => { console.log((ok ? '  ok    ' : '  FAIL  ') + what); if (!ok) failures.push(what); };

// Any number in the copy's units that is not finite (positions, dots, strength), as a short description.
function notANumber(copy) {
  for (const list of [copy.armies, copy.guns, copy.planes]) for (const unit of list) {
    if (!Number.isFinite(unit.x) || !Number.isFinite(unit.y)) return 'unit ' + unit.id + ' at ' + unit.x + ',' + unit.y;
    if (unit.dots) for (const dot of unit.dots) if (!Number.isFinite(dot.x) || !Number.isFinite(dot.y)) return 'a dot of unit ' + unit.id;
  }
  if (!Number.isFinite(copy.time)) return 'the clock';
  return null;
}

async function main() {
  const server = await startServer({ COUNTDOWN_SECONDS: '1', LOG_EVERY_SECONDS: '60', TEST_SPEEDS: String(SPEED) });
  let finished = false;
  server.child.on('exit', code => { if (!finished) check(false, 'server process stayed up (exited ' + code + ')'); });
  try { await run(server.port); } catch (problem) { check(false, 'test ran to the end (' + (problem && problem.stack || problem) + ')'); }
  finished = true;
  server.child.kill();
  console.log(failures.length ? '\n' + failures.length + ' FAILED' : '\nall passed');
  process.exit(failures.length ? 1 : 0);
}

async function run(port) {
  const host = new Client(port, 'west'), guest = new Client(port, 'east');
  await host.hello(VERSION, 'West'); await guest.hello(VERSION, 'East');
  check(/permessage-deflate/.test(host.socket.extensions), 'the socket deflates its messages (' + (host.socket.extensions || 'no extensions') + ')');
  host.send({ type: 'create', name: 'West', settings: { seed: SEED, speed: SPEED } });
  const joined = await host.waitFor(message => message.type === 'joined');
  guest.send({ type: 'join', code: joined.code, name: 'East' });
  await guest.waitFor(message => message.type === 'joined');
  await host.waitFor(message => message.type === 'lobby' && message.seats.every(seat => seat.kind === 'person'));
  host.send({ type: 'ready', ready: true }); guest.send({ type: 'ready', ready: true });

  const players = [{ client: host, side: 0 }, { client: guest, side: 1 }];
  const listen = player => {
    player.client.onMessage = message => {
      try {
        if (message.type === 'start') {
          player.rules = loadRules(); player.seat = message.seat; player.viewsPerSecond = message.viewsPerSecond;
          player.copy = player.rules.Sim.create(message.seed, { front: message.front, month: message.month });
        } else if (message.type === 'view' && player.copy) {
          player.views++;
          const text = JSON.stringify(message);
          player.rawBytes += text.length;
          if (player.views % 10 === 1) { player.deflatedBytes += zlib.deflateRawSync(text).length; player.rawSampled += text.length; player.deflatedSamples++; }
          const view = message.view;
          if (view.points[1 - player.side] !== null && !view.over) player.problems.push('enemy points in view');
          if ((view.events || []).some(event => event.side !== player.side && event.secret)) player.problems.push('enemy secret event');
          if ((view.plans || []).some(plan => plan.side !== player.side) && view.winner === null) player.problems.push('enemy plan in view');
          player.rules.Sim.applyView(player.copy, view);
          const bad = notANumber(player.copy);
          if (bad && player.problems.length < 10) player.problems.push('NaN in the copy at ' + view.time.toFixed(0) + ' s: ' + bad);
          const seen = player.copy.armies.filter(army => army.alive && army.side !== player.side).length;
          if (seen > player.maxSeen) player.maxSeen = seen;
        } else if (message.type === 'end' && player.copy) {
          player.end = message;
          player.endBytes = JSON.stringify(message).length;
          player.rules.Sim.applyView(player.copy, message.reveal[player.side]);
        } else if (message.type === 'ack') {
          if (message.ok) player.okOrders++; else player.refused++;
        }
      } catch (problem) { player.problems.push('client failed: ' + (problem && problem.stack || problem)); }
    };
  };
  for (const player of players) {
    player.views = 0; player.problems = []; player.rawBytes = 0; player.deflatedBytes = 0; player.deflatedSamples = 0; player.rawSampled = 0;
    player.okOrders = 0; player.refused = 0; player.end = null; player.maxSeen = 0;
    listen(player);
  }
  await Promise.all(players.map(player => player.client.waitFor(message => message.type === 'start', 5000)));
  console.log('battle on seed ' + SEED + ' at ' + SPEED + 'x');

  let nextId = 1, orderCycle = 0;
  const send = (player, order) => player.client.send({ type: 'order', id: nextId++, order });
  // One scripted commander, reading only its own copy of the view.
  const command = player => {
    const copy = player.copy, Sim = player.rules.Sim, C = Sim.C; if (!copy || player.end) return;
    const mine = copy.armies.filter(army => army.alive && army.side === player.side && !army.parent && !army.rout);
    const enemies = copy.armies.filter(army => army.alive && army.side !== player.side && army.dots && army.dots.length);
    const enemyEdge = player.side === 0 ? C.W - 250 : 250;
    for (const army of mine) {
      if (army.charge) continue;
      let nearest = null, bestDistance = Infinity;
      for (const enemy of enemies) { const distance = Math.hypot(enemy.x - army.x, enemy.y - army.y); if (distance < bestDistance) { bestDistance = distance; nearest = enemy; } }
      if (nearest && bestDistance < C.OPEN_CHARGE_RANGE && orderCycle % 3 === 0) send(player, { type: 'charge', unit: army.id });
      else if (army.entrenched && orderCycle % 6 === 0) send(player, { type: 'entrench', unit: army.id });     // climb out and go on
      else if (!army.order || orderCycle % 5 === 0) send(player, nearest ? { type: 'orderMove', unit: army.id, x: nearest.x, y: nearest.y } : { type: 'orderMove', unit: army.id, x: enemyEdge, y: army.y });
    }
    if (copy.points[player.side] >= Sim.COSTS.army && !Sim.cantBuy(copy, player.side, 'army')) send(player, { type: 'buy', item: 'army' });
    else if (copy.points[player.side] >= Sim.COSTS.gun && !Sim.cantBuy(copy, player.side, 'gun')) send(player, { type: 'buy', item: 'gun' });
    for (const gun of copy.guns) if (gun.alive && gun.side === player.side && !gun.order && gun.state === 'limbered') send(player, { type: 'gunMove', unit: gun.id, x: player.side === 0 ? C.W / 2 - 500 : C.W / 2 + 500, y: gun.y, deploy: true });
  };
  const startedAt = Date.now();
  let lastReport = 0, reloaded = false;
  const eastToken = (await guest.waitFor(message => message.type === 'joined')).token;
  while (!players.every(player => player.end) && players[0].copy.time < MAX_GAME_SECONDS) {
    players.forEach(command); orderCycle++;
    await sleep(1000);
    if (!reloaded && players[0].copy.time > RELOAD_AT) {
      // The east page reloads: its old connection goes, a new one takes the seat back and starts a new copy.
      reloaded = true;
      const east = players[1], timeBefore = east.copy.time;
      east.client.close();
      const again = new Client(port, 'east again');
      await again.hello(VERSION, 'East');
      east.client = again; east.copy = null; listen(east);
      again.send({ type: 'rejoin', code: joined.code, tokens: [eastToken], takeOver: true });
      const restart = await again.waitFor(message => message.type === 'start', 5000);
      await sleep(500);
      check(restart.rejoined && restart.seat === 1 && east.copy && east.copy.time >= timeBefore && east.copy.armies.some(army => army.side === 1 && army.alive && army.dots.length),
        'the east page reloads at game time ' + timeBefore.toFixed(0) + ' s, takes its seat back and its new copy is whole again');
    }
    if (Date.now() - lastReport > 30000) {
      lastReport = Date.now();
      const strength = players.map(player => player.copy.armies.filter(army => army.alive && army.side === player.side).reduce((total, army) => total + army.dots.length, 0));
      console.log('  game time ' + players[0].copy.time.toFixed(0) + ' s, men (dots) west ' + strength[0] + ' east ' + strength[1] + ', views ' + players[0].views + '/' + players[1].views);
    }
    if (Date.now() - startedAt > 20 * 60 * 1000) break;
  }
  await sleep(1500);
  const wall = (Date.now() - startedAt) / 1000;
  console.log('  stopped at game time ' + players[0].copy.time.toFixed(0) + ' s after ' + wall.toFixed(0) + ' s; winner ' + (players[0].end ? players[0].end.winner : 'none yet'));
  for (const player of players) {
    check(player.problems.length === 0, 'side ' + player.side + ': ' + player.views + ' views laid over its own copy with no NaN, no crash, nothing it may not know' + (player.problems.length ? ' (' + player.problems.slice(0, 3).join('; ') + ')' : ''));
    check(player.okOrders > 20, 'side ' + player.side + ' gave orders from its copy alone: ' + player.okOrders + ' carried out, ' + player.refused + ' refused');
    check(player.maxSeen > 0, 'side ' + player.side + ' saw enemy armies through its fog (at most ' + player.maxSeen + ' at once)');
  }
  const ended = players.every(player => player.end);
  check(ended || players[0].copy.time >= MAX_GAME_SECONDS * 0.95, 'the match ran to its end or the time limit (game time ' + players[0].copy.time.toFixed(0) + ' s)');
  if (ended) {
    const end = players[0].end;
    check(end.winner === 0 || end.winner === 1 || end.winner === -1, 'the end names the winner (' + end.winner + ')');
    check(end.stats && end.stats.lost && end.stats.lost.length === 2, 'the end carries the battle stats');
    for (const player of players) {
      // With the fog lifted the copy holds every enemy unit still standing (none, when this side won by destroying them).
      const Sim = player.rules.Sim, enemy = 1 - player.side, enemyArmies = player.copy.armies.filter(army => army.side === enemy && army.alive).length;
      const lifted = player.copy.winner === player.side ? Sim.strength(player.copy, enemy) === 0 : enemyArmies > 0;
      check(player.copy.winner === end.winner && lifted, 'side ' + player.side + '\'s copy shows the winner and, with the fog lifted, the enemy as it stands (' + enemyArmies + ' armies)');
    }
    console.log('  end message: ' + (players[0].endBytes / 1024).toFixed(1) + ' KB');
  }
  const views = players.reduce((total, player) => total + player.views, 0), raw = players.reduce((total, player) => total + player.rawBytes, 0);
  const sampledRaw = players.reduce((total, player) => total + player.rawSampled, 0), deflated = players.reduce((total, player) => total + player.deflatedBytes, 0);
  const perView = raw / views, deflatedPerView = perView * deflated / sampledRaw, rate = players[0].viewsPerSecond;
  console.log('\nmeasured: ' + (perView / 1024).toFixed(1) + ' KB a view on average (' + (deflatedPerView / 1024).toFixed(1) + ' KB deflated); at ' + rate + ' views a second, ' +
    (perView * rate / 1024).toFixed(0) + ' KB/s a player (' + (deflatedPerView * rate / 1024).toFixed(0) + ' KB/s deflated)');
  const stats = await getJson(port, '/stats').catch(() => null);
  if (stats && stats.battleNumbers[0]) console.log('server: ' + stats.battleNumbers[0].msPerTick.toFixed(2) + ' ms a tick, ' + stats.battleNumbers[0].msPerView.toFixed(2) + ' ms a view');
  host.close(); players[1].client.close();
}

main();
