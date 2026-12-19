// The match rules of a network battle, through the real server with its timers shortened: pauses (a number each,
// a longest pause, who may end one), speed changes asked for mid-match (accepted, declined, lapsed), a player who
// drops (the battle waits, then the computer takes the seat), coming back with the rejoin token (the seat is handed
// back and the next view is whole), a reload mid-match, tokens that are not yours, claiming the win after a long
// absence, the end shown to a player who comes back after it, and a server restart losing the room.
// Exits non-zero if anything failed.
//   cd server && node test/match-rules.js           (about 40 seconds; SHOW_SERVER_LOG=1 to watch the server)
const fs = require('fs'), path = require('path');
const { startServer, Client, sleep } = require('./helpers');
const { loadRules } = require('../game-code');

const VERSION = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'VERSION'), 'utf8').trim();
// Shortened rules (seconds): the real ones are 60, 15, 20, 60 and 300.
const RULES = { PAUSES_PER_PLAYER: '3', PAUSE_SECONDS: '3', PAUSE_ENDABLE_AFTER_SECONDS: '1', SPEED_PROPOSAL_SECONDS: '2', DROP_WAIT_SECONDS: '2', CLAIM_WIN_AFTER_SECONDS: '6' };
const failures = [];
const check = (ok, what) => { console.log((ok ? '  ok    ' : '  FAIL  ') + what); if (!ok) failures.push(what); };

async function main() {
  let server = await startServer(Object.assign({ COUNTDOWN_SECONDS: '1' }, RULES));
  let finished = false;
  const watch = child => child.on('exit', code => { if (!finished && child === server.child) check(false, 'server process stayed up (exited ' + code + ')'); });
  watch(server.child);
  try {
    const kept = await run(server.port);
    console.log('\na server restart');
    finished = true;
    const stopped = new Promise(resolve => server.child.once('exit', resolve));
    server.child.kill(); await stopped; finished = false;
    check(kept.host.closed || await kept.host.waitForClose(3000), 'the page\'s connection closes when the server stops');
    const told = kept.host.messages.find(message => message.type === 'closed');
    check(told && /restarted/.test(told.why), 'before it stops, the server tells the page the battle is lost (' + (told && told.why) + ')');
    server = await startServer(Object.assign({ COUNTDOWN_SECONDS: '1' }, RULES)); watch(server.child);
    const back = new Client(server.port, 'after restart');
    await back.hello(VERSION, 'Brian');
    back.send({ type: 'rejoin', code: kept.code, tokens: [kept.hostToken], takeOver: true });
    const answer = await back.waitFor(message => message.type === 'error' || message.type === 'joined');
    check(answer.type === 'error' && answer.code === 'no-room' && /restarted/.test(answer.message), 'after a restart the battle is gone, and rejoining says so (' + answer.code + ': ' + answer.message + ')');
    back.close();
  } catch (problem) {
    check(false, 'test ran to the end (' + (problem && problem.stack || problem) + ')');
  }
  finished = true;
  server.child.kill();
  console.log(failures.length ? '\n' + failures.length + ' FAILED' : '\nall passed');
  process.exit(failures.length ? 1 : 0);
}

// A player with a copy of the map that every view is laid over, as the page does.
function follow(client, seed) {
  const player = { client, Sim: loadRules().Sim, views: 0, firstView: null, problems: [] };
  player.copy = player.Sim.create(seed, { front: player.Sim.DEFAULT_FRONT });   // a room made with no front is on the default front
  client.onMessage = message => {
    if (message.type !== 'view') return;
    if (!player.firstView) player.firstView = message.view;
    player.views++;
    try { player.Sim.applyView(player.copy, message.view); } catch (problem) { player.problems.push(problem.message); }
  };
  // Views that came before this, from the start message on, go over the copy first, in order.
  const startAt = client.messages.map(message => message.type).lastIndexOf('start');
  for (const message of client.messages.slice(Math.max(0, startAt))) client.onMessage(message);
  return player;
}
const ownArmies = (player, side) => player.copy.armies.filter(army => army.side === side && army.alive);
Client.prototype.waitForClose = function (ms) { return new Promise(resolve => { const started = Date.now(); const poll = () => this.closed ? resolve(true) : Date.now() - started > ms ? resolve(false) : setTimeout(poll, 50); poll(); }); };
const next = (client, type, ms = 5000, match = () => true) => client.waitFor(message => message.type === type && match(message), ms, client.messages.length);
const timeOf = player => player.copy.time;

