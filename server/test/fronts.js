// (12-19) Fronts and months in a room: the host's front, month and nations are kept, put right when they do not fit,
// and sent in the lobby and the start, so each page makes the same map as the server.
//   cd server && node test/fronts.js
const fs = require('fs'), path = require('path');
const { startServer, Client } = require('./helpers');

const VERSION = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'VERSION'), 'utf8').trim();
const failures = [];
const check = (ok, what) => { console.log((ok ? '  ok    ' : '  FAIL  ') + what); if (!ok) failures.push(what); };

(async () => {
  const server = await startServer();
  try {
    const host = new Client(server.port, 'host');
    await host.hello(VERSION, 'Anna');
    let from = host.messages.length;
    host.send({ type: 'create', name: 'Anna', settings: { seed: 5, speed: 1, front: 'eastern', month: 1, nations: ['germany', 'russia'] } });
    let lobby = await host.waitFor(message => message.type === 'lobby', 5000, from);
    check(lobby.front === 'eastern' && lobby.month === 1 && lobby.nations.join() === 'germany,russia', 'a room keeps the front, month and nations it was made with (' + lobby.front + ', ' + lobby.month + ', ' + lobby.nations + ')');
    const settings = async message => { from = host.messages.length; host.send(Object.assign({ type: 'settings' }, message)); return host.waitFor(answer => answer.type === 'lobby', 5000, from); };
    lobby = await settings({ nations: ['russia', 'germany'] });
    check(lobby.nations.join() === 'germany,russia', 'a pair on the wrong sides of the front is ignored');
    lobby = await settings({ nations: ['austria', 'russia'] });
    check(lobby.nations.join() === 'austria,russia', 'Austria-Hungary against Russia on the Eastern Front');
    lobby = await settings({ front: 'western' });
    check(lobby.front === 'western' && lobby.nations.join() === 'britain,germany' && lobby.month === 1, 'a new front brings its usual pair and keeps the month (' + lobby.nations + ')');
    lobby = await settings({ front: 'western', nations: ['france', 'germany'] });
    check(lobby.nations.join() === 'france,germany', 'front and nations together');
    lobby = await settings({ month: 13 });
    check(lobby.month === 1, 'a month that is no month is ignored (' + lobby.month + ')');
    lobby = await settings({ month: 11, front: 'nowhere' });
    check(lobby.month === 11 && lobby.front === 'western', 'an unknown front is put right (' + lobby.front + ')');
    host.close();
  } finally { server.child.kill(); }
  console.log(failures.length ? failures.length + ' failed' : 'all passed');
  process.exit(failures.length ? 1 : 0);
})().catch(problem => { console.error(problem); process.exit(1); });
