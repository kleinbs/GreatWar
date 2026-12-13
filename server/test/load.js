// Load measurement: several rooms, each a computer against a computer at 1x, for a minute. Reports the server's
// CPU use, milliseconds a tick, and the bytes a second each player would be sent (the server builds every seat's
// view as if a person sat there: MEASURE_COMPUTER_VIEWS=1).
//   cd server && node test/load.js [rooms] [seconds]       e.g. node test/load.js 4 60
const fs = require('fs'), path = require('path');
const { startServer, getJson, Client, sleep } = require('./helpers');

const VERSION = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'VERSION'), 'utf8').trim();
const roomCount = +process.argv[2] || 4, seconds = +process.argv[3] || 60;

async function main() {
  const server = await startServer({ MEASURE_COMPUTER_VIEWS: '1', COUNTDOWN_SECONDS: '0', LOG_EVERY_SECONDS: '100000', MAX_CONNECTIONS_PER_IP: '100' });
  const hosts = [];
  for (let i = 0; i < roomCount; i++) {
    const host = new Client(server.port, 'host ' + i);
    await host.hello(VERSION, 'Host ' + i);
    host.send({ type: 'create', name: 'Host ' + i, settings: { seed: 100 + i, speed: 1, opponent: 'computer' } });
    await host.waitFor(message => message.type === 'joined');
    host.send({ type: 'seat', seat: 0, kind: 'computer' });       // the host steps out: both seats are the computer's
    await host.waitFor(message => message.type === 'lobby' && message.seats.every(seat => seat.kind === 'computer'));
    host.send({ type: 'ready', ready: true });
    await host.waitFor(message => message.type === 'start', 3000);
    hosts.push(host);
  }
  console.log(roomCount + ' rooms started (two computer seats each, 1x); warming up 5 s');
  await sleep(5000);
  const first = await getJson(server.port, '/stats'), firstAt = Date.now();
  await sleep(seconds * 1000);
  const last = await getJson(server.port, '/stats'), wall = (Date.now() - firstAt) / 1000;
  const cpu = (last.cpuSeconds - first.cpuSeconds) / wall * 100;
  console.log('\nover ' + wall.toFixed(0) + ' s: server CPU ' + cpu.toFixed(1) + '% of one core, memory ' + last.memoryMB.toFixed(0) + ' MB');
  last.battleNumbers.forEach((numbers, i) => console.log('  room ' + (i + 1) + ': game time ' + numbers.gameTime.toFixed(0) + ' s, ' + numbers.msPerTick.toFixed(2) + ' ms a tick (worst ' + numbers.worstTickMs.toFixed(1) + '), view ' +
    (numbers.viewBytes / 1024).toFixed(1) + ' KB (' + (numbers.deflatedViewBytes / 1024).toFixed(1) + ' KB deflated) built in ' + numbers.msPerView.toFixed(2) + ' ms, ' +
    (numbers.bytesPerSecondPerPlayer / 1024).toFixed(1) + ' KB/s a player before deflate (~' + (numbers.bytesPerSecondPerPlayer * numbers.deflatedViewBytes / numbers.viewBytes / 1024).toFixed(1) + ' KB/s deflated)' +
    (numbers.droppedTicks ? ', ' + numbers.droppedTicks + ' ticks dropped' : '')));
  const average = key => last.battleNumbers.reduce((total, numbers) => total + numbers[key], 0) / Math.max(1, last.battleNumbers.length);
  console.log('average: ' + average('msPerTick').toFixed(2) + ' ms a tick, ' + (average('bytesPerSecondPerPlayer') / 1024).toFixed(1) + ' KB/s a player before deflate');
  const ok = last.battleNumbers.length === roomCount && last.battleNumbers.every(numbers => numbers.gameTime > seconds * 0.9 && Number.isFinite(numbers.msPerTick));
  for (const host of hosts) host.close();
  server.child.kill();
  console.log(ok ? 'every room kept up' : 'SOME ROOM FELL BEHIND OR STOPPED');
  process.exit(ok ? 0 : 1);
}
main().catch(problem => { console.error(problem); process.exit(1); });
