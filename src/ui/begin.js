// FILE ui/begin.js : opens the UI module: screen state, selection, and starting a new game.
/* ============================================================
   DRAWING AND CONTROLS — reads the simulation, never changes
   its rules. Swap this section to change how the game looks.
   ============================================================ */
(() => {
  const C = Sim.C;
  const $ = id => document.getElementById(id);
  const canvas = $('map'), ctx = canvas.getContext('2d');
  const COLOURS = { field: '#8fae66', grid: 'rgba(28,48,18,0.08)', edge: '#4f6a34', side: ['#1d4f91', '#a82e25'], ally: ['#3d78c2', '#cf5247'], dead: ['#5d6b80', '#86605a'], trench: '#4a3a22', sel: '#f2c230' };
  const SPEEDS = [0.5, 1, 2, 4];
  const HINT = document.getElementById('hint').textContent;

  // A battle's map comes from its seed: the same seed always makes the same map. ?seed=123 in the address opens
  // the new-battle screen on that map (handy for testing and sharing a map); new-game.js picks and saves seeds.
  // The page never reads the battle itself. `battle` is the real one, touched only by the main loop (the computer
  // and Sim.step) and by sending orders; `sim`, which everything on screen reads, is the fogged view of it for
  // mySide (Sim.viewFor), laid over this page's own copy of the map (Sim.applyView). It holds only what that side
  // may know, exactly as a network game's server will send it. ?wire=1 sends every view through JSON first.
  let sim, battle, ai, mapSeed = 0, viewMemory = {}, viewAt = -1;
  const overWire = new URLSearchParams(location.search).get('wire') === '1';
  // Who is playing at this screen: the seat they command and the side that seat fights for. Single player
  // is seat 0 on side 0 (west, blue); the computer plays side 1. What is seen (fog, points, the side's plans) goes
  // by mySide; what may be ordered goes by mySeat (mine()): in a network game a side can have several commanders,
  // each with their own units, and a teammate's units are seen (shared sight) but not ordered (allied()).
  // In single player the side follows the nation picked (ui/nations.js, pickedSide): Germany on the Western Front
  // fights from the east, against the computer in the west.
  let mySeat = 0, mySide = 0;
  // A spectator: nothing can be ordered, and mySide is the side watched. In a network game mySeat is null; in a
  // computer-vs-computer battle on this page (ui/watch.js) the computer plays both sides and watchAi is the one
  // playing the side watched (ai plays the other).
  let watching = false;
  let watchComputers = false, watchAi = null, watchWholeMap = true, watchNations = null;
  const enemySide = () => 1 - mySide;
  // A unit this screen commands: its own seat's. A teammate's is on our side but not ours to order.
  const mine = unit => !!unit && !watching && unit.side === mySide && Sim.seatOf(sim, unit) === mySeat;
  const allied = unit => !!unit && unit.side === mySide && !mine(unit);
  // Points this screen may spend: its own purse when each commander has their own, else the side's.
  const myPoints = () => watching ? sim.points[mySide] || 0 : Sim.pointsFor(sim, mySide, mySeat);
  // Who commands a teammate's unit, by the name of their seat (or "the computer").
  function commanderName(unit) {
    if (watchComputers) return 'Computer';
    const seat = lobbyRoom && lobbyRoom.seats ? lobbyRoom.seats.find(entry => entry.seat === Sim.seatOf(sim, unit)) : null;
    return seat ? (seat.kind === 'computer' ? 'Computer' : seat.name || 'Ally') : 'Ally';
  }
  // Whose units the text at this screen calls "your". A spectator commands nothing, so the side watched is named
  // ("the west's 2nd Army"); in co-op a teammate's unit is theirs ("Anna's 4th Army"), and what happens to the whole
  // side is "our" (multiplayer playtest, 12-14).
  const sideWord = side => side === 0 ? 'west' : 'east';
  const sharedSide = () => !watching && !!sim && Array.isArray(sim.seats) && sim.seats.filter(seat => seat.side === mySide).length > 1;
  // Co-op: "your" in a text written for the whole side is our side's ("lost to us", "our column"), or the teammate's
  // when it names their unit ("halted short of your infantry (Brian's 3rd Army ahead)"); still "your" for your own.
  function forTeam(text) {
    if (!sharedSide()) return text;
    const ours = [...sim.armies, ...sim.guns, ...sim.planes].filter(unit => unit.side === mySide && unit.seat != null).sort((first, second) => second.name.length - first.name.length);
    return text.replace(/\b([Yy])our (?=(.*))/g, (match, letter, after) => {
      const unit = ours.find(candidate => after.startsWith(candidate.name));
      if (unit) return allied(unit) ? commanderName(unit) + '\'s ' : match;
      return (letter === 'Y' ? 'Our ' : 'our ');
    }).replace(/\b(to|by|for|from|at|on) you\b/g, '$1 us');
  }
  // The two columns of a table of both sides: "You" and "Enemy", or for a spectator the sides by name.
  const youEnemyHeads = () => watching ? '<th>' + (mySide === 0 ? 'West' : 'East') + '</th><th>' + (mySide === 0 ? 'East' : 'West') + '</th>' : (sharedSide() ? '<th>Our side</th><th>Enemy</th>' : '<th>You</th><th>Enemy</th>');
  // A text written for the commander of the side ("your 2nd Army", "lost to you") as a spectator of that side reads it.
  // The enemy of the side watched is named too: "Enemy 3rd Army" is "The east's 3rd Army", "lost to the enemy" is
  // "lost to the east" (playtest of 0.11.1).
  const ENEMY_AS_NOUN = /^(?: (?:has|have|is|are|was|were|and|or|but|in|on|at|to)\b|[,.:;)]|$)/;
  function forSpectator(text) {
    if (!watching) return text;
    const side = sideWord(mySide), other = sideWord(1 - mySide);
    text = text.replace(/\b(?:[Tt]he |[Aa]n )?([Ee])nemy('s)?\b/g, (match, letter, possessive, offset, whole) => {
      const after = whole.slice(offset + match.length);
      return (letter === 'E' && !/^[Tt]he |^[Aa]n /.test(match) ? 'The ' : 'the ') + other + (possessive || !ENEMY_AS_NOUN.test(after) ? '\'s' : '');
    });
    return text.replace(/\b(to|by|for|from) you\b/g, '$1 the ' + side).replace(/\byour\b/g, 'the ' + side + '\'s').replace(/\bYour\b/g, 'The ' + side + '\'s')
      .replace(/\byou\b/g, 'the ' + side).replace(/\bYou\b/g, 'The ' + side)
      .replace(/\b([Tt]he (?:west|east))'s side\b/g, '$1');     // "The east's side has lost the bridge" (playtest of 0.11.2)
  }
  // A network game (ui/lobby.js): the server runs the battle and sends this page its side's views. Then there is no
  // `battle` and no computer here at all; the page only draws the views and sends orders to the server.
  let networkGame = false;
  // Every order the player gives goes through Sim.command in this seat's name, as a network game's will. The view is
  // laid again at once, so what the order changed (a new march, a job queued) shows straight away; a unit or plan the
  // order returns is handed back as the page's own copy of it.
  // answer (optional): called with that same result. In single player it is called at once, before sendOrder returns;
  // in a network game the order goes to the server, sendOrder returns NETWORK_ORDER (taken as "done" by callers that
  // count refusals) and answer is called when the server's ack comes back (ui/lobby.js, sendNetworkOrder).
  function sendOrder(type, unit, fields, answer) {
    const order = Object.assign({ type, unit: unit ? unit.id : undefined }, fields);
    if (watching) return false;                            // a spectator orders nothing
    if (networkGame) { sendNetworkOrder(order, unit, answer); return NETWORK_ORDER; }
    const result = shownResult(Sim.command(battle, mySeat, order));
    if (answer) answer(result);
    return result;
  }
  function shownResult(result) {
    if (!result) return result;
    refreshShown(true);
    if (result.plan && result.plan.id != null) return Object.assign({}, result, { plan: sim.plans.find(plan => plan.id === result.plan.id) || null });
    if (typeof result === 'object' && result.id != null) return [...sim.armies, ...sim.guns, ...sim.planes].find(other => other.id === result.id) || result;
    return result;
  }
  // Lay the side's view of the battle over the page's copy of the map (only when the battle has moved on, unless forced).
  function refreshShown(force) {
    if (!battle || (!force && battle.time === viewAt && sim.time === battle.time)) return;
    const view = Sim.viewFor(battle, mySide, viewMemory);
    Sim.applyView(sim, overWire ? JSON.parse(JSON.stringify(view)) : view);
    viewAt = battle.time;
  }
  let speedIndex = 1, paused = true, started = false, showEnemyNumbers = false;
  let selected = new Set();
  let inspected = null;          // id of an enemy army the player clicked to look at
  let armed = null;              // 'dig' | 'draw' | 'fallback' | ...: what the next click or drag on the map will do
  const cam = { x: C.W / 2, y: C.H / 2, scale: 1 };
  let viewWidth = 0, viewHeight = 0, pixelRatio = 1;
  const toasts = [];
  let eventCursor = 0;
  const queue = new Map();       // army id -> stops still to march through after its current order (Shift + right click)
  const groups = new Map();      // number key -> ids saved with Shift + number
  let lastGroup = { n: 0, t: 0 };
  const markers = [];            // click feedback drawn on the map for a moment: move, attack, dig, stop, refused
  const attackOrders = new WeakSet();   // orders that were given by right clicking an enemy
  const logItems = [];           // the battle log, newest last
  const alerts = new Map();      // 'id:kind' -> time the warning was last logged

  // network: { seat, side, seats, points, front, month } for a network game (the server runs it), else a battle against the computer
  // here. seat null: watching side `side`.
  function newGame(seed, network) {
    if (networkGame && !network) leaveNetworkGame();
    analyticsNewGame();       // a single-player battle left unfinished is reported as abandoned (ui/analytics.js)
    mapSeed = seed;
    if (network) {
      // No battle on this page: only the map, laid over with this side's view of the start (the same the server's first
      // view will be), so nothing of the enemy shows before the server's views come in.
      networkGame = true; mySeat = network.seat; mySide = network.side; watching = network.seat == null;
      watchComputers = false; watchAi = null; watchNations = null;
      battle = null; ai = null; viewMemory = {}; viewAt = -1;
      sim = Sim.create(mapSeed, { seats: network.seats, points: network.points, front: network.front, month: network.month });
      Sim.applyView(sim, JSON.parse(JSON.stringify(Sim.viewFor(sim, mySide, {}))));
    } else {
      watching = watchComputers;
      const setup = battleSetup();       // the front and month picked (or the room's, behind the Play a friend card)
      battle = Sim.create(mapSeed, setup);
      ai = AI.create(battle, enemySide());
      watchAi = watching ? AI.create(battle, mySide) : null;     // computer vs computer: the side watched is the computer's too
      sim = Sim.create(mapSeed, setup); viewMemory = { seeAll: watching && watchWholeMap }; viewAt = -1;
      refreshShown(true);
    }
    selected.clear(); inspected = null; eventCursor = 0; toasts.length = 0;
    vision = null; visionAt = -1; spottedIds.clear(); ruinsSeen.clear(); townPaths.clear(); smoke.length = 0; smokeTime = 0; drag = null; if (armed) arm(null);
    queue.clear(); groups.clear(); ghosts.clear(); spottedBefore = new Map(); markers.length = 0; logItems.length = 0; alerts.clear(); rosterEls.clear();
    if ($('roster')) { $('roster').innerHTML = ''; delete $('roster').dataset.order; } if ($('log')) $('log').innerHTML = '';
    $('end').hidden = true; draft = null; reportsSeen = 0; trackSeen.clear(); reportHide = 0; if ($('planReport')) $('planReport').hidden = true;
    buildTerrain();
    fit(); refreshPanel(); refreshBar(); refreshMapSeed(); refreshNations();
    if (!networkGame) refreshWatchPrompt();
  }

