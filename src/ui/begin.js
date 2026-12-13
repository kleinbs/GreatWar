// FILE ui/begin.js : opens the UI module: screen state, selection, and starting a new game.
/* ============================================================
   DRAWING AND CONTROLS — reads the simulation, never changes
   its rules. Swap this section to change how the game looks.
   ============================================================ */
(() => {
  const C = Sim.C;
  const $ = id => document.getElementById(id);
  const canvas = $('map'), ctx = canvas.getContext('2d');
  const COLOURS = { field: '#8fae66', grid: 'rgba(28,48,18,0.08)', edge: '#4f6a34', side: ['#1d4f91', '#a82e25'], dead: ['#5d6b80', '#86605a'], trench: '#4a3a22', sel: '#f2c230' };
  const SPEEDS = [0.5, 1, 2, 4];
  const HINT = document.getElementById('hint').textContent;

  // A battle's map comes from its seed: the same seed always makes the same map. ?seed=123 in the address opens
  // the new-battle screen on that map (handy for testing and sharing a map); new-game.js picks and saves seeds.
  let sim, ai, mapSeed = 0;
  // Who is playing at this screen: the seat they command and the side that seat fights for. Single player
  // is seat 0 on side 0 (west, blue); the computer plays side 1. Everything "mine" on screen goes by mySide.
  // ?side=1 in the address plays the east (red) side instead, against the computer in the west: a test of
  // everything that goes by mySide, ahead of network play.
  let mySeat = 0, mySide = 0;
  if (new URLSearchParams(location.search).get('side') === '1') { mySeat = 1; mySide = 1; }
  const enemySide = () => 1 - mySide;
  // Every order the player gives goes through Sim.command in this seat's name, as a network game's will.
  const sendOrder = (type, unit, fields) => Sim.command(sim, mySeat, Object.assign({ type, unit: unit ? unit.id : undefined }, fields));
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

  function newGame(seed) {
    mapSeed = seed;
    sim = Sim.create(mapSeed);
    ai = AI.create(sim, enemySide());
    selected.clear(); inspected = null; eventCursor = 0; toasts.length = 0;
    vision = null; visionAt = -1; spottedIds.clear(); lastSeen.clear(); townSeen.clear(); ruinsSeen.clear(); townPaths.clear(); workSeen.clear(); laneSeen.clear(); breakSeen.clear(); smoke.length = 0; smokeTime = 0; drag = null; if (armed) arm(null);
    queue.clear(); groups.clear(); ghosts.clear(); spottedBefore = new Set(); markers.length = 0; logItems.length = 0; alerts.clear(); rosterEls.clear();
    if ($('roster')) { $('roster').innerHTML = ''; delete $('roster').dataset.order; } if ($('log')) $('log').innerHTML = '';
    $('end').hidden = true; draft = null; reportsSeen = 0; trackSeen.clear(); reportHide = 0; if ($('planReport')) $('planReport').hidden = true;
    buildTerrain();
    fit(); refreshPanel(); refreshBar(); refreshMapSeed();
  }