async function run(port) {
  const host = new Client(port, 'host'), guest = new Client(port, 'guest');
  await host.hello(VERSION, 'Brian'); await guest.hello(VERSION, 'Anna');
  host.send({ type: 'create', name: 'Brian', settings: { seed: 5, speed: 1 } });
  const hostJoined = await host.waitFor(message => message.type === 'joined');
  guest.send({ type: 'join', code: hostJoined.code, name: 'Anna' });
  const guestJoined = await guest.waitFor(message => message.type === 'joined');
  await host.waitFor(message => message.type === 'lobby' && message.seats.every(seat => seat.kind === 'person'));
  host.send({ type: 'ready', ready: true }); guest.send({ type: 'ready', ready: true });
  const [hostStart] = await Promise.all([host.waitFor(message => message.type === 'start', 4000), guest.waitFor(message => message.type === 'start', 4000)]);
  check(hostStart.rules && hostStart.rules.pauses === 3 && hostStart.rules.pauseSeconds === 3 && hostStart.match && hostStart.match.pausesLeft.join() === '3,3', 'the start tells the match rules and the pauses each has (' + JSON.stringify(hostStart.rules) + ')');
  const west = follow(host, 5); let east = follow(guest, 5);
  await sleep(1200);

  console.log('\npauses');
  guest.send({ type: 'pause', paused: true });
  const paused = await next(host, 'paused');
  check(paused.paused && paused.by === 'Anna' && paused.reason === 'player' && paused.match.pausesLeft.join() === '3,2' && paused.match.pause.endsIn === 3, 'Anna pauses: both are told who, for how long, and the pauses left (' + JSON.stringify(paused.match.pause) + ')');
  host.send({ type: 'pause', paused: false });
  const tooSoon = await next(host, 'error');
  check(tooSoon.code === 'too-soon', 'the other player cannot end the pause at once (' + tooSoon.message + ')');
  host.send({ type: 'order', id: 1, order: { type: 'halt', unit: ownArmies(west, 0)[0].id } });
  check((await next(host, 'ack')).why === 'The battle is paused', 'orders while paused are refused');
  guest.send({ type: 'pause', paused: true });
  check((await next(guest, 'error')).code === 'paused', 'pausing a paused battle is refused');
  await sleep(1100);
  host.send({ type: 'pause', paused: false });
  const resumed = await next(guest, 'paused');
  check(resumed.paused === false && resumed.by === 'Brian', 'once the pause is old enough the other player may end it');
  host.send({ type: 'pause', paused: true });
  await next(host, 'paused');
  const ranOut = await next(guest, 'paused', 5000, message => message.paused === false);
  check(ranOut.paused === false && ranOut.reason === 'time', 'a pause ends by itself when its time runs out');
  for (let i = 0; i < 2; i++) {
    guest.send({ type: 'pause', paused: true }); await next(guest, 'paused', 5000, message => message.paused);
    guest.send({ type: 'pause', paused: false }); await next(guest, 'paused', 5000, message => !message.paused);
  }
  guest.send({ type: 'pause', paused: true });
  const noMore = await next(guest, 'error');
  check(noMore.code === 'no-pauses' && noMore.match.pausesLeft.join() === '2,0', 'the fourth pause is refused (' + noMore.message + ')');

  console.log('\nspeed');
  host.send({ type: 'speed', speed: 1 });
  check((await next(host, 'error')).code === 'same-speed', 'asking for the speed it already runs at is refused');
  host.send({ type: 'speed', speed: 2 });
  const proposal = await next(guest, 'speedProposal');
  check(proposal.speed === 2 && proposal.by === 'Brian' && proposal.match.proposal.endsIn === 2, 'the other player is asked (2x, by Brian)');
  host.send({ type: 'speed', speed: 4 });
  check((await next(host, 'error')).code === 'proposal-open', 'a second request while one is open is refused');
  guest.send({ type: 'speedAnswer', accept: true });
  const changed = await next(host, 'speedChanged');
  check(changed.speed === 2 && changed.match.speed === 2 && changed.viewsPerSecond === 6, 'accepted by everyone: the speed changes (2x, ' + changed.viewsPerSecond + ' views a second)');
  let before = timeOf(west); await sleep(2000);
  const rate = (timeOf(west) - before) / 2;
  check(rate > 1.6 && rate < 2.4, 'the battle runs at the new speed (' + rate.toFixed(2) + ' game seconds a second)');
  guest.send({ type: 'speed', speed: 4 });
  await next(host, 'speedProposal');
  host.send({ type: 'speedAnswer', accept: false });
  const declined = await next(guest, 'speedProposalEnded');
  check(declined.outcome === 'declined' && declined.by === 'Brian' && declined.match.speed === 2, 'declined: the speed stays');
  guest.send({ type: 'speed', speed: 0.5 });
  await next(host, 'speedProposal');
  const lapsed = await next(guest, 'speedProposalEnded', 4000);
  check(lapsed.outcome === 'lapsed' && lapsed.match.speed === 2, 'no answer in time: the request lapses');

  console.log('\na reload mid-match');
  const intruder = new Client(port, 'intruder');
  await intruder.hello(VERSION, 'Eve');
  intruder.send({ type: 'rejoin', code: hostJoined.code, tokens: ['not-a-real-token-at-all-xx'] });
  check((await intruder.waitFor(message => message.type === 'error')).code === 'bad-token', 'a made-up token is refused');
  intruder.send({ type: 'rejoin', code: hostJoined.code, tokens: [guestJoined.token] });
  check((await next(intruder, 'error')).code === 'in-use', 'a real token whose player is still connected is refused (without takeOver)');
  intruder.close();
  // Another room, whose token is no good in this one.
  const other = new Client(port, 'other');
  await other.hello(VERSION, 'Other');
  other.send({ type: 'create', name: 'Other' });
  const otherJoined = await other.waitFor(message => message.type === 'joined');
  const thief = new Client(port, 'thief');
  await thief.hello(VERSION, 'Thief');
  thief.send({ type: 'rejoin', code: hostJoined.code, tokens: [otherJoined.token], takeOver: true });
  check((await thief.waitFor(message => message.type === 'error')).code === 'bad-token', 'another room\'s token is refused');
  thief.close(); other.close();

  // The guest's page reloads: a new connection takes the seat with its token before the server saw the old one go.
  const reloaded = new Client(port, 'guest reloaded');
  await reloaded.hello(VERSION, 'Anna');
  reloaded.send({ type: 'rejoin', code: hostJoined.code, tokens: [guestJoined.token], takeOver: true });
  const rejoined = await reloaded.waitFor(message => message.type === 'joined');
  const restart = await reloaded.waitFor(message => message.type === 'start');
  check(rejoined.rejoined && rejoined.player === guestJoined.player && restart.rejoined && restart.seat === 1 && restart.side === 1 && restart.match.speed === 2, 'the reloaded page gets its seat back (seat 1, east, speed 2)');
  await sleep(300);
  check(guest.closed, 'the old connection is let go');
  east = follow(reloaded, 5);
  await sleep(500);
  const whole = east.firstView;
  check(whole && !(whole.same && whole.same.length) && whole.armies.every(army => !army.same) && ownArmies(east, 1).length > 0 && ownArmies(east, 1).every(army => army.dots.length > 0),
    'its next view is whole: nothing left out as already known, its own armies with all their men (' + (whole ? whole.armies.length + ' armies' : 'no view') + ')');

  console.log('\na drop, the wait, the computer');
  let fromHost = host.messages.length;
  reloaded.close();
  const left = await host.waitFor(message => message.type === 'seatLeft', 3000, fromHost);
  check(left.seat === 1 && left.name === 'Anna' && left.match.paused && left.match.missing[0].takeOverIn === 2 && left.match.pausesLeft.join() === '2,0', 'Brian is told Anna is missing; the battle waits for her, using up nobody\'s pauses');
  await sleep(300);
  const waitingAt = timeOf(west);
  host.send({ type: 'pause', paused: false });
  check((await next(host, 'error')).code === 'waiting', 'the wait cannot be ended by the other player');
  const takenOver = await host.waitFor(message => message.type === 'takenOver', 4000, fromHost);
  check(takenOver.seat === 1 && takenOver.match.paused === false && takenOver.match.missing[0].computer, 'after the wait the computer takes Anna\'s seat and the battle goes on');
  check(Math.abs(timeOf(west) - waitingAt) < 0.2, 'the clock stood still during the wait');
  await sleep(1200);
  check(timeOf(west) > waitingAt + 1, 'the clock runs again with the computer in the seat');
  host.send({ type: 'claimWin' });
  check((await next(host, 'error')).code === 'cannot-claim', 'the win cannot be claimed before the long absence');

  console.log('\ncoming back');
  const returning = new Client(port, 'guest returns');
  await returning.hello(VERSION, 'Anna');
  fromHost = host.messages.length;
  returning.send({ type: 'rejoin', code: hostJoined.code, tokens: [hostJoined.token + 'x', guestJoined.token] });
  await returning.waitFor(message => message.type === 'start');
  east = follow(returning, 5);
  const back = await host.waitFor(message => message.type === 'seatBack', 3000, fromHost);
  check(back.seat === 1 && back.fromComputer === true && back.match.missing.length === 0, 'Anna comes back by the invite link: the computer hands her seat back');
  await sleep(600);
  check(east.firstView && !(east.firstView.same && east.firstView.same.length) && ownArmies(east, 1).length > 0, 'her next view is whole');
  check(east.problems.length === 0 && west.problems.length === 0, 'both copies take every view without a problem');

  console.log('\nthe long absence');
  fromHost = host.messages.length;
  returning.close();
  await host.waitFor(message => message.type === 'takenOver', 4000, fromHost);
  const claimable = await host.waitFor(message => message.type === 'claimable', 8000, fromHost);
  check(claimable.seat === 1 && claimable.match.missing[0].claimable, 'after the long absence Brian may claim the win');
  host.send({ type: 'claimWin' });
  const end = await host.waitFor(message => message.type === 'end', 3000, fromHost);
  check(end.winner === 0 && end.claimed && end.claimed.by === 'Brian' && end.claimed.absent === 'Anna', 'claimed: the battle ends as the west\'s win (' + JSON.stringify(end.claimed) + ')');
  check(end.stats && end.stats.lost && end.reveal && end.reveal.length === 2, 'the end carries the stats and the reveal');
  west.Sim.applyView(west.copy, end.reveal[0]);
  check(west.copy.winner === 0 && ownArmies(west, 1).length > 0, 'the reveal lifts the fog for the winner (' + ownArmies(west, 1).length + ' enemy armies shown)');

  console.log('\nthe end, for a player who comes back after it');
  const late = new Client(port, 'guest after the end');
  await late.hello(VERSION, 'Anna');
  late.send({ type: 'rejoin', code: hostJoined.code, tokens: [guestJoined.token] });
  const lateStart = await late.waitFor(message => message.type === 'start');
  const lateEnd = await late.waitFor(message => message.type === 'end');
  const lateCopy = loadRules().Sim; const copy = lateCopy.create(5);
  lateCopy.applyView(copy, lateEnd.reveal[1]);
  check(lateStart.over && lateEnd.winner === 0 && lateEnd.claimed && copy.armies.some(army => army.side === 0 && army.alive) && copy.armies.some(army => army.side === 1 && army.alive),
    'Anna, back after the end, gets the start again and the whole reveal: both sides\' armies (' + copy.armies.length + ')');
  late.close();
  return { host, code: hostJoined.code, hostToken: hostJoined.token };
}

main();
