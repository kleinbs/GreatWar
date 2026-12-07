/* ============================================================
   SIMULATION — game rules only. No DOM, no canvas, no drawing.
   The renderer and the computer opponent read this state and
   send commands through Sim.orderMove / Sim.entrench / Sim.halt.
   ============================================================ */
const Sim = (() => {
  // Every number here is a tuning knob.
  const C = {
    W: 3200, H: 2000,          // map size in world units
    MEN_PER_DOT: 10,
    MAX_ARMY: 420,             // every army shares this maximum strength, in dots
    REINF_EVERY: 30,           // seconds between reinforcement convoys
    REINF_DOTS: 20,            // each army gets up to this many dots (200 troops) per convoy
    ROADS: 3,                  // most supply roads a battle can have (each battle has 1 to this many)
    INTERCEPT: 45,             // reinforcements on the march that come this close to an enemy formation are destroyed
    ROAD_BLOCK: 70,            // an enemy formation this close to a road is sitting on it
    COL_ABREAST: 5,            // dots side by side in a marching column
    COL_LAT: 6, COL_RANK: 7,   // spacing inside a column
    DOT_SP: 7,                 // natural spacing between dots in a battle line
    LINE_DEPTH: 35,            // how deep a battle line is
    MAX_STRETCH: 2.5,          // how far a small army can stretch its line to match a bigger one
    CONTACT: 260,              // an enemy this close makes a column deploy
    FIRE: 300,                 // firing range
    RELEASE: 300,              // beyond this an army counts as out of contact
    MIN_GAP: 90,               // lines advancing on the enemy stop this far away
    FIRE_K: 0.010,             // casualties per second inflicted by each firing dot
    COLUMN_FIRE: 0.12,         // a column fights at this fraction of its strength
    COLUMN_VULN: 1.5,          // extra losses when caught in column
    ENTRENCH_DEF: 0.12,        // entrenched armies take this fraction of losses from the front
    FLANK_TAKEN: 1.6,          // extra losses when fired on from the flank or rear
    FLANK_DEALT: 0.5,          // an army firing out to its flank fires at half strength
    FLANK_COS: Math.cos(70 * Math.PI / 180),
    REAR_COS: Math.cos(120 * Math.PI / 180),  // fire from further round than this comes from behind
    REAR_TAKEN: 3.0,           // losses multiplier when hit from the rear: no cover of any kind helps
    REAR_DEALT: 0.25,          // an army shooting at an enemy behind it fires at a quarter strength
    REAR_MELEE: 2.0,           // chargers coming in from behind a line: extra losses for the defenders
    DIG_TIME: 14, UNDIG_TIME: 5,
    REFACE_AFTER: 3,           // seconds of fire from behind before a trench with no enemy in front is turned round (Brian 12-06) ...
    REFACE_DIG: 0.6,           // ... starting this far dug, so it takes about 6 s
    TRENCH_DEPTH: 21,          // entrenched armies thin out into a longer, shallower line
    LINK_RANGE: 380,           // deployed lines this close to a friendly line slide over to stand beside it
    STANDOFF: 200,             // a trench bends forward until it is this far from the enemy in front of it
    TRENCH_GAP: 120,           // a new trench keeps this far from a friendly one, so two never cover the same stretch
    CLEAR: 100,                // trenches and lines keep at least this far from any enemy formation
    CHARGE_SPEED: 0.7,         // chargers cross open ground at this share of march speed
    SUPPORT_RANGE: 520,        // an idle line steps forward to help when an enemy this close is shooting
    CHARGE_EXPOSED: 2.6,       // losses multiplier while crossing open ground in a charge
    CHARGE_MELEE: 1.2,         // losses multiplier once the chargers are at the enemy trench
    CHARGE_SHARE: 0.5,         // share of an army that goes over the top; the rest holds the line
    TRENCH_BITE: 0.25,         // every charge that reaches a trench knocks this much off it, win or lose
    TRENCH_WAVE: 20,           // charges that arrive within this many seconds of each other count as one for wrecking the trench
    TRENCH_FLOOR: 0.4,         // a trench cannot be wrecked below this
    TRENCH_REST: 45,           // seconds after the last charge before repair work can start
    TRENCH_REPAIR: 180,        // seconds to rebuild a trench from the floor to whole
    CHARGE_COOLDOWN: 60,       // seconds an army needs to reorganise before it can go over the top again
    CHARGE_WRECKED: 1.5,       // losses multiplier crossing to a trench wrecked to the floor (CHARGE_EXPOSED against a whole one)
    MELEE_FRONT: 0.75,         // only this many chargers per defender can get at a trench at once
    MELEE_INTACT: 0.5,         // defenders' losses to chargers at a whole trench (a wrecked one gives CHARGE_DEFENDER)
    OWN_LINE: 110,             // reinforcements this close to their own army's line are safe from interception
    AUTO_DIG: 8,               // seconds a line with no orders shoots at a trench from the open before it digs in itself
    GRIND: 0.0025,             // share of an army lost each second with every road cut (scaled by the share cut)
    CHARGE_DEFENDER: 1.1,     // defenders hit by chargers at their line lose their cover but keep a small edge
    CHARGE_RETREAT: 1.6,       // losses multiplier while falling back
    CHARGE_BREAK: 0.30,        // charge morale hits zero at this share of casualties
    CHARGE_RANGE: 700,         // furthest enemy an army can be sent over the top against
    CHARGE_SUPPORT: 0.25,      // an army firing on chargers who are storming someone else's trench fires at this share of its strength
    CHARGE_REACH: 55,          // chargers stop this close to the enemy line
    TRENCH_BREAK: 0.2,        // defenders who lose this share of their men while chargers are in their trench are driven out of it
    ROUT_FIRE: 0.4,            // a disordered army (see DISORDER) fires at this share of its strength
    SUPP_HIT: 0.2,            // every shell burst among an army's men pins it down this much more (0 = steady, 1 = fully pinned)
    SUPP_DECAY: 12,            // seconds for that to wear off to about a third once the shelling stops
    SUPP_FIRE: 0.8,            // a fully pinned army fires this much less
    ROAD_SPEED: 1.6,           // a column marching along a road moves this much faster
    ROAD_WIDTH: 26,            // a column this close to a road is on it
    UPHILL: 420,               // how hard a climb slows an army: speed is divided by 1 + UPHILL x the slope
    NAV: 40,                   // size of the squares armies plan their routes on
    HILLS: 3,                  // hills on each half of the map (the other half mirrors them, so neither side is favoured)
    HILL_RANGE: 0.3,           // extra firing range for an army a full hill above its target
    HILL_DEF: 0.4,             // share of losses spared an army a full hill above whoever is shooting at it
    HILL_DUG: 1.6,             // both hill bonuses are multiplied by this for an army dug in on the height
    ROAD_APART: 150,           // roads keep this far from each other, except where they cross
    HILL_HOLD: 0.3,            // a stretch of trench dug this high up does not bend forward off the height
    ROAD_HILL: 0.22,           // roads keep below this height, so they wind round the foot of a hill
    SHAPE_CLEAR: 70,           // a trench the player shapes by hand may come this close to an enemy formation, no closer
    SHAPE_MAX: 2.5,            // a hand-shaped trench can be stretched to this many times its proper length
    MAX_BEND: 900,             // furthest a trench can bow forward or back from its straight line
    JOIN_RANGE: 260,           // entrenching this close to the open end of a friendly trench extends that trench

    // Artillery. Points are earned by killing enemy troops and spent on guns. All of these are first guesses.
    GUN_POINT: 1,              // points earned for every enemy dot (10 troops) killed, by any means but short supply
    GUN_COST: 200,             // points a battery costs (2,000 enemy troops killed)
    GUN_MAX: 8,                // most batteries a side can have on the field at once
    GUN_HP: 100,               // a battery's health
    GUN_SPEED: 24,             // march speed of a limbered battery (a 3,000 army marches about 41)
    GUN_SETUP: 15,             // seconds to unlimber and lay the guns before they can fire
    GUN_TEARDOWN: 25,          // seconds to limber up again before the battery can move
    GUN_RANGE: 1200,           // furthest a battery can fire
    GUN_MIN: 220,              // closest it can fire: anything nearer is too close for the guns
    GUN_RELOAD: 6,             // seconds between shells
    GUN_SCATTER: 30,           // inaccuracy: shells land this far off on average, plus GUN_SCATTER_K x the range
    GUN_SCATTER_K: 0.11,
    GUN_SHELL_SPEED: 650,      // world units a second a shell flies (it lands a second or two after firing)
    GUN_BLAST: 45,             // radius of a shell burst
    GUN_KILL_OPEN: 0.35,       // chance a man in the burst is hit, standing in a line in the open
    GUN_KILL_COLUMN: 0.5,      // ... marching in column
    GUN_KILL_DUG: 0.06,        // ... in a whole trench
    GUN_KILL_WRECKED: 0.14,    // ... in a trench wrecked to the floor
    GUN_TRENCH: 0.012,         // every burst on a trench knocks this off it (and holds up repairs, like a charge)
    GUN_SHELL_DMG: 45,         // damage to a battery at the centre of a burst (half that at the edge)
    GUN_RIFLE: 0.04,           // damage per second to a battery from each enemy dot firing on it from rifle range
    GUN_OVERRUN: 45,           // enemy infantry this close to a battery overruns it
    GUN_CLEAR: 80,             // a battery on the march stops this far short of an enemy formation
    GUN_WORN: 0.4,             // a battery shot to pieces fires at this share of its full rate (and scatters 60% wider)
    GUN_ZERO_TIME: 90,         // seconds deployed in one place for the gunners to range in fully
    GUN_ZERO_GAIN: 0.5,        // fully ranged in, shells scatter this much less (half as far off)
    GUN_AMMO: 30,              // shells a battery can hold
    GUN_AMMO_RATE: 0.2,        // shells a second the supply roads bring up with every road open: a bit more than it fires (used by the forecast)
    // Shell convoys (Brian 12-06): wagons bring the shells up from the base. All first guesses.
    CONVOY_EVERY: 30,          // seconds between convoys to each battery, while it has room for more shells
    CONVOY_LOAD: 6,            // shells a convoy carries with every road open (6 every 30 s = GUN_AMMO_RATE); fewer as roads are cut, double with the railway
    CONVOY_SPEED: 70,          // march speed of a convoy (a limbered battery does 24, a fresh army about 41)
    TRACK_WEAR: 8,             // convoys passing a square this many times wear a dirt track into it
    TRACK_FULL: 20,            // ... and this many make it a well-worn track
    TRACK_SPEED: 1.2,          // anything moving along a worn track goes this much faster (roads 1.6)

    // The store. Prices in points (a point for every 10 enemy troops killed). First guesses.
    COST_ARMY: 600,            // a replacement army of 3,000 troops
    COST_SCOUT: 120,
    COST_FIGHTER: 180,
    ARMY_LIMIT: 8,             // most armies a side can have in the field (Brian 12-06: start with 4, build up to 8)
    PLANE_MAX: 4,              // most aircraft a side can have, in the air or at the airfield
    ROAD_PLAN: 2.4,            // marches are planned as if roads were this much faster, so armies keep to the roads

    // Fog of war: how far each kind of unit can see.
    VIS_ARMY: 650,
    VIS_GUN: 450,
    VIS_SCOUT: 950,
    VIS_FIGHTER: 475,          // half a scout's
    VIS_ROAD: 170,             // an army on a road sees this far either side of it, all the way back to its base
    VIS_CELL: 20,
    WOOD_HIDE: 0.35,           // woods at least this thick hide what is in them (Brian 12-06) ...
    VIS_WOOD_ARMY: 250,        // ... from all but units this close: an army or a battery ...
    VIS_WOOD_AIR: 400,         // ... or an aircraft overhead. Men firing, or guns firing, give themselves away at full sight

    // Aircraft.
    SCOUT: { hp: 60, speed: 150, turn: 1.3, range: 120, dps: 2.5, arc: -1 },      // pot shots in any direction
    FIGHTER: { hp: 80, speed: 190, turn: 1.9, range: 170, dps: 14, arc: 0.85 },  // must point at its target
    ORBIT: 220,                // radius aircraft circle at once they reach where they were sent
    PLANE_LOW: 0.35,           // below this share of health an aircraft heads home on its own
    PLANE_REPAIR: 20,          // seconds at the airfield to repair from nothing to full

    // Tiredness. Stamina runs from 1 (fresh) to 0 (exhausted). All first guesses.
    TIRE_OPEN: 150,            // seconds of fighting in the open, outside a trench, to go from fresh to exhausted
    TIRE_CHARGE: 70,           // ... of charging: crossing, fighting at the enemy line, falling back (the half left behind tires with them)
    TIRE_STORMED: 110,         // ... of having chargers at or coming at your trench
    REST_TRENCH: 150,          // seconds sitting in a trench, not charged and not pinned, to recover from exhausted to fresh
    REST_IDLE: 240,            // ... out of the fighting altogether, in the open or on the march
    TIRED_FIRE: 0.4,           // an exhausted army fires this much less

    // Forests (Brian 2026-12-06). All numbers first guesses.
    FORESTS: 3,                // forest patches on each half of the map (mirrored, like the hills)
    FOREST_ST: 20,             // size of the squares the forest is kept in
    FOREST_SLOW: 1.6,          // speed is divided by 1 + this x forest thickness (full forest: 38% speed). Roads stay clear
    FOREST_COVER: 0.55,        // an army in the open in full forest takes this much less rifle fire
    FOREST_DUG: 0.6,           // ... dug in there, this much less on top of the trench (very high defence)
    FOREST_COLUMN: 0.3,        // ... a column marching through it, this much less
    FOREST_SHELL_COVER: 0.5,   // shells kill this much less among trees, at full thickness
    FOREST_SHELL: 0.07,        // a shell burst strips this much thickness at its centre, less towards the edge
    FOREST_CLEAR: 70,          // forests keep this far from roads, the railway, towns and depots

    // The railway and the towns. All first guesses.
    DEPOTS: 3,                 // rail depots along the line. Whoever holds more of them than the enemy runs the railway
    DEPOT_HOLD: 150,           // an army this close to a depot, with no enemy as close, holds it
    RAIL_BONUS: 2,             // reinforcements and shells are multiplied by this for a side that holds the railway with a clear run to a map edge
    TRAIN_TIME: 14,            // seconds a supply train takes to run in before each reinforcement
    TOWN_HOLD: 170,            // an army this close to a town, with no enemy as close, holds it
    TOWN_POINTS: 12,           // points each town pays its holder with every reinforcement (every 30 s)
    VIS_TOWN: 260,             // a town you hold sees this far

    // Old trenches, wire and bunkers. All first guesses.
    WORKS_MAX: 60,             // abandoned trenches kept on the map (the oldest goes first)
    REOCCUPY: 90,              // an army told to dig in this close to an old trench moves into it instead
    REOCCUPY_DIG: 0.75,        // ... and starts with this share of the digging already done
    COST_WIRE: 100,            // points to wire the front of one army's trench
    COST_BUNKER: 200,          // points to build bunkers in one army's trench
    WIRE_DEPTH: 130,           // chargers are in the wire for this far in front of the trench
    WIRE_SLOW: 0.6,            // whole wire slows them by this share of their speed
    WIRE_SHELL: 0.04,          // every shell burst on the trench cuts this much of its wire
    WIRE_CHARGE: 0.34,         // every charge that reaches the trench tramples this much of it
    BUNKER_SHELL: 0.4,         // shells kill this share as many men in a trench with bunkers, and pin them half as much

    // Retreat and disorder. All first guesses but ROUT_CONTROL, which is Brian's.
    ROUT_CONTROL: 30,          // seconds a retreating army takes no orders
    ROUT_NEAR: 250,            // ... or until it is this close to where it is running to
    ROUT_COVER: 0.35,          // a running army is a poor target: it takes this share of rifle fire and shell hits
    DISORDER: 75,              // seconds from the moment it ran that an army stays disordered
    DISORDER_TAKEN: 1.5,       // a disordered army that has stopped running takes this much more from rifle fire

    SPOT_RADIUS: 300,          // a scout this close to where a battery is firing spots for it
    SPOT_GAIN: 2.3,            // spotted shells land this many times closer (130% more accurate)

    // A trench is as strong as it is well manned. First guesses.
    THIN_SLACK: 1.25,          // a trench up to this many times its proper length (for the men in it) is at full strength
    THIN_FLOOR: 0.35,          // the weakest a stretched trench gets, as a share of full strength
    THIN_OK: 0.85, THIN_WEAK: 0.6,   // strength shown green at or above the first, yellow down to the second, red below

 // Planned offensives (plan of 2026-12-06). All first guesses.
    PLAN_HURRICANE: 30, PLAN_STANDARD: 75, PLAN_LONG: 150,   // seconds of barrage before zero hour
    PLAN_MIN: 45,              // shortest countdown from confirming a plan to zero hour
    PLAN_WAIT: 120,            // seconds between one offensive ending and the next being confirmed ...
    PLAN_WAIT_WON: 60,         // ... after one that succeeded
    PLAN_BIG: 6,               // a side with this many armies can run PLAN_MAX_BIG offensives at once (1 otherwise)
    PLAN_MAX_BIG: 2,
    PLAN_MOVE_MAX: 120,        // guns still not up after this long: the barrage opens with those that are
    PLAN_STRETCH: 900,         // widest stretch of trench an offensive can aim at
    PLAN_ASSAULT_MAX: 3,       // most assault armies in one offensive
    PLAN_FOLLOW: 900,          // a follow-up army must be this close to the target
    PLAN_REST: 0.5,            // an assault army needs at least this much stamina
    PLAN_DRUMFIRE: 0.5,        // reward: during the barrage plan guns reload in this share of the time (3 s, not 6)
    PLAN_SURPRISE: 1.5,        // reward: pinning per burst is multiplied by this for the first PLAN_SURPRISE_TIME s of a barrage ...
    PLAN_SURPRISE_TIME: 20,
    PLAN_SURPRISE_QUIET: 60,   // ... on defenders not shelled for this long before it opened
    PLAN_BREAK: 0.38,          // reward: a rehearsed assault breaks off at this share of losses (30% otherwise)
    PLAN_LIFT: 150,            // at zero hour most guns lift this far behind the trench
    PLAN_LIFT_AT: 120,         // the guns kept on the trench lift when the chargers are this close to it
    PLAN_EXPLOIT: 75,          // seconds of exploitation after a trench is taken
    PLAN_HOLD_RELOAD: 3,       // a held barrage fires this many times slower
    PLAN_CONC_GUNS: 3,         // warning: this many enemy batteries landing shells on one army ...
    PLAN_CONC_WINDOW: 20,      // ... each within this many seconds ...
    PLAN_CONC_TIME: 10,        // ... kept up for this long; or
    PLAN_WARN_GUNS: 2,         // warning: this many batteries landing PLAN_WARN_HITS shells on one army ...
    PLAN_WARN_HITS: 5,
    PLAN_WARN_WINDOW: 10,      // ... within this many seconds
    PLAN_COVER: 1.5,           // forecast: a whole, unpinned trench makes the defenders count this much more again
    PLAN_ODDS_K: 1,            // forecast tuning: the forecast score is scaled by this ...
    PLAN_EVEN: 1.2, PLAN_GOOD: 2.4,   // ... and called poor below the first, even below the second, good above

    BREAK_FRAC: 0.12,          // an army breaks when it falls to this share of its starting strength
    LINE_TURN: 0.2,            // radians per second a deployed line can wheel
    LINE_ADV: 0.4,             // a deployed line advances at this share of march speed
    WIDTH_RATE: 30,
    MAX_CORPSES: 1400
  };

  const ordinal = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');

  function rng(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s + 0x6D2B79F5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Bigger armies march slower (logistics), smaller ones faster.
  const speedOf = n => 14 + 11000 / (n + 100);
  const naturalWidth = n => n * C.DOT_SP * C.DOT_SP / C.LINE_DEPTH;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);

  // Every field an army has, for a formation of n dots (the dots themselves are added by the caller).
  function blankArmy(sim, side, n, name, x, y, heading) {
    return {
      id: sim.nextId++, side, n0: n, name,
      x, y, heading, facing: heading, mode: 'column', width: naturalWidth(n), depth: C.LINE_DEPTH, bend: null, pin: null,
      order: null, withdraw: false, trail: [],
      dig: 0, digging: false, entrenched: false, leaving: 0,
      near: null, nearDist: Infinity, nearPt: null,
      charge: null, lost: 0, trench: 1, det: null, parent: null, grindAcc: 0,
      formed: 1, firing: false, flanked: false, pending: 0, dmgAcc: 0,
      alive: true, body: [], ranks: [], dots: [], ai: {}
    };
  }
  function makeArmy(sim, side, n, x, y, heading) {
    const a = blankArmy(sim, side, n, ordinal(++sim.armyCount[side]) + ' Army', x, y, heading);
    // Straight trail behind the head so the column starts fully formed.
    const len = Math.ceil(n / C.COL_ABREAST) * C.COL_RANK + 20;
    for (let d = len; d > 0; d -= 5) a.trail.push({ x: x - Math.cos(heading) * d, y: y - Math.sin(heading) * d });
    for (let i = 0; i < n; i++) a.dots.push({ x: 0, y: 0, jx: sim.rand() - 0.5, jy: sim.rand() - 0.5 });
    computeRanks(a);
    for (let i = 0; i < n; i++) { const s = columnSlot(a, i); a.dots[i].x = s.x; a.dots[i].y = s.y; }
    sim.armies.push(a);
    return a;
  }

  // Put a column on a road, its head `d` in from its own map edge and its tail strung out back along the road
  // (off the map if need be: it marches on). An army that starts off the map is given a short march in.
  function putOnRoad(sim, a, r, d) {
    const sg = a.side === 0 ? 1 : -1, X = v => a.side === 0 ? v : C.W - v;
    const hx = X(d), len = Math.ceil(a.dots.length / C.COL_ABREAST) * C.COL_RANK + 20;
    a.x = hx; a.y = roadY(r, hx);
    a.heading = a.facing = Math.atan2(roadY(r, hx + sg * 10) - roadY(r, hx), sg * 10);
    a.trail = [];
    for (let t = len; t > 0; t -= 5) { const x = hx - sg * t; a.trail.push({ x, y: roadY(r, x) }); }
    computeRanks(a);
    for (let i = 0; i < a.dots.length; i++) { const p = columnSlot(a, i); if (p) { a.dots[i].x = p.x; a.dots[i].y = p.y; } }
    if (d < 200) { a.entering = true; const x = X(320); a.order = { x, y: roadY(r, x), entrench: false, path: [{ x, y: roadY(r, x) }] }; }
  }

  function create(seed) {
    const sim = {
      C, time: 0, armies: [], corpses: [], events: [], nextId: 1, winner: null,
      roads: [], nextReinf: C.REINF_EVERY, roadsOpen: [C.ROADS, C.ROADS],
      rand: rng(seed || 1),
      guns: [], shells: [], impacts: [], points: [0, 0], gunsBought: [0, 0], gunKills: [0, 0],
      planes: [], planesBought: [0, 0], armyCount: [0, 0], armiesBought: [0, 0], works: [], nextWork: 1,
      plans: [], planEnd: [-999, -999], planWon: [false, false], reports: [], convoys: []
    };
    const sizes = [300, 300, 300, 300];       // every army starts at 3,000 troops
    const ys = [0.2, 0.42, 0.62, 0.82];
    const order = [0, 1, 2, 3];
    const shuffle = arr => { for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(sim.rand() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; };
    const py = shuffle(order.slice()), ey = shuffle(order.slice());
    sizes.forEach((n, i) => makeArmy(sim, 0, n, 620 + sim.rand() * 120, C.H * ys[py[i]], 0));
    sizes.forEach((n, i) => makeArmy(sim, 1, n, C.W - 620 - sim.rand() * 120, C.H * ys[ey[i]], Math.PI));
    makeHills(sim);
    // One to three supply roads a battle. Each comes on at a random point of the west edge and leaves
    // at a random point of the east edge, kept apart from the other roads at both ends.
    const nRoads = 1 + Math.floor(sim.rand() * C.ROADS);
    const spots = () => { for (;;) { const ys = []; for (let i = 0; i < nRoads; i++) ys.push(180 + sim.rand() * (C.H - 360)); ys.sort((p, q) => p - q); if (ys.every((y, i) => !i || y - ys[i - 1] >= 320)) return ys; } };
    const west = spots(), east = shuffle(spots());
    for (let i = 0; i < nRoads; i++) sim.roads.push({ y0: west[i], y1: east[i], cut: [false, false] });
    sim.roadsOpen = [nRoads, nRoads];
    for (const r of sim.roads) layRoad(sim, r);                // each one keeps clear of those laid before it
    buildNav(sim);
    sim.track = { st: C.NAV, nx: sim.nav.nx, ny: sim.nav.ny, w: new Float32Array(sim.nav.nx * sim.nav.ny), dx: new Float32Array(sim.nav.nx * sim.nav.ny), dy: new Float32Array(sim.nav.nx * sim.nav.ny), cells: [],
      px: new Float32Array(sim.nav.nx * sim.nav.ny), py: new Float32Array(sim.nav.nx * sim.nav.ny), next: new Int32Array(sim.nav.nx * sim.nav.ny).fill(-1) };
    makeRail(sim);
    makeForests(sim);
    // Every army starts on a road, in column, the first ones furthest forward.
    for (const side of [0, 1]) {
      const own = sim.armies.filter(a => a.side === side), per = sim.roads.map(() => 0);
      own.forEach((a, i) => { a.startRoad = i % sim.roads.length; per[a.startRoad]++; });
      const k = sim.roads.map(() => 0);
      for (const a of own) {
        const r = a.startRoad, n = per[r], base = clamp(360 + (n - 1) * 420, 780, 1200);
        putOnRoad(sim, a, sim.roads[r], base - k[r]++ * 420);
      }
    }
    return sim;
  }

  /* ---------- the railway and the towns ---------- */

  // One railway runs from the north edge to the south edge down the middle of the map, in a slow curve.
  // Towns stand where it crosses each road, and one more on a road in each side's half.
  const TOWN_NAMES = ['Vaucourt', 'Saint-Aubry', 'Kesselhof', 'Morlaix', 'Brunnweiler', 'Les Ormes', 'Altmuhl'];
  function makeRail(sim) {
    const cx = C.W * (0.46 + sim.rand() * 0.08), amp = 60 + sim.rand() * 90, ph = sim.rand() * 6.28, pts = [];
    sim.rail = { cx, amp, ph, pts, held: [null, null] };
    sim.depots = [];
    for (let y = 0; y <= C.H; y += 25) pts.push({ x: railX(sim, y), y });
    sim.trains = []; sim.towns = [];
    const names = TOWN_NAMES.slice(), name = () => names.splice(Math.floor(sim.rand() * names.length), 1)[0];
    const add = (x, y, junction) => { if (!sim.towns.some(t => dist(t.x, t.y, x, y) < 380)) sim.towns.push({ id: sim.towns.length, name: name(), x, y, owner: -1, junction: !!junction }); };
    for (const r of sim.roads) {
      // Where this road crosses the track.
      let y = C.H / 2; for (let k = 0; k < 8; k++) y = roadY(r, railX(sim, y));
      if (y > 120 && y < C.H - 120) add(railX(sim, y), y, true);
    }
    // A town well inside each side's half, on the road with the most room.
    const r = sim.roads[Math.floor(sim.rand() * sim.roads.length)], off = C.W * (0.2 + sim.rand() * 0.05);
    add(cx - off - 250, roadY(r, cx - off - 250)); add(cx + off + 250, roadY(r, cx + off + 250));
    // Rail depots, spread along the line: at a junction town's station where one is near, else out in the country.
    const DN = ['North', 'Central', 'South', 'Upper', 'Lower'];
    for (let k = 0; k < C.DEPOTS; k++) {
      let y = C.H * (k + 0.5) / C.DEPOTS + (sim.rand() - 0.5) * 160;
      const town = sim.towns.find(t => t.junction && Math.abs(t.y - y) < C.H / C.DEPOTS / 2 && !sim.depots.some(d => d.town === t.id));
      if (town) y = town.y + 46;
      sim.depots.push({ id: k, name: (town ? town.name : DN[C.DEPOTS === 3 ? k : k % 5]) + ' depot', x: railX(sim, y), y, owner: -1, town: town ? town.id : null });
    }
  }
  function railX(sim, y) { const r = sim.rail; return r.cx + r.amp * Math.sin(y / C.H * Math.PI * 1.5 + r.ph); }
  // Who runs the railway: the side that holds more rail depots than the other. Level, nobody does.
  // A depot, like a town, belongs to the side with an army beside it when the enemy has none there,
  // and stays theirs until it is taken.
  function updateRail(sim) {
    const n = [0, 0];
    for (const d of sim.depots) if (d.owner >= 0) n[d.owner]++;
    const was = sim.rail.owner === undefined ? -1 : sim.rail.owner;
    const now = n[0] > n[1] ? 0 : n[1] > n[0] ? 1 : -1;
    for (const side of [0, 1]) sim.rail.held[side] = now === side ? { depots: sim.depots.filter(d => d.owner === side).length } : null;
    if (now !== was) {
      sim.rail.owner = now;
      if (was >= 0) sim.events.push({ t: sim.time, side: was, text: 'side has lost the railway: reinforcements and shells back to normal', big: true, rail: true });
      if (now >= 0) sim.events.push({ t: sim.time, side: now, text: 'side now runs the railway: reinforcements and shells doubled', big: true, rail: true });
    }
    // Towns change hands when one side has an army there and the other has none.
    for (const t of sim.towns) {
      const near = [false, false];
      for (const a of sim.armies) if (a.alive && !near[a.side]) for (const p of a.body) if (dist(p.x, p.y, t.x, t.y) < C.TOWN_HOLD) { near[a.side] = true; break; }
      const to = near[0] && !near[1] ? 0 : near[1] && !near[0] ? 1 : t.owner;
      if (to !== t.owner) {
        if (t.owner >= 0) sim.events.push({ t: sim.time, side: t.owner, text: 'town of ' + t.name + ' has been lost to the enemy', big: true, x: t.x, y: t.y, town: t.id });
        t.owner = to;
        sim.events.push({ t: sim.time, side: to, text: 'troops have taken the town of ' + t.name, big: true, x: t.x, y: t.y, town: t.id });
      }
    }
    // A depot in a town goes with the town. One out on the line is held the same way as a town.
    for (const t of sim.depots) {
      const near = [false, false];
      if (t.town == null) for (const a of sim.armies) if (a.alive && !near[a.side]) for (const p of a.body) if (dist(p.x, p.y, t.x, t.y) < C.DEPOT_HOLD) { near[a.side] = true; break; }
      let to = near[0] && !near[1] ? 0 : near[1] && !near[0] ? 1 : t.owner;
      if (t.town != null) { to = sim.towns.find(o => o.id === t.town).owner; if (to !== t.owner) { t.owner = to; } continue; }
      if (to !== t.owner) {
        if (t.owner >= 0) sim.events.push({ t: sim.time, side: t.owner, text: t.name + ' has been lost to the enemy', big: true, x: t.x, y: t.y, town: t.id });
        t.owner = to;
        sim.events.push({ t: sim.time, side: to, text: 'troops have taken the ' + t.name, big: true, x: t.x, y: t.y, town: t.id });
      }
    }
  }
  const railBonus = (sim, side) => sim.rail && sim.rail.held[side] ? C.RAIL_BONUS : 1;

  /* ---------- hills ---------- */

  // Each hill is a smooth mound. Height is 0 on the plain and about 1 on a full hilltop.
  function makeHills(sim) {
    sim.hills = [];
    for (let i = 0; i < C.HILLS; i++) {
      const h = { x: 480 + sim.rand() * 1060, y: 230 + sim.rand() * (C.H - 460), rx: 170 + sim.rand() * 160, ry: 130 + sim.rand() * 130, rot: sim.rand() * Math.PI, h: 0.65 + sim.rand() * 0.4 };
      h.c = Math.cos(h.rot); h.s = Math.sin(h.rot);
      sim.hills.push(h, Object.assign({}, h, { x: C.W - h.x, y: C.H - h.y }));
    }
  }
  function heightAt(sim, x, y) {
    let v = 0;
    for (const h of sim.hills) {
      const dx = x - h.x, dy = y - h.y, u = (dx * h.c + dy * h.s) / h.rx, w = (-dx * h.s + dy * h.c) / h.ry, d2 = u * u + w * w;
      if (d2 < 9) v += h.h * Math.exp(-d2);
    }
    return v;
  }
  // How high an army stands: the average along its line, capped at one full hill.
  function armyHeight(sim, a) {
    if (!a.body.length) return 0;
    let v = 0; for (const p of a.body) v += heightAt(sim, p.x, p.y);
    return Math.min(1, v / a.body.length);
  }
  // Height advantage of `a` over `e` (0 to 1), counted for more when `a` is dug in up there.
  const highGround = (a, e) => clamp((a.hgt || 0) - (e.hgt || 0), 0, 1) * (a.entrenched ? C.HILL_DUG : 1);
  const rangeOf = (a, e) => C.FIRE * (1 + C.HILL_RANGE * (e ? highGround(a, e) : 0));

  /* ---------- forests ---------- */

  // The forest is a grid of squares, each with a thickness from 0 (open or shot to stumps) to 1.
  // f.d0 is how thick it grew, f.d how thick it is now; shellfire only ever takes thickness away.
  function makeForests(sim) {
    const st = C.FOREST_ST, nx = Math.ceil(C.W / st), ny = Math.ceil(C.H / st);
    const d = new Float32Array(nx * ny), blobs = [];
    for (let i = 0; i < C.FORESTS; i++) {
      // A few overlapping round clumps make one ragged wood.
      const cx = 380 + sim.rand() * 1100, cy = 160 + sim.rand() * (C.H - 320), n = 3 + Math.floor(sim.rand() * 4), size = 0.7 + sim.rand() * 0.7;
      for (let k = 0; k < n; k++) {
        const b = { x: cx + (sim.rand() - 0.5) * 380 * size, y: cy + (sim.rand() - 0.5) * 260 * size, r: (100 + sim.rand() * 80) * size };
        blobs.push(b, { x: C.W - b.x, y: C.H - b.y, r: b.r });
      }
    }
    const clear = (x, y) => {
      for (const r of sim.roads) if (Math.abs(y - roadY(r, x)) < C.FOREST_CLEAR) return true;
      if (sim.rail && Math.abs(x - railX(sim, y)) < C.FOREST_CLEAR) return true;
      for (const t of sim.towns || []) if (dist(x, y, t.x, t.y) < C.FOREST_CLEAR + 130) return true;
      for (const t of sim.depots || []) if (dist(x, y, t.x, t.y) < C.FOREST_CLEAR + 40) return true;
      return false;
    };
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const x = (i + 0.5) * st, y = (j + 0.5) * st;
      let v = 0;
      for (const b of blobs) { const q = dist(x, y, b.x, b.y) / b.r; if (q < 1.25) v = Math.max(v, 1.25 - q); }
      if (v <= 0 || clear(x, y)) continue;
      // Ragged edges: a little noise, then the thick of the wood.
      v = clamp(v * 2.2 + (Math.sin(x * 0.031 + y * 0.017) * Math.sin(y * 0.027 - x * 0.011)) * 0.35 - 0.15, 0, 1);
      if (v > 0.12) d[j * nx + i] = v;
    }
    sim.forest = { st, nx, ny, d, d0: Float32Array.from(d), ver: 0 };
  }
  // How thick the forest is at (x, y), 0 to 1.
  function forestAt(sim, x, y) {
    const f = sim.forest; if (!f) return 0;
    const i = Math.floor(x / f.st), j = Math.floor(y / f.st);
    return i >= 0 && j >= 0 && i < f.nx && j < f.ny ? f.d[j * f.nx + i] : 0;
  }
  // How deep in the woods an army stands: the average thickness along its line.
  function armyWood(sim, a) {
    if (!a.body.length || !sim.forest) return 0;
    let v = 0; for (const p of a.body) v += forestAt(sim, p.x, p.y);
    return v / a.body.length;
  }
  // Losses an army takes from rifle fire are multiplied by this: trees shelter it, much more when dug in.
  function forestCover(sim, e) {
    const w = e.wood || 0; if (!w) return 1;
    if (e.mode === 'column') return 1 - C.FOREST_COLUMN * w;
    return 1 - (e.entrenched ? C.FOREST_DUG : e.digging && !e.digAt ? C.FOREST_COVER + (C.FOREST_DUG - C.FOREST_COVER) * e.dig * 0.5 : C.FOREST_COVER) * w;
  }
  // A shell burst splinters the trees round it.
  function shellForest(sim, x, y, r) {
    const f = sim.forest; if (!f) return;
    const i0 = Math.max(0, Math.floor((x - r) / f.st)), i1 = Math.min(f.nx - 1, Math.floor((x + r) / f.st));
    const j0 = Math.max(0, Math.floor((y - r) / f.st)), j1 = Math.min(f.ny - 1, Math.floor((y + r) / f.st));
    let hit = false;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = j * f.nx + i; if (f.d[k] <= 0) continue;
      const q = dist(x, y, (i + 0.5) * f.st, (j + 0.5) * f.st) / r; if (q >= 1) continue;
      f.d[k] = Math.max(0, f.d[k] - C.FOREST_SHELL * (1 - 0.6 * q)); hit = true;
    }
    if (hit) f.ver++;
  }

  /* ---------- pace and routes ---------- */

  const onRoad = (sim, x, y) => sim.roads.some(r => Math.abs(y - roadY(r, x)) < C.ROAD_WIDTH);
  // How fast the ground lets an army move in direction (ux, uy): quick along a road (columns only),
  // slow up a slope, normal on the flat and downhill.
  function paceAt(sim, x, y, ux, uy, column) {
    if (column && onRoad(sim, x, y)) return C.ROAD_SPEED;
    const tr = trackPace(sim, x, y);
    const rise = (heightAt(sim, x + ux * 24, y + uy * 24) - heightAt(sim, x, y)) / 24;
    return tr / (1 + Math.max(0, rise) * C.UPHILL) / (1 + C.FOREST_SLOW * forestAt(sim, x + ux * 12, y + uy * 12));
  }
  // How much a dirt track worn in by convoys speeds things up here: 1 where there is none.
  function trackWear(sim, x, y) {
    const t = sim.track; if (!t) return 0;
    const i = Math.floor(x / t.st), j = Math.floor(y / t.st);
    return i >= 0 && j >= 0 && i < t.nx && j < t.ny ? t.w[j * t.nx + i] : 0;
  }
  const trackPace = (sim, x, y) => { const w = trackWear(sim, x, y); return w < C.TRACK_WEAR ? 1 : 1 + (C.TRACK_SPEED - 1) * Math.min(1, 0.5 + 0.5 * (w - C.TRACK_WEAR) / (C.TRACK_FULL - C.TRACK_WEAR)); };
  // The map as squares, each with its height and whether a road runs through it.
  function buildNav(sim) {
    const st = C.NAV, nx = Math.ceil(C.W / st), ny = Math.ceil(C.H / st);
    const H = new Float32Array(nx * ny), road = new Float32Array(nx * ny).fill(-1);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) H[j * nx + i] = heightAt(sim, (i + 0.5) * st, (j + 0.5) * st);
    for (const r of sim.roads) for (let i = 0; i < nx; i++) {
      const y = roadY(r, (i + 0.5) * st), j = clamp(Math.floor(y / st), 0, ny - 1);
      road[j * nx + i] = y;                                   // the exact height of the road in this square
    }
    sim.nav = { st, nx, ny, H, road };
  }
  // Quickest way from (x0, y0) to (x1, y1) over that grid, as a short list of points to march through.
  function route(sim, x0, y0, x1, y1) {
    const { st, nx, ny, H, road } = sim.nav, n = nx * ny;
    const cell = (x, y) => clamp(Math.floor(y / st), 0, ny - 1) * nx + clamp(Math.floor(x / st), 0, nx - 1);
    const s = cell(x0, y0), g = cell(x1, y1);
    if (s === g) return [{ x: x1, y: y1 }];
    // Forest thickness of a route square: the mean of the forest squares inside it.
    const f = sim.forest, woodCell = (i, j) => {
      if (!f) return 0;
      const k = st / f.st; let v = 0;
      for (let b = 0; b < k; b++) for (let a = 0; a < k; a++) { const fi = i * k + a, fj = j * k + b; if (fi < f.nx && fj < f.ny) v += f.d[fj * f.nx + fi]; }
      return v / (k * k);
    };
    const cost = new Float64Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1), heap = [[0, s]];
    cost[s] = 0;
    const push = e => { let i = heap.length; heap.push(e); while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { let m = i; const l = 2 * i + 1, r = l + 1; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    while (heap.length) {
      const [c, u] = pop();
      if (u === g) break;
      if (c > cost[u]) continue;
      const ui = u % nx, uj = (u / nx) | 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const vi = ui + di, vj = uj + dj; if (vi < 0 || vj < 0 || vi >= nx || vj >= ny) continue;
        const v = vj * nx + vi, len = st * (di && dj ? 1.414 : 1);
        const pace = road[u] >= 0 && road[v] >= 0 ? C.ROAD_PLAN : trackPace(sim, (vi + 0.5) * st, (vj + 0.5) * st) / (1 + Math.max(0, (H[v] - H[u]) / len) * C.UPHILL) / (1 + C.FOREST_SLOW * woodCell(vi, vj));
        const nc = c + len / pace;
        if (nc < cost[v]) { cost[v] = nc; prev[v] = u; push([nc, v]); }
      }
    }
    if (prev[g] < 0) return [{ x: x1, y: y1 }];
    const cells = []; for (let u = g; u >= 0; u = prev[u]) cells.push(u); cells.reverse();
    // Squares on a road become points exactly on it, so the column really marches along the road.
    const pts = cells.map(u => { const i = u % nx, j = (u / nx) | 0; return { x: (i + 0.5) * st, y: road[u] >= 0 ? road[u] : (j + 0.5) * st, c: cost[u], road: road[u] >= 0 }; });
    pts[0] = { x: x0, y: y0, c: 0, road: false }; pts[pts.length - 1] = { x: x1, y: y1, c: cost[g], road: false };
    // Straighten: skip ahead to the furthest point that can be reached directly at no real loss of time.
    const paceGrid = (x, y, ux, uy) => {
      const u = cell(x, y);
      if (road[u] >= 0 && Math.abs(y - road[u]) < C.ROAD_WIDTH) return C.ROAD_PLAN;
      return trackPace(sim, x, y) / (1 + Math.max(0, (H[cell(x + ux * st, y + uy * st)] - H[u]) / st) * C.UPHILL) / (1 + C.FOREST_SLOW * forestAt(sim, x, y));
    };
    const direct = (p, q) => {
      const L = dist(p.x, p.y, q.x, q.y), ux = (q.x - p.x) / L, uy = (q.y - p.y) / L; let t = 0;
      for (let d = 0; d < L; d += 30) t += Math.min(30, L - d) / paceGrid(p.x + ux * d, p.y + uy * d, ux, uy);
      return t;
    };
    const out = []; let i = 0;
    while (i < pts.length - 1) {
      let j = i + 1;
      for (const hop of [64, 32, 16, 8, 4, 2]) { const k = Math.min(pts.length - 1, i + hop); if (k > j && direct(pts[i], pts[k]) <= (pts[k].c - pts[i].c) * 1.03 + 2) { j = k; break; } }
      out.push({ x: pts[j].x, y: pts[j].y }); i = j;
    }
    return out;
  }

  /* ---------- supply ---------- */

  // A road runs straight from edge to edge and only bends to go round a hill. It is laid as a row of
  // points: each one that lands on a slope slides downhill, sideways, until the road is back on low ground.
  function layRoad(sim, r) {
    // Cheapest way across, column by column: climbing costs dearly, straying from the straight line a little.
    const N = Math.round(C.W / 40) + 1, M = Math.round(C.H / 20) + 1, j0 = Math.round(r.y0 / 20), j1 = Math.round(r.y1 / 20);
    let cost = new Array(M).fill(Infinity); cost[j0] = 0;
    const from = [];
    for (let i = 1; i < N; i++) {
      const next = new Array(M).fill(Infinity), back = new Array(M).fill(-1);
      for (let j = 3; j < M - 3; j++) {
        const up = Math.max(0, heightAt(sim, i * 40, j * 20) - C.ROAD_HILL);
        let here = 1 + up * 25 + Math.abs(j - (j0 + (j1 - j0) * i / (N - 1))) * 0.03;
        // Two roads may cross, but they do not run side by side as one track.
        for (const o of sim.roads) if (o !== r && o.ys) { const d = Math.abs(j * 20 - o.ys[i]); if (d < C.ROAD_APART) here += 4 * (1 - d / C.ROAD_APART); }
        for (let d = -3; d <= 3; d++) {
          const k = j + d; if (k < 0 || k >= M || cost[k] === Infinity) continue;
          const c = cost[k] + Math.hypot(40, d * 20) / 40 * here;
          if (c < next[j]) { next[j] = c; back[j] = k; }
        }
      }
      from.push(back); cost = next;
    }
    const ys = new Array(N); let j = j1;
    for (let i = N - 1; i >= 0; i--) { ys[i] = j * 20; if (i > 0) j = from[i - 1][j]; }
    for (let pass = 0; pass < 6; pass++) for (let i = 1; i < N - 1; i++) ys[i] = ys[i] * 0.5 + (ys[i - 1] + ys[i + 1]) * 0.25;
    r.ys = ys;
  }
  function roadY(r, x) {
    if (!r.ys) return r.y0;
    const t = clamp(x / 40, 0, r.ys.length - 1), i = Math.min(r.ys.length - 2, Math.floor(t));
    return r.ys[i] + (r.ys[i + 1] - r.ys[i]) * (t - i);
  }

  // Is this road blocked for this army? Yes when an enemy formation sits on the road
  // between the army and its side's map edge, where the off-map supply base is.
  function roadBlocked(sim, r, a) {
    for (const e of sim.armies) if (e.alive && e.side !== a.side && !e.charge) for (const p of e.body) {
      if (Math.abs(p.y - roadY(r, p.x)) < C.ROAD_BLOCK && (a.side === 0 ? p.x < a.x : p.x > a.x)) return true;
    }
    return false;
  }
  // Each army keeps its own list of open roads. A road shows as cut for the side when any army has lost it.
  function updateRoads(sim) {
    for (const r of sim.roads) { r.cut[0] = false; r.cut[1] = false; }
    for (const a of sim.armies) if (a.alive) {
      a.roads = sim.roads.filter(r => { const b = roadBlocked(sim, r, a); if (b) r.cut[a.side] = true; return !b; });
    }
    for (const side of [0, 1]) sim.roadsOpen[side] = sim.roads.filter(r => !r.cut[side]).length;
  }

  // Each convoy brings every army up to REINF_DOTS, scaled down by the share of its roads that are cut.
  function reinforce(sim, side) {
    let total = 0, short = 0;
    for (const a of sim.armies) if (a.alive && a.side === side && !a.parent) {
      const open = a.roads || sim.roads;
      if (open.length < sim.roads.length) short++;
      const per = Math.round(C.REINF_DOTS * railBonus(sim, side) * open.length / sim.roads.length);
      const out = detOf(sim, a);
      const add = Math.min(per, C.MAX_ARMY - a.dots.length - (out ? out.dots.length : 0));
      if (add <= 0) continue;
      let road = open[0];
      for (const r of open) if (Math.abs(roadY(r, a.x) - a.y) < Math.abs(roadY(road, a.x) - a.y)) road = r;
      for (let k = 0; k < add; k++) {
        const x = side === 0 ? 4 - k * 5 : C.W - 4 + k * 5;   // they come up the road in a file
        a.dots.push({ x, y: roadY(road, x), jx: sim.rand() - 0.5, jy: sim.rand() - 0.5, via: road, reinf: true });
      }
      total += add;
    }
    // Towns pay their holder with every convoy.
    const towns = sim.towns.filter(t => t.owner === side).length;
    sim.points[side] += towns * C.TOWN_POINTS;
    if (total || short) sim.events.push({ t: sim.time, side, text: 'reinforcements: +' + (total * C.MEN_PER_DOT) + ' troops' + (railBonus(sim, side) > 1 ? ' (doubled by the railway)' : '') + (short ? ' (' + short + (short === 1 ? ' army has' : ' armies have') + ' roads cut)' : '') });
  }

  function nearOwnLine(a, x, y) {
    const b = a.body;
    for (let i = 0; i < b.length; i++) if (pointSeg(x, y, b[i], b[Math.min(i + 1, b.length - 1)]) < C.OWN_LINE) return true;
    return false;
  }
  // Reinforcements still on their way are helpless: any that run into an enemy formation are destroyed.
  function interceptReinforcements(sim) {
    for (const a of sim.armies) if (a.alive) {
      let lost = 0;
      for (let i = a.dots.length - 1; i >= 0; i--) {
        const d = a.dots[i];
        if (d.reinf && enemyClear(sim, a.side, d.x, d.y, true) < C.INTERCEPT && !nearOwnLine(a, d.x, d.y)) {
          a.dots.splice(i, 1); lost++;
          sim.corpses.push({ x: d.x, y: d.y, side: a.side, t: sim.time });
        }
      }
      if (lost) {
        a.cutOff = (a.cutOff || 0) + lost;
        if (!a.cutOffAt || sim.time - a.cutOffAt > 8) { a.cutOffAt = sim.time; sim.events.push({ t: sim.time, side: a.side, text: 'reinforcements for ' + a.name + ' ran into the enemy and were destroyed' }); }
      }
    }
  }

  /* ---------- formations ---------- */

  // Position of every rank of a column, walking back along the trail the head has travelled.
  function computeRanks(a) {
    const nRanks = Math.ceil(a.dots.length / C.COL_ABREAST);
    const ranks = a.ranks; ranks.length = 0;
    let px = a.x, py = a.y, acc = 0, next = 0;
    let dx = Math.cos(a.heading), dy = Math.sin(a.heading);
    ranks.push({ x: px, y: py, dx, dy });
    next = C.COL_RANK;
    for (let i = a.trail.length - 1; i >= 0 && ranks.length < nRanks; i--) {
      const q = a.trail[i];
      const seg = Math.hypot(px - q.x, py - q.y);
      if (seg < 1e-6) continue;
      const ux = (px - q.x) / seg, uy = (py - q.y) / seg;
      while (acc + seg >= next && ranks.length < nRanks) {
        const t = next - acc;
        ranks.push({ x: px - ux * t, y: py - uy * t, dx: ux, dy: uy });
        next += C.COL_RANK;
      }
      acc += seg; px = q.x; py = q.y;
    }
  }

  function columnSlot(a, i) {
    const r = a.ranks[Math.floor(i / C.COL_ABREAST)];
    if (!r) return null;                       // column has not marched far enough yet: wait
    const d = a.dots[i];
    const lat = ((i % C.COL_ABREAST) - (C.COL_ABREAST - 1) / 2) * C.COL_LAT + d.jx * 2;
    return { x: r.x - r.dy * lat + r.dx * d.jy * 2, y: r.y + r.dx * lat + r.dy * d.jy * 2 };
  }

  // A battle line is a box `width` wide and LINE_DEPTH deep. The same box with fewer
  // dots gives wider gaps, so a stretched army looks visibly thinner.
  function lineGeom(a) {
    const n = Math.max(1, a.dots.length);
    const s = Math.sqrt(a.width * a.depth / n);
    const R = Math.max(1, Math.round(a.depth / s));
    const F = Math.ceil(n / R);
    return { R, F, lat: a.width / F, dep: a.depth / R, fx: Math.cos(a.facing), fy: Math.sin(a.facing) };
  }
  function lineSlot(a, i, g) {
    const d = a.dots[i];
    const file = Math.floor(i / g.R), rank = i % g.R;
    const lat = (file + 0.5) * g.lat - a.width / 2 + d.jx * g.lat * 0.5;
    const dep = (rank + 0.5) * g.dep - a.depth / 2 + d.jy * g.dep * 0.5;
    const fwd = bendAt(a, lat) - dep;
    return { x: a.x - g.fy * lat + g.fx * fwd, y: a.y + g.fx * lat + g.fy * fwd };
  }

  function unTrench(a) { a.depth = C.LINE_DEPTH; a.bend = null; a.pin = null; a.digAt = null; a.redug = false; a.trench = 1; a.clear = null; }

  // Earthworks outlast the men: a trench an army leaves stays on the map, with its wear, wire and bunkers,
  // and either side can move into it later.
  function leaveTrench(sim, a) {
    if (!(a.width > 20)) return;
    sim.works.push({ id: sim.nextWork++, x: a.x, y: a.y, facing: a.facing, width: a.width, bend: a.bend ? a.bend.slice() : null,
      depth: C.TRENCH_DEPTH, trench: a.trench, wire: a.wire || 0, bunker: !!a.bunker, side: a.side, t: sim.time, from: a.id });
    if (sim.works.length > C.WORKS_MAX) sim.works.shift();
    a.wire = 0; a.bunker = false;
  }
  // The old trench nearest a point, if one is close enough to move into.
  function workAt(sim, x, y, reach) {
    let best = null, bd = reach === undefined ? C.REOCCUPY : reach;
    for (const w of sim.works) { const c = segClosest(w, x, y), d = dist(c.x, c.y, x, y); if (d < bd) { bd = d; best = w; } }
    return best;
  }
  // Move into an old trench: its line, shape and works become the army's. If it is too long the army
  // takes the stretch nearest it and the rest stays empty. Wire only guards the side it was strung on.
  function takeWork(sim, a, rec, w, want) {
    const rx = -Math.sin(rec.facing), ry = Math.cos(rec.facing), lat = (a.x - rec.x) * rx + (a.y - rec.y) * ry;
    sim.works.splice(sim.works.indexOf(rec), 1);
    const piece = (from, to) => { const o = { x: rec.x, y: rec.y, facing: rec.facing, width: rec.width, bend: rec.bend ? rec.bend.slice() : null }; cutTrench(o, from, to); return o; };
    let me = rec; const maxW = w * 1.5, W2 = rec.width / 2;
    if (rec.width > maxW) {
      const from = clamp(lat - maxW / 2, -W2, W2 - maxW), to = from + maxW;
      me = piece(from, to);
      if (from + W2 > 80) sim.works.push(Object.assign({}, rec, piece(-W2, from), { id: sim.nextWork++ }));
      if (W2 - to > 80) sim.works.push(Object.assign({}, rec, piece(to, W2), { id: sim.nextWork++ }));
    }
    a.x = me.x; a.y = me.y; a.facing = me.facing; a.width = me.width; a.bend = me.bend ? me.bend.slice() : null; a.pin = null;
    a.trench = rec.trench; a.wire = rec.wire; a.bunker = rec.bunker;
    if (Math.cos(want - a.facing) < 0) { a.facing += Math.PI; if (a.bend) a.bend = a.bend.map(v => -v).reverse(); a.wire = 0; }
  }

  // How long a trench really is, following its bends.
  function trenchLen(g) {
    let L = 0, px = 0, py = 0;
    for (let k = 0; k <= 14; k++) { const s = (k / 14 - 0.5) * g.width, o = bendAt(g, s); if (k) L += Math.hypot(s - px, o - py); px = s; py = o; }
    return L;
  }
  // How well a trench is manned: 1 at its proper length for the men in it (with a little slack), falling
  // as it is stretched. Twice the length, about half the strength. `n` = men, for a trench not yet occupied.
  function trenchHold(g, n) {
    if (n === undefined) { if (!(g.entrenched || g.digging) || !g.dots) return 1; n = g.dots.length; }
    const proper = n * C.DOT_SP * C.DOT_SP / C.TRENCH_DEPTH, L = trenchLen(g);
    return L > 1 ? clamp(C.THIN_SLACK * proper / L, C.THIN_FLOOR, 1) : 1;
  }

  // A trench is not straight: `bend` holds how far forward each control point along the
  // line sits, and the line curves smoothly through them.
  function bendAt(a, lat) {
    const b = a.bend; if (!b) return 0;
    const t = clamp(lat / a.width + 0.5, 0, 1) * (b.length - 1);
    const i = Math.min(b.length - 2, Math.floor(t)), u = t - i;
    const p0 = b[Math.max(0, i - 1)], p1 = b[i], p2 = b[i + 1], p3 = b[Math.min(b.length - 1, i + 2)];
    return 0.5 * (2 * p1 + (p2 - p0) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (3 * p1 - p0 - 3 * p2 + p3) * u * u * u);
  }

  function computeBody(a) {
    const b = a.body; b.length = 0;
    if (a.mode === 'line') {
      const rx = -Math.sin(a.facing), ry = Math.cos(a.facing);
      const N = a.bend ? Math.max(7, a.bend.length) : 7, fx = Math.cos(a.facing), fy = Math.sin(a.facing);
      for (let k = 0; k < N; k++) {
        const lat = (k / (N - 1) - 0.5) * a.width, o = bendAt(a, lat);
        b.push({ x: a.x + rx * lat + fx * o, y: a.y + ry * lat + fy * o });
      }
    } else {
      computeRanks(a);
      for (let k = 0; k < a.ranks.length; k += 6) b.push(a.ranks[k]);
      if (a.ranks.length) b.push(a.ranks[a.ranks.length - 1]);
    }
  }

  function bodyDist(a, b) {
    let best = Infinity, pt = null;
    for (const p of a.body) for (const q of b.body) {
      const d = (p.x - q.x) * (p.x - q.x) + (p.y - q.y) * (p.y - q.y);
      if (d < best) { best = d; pt = q; }
    }
    return { d: Math.sqrt(best), pt };
  }

  const aimPoint = (a, e) => e.mode === 'line' ? e : (a.nearPt || e);

  function desiredWidth(a, e) {
    const nat = naturalWidth(a.dots.length);
    return clamp(Math.max(nat, e && e.dots ? naturalWidth(e.dots.length) : 0), nat, nat * C.MAX_STRETCH);
  }

  /* ---------- changing formation ---------- */

  function deploy(sim, a, e) {
    // Head of the column becomes the centre of the line; the tail fans out to both flanks.
    const left = [], right = [];
    const nR = Math.ceil(a.dots.length / C.COL_ABREAST);
    for (let r = 0; r < nR; r++) {
      const chunk = a.dots.slice(r * C.COL_ABREAST, (r + 1) * C.COL_ABREAST);
      (r % 2 ? right : left).push(chunk);
    }
    a.dots = [].concat(...left.reverse(), ...right);
    if (a.order && a.order.entrench) sim.events.push({ t: sim.time, side: a.side, text: a.name + ' met the enemy and dropped its order to entrench' });
    a.mode = 'line';
    if (e) { const p = aimPoint(a, e); a.facing = Math.atan2(p.y - a.y, p.x - a.x); }
    else a.facing = a.heading;
    a.width = desiredWidth(a, e && a.nearDist < C.RELEASE ? e : null);
    const rally = a.routed != null && sim.time - a.routed < 90 && a.order && a.order.entrench;
    a.order = null; a.withdraw = false; a.trail.length = 0; a.entering = false;
    if (rally) entrench(sim, a);               // a beaten army caught on its way back digs in where it stands
  }

  function toColumn(a) {
    const cx = a.x, cy = a.y;
    a.dots.sort((p, q) => ((p.x - cx) ** 2 + (p.y - cy) ** 2) - ((q.x - cx) ** 2 + (q.y - cy) ** 2));
    a.mode = 'column'; a.trail.length = 0;
    a.digging = false; a.dig = 0; unTrench(a);
    if (a.order) { const w = a.order.path && a.order.path[0] || a.order; a.heading = Math.atan2(w.y - a.y, w.x - a.x); }
  }

  /* ---------- commands (used by both the player and the computer) ---------- */

  // digIn: entrench on arrival. Meeting the enemy on the way cancels it.
  function orderMove(sim, a, x, y, digIn) {
    if (a.rout) return false;                                     // running: it takes no orders
    if (a.alive && a.charge) { fallBack(sim, a); return true; }   // any move order calls the charge off
    if (!a.alive || a.entrenched || a.leaving > 0) return false;
    x = clamp(x, 40, C.W - 40); y = clamp(y, 40, C.H - 40);
    a.order = { x, y, entrench: !!digIn, path: route(sim, a.x, a.y, x, y) }; a.noAutoDig = false; a.chase = null;
    if (a.digging) { a.digging = false; a.dig = 0; unTrench(a); }
    const e = a.near;
    if (e && a.nearDist < C.RELEASE) {
      // Marching away from an enemy in contact = withdrawing in column. Towards = advancing.
      const p = aimPoint(a, e);
      a.withdraw = dist(x, y, p.x, p.y) > dist(a.x, a.y, p.x, p.y);
    } else a.withdraw = false;
    return true;
  }

  function halt(sim, a) { if (a.rout) return; a.order = null; a.withdraw = false; }

  // Toggles: dig in, or climb out of the trenches.
  function entrench(sim, a, exact) {
    if (!a.alive || a.leaving > 0 || a.charge || a.rout) return false;
    if (a.entrenched) { a.leaving = C.UNDIG_TIME; a.noAutoDig = true; return true; }
    if (a.digging) { a.digging = false; a.dig = 0; unTrench(a); a.noAutoDig = true; return true; }
    a.order = null;
    let e = a.near;
    if (!e) e = nearestEnemyAnywhere(sim, a);
    if (a.mode === 'column') deploy(sim, a, e);
    // A trench fronts the enemy the army is in touch with, taken from the nearest point of the enemy's
    // formation. With no enemy near it fronts the enemy's side of the map.
    const facesEnemy = !!(a.near && a.nearDist < 700);
    if (facesEnemy) { const p = a.near.mode === 'line' ? segClosest(a.near, a.x, a.y) : (a.nearPt || a.near); a.facing = Math.atan2(p.y - a.y, p.x - a.x); }
    else a.facing = a.side === 0 ? 0 : Math.PI;
    a.order = null; a.withdraw = false; a.digging = true; a.dig = 0; a.trench = 1;
    a.depth = C.TRENCH_DEPTH; a.bend = null; a.pin = null;
    const w = a.dots.length * C.DOT_SP * C.DOT_SP / C.TRENCH_DEPTH;
    const ox = a.x, oy = a.y;
    // In contact the army digs where it stands. Out of contact it extends a friendly trench whose open
    // end is close (very close for a march-and-dig order, so it digs where the player clicked).
    // Either way it never digs on top of a friendly trench: then it takes the nearest free end.
    const inTouch = a.near && a.nearDist < 450;
    let onTop = friendTrenchDist(sim, a, a.x, a.y) < C.TRENCH_GAP;
    // An old trench close by: move into it. Most of the digging is done already.
    const old = onTop ? null : workAt(sim, a.x, a.y);
    if (old) {
      takeWork(sim, a, old, w, a.facing);
      a.dig = C.REOCCUPY_DIG; a.how = 'old@' + (sim.time | 0); a.reoccupied = sim.time;
      trimFriendly(sim, a); trimEnemy(sim, a); computeBody(a);
      if (dist(ox, oy, a.x, a.y) > 30) { a.laidBody = a.body.slice(); a.body = []; a.digAt = { x: a.x, y: a.y }; a.x = ox; a.y = oy; computeBody(a); }
      sim.events.push({ t: sim.time, side: a.side, text: a.name + ' is moving into an old trench' });
      return true;
    }
    // A march-and-dig order digs where the player clicked. If a friendly trench already holds that
    // stretch, the new one goes in as a second line just behind it, not somewhere far along the front.
    const stepBehind = () => {
      for (let k = 0; k < 4; k++) {
        let t = null, bd = C.TRENCH_GAP + 10, q = null;
        for (const o of friendTrenches(sim, a)) { const c = segClosest(o, a.x, a.y), d = dist(c.x, c.y, a.x, a.y); if (d < bd) { bd = d; t = o; q = c; } }
        if (!t) break;
        a.x = clamp(q.x - Math.cos(t.facing) * (C.TRENCH_GAP + 25), 30, C.W - 30); a.y = clamp(q.y - Math.sin(t.facing) * (C.TRENCH_GAP + 25), 30, C.H - 30);
        if (!facesEnemy) a.facing = t.facing;
      }
    };
    if (exact && onTop && !inTouch) { stepBehind(); onTop = false; }
    // Standing on a friendly trench: extend it only from an end close by. Never walk the length of the
    // line to its far end, leaving this stretch open; if the near end has no room, dig a second line here.
    const range = exact ? 110 : onTop ? Math.max(C.JOIN_RANGE, w * 0.6) : C.JOIN_RANGE;
    a.how = 'join';
    if ((inTouch && !onTop) || !joinTrench(sim, a, w, facesEnemy, range)) {
      if (onTop && !inTouch && friendTrenchDist(sim, a, a.x, a.y) < C.TRENCH_GAP) stepBehind();
      layRoomy(sim, a, w); a.how = 'place';
    }
    a.how += (onTop ? '+onTop' : '') + (inTouch ? '+touch' : '') + '@' + (sim.time | 0);
    autoBend(sim, a);
    trimFriendly(sim, a); trimEnemy(sim, a);
    computeBody(a);      // so anyone else laying a trench this same moment sees this one
    // If the trench is to be dug somewhere else, the army walks there first.
    if (dist(ox, oy, a.x, a.y) > 30) { computeBody(a); a.laidBody = a.body.slice(); a.body = []; a.digAt = { x: a.x, y: a.y }; a.x = ox; a.y = oy; computeBody(a); }
    return true;
  }

  // A trench as it will be once dug: an army still walking to its dig site counts at the site.
  const laid = o => o.digAt ? Object.assign({}, o, { x: o.digAt.x, y: o.digAt.y }) : o;
  const friendTrenches = (sim, a) => sim.armies.filter(o => o.alive && o.id !== a.id && o.side === a.side && o.mode === 'line' && (o.entrenched || o.digging) && o.leaving <= 0 && !o.charge).map(laid);
  // Distance from a point to the nearest friendly trench.
  function friendTrenchDist(sim, a, x, y) {
    let best = Infinity;
    for (const o of friendTrenches(sim, a)) { const q = segClosest(o, x, y); best = Math.min(best, dist(q.x, q.y, x, y)); }
    return best;
  }

  /* ---------- keeping clear of the enemy ---------- */

  function pointSeg(x, y, p, q) {
    const dx = q.x - p.x, dy = q.y - p.y, l2 = dx * dx + dy * dy;
    const t = l2 ? clamp(((x - p.x) * dx + (y - p.y) * dy) / l2, 0, 1) : 0;
    return Math.hypot(x - p.x - dx * t, y - p.y - dy * t);
  }
  // Distance from a point to the nearest enemy formation (its centre line, not just its dots).
  function enemyClear(sim, side, x, y, ignoreChargers) {
    let best = Infinity;
    for (const e of sim.armies) if (e.alive && e.side !== side && !(ignoreChargers && e.charge)) {
      const b = e.body;
      for (let i = 0; i < b.length; i++) { const d = pointSeg(x, y, b[i], b[Math.min(i + 1, b.length - 1)]); if (d < best) best = d; }
      // A trench the enemy is on its way to dig counts as already there.
      if (e.digAt && e.laidBody) { const l = e.laidBody; for (let i = 0; i + 1 < l.length; i++) { const d = pointSeg(x, y, l[i], l[i + 1]); if (d < best) best = d; } }
    }
    return best;
  }
  // How far a line can run from (ox, oy) along (ux, uy) before it nears the enemy or leaves the map.
  function extent(sim, side, ox, oy, ux, uy, maxLen, self) {
    for (let s = 0; s <= maxLen; s += 15) {
      const x = ox + ux * s, y = oy + uy * s;
      if (x < 6 || y < 6 || x > C.W - 6 || y > C.H - 6 || enemyClear(sim, side, x, y) < C.CLEAR) return Math.max(0, s - 15);
      if (self && s > 45 && friendTrenchDist(sim, self, x, y) < C.TRENCH_GAP) return Math.max(0, s - 15);   // do not run alongside a friendly trench
    }
    return maxLen;
  }
  // Dig where the army stands, shortening or shifting the trench so it never runs through the enemy.
  function layInPlace(sim, a, w) {
    const rx = -Math.sin(a.facing), ry = Math.cos(a.facing);
    const lo = extent(sim, a.side, a.x, a.y, -rx, -ry, w, a), hi = extent(sim, a.side, a.x, a.y, rx, ry, w, a);
    let from, to;
    if (lo + hi <= w) { from = -lo; to = hi; }
    else if (lo < w / 2) { from = -lo; to = from + w; }
    else if (hi < w / 2) { to = hi; from = to - w; }
    else { from = -w / 2; to = w / 2; }
    // Never dig a stub: a trench is at least half the army's proper frontage.
    // Never dig a stub if there is room for more, but never run into the enemy to avoid one either.
    if (to - from < 80) { const m = (from + to) / 2; from = m - 40; to = m + 40; }
    a.x += rx * (from + to) / 2; a.y += ry * (from + to) / 2; a.width = to - from;
  }
  // If the open ground is too cramped for a proper trench, look for room a little further back
  // rather than digging a stub.
  function layRoomy(sim, a, w) {
    const sx = a.x, sy = a.y; let best = null;
    for (let k = 0; k < 5; k++) {
      a.x = clamp(sx - Math.cos(a.facing) * k * (C.TRENCH_GAP + 25), 30, C.W - 30); a.y = clamp(sy - Math.sin(a.facing) * k * (C.TRENCH_GAP + 25), 30, C.H - 30);
      layInPlace(sim, a, w);
      if (!best || a.width > best.w + 1) best = { x: a.x, y: a.y, w: a.width };
      if (a.width >= w * 0.5) break;
    }
    a.x = best.x; a.y = best.y; a.width = best.w;
  }
  // Pull any stretch of trench back until it stands clear of the enemy, of friendly trenches and of the map edge.
  function limitBend(sim, a, b, clear) {
    clear = clear || a.clear || C.CLEAR;
    const fx = Math.cos(a.facing), fy = Math.sin(a.facing), K = b.length;
    // (A trench the player shaped by hand is held back by the enemy and the map edge only.)
    const bad = (x, y, k) => x < 12 || y < 12 || x > C.W - 12 || y > C.H - 12 || enemyClear(sim, a.side, x, y) < clear ||
      (!a.clear && k > 0 && k < K - 1 && friendTrenchDist(sim, a, x, y) < 45);
    for (let k = 0; k < K; k++) {
      const lat = (k / (K - 1) - 0.5) * a.width, bx = a.x - fy * lat, by = a.y + fx * lat;
      if (bad(bx, by, k)) {
        // The straight line itself is too close here: pull the point in until it stands clear.
        let guard = 60;
        while (Math.abs(b[k]) > 1 && guard-- > 0 && bad(bx + fx * b[k], by + fy * b[k], k))
          b[k] -= Math.sign(b[k]) * Math.min(15, Math.abs(b[k]));
      } else {
        // Walk out from the straight line and stop at the first thing in the way, so a stretch of
        // trench can never be bowed out past an enemy formation to clear ground on its far side.
        const want = b[k], sg = Math.sign(want); let ok = 0;
        for (let s = 15; s < Math.abs(want) + 15; s += 15) {
          const v = sg * Math.min(s, Math.abs(want));
          if (bad(bx + fx * v, by + fy * v, k)) break;
          ok = v;
        }
        b[k] = ok;
      }
    }
    return b;
  }
  // Where two segments cross: how far along the first one (0 to 1), or null.
  function segX(p, q, r, s) {
    const d = (q.x - p.x) * (s.y - r.y) - (q.y - p.y) * (s.x - r.x); if (Math.abs(d) < 1e-9) return null;
    const t = ((r.x - p.x) * (s.y - r.y) - (r.y - p.y) * (s.x - r.x)) / d, u = ((r.x - p.x) * (q.y - p.y) - (r.y - p.y) * (q.x - p.x)) / d;
    return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : null;
  }
  // Keep the stretch of trench between two points along it, and give up the rest.
  function cutTrench(a, from, to) {
    if (to - from < 60) { const m = (from + to) / 2; from = m - 30; to = m + 30; }
    const K = Math.max(3, Math.round((to - from) / 80) + 1), nb = [];
    if (a.bend) for (let k = 0; k < K; k++) nb.push(bendAt(a, from + k / (K - 1) * (to - from)));
    a.x += -Math.sin(a.facing) * (from + to) / 2; a.y += Math.cos(a.facing) * (from + to) / 2;
    a.width = to - from; if (a.bend) a.bend = nb; a.pin = null;
  }
  // Two friendly trenches never run through each other: this one gives up the shorter part beyond the crossing.
  function trimFriendly(sim, a) {
    for (let pass = 0; pass < 3; pass++) {
      computeBody(a);
      const B = a.body, N = B.length; let cut = null;
      for (const o of friendTrenches(sim, a)) {
        const ob = o.digAt && o.laidBody ? o.laidBody : o.body;
        for (let i = 0; i + 1 < N && cut === null; i++) for (let j = 0; j + 1 < ob.length; j++) {
          const t = segX(B[i], B[i + 1], ob[j], ob[j + 1]);
          if (t !== null) { cut = ((i + t) / (N - 1) - 0.5) * a.width; break; }
        }
        if (cut !== null) break;
      }
      if (cut === null) return;
      if (cut > 0) cutTrench(a, -a.width / 2, cut - 35); else cutTrench(a, cut + 35, a.width / 2);
    }
    computeBody(a);
  }
  // Last line of defence for the rule that opposing trenches never cross: if this trench still runs
  // through an enemy one, flatten its curve, and if that is not enough give up the part beyond the crossing.
  function crossesEnemy(sim, a) {
    computeBody(a);
    const B = a.body, N = B.length;
    for (const o of sim.armies) {
      if (!o.alive || o.side === a.side || o.mode !== 'line' || !(o.entrenched || o.digging)) continue;
      const ob = o.digAt && o.laidBody ? o.laidBody : o.body;
      for (let i = 0; i + 1 < N; i++) for (let j = 0; j + 1 < ob.length; j++) {
        const t = segX(B[i], B[i + 1], ob[j], ob[j + 1]);
        if (t !== null) return ((i + t) / (N - 1) - 0.5) * a.width;
      }
    }
    return null;
  }
  function trimEnemy(sim, a) {
    for (let pass = 0; pass < 5 && a.bend; pass++) { if (crossesEnemy(sim, a) === null) return; a.bend = a.bend.map(v => v * 0.55); }
    for (let pass = 0; pass < 3; pass++) {
      const cut = crossesEnemy(sim, a); if (cut === null) return;
      if (cut > 0) cutTrench(a, -a.width / 2, cut - 60); else cutTrench(a, cut + 60, a.width / 2);
    }
    computeBody(a);
  }
  // Where a march-and-dig order to (x, y) would lay this army's trench, for showing before the order is given.
  function previewDig(sim, a, x, y) {
    if (!a.alive || a.entrenched || a.leaving > 0 || a.charge) return null;
    x = clamp(x, 40, C.W - 40); y = clamp(y, 40, C.H - 40);
    const c = Object.assign({}, a, { x, y, mode: 'line', body: [], order: null, digging: false, bend: null, pin: null, digAt: null, laidBody: null, near: null, nearDist: Infinity, nearPt: null });
    for (const e of sim.armies) if (e.alive && e.side !== a.side) for (const q of e.body) { const d = dist(q.x, q.y, x, y); if (d < c.nearDist) { c.nearDist = d; c.near = e; c.nearPt = q; } }
    // Only a look: an old trench it would move into, and the note saying so, must be left as they are.
    const rand = sim.rand, works = sim.works, ne = sim.events.length, nw = sim.nextWork; sim.rand = () => 0.5; sim.works = works.slice();
    try { entrench(sim, c, true); } finally { sim.rand = rand; sim.works = works; sim.events.length = ne; sim.nextWork = nw; }
    if (c.digAt) { c.x = c.digAt.x; c.y = c.digAt.y; }
    return { x: c.x, y: c.y, facing: c.facing, width: c.width, depth: c.depth, bend: c.bend };
  }

  // Closest point to (x, y) on the centre line of a deployed army.
  function segClosest(t, x, y) {
    const rx = -Math.sin(t.facing), ry = Math.cos(t.facing);
    const s = clamp((x - t.x) * rx + (y - t.y) * ry, -t.width / 2, t.width / 2);
    const o = bendAt(t, s);
    return { x: t.x + rx * s + Math.cos(t.facing) * o, y: t.y + ry * s + Math.sin(t.facing) * o };
  }

  // Shape a trench to the enemy in front of it: each stretch of the line pushes forward
  // (or pulls back) until it stands STANDOFF away, with a little natural waviness.
  function autoBend(sim, a) {
    const K = Math.max(3, Math.round(a.width / 80) + 1);
    const fx = Math.cos(a.facing), fy = Math.sin(a.facing), rx = -fy, ry = fx;
    const b = new Array(K).fill(null);
    const foes = sim.armies.filter(o => o.alive && o.side !== a.side);
    const reach = a.width / (K - 1) * 0.75 + 60;
    for (let k = 0; k < K; k++) {
      const lat = (k / (K - 1) - 0.5) * a.width, bx = a.x + rx * lat, by = a.y + ry * lat;
      let best = Infinity;
      for (const e of foes) for (const q of e.body) {
        const f = (q.x - bx) * fx + (q.y - by) * fy, l = (q.x - bx) * rx + (q.y - by) * ry;
        if (f > 0 && f < 750 && Math.abs(l) < reach && f < best) best = f;
      }
      if (best < Infinity) b[k] = clamp(best - C.STANDOFF, -120, C.MAX_BEND);
    }
    // Stretches with no enemy in front ease back towards the straight line.
    for (let k = 1; k < K; k++) if (b[k] === null && b[k - 1] !== null) b[k] = { v: b[k - 1].v !== undefined ? b[k - 1].v * 0.6 : b[k - 1] * 0.6 };
    for (let k = K - 2; k >= 0; k--) {
      const nx = b[k + 1] === null ? null : (b[k + 1].v !== undefined ? b[k + 1].v : b[k + 1]);
      if (b[k] === null && nx !== null) b[k] = { v: nx * 0.6 };
      else if (b[k] !== null && b[k].v !== undefined && nx !== null && Math.abs(nx * 0.6) > Math.abs(b[k].v)) b[k] = { v: nx * 0.6 };
    }
    for (let k = 0; k < K; k++) b[k] = (b[k] === null ? 0 : b[k].v !== undefined ? b[k].v : b[k]) + (sim.rand() - 0.5) * 26;
    // A trench on a height holds the height: no stretch of it bows forward down the slope.
    for (let k = 0; k < K; k++) {
      const lat = (k / (K - 1) - 0.5) * a.width, bx = a.x + rx * lat, by = a.y + ry * lat, h0 = heightAt(sim, bx, by);
      if (h0 > C.HILL_HOLD) while (b[k] > 15 && heightAt(sim, bx + fx * b[k], by + fy * b[k]) < h0 * 0.8) b[k] -= 15;
      if (forestAt(sim, bx, by) > 0.4) while (b[k] > 15 && forestAt(sim, bx + fx * b[k], by + fy * b[k]) < 0.3) b[k] -= 15;   // nor out of a wood
    }
    const pin = () => { if (a.pin) b[a.pin.end ? K - 1 : 0] = a.pin.v; };
    const maxStep = a.width / (K - 1) * 0.9;
    pin();
    for (let pass = 0; pass < 2; pass++) {
      const from = a.pin && a.pin.end ? 1 : 0;       // sweep away from the pinned end first
      for (let j = 0; j < 2; j++) {
        if ((j === 0) === (from === 0)) { for (let k = 1; k < K; k++) b[k] = clamp(b[k], b[k - 1] - maxStep, b[k - 1] + maxStep); }
        else { for (let k = K - 2; k >= 0; k--) b[k] = clamp(b[k], b[k + 1] - maxStep, b[k + 1] + maxStep); }
      }
      pin();
    }
    a.bend = limitBend(sim, a, b);
  }

  // Changing the shape of a trench means digging new stretches: cover drops while that is done.
  function redig(a) {
    a.redug = true; a.wire = 0;          // a line that moves leaves its wire behind
    if (a.entrenched) { a.entrenched = false; a.digging = true; a.dig = 0.4; }
    else a.dig = Math.min(a.dig, 0.4);
  }
  function reshape(sim, a, bend) {
    if (!a.alive || a.leaving > 0 || a.charge || !(a.entrenched || a.digging) || !a.bend) return false;
    const b = bend.map(v => clamp(v, -C.MAX_BEND, C.MAX_BEND)), K = b.length;
    // Keep the trench a smooth line: no stretch may jump further than about its own length.
    const maxStep = a.width / (K - 1) * 1.4;
    for (let pass = 0; pass < 2; pass++) {
      for (let k = 1; k < K; k++) { const m = (b[k] + b[k - 1]) / 2, h = clamp((b[k] - b[k - 1]) / 2, -maxStep / 2, maxStep / 2); b[k - 1] = m - h; b[k] = m + h; }
      for (let k = K - 2; k >= 0; k--) { const m = (b[k] + b[k + 1]) / 2, h = clamp((b[k] - b[k + 1]) / 2, -maxStep / 2, maxStep / 2); b[k + 1] = m - h; b[k] = m + h; }
    }
    a.bend = limitBend(sim, a, b); a.pin = null;
    trimFriendly(sim, a); trimEnemy(sim, a);
    redig(a); return true;
  }
  // Reshape a trench by hand so that it runs through the given points, in order from one end to the other.
  // Any shape, length and direction goes: the ends can be dragged to swing, stretch or shift the whole trench.
  // The one thing that stops it is the enemy: no stretch may come within SHAPE_CLEAR of an enemy formation,
  // so it can never touch or cross their line. With `dry` nothing changes and the outcome is only returned.
  function shapeTo(sim, a, pts, dry) {
    if (!a.alive || a.leaving > 0 || a.charge || !(a.entrenched || a.digging) || a.digAt || !pts || pts.length < 2) return null;
    const p0 = pts[0], p1 = pts[pts.length - 1], L = dist(p0.x, p0.y, p1.x, p1.y);
    if (L < 20) return null;
    const rx = (p1.x - p0.x) / L, ry = (p1.y - p0.y) / L, fx = ry, fy = -rx, facing = Math.atan2(fy, fx);
    if (Math.cos(facing - a.facing) < 0) return null;                       // that would turn its back to where it faces now
    const nat = a.dots.length * C.DOT_SP * C.DOT_SP / C.TRENCH_DEPTH;
    const W = clamp(L, Math.min(L, Math.max(80, nat * 0.3)), nat * C.SHAPE_MAX), sc = W / L;
    const cx = (p0.x + p1.x) / 2, cy = (p0.y + p1.y) / 2;
    const q = pts.map(p => ({ l: ((p.x - cx) * rx + (p.y - cy) * ry) * sc, f: (p.x - cx) * fx + (p.y - cy) * fy }));
    const K = Math.max(3, Math.round(W / 80) + 1), b = [];
    for (let k = 0; k < K; k++) {
      const lat = (k / (K - 1) - 0.5) * W; let v = 0;
      for (let i = 0; i + 1 < q.length; i++) if ((q[i].l - lat) * (q[i + 1].l - lat) <= 0 && q[i].l !== q[i + 1].l) { v = q[i].f + (q[i + 1].f - q[i].f) * (lat - q[i].l) / (q[i + 1].l - q[i].l); break; }
      b.push(clamp(v, -C.MAX_BEND, C.MAX_BEND));
    }
    const c = { id: a.id, side: a.side, x: cx, y: cy, facing, width: W, depth: a.depth, bend: b, pin: null, mode: 'line', body: [], alive: true, clear: C.SHAPE_CLEAR, entrenched: a.entrenched, digging: a.digging, leaving: 0, charge: null };
    c.bend = limitBend(sim, c, b);
    trimFriendly(sim, c);
    const N = Math.max(8, Math.ceil(c.width / 25));
    for (let k = 0; k <= N; k++) {
      const lat = (k / N - 0.5) * c.width, o = bendAt(c, lat), x = c.x + rx * lat + fx * o, y = c.y + ry * lat + fy * o;
      if (x < 6 || y < 6 || x > C.W - 6 || y > C.H - 6 || enemyClear(sim, a.side, x, y) < C.SHAPE_CLEAR - 8) return null;
    }
    // The men walk from the old trench to the new one: that walk may not pass through an enemy formation,
    // so a trench can never be redrawn on the far side of the enemy's line.
    for (let k = 0; k <= 8; k++) {
      const la = (k / 8 - 0.5) * a.width, oa = bendAt(a, la), lc = (k / 8 - 0.5) * c.width, oc = bendAt(c, lc);
      const x0 = a.x - Math.sin(a.facing) * la + Math.cos(a.facing) * oa, y0 = a.y + Math.cos(a.facing) * la + Math.sin(a.facing) * oa;
      const x1 = c.x + rx * lc + fx * oc, y1 = c.y + ry * lc + fy * oc, D = dist(x0, y0, x1, y1);
      const c0 = enemyClear(sim, a.side, x0, y0, true);                    // (already that close: it may still pull away)
      for (let d = 25; d < D; d += 25) if (enemyClear(sim, a.side, x0 + (x1 - x0) * d / D, y0 + (y1 - y0) * d / D, true) < Math.min(40, c0 - 1)) return null;
    }
    const out = { x: c.x, y: c.y, facing, width: c.width, depth: a.depth, bend: c.bend };
    if (dry) return out;
    a.x = c.x; a.y = c.y; a.facing = facing; a.width = c.width; a.bend = c.bend; a.pin = null; a.clear = C.SHAPE_CLEAR;
    redig(a); computeBody(a);
    return out;
  }
  function bendToEnemy(sim, a) {
    if (!a.alive || a.leaving > 0 || a.charge || !(a.entrenched || a.digging)) return false;
    a.clear = null; autoBend(sim, a); trimFriendly(sim, a); trimEnemy(sim, a); redig(a); return true;
  }

  // If a friendly trench is nearby, take post on the open end of it, same facing, so the
  // trench grows longer instead of two armies digging in on top of each other.
  // The point at one end (sg = -1 or +1) of a trench.
  function endPoint(a, sg) {
    const o = a.bend ? a.bend[sg > 0 ? a.bend.length - 1 : 0] : 0;
    return { x: a.x - Math.sin(a.facing) * sg * a.width / 2 + Math.cos(a.facing) * o, y: a.y + Math.cos(a.facing) * sg * a.width / 2 + Math.sin(a.facing) * o };
  }

  // Stretch and bend the nearest end of trench `a` until it meets the nearest end of trench `b`.
  function connect(sim, a, b) {
    const ok = t => t && t.alive && t.mode === 'line' && (t.entrenched || t.digging) && t.leaving <= 0 && !t.charge;
    if (!ok(a) || !ok(b) || a === b || a.side !== b.side) return false;
    // Two trenches lying side by side cannot be joined end to end.
    { const qa = segClosest(b, a.x, a.y), qb = segClosest(a, b.x, b.y);
      if (dist(qa.x, qa.y, a.x, a.y) < C.TRENCH_GAP || dist(qb.x, qb.y, b.x, b.y) < C.TRENCH_GAP) return false; }
    let best = Infinity, sgA = 1, T = null;
    for (const sa of [-1, 1]) for (const sb of [-1, 1]) {
      const p = endPoint(a, sa), q = endPoint(b, sb), d = dist(p.x, p.y, q.x, q.y);
      if (d < best) { best = d; sgA = sa; T = q; }
    }
    if (best > 700) return false;
    const fx = Math.cos(a.facing), fy = Math.sin(a.facing), rx = -fy, ry = fx;
    const lat = (T.x - a.x) * rx + (T.y - a.y) * ry, fwd = (T.x - a.x) * fx + (T.y - a.y) * fy;
    const other = -sgA * a.width / 2, newW = (lat - other) * sgA;
    if (newW < a.width * 0.3 || newW > a.width * 2.5) return false;
    const K = Math.max(3, Math.round(newW / 80) + 1), nb = new Array(K);
    const lo = Math.min(other, lat);
    for (let k = 0; k < K; k++) nb[k] = bendAt(a, lo + k / (K - 1) * newW);
    const end = sgA > 0 ? K - 1 : 0, step = newW / (K - 1) * 1.2;
    nb[end] = clamp(fwd, -C.MAX_BEND, C.MAX_BEND);
    if (sgA > 0) for (let k = K - 2; k >= 0; k--) nb[k] = clamp(nb[k], nb[k + 1] - step, nb[k + 1] + step);
    else for (let k = 1; k < K; k++) nb[k] = clamp(nb[k], nb[k - 1] - step, nb[k - 1] + step);
    a.x += rx * (lat + other) / 2; a.y += ry * (lat + other) / 2; a.width = newW; a.pin = null;
    a.bend = limitBend(sim, a, nb);
    redig(a); return true;
  }

  /* ---------- over the top ---------- */

  // The assault party an army currently has out, if any.
  const detOf = (sim, a) => { if (!a.det) return null; const d = sim.armies.find(o => o.id === a.det); return d && d.alive ? d : (a.det = null, null); };

  // Over the top: half the army leaves the line and charges the nearest enemy as an assault party.
  // The other half stays where it is, so a trench stays held. The party comes back to it afterwards.
  function charge(sim, a, tgt) {
    if (!a.alive || a.mode !== 'line' || a.leaving > 0 || a.charge || a.parent || a.rout || detOf(sim, a)) return false;
    // A planned offensive names the trench to storm; otherwise it is the nearest enemy.
    let e = a.near, ed = a.nearDist, ept = a.nearPt;
    if (tgt && tgt.alive && tgt !== e) { const r = bodyDist(a, tgt); e = tgt; ed = r.d; ept = r.pt; }
    if (!e || ed > C.CHARGE_RANGE || a.dots.length < 24) return false;
    if (chargeWait(sim, a) > 0) return false;
    a.chargedAt = sim.time;
    const going = [], staying = [];
    a.dots.forEach((d, i) => ((i % 2 === 0 && !d.reinf && going.length < a.dots.length * C.CHARGE_SHARE) ? going : staying).push(d));   // every other man, all along the line
    a.dots = staying;
    const p = blankArmy(sim, a.side, going.length, a.name + ' assault', a.x + Math.cos(a.facing) * bendAt(a, 0), a.y + Math.sin(a.facing) * bendAt(a, 0), a.facing);
    Object.assign(p, {
      mode: 'line', width: Math.min(a.width, naturalWidth(going.length) * 1.5), dots: going, parent: a.id,
      near: e, nearDist: ed, nearPt: ept,
      charge: { target: e.id, phase: 'advance', n0: going.length, lost0: 0, morale: 1, reached: false, home: { x: a.x, y: a.y, facing: a.facing, width: a.width, depth: a.depth, bend: null, entrenched: false } }
    });
    computeBody(p);
    sim.armies.push(p); a.det = p.id;
    sim.events.push({ t: sim.time, side: a.side, text: a.name + (a.entrenched || a.digging ? ' sends half its men over the top' : ' sends half its men forward in a charge') });
    return true;
  }
  // Seconds until this army has reorganised enough to go over the top again.
  const chargeWait = (sim, a) => Math.max(0, C.CHARGE_COOLDOWN - (sim.time - (a.chargedAt === undefined ? -999 : a.chargedAt)));
  function fallBack(sim, a) {
    const p = a.charge ? a : detOf(sim, a);
    if (!p || p.charge.phase === 'retreat') return false;
    p.charge.phase = 'retreat'; return true;
  }
  // The assault party is back: its men rejoin the army they came from.
  function rejoin(sim, p, a) {
    for (const d of p.dots) a.dots.push(d);
    p.dots = []; p.alive = false; p.mergedInto = a.id; p.charge = null; a.det = null;
  }
  function updateCharge(sim, a, dt, v) {
    const c = a.charge, h = c.home;
    const par = a.parent ? sim.armies.find(o => o.id === a.parent && o.alive) : null;
    c.morale = clamp(1 - (a.lost - c.lost0) / ((c.brk || C.CHARGE_BREAK) * c.n0), 0, 1);
    if (c.phase !== 'retreat' && c.morale <= 0) {
      c.phase = 'retreat';
      sim.events.push({ t: sim.time, side: a.side, text: a.name + ' has broken off its charge and is falling back' });
    }
    if (c.phase === 'retreat') {
      a.bend = null;
      const hx = par ? par.x : h.x, hy = par ? par.y : h.y;
      const dx = hx - a.x, dy = hy - a.y, L = Math.hypot(dx, dy), step = v * dt;
      if (L <= step + 25) {
        if (par) rejoin(sim, a, par);
        else { a.charge = null; a.parent = null; a.name = a.name.replace(' assault', ' remnant'); }   // nothing left to go back to
      } else { a.x += dx / L * step; a.y += dy / L * step; }
      return;
    }
    if (c.phase === 'take') {
      // The defenders are running. Once they are clear of the trench the whole army moves up into it.
      const k = c.take, f = sim.armies.find(o => o.id === k.from);
      if (f && f.alive && dist(f.x, f.y, k.x, k.y) < 170 && sim.time - k.at < 15) return;
      const who = par || a, nm = who.name;
      if (par) rejoin(sim, a, par); else { a.charge = null; a.parent = null; }
      occupyTrench(sim, who, k);
      sim.events.push({ t: sim.time, side: who.side, text: nm + ' has taken the trench it stormed and is moving up to hold it', big: true });
      return;
    }
    // Whoever stands in the way gets charged: chargers never pass through an enemy formation.
    let t = sim.armies.find(o => o.id === c.target);
    if (a.near && a.near.id !== c.target && a.nearDist <= C.CHARGE_REACH + 5 && !(t && t.alive && bodyDist(a, t).d <= C.CHARGE_REACH + 25)) { c.target = a.near.id; t = a.near; }
    if (!t || !t.alive) {
      if (t && c.phase === 'melee' && t.entrenched && !t.takenBy) {
        // The assault won the fight at the trench. The whole army moves up and takes it over.
        t.takenBy = a.id;
        const who = par || a, nm = who.name;
        if (par) rejoin(sim, a, par); else { a.charge = null; a.parent = null; }
        occupyTrench(sim, who, t);
        sim.events.push({ t: sim.time, side: who.side, text: nm + ' has taken the trench it stormed and is moving up to hold it' });
        return;
      }
      // Someone else holds the trench, the enemy broke before the chargers got in, or there was no
      // trench to take: back to their own line, under fire from anyone still in range.
      sim.events.push({ t: sim.time, side: a.side, text: a.name + ' is returning to its own line' });
      c.phase = 'retreat'; return;
    }
    // Each party makes for the stretch of the enemy line opposite it, and keeps clear of other chargers.
    const p = t.mode === 'line' ? segClosest(t, a.x, a.y) : (a.nearPt || t);
    const dx = p.x - a.x, dy = p.y - a.y, L = Math.hypot(dx, dy);
    if (L > 1) {
      // Come in square to the enemy line, so the two lines meet front to front instead of crossing.
      let want = Math.atan2(dy, dx);
      if (t.mode === 'line' && L < 260) { const opp = t.facing + Math.PI; want = Math.cos(want - opp) >= 0 ? opp : t.facing; }
      a.facing = turnToward(a.facing, want, 1.5 * dt);
    }
    const rx = -Math.sin(t.facing), ry = Math.cos(t.facing);
    for (const o of sim.armies) {
      if (o === a || !o.alive || o.side !== a.side || !o.charge || o.charge.phase === 'retreat') continue;
      const gap = (a.x - o.x) * rx + (a.y - o.y) * ry, need = (a.width + o.width) / 2 * 0.8;
      if (Math.abs(gap) < need && dist(a.x, a.y, o.x, o.y) < need * 1.5) {
        const sg = gap > 0 ? 1 : gap < 0 ? -1 : (a.id > o.id ? 1 : -1);
        a.x += rx * sg * v * 0.7 * dt; a.y += ry * sg * v * 0.7 * dt;
      }
    }
    // Close to the enemy the party's line gives way wherever it would run into them, so it laps
    // round a curved trench instead of standing across it.
    if (L < 320) {
      const K = Math.max(5, Math.round(a.width / 60) + 1);
      a.bend = wrapBend(sim, a, K);
    } else a.bend = null;
    const touching = a.near === t && a.nearDist <= C.CHARGE_REACH + 5;   // any part of the line has reached them
    if (c.phase === 'melee' && c.reached) {
      t.hitAt = sim.time;                                                // no repair work while men are fighting in the trench
      if (t.entrenched && !behind(t, a)) {
        // The fight for the trench: defenders who lose too many men while it lasts are thrown out of it.
        if (!t.storm || sim.time - t.storm.last > 6) t.storm = { n0: t.dots.length, lost0: t.lost };
        t.storm.last = sim.time;
        if (t.lost - t.storm.lost0 >= C.TRENCH_BREAK * t.storm.n0 && !t.takenBy && driveOut(sim, t, par || h)) {
          sim.events.push({ t: sim.time, side: t.side, text: t.name + ' has been driven out of its trench', big: true });
          // Every party in that trench stops fighting; this one holds it until the army can move up.
          for (const o of sim.armies) if (o !== a && o.alive && o.charge && o.charge.target === t.id && o.charge.phase !== 'retreat') o.charge.phase = 'retreat';
          c.phase = 'take'; c.take = { x: t.sx, y: t.sy, facing: t.sf, width: t.sw, mode: 'line', bend: null, at: sim.time, from: t.id };
          return;
        }
      }
    }
    // Once in the fight they stay in it unless the enemy really pulls away, so the state cannot flicker.
    const far = c.phase === 'melee' ? (L > C.CHARGE_REACH + 60 && !(a.near === t && a.nearDist <= C.CHARGE_REACH + 40)) : (L > C.CHARGE_REACH && !touching);
    if (far) {
      c.phase = 'advance';
      const wire = t.entrenched && t.wire > 0 && L < C.WIRE_DEPTH + C.CHARGE_REACH && !behind(t, a) ? 1 - C.WIRE_SLOW * t.wire : 1;
      c.inWire = wire < 1;
      const step = Math.min(v * C.CHARGE_SPEED * wire * dt, Math.max(0, L - C.CHARGE_REACH));
      if (L > 1) { a.x += dx / L * step; a.y += dy / L * step; }
    } else if (c.phase !== 'melee') {
      c.phase = 'melee';
      if (!c.reached) {                                                    // once per charge
        c.reached = true; sim.events.push({ t: sim.time, side: a.side, text: a.name + ' has reached the enemy line' });
        // Parties that go in together are one charge: the trench is knocked about once, not once for each.
        if (t.entrenched || t.digging) { if (sim.time - (t.bitAt || -999) > C.TRENCH_WAVE) { t.trench = Math.max(C.TRENCH_FLOOR, t.trench - C.TRENCH_BITE); t.wire = Math.max(0, (t.wire || 0) - C.WIRE_CHARGE); t.bitAt = sim.time; } t.hitAt = sim.time; }
      }
    }
  }
  // Thrown out of its trench: the army leaves it and falls back in column behind where it stood,
  // shaken for a while. Its own assault party, if it has one out, is called home.
  function driveOut(sim, t, from) {
    if (!t.alive || !t.entrenched || t.parent) return false;
    t.sx = t.x; t.sy = t.y; t.sf = t.facing; t.sw = t.width;
    return rout(sim, t);
  }
  // Where a beaten army runs to: the end of the nearest road on its own edge of the map.
  function roadEnd(sim, a) {
    const x = a.side === 0 ? 70 : C.W - 70; let best = null, bd = Infinity;
    for (const r of sim.roads) { const y = roadY(r, x), d = dist(a.x, a.y, x, y); if (d < bd) { bd = d; best = { x, y }; } }
    return best || { x, y: a.y };
  }
  // The army runs: out of its trench if it is in one, in column, for its fall-back line if it was given
  // one and for its road end if not. It takes no orders until it has its cohesion back.
  function rout(sim, t) {
    if (!t.alive || t.parent || t.charge || t.rout) return false;
    if (t.entrenched) leaveTrench(sim, t);
    t.entrenched = false; t.digging = false; t.dig = 0; t.leaving = 0; unTrench(t); t.storm = null;
    t.routed = sim.time; t.noAutoDig = false; t.chase = null;
    const det = detOf(sim, t); if (det && det.charge) det.charge.phase = 'retreat';
    const fb = t.fallback, to = fb || roadEnd(sim, t);
    t.fallback = null;
    t.rout = { until: sim.time + C.ROUT_CONTROL, x: to.x, y: to.y, line: !!fb };
    t.order = { x: to.x, y: to.y, entrench: !!fb, path: route(sim, t.x, t.y, to.x, to.y) }; t.withdraw = true;
    toColumn(t);
    return true;
  }
  // The player's (or the computer's) own order to retreat: the same as being broken.
  function retreat(sim, a) {
    if (!a.alive || a.parent || a.rout) return false;
    if (a.charge) return false;
    if (!rout(sim, a)) return false;
    sim.events.push({ t: sim.time, side: a.side, text: a.name + ' is retreating' + (a.rout.line ? ' to its fall-back line' : ' toward its road end') });
    return true;
  }
  // A fall-back line: where the army goes, and digs in, when it is driven out or told to retreat.
  // Set on an old trench it snaps to it, and the army will move into that trench.
  function setFallback(sim, a, x, y) {
    if (!a.alive || a.parent) return false;
    if (x == null) { a.fallback = null; return true; }
    x = clamp(x, 40, C.W - 40); y = clamp(y, 40, C.H - 40);
    const w = workAt(sim, x, y, 110);
    if (w) { const c = segClosest(w, x, y); x = c.x; y = c.y; }
    a.fallback = { x, y, work: w ? w.id : null };
    return true;
  }
  // Barbed wire and bunkers for the trench an army is dug into.
  function cantFortify(sim, a, what) {
    const cost = what === 'wire' ? C.COST_WIRE : C.COST_BUNKER;
    if (!a.alive || a.parent || !a.entrenched || a.leaving > 0) return 'Only an army dug into its trench can build ' + (what === 'wire' ? 'wire' : 'bunkers');
    if (what === 'wire' && a.wire >= 0.95) return 'The wire here is whole';
    if (what === 'bunker' && a.bunker) return 'This trench has its bunkers';
    if (a.storm && sim.time - a.storm.last < 8) return 'Not while the trench is being stormed';
    if (sim.points[a.side] < cost) return 'Needs ' + cost + ' points';
    return '';
  }
  function fortify(sim, a, what) {
    if (cantFortify(sim, a, what)) return false;
    sim.points[a.side] -= what === 'wire' ? C.COST_WIRE : C.COST_BUNKER;
    if (what === 'wire') a.wire = 1; else a.bunker = true;
    sim.events.push({ t: sim.time, side: a.side, text: a.name + (what === 'wire' ? ' has wired the front of its trench' : ' has built bunkers in its trench') });
    return true;
  }
  // For each stretch of a charging line: how far it must hang back to stay CHARGE_REACH short of any enemy.
  function wrapBend(sim, a, K) {
    const fx = Math.cos(a.facing), fy = Math.sin(a.facing), b = new Array(K), keep = C.CHARGE_REACH - 12;
    for (let k = 0; k < K; k++) {
      // Tested at the point itself and half a step to either side, so a trench met end on cannot slip between two points.
      const half = a.width / (K - 1) / 2;
      let v = 0, guard = 40;
      for (const off of [0, -half, half]) {
        const lat = clamp((k / (K - 1) - 0.5) * a.width + off, -a.width / 2, a.width / 2), bx = a.x - fy * lat, by = a.y + fx * lat;
        while (guard-- > 0 && enemyClear(sim, a.side, bx + fx * v, by + fy * v) < keep) v -= 12;
      }
      b[k] = v;
    }
    return b;
  }

  // Move into a captured trench: laid straight at the captor's own frontage, fronting the nearest
  // enemy still on the field, trimmed clear of enemy formations like any new trench, then shaped.
  function occupyTrench(sim, a, t) {
    let e = null, bd = Infinity, pt = null;
    for (const o of sim.armies) if (o.alive && o.side !== a.side) { const q = o.mode === 'line' ? segClosest(o, t.x, t.y) : o; const d = dist(q.x, q.y, t.x, t.y); if (d < bd) { bd = d; e = o; pt = q; } }
    const ox = a.x, oy = a.y;
    if (a.entrenched) leaveTrench(sim, a);
    // The works of the trench just taken come with it: its bunkers, not its wire, which faced the other way.
    let got = null;
    for (let i = sim.works.length - 1; i >= 0; i--) if (sim.works[i].from === t.from || (t.id != null && sim.works[i].from === t.id)) { got = sim.works[i]; sim.works.splice(i, 1); break; }
    a.x = t.x; a.y = t.y; a.mode = 'line';
    a.depth = C.TRENCH_DEPTH; a.bend = null; a.pin = null; a.charge = null; a.order = null; a.leaving = 0;
    const w = a.dots.length * C.DOT_SP * C.DOT_SP / C.TRENCH_DEPTH;
    // First choice: front the nearest enemy squarely. If that would lay the trench into another enemy
    // formation (captured trenches usually have enemy neighbours), keep to the line of the old trench
    // instead, turned whichever way is nearer to that enemy.
    // (Brian 12-06) A taken trench is turned round to face the enemy behind it: the old trench's own line,
    // facing back the way its defenders came from, unless the enemy is plainly the other way.
    const rev = t.facing + Math.PI;
    const tries = [threatTo(sim, a.side, t.x, t.y, t.facing, 1000) > 1.5 * threatTo(sim, a.side, t.x, t.y, rev, 1000) ? t.facing : rev];
    if (pt) tries.push(Math.atan2(pt.y - t.y, pt.x - t.x));
    for (const f of tries) {
      a.x = t.x; a.y = t.y; a.facing = f;
      layInPlace(sim, a, f === tries[tries.length - 1] ? Math.min(w, t.width) : w);
      let clear = true;
      for (let k = 0; k <= 8 && clear; k++) { const l = (k / 8 - 0.5) * a.width; if (enemyClear(sim, a.side, a.x - Math.sin(f) * l, a.y + Math.cos(f) * l) < 60) clear = false; }
      if (clear && a.width >= Math.min(w, t.width) * 0.5) break;
    }
    a.how = 'occupy@' + (sim.time | 0);
    autoBend(sim, a);
    trimFriendly(sim, a); trimEnemy(sim, a);
    // The trench is there already, but it only protects them once the men are in it.
    a.entrenched = false; a.digging = true; a.dig = 0.85; a.redug = true; a.trench = C.TRENCH_FLOOR; a.wire = 0; a.bunker = !!(got && got.bunker);
    computeBody(a); a.laidBody = a.body.slice(); a.body = [];
    a.digAt = { x: a.x, y: a.y }; a.x = ox; a.y = oy; computeBody(a);
  }

  // How much enemy strength stands toward one facing from a point: men weighted by how squarely in front and how near.
  // Beaten armies on the run do not count.
  function threatTo(sim, side, x, y, f, reach) {
    let n = 0;
    for (const o of sim.armies) if (o.alive && o.side !== side && !o.rout && o.dots.length) {
      const q = o.mode === 'line' ? segClosest(o, x, y) : o, d = dist(q.x, q.y, x, y);
      if (d > reach || d < 1) continue;
      const c = Math.cos(Math.atan2(q.y - y, q.x - x) - f);
      if (c > 0) n += o.dots.length * c / Math.max(200, d);
    }
    return n;
  }
  // An army in a trench being shot from behind, with no enemy worth the name in front, turns the trench round:
  // a short re-dig (REFACE_DIG of the way dug already), facing the enemy behind it. Wire, strung the other way, is lost.
  function reface(sim, a, dt) {
    if (!a.entrenched || a.parent || a.rout || detOf(sim, a) || a.mode !== 'line') { a.rearFor = 0; return; }
    a.rearFor = a.rear ? (a.rearFor || 0) + dt : Math.max(0, (a.rearFor || 0) - dt);
    if (a.rearFor < C.REFACE_AFTER || sim.time - (a.refaced || -999) < 60) return;
    const back = a.facing + Math.PI;
    if (threatTo(sim, a.side, a.x, a.y, back, C.FIRE + 150) <= 1.5 * threatTo(sim, a.side, a.x, a.y, a.facing, C.FIRE + 150)) return;
    a.rearFor = 0; a.refaced = sim.time;
    a.facing = back; if (a.bend) a.bend = a.bend.map(v => -v).reverse();
    a.wire = 0; a.entrenched = false; a.digging = true; a.digAt = null; a.dig = C.REFACE_DIG; a.redug = true;
    trimFriendly(sim, a); trimEnemy(sim, a);
    sim.events.push({ t: sim.time, side: a.side, text: a.name + ' is turning its trench round to face the enemy behind it', x: a.x, y: a.y });
  }

  function joinTrench(sim, a, w, facesEnemy, range) {
    const trenches = friendTrenches(sim, a);
    let t = null, bd = range + 200;
    for (const o of trenches) { const p = segClosest(o, a.x, a.y); const d = dist(p.x, p.y, a.x, a.y); if (d < bd) { bd = d; t = o; } }
    if (!t) return false;
    const rx0 = -Math.sin(t.facing), ry0 = Math.cos(t.facing);
    const first = ((a.x - t.x) * rx0 + (a.y - t.y) * ry0) >= 0 ? 1 : -1;
    for (const dir of [first, -first]) {
      let cur = t, wx = rx0 * dir, wy = ry0 * dir;
      for (let k = 0; k < 8; k++) {
        const ex = cur.x + wx * (cur.width / 2 + 4), ey = cur.y + wy * (cur.width / 2 + 4);
        const px = ex + wx * w / 2, py = ey + wy * w / 2;
        const next = trenches.find(o => { if (o === cur) return false; const q = segClosest(o, px, py); return dist(q.x, q.y, px, py) < w / 2 - 10; });
        if (next) {
          const ux = -Math.sin(next.facing), uy = Math.cos(next.facing);
          const sgn = ux * wx + uy * wy >= 0 ? 1 : -1;
          cur = next; wx = ux * sgn; wy = uy * sgn; continue;
        }
        // The open end of the neighbour's trench, where the two will meet.
        const crx = -Math.sin(cur.facing), cry = Math.cos(cur.facing), outward = wx * crx + wy * cry >= 0;
        const eb = cur.bend ? cur.bend[outward ? cur.bend.length - 1 : 0] : 0;
        const jx = ex + Math.cos(cur.facing) * eb, jy = ey + Math.sin(cur.facing) * eb;
        // With no enemy near, carry straight on. In contact, hinge at the joint and front the enemy.
        const facing = facesEnemy ? a.facing : cur.facing;
        let ux = -Math.sin(facing), uy = Math.cos(facing), sg = 1;
        if (ux * wx + uy * wy < 0) { ux = -ux; uy = -uy; sg = -1; }
        if (dist(jx, jy, a.x, a.y) > range) break;      // the open end is too far: dig where we are
        const len = extent(sim, a.side, jx, jy, ux, uy, w);
        if (len < w * 0.5) break;
        a.facing = facing; a.width = len;
        a.x = jx + ux * len / 2; a.y = jy + uy * len / 2;
        a.pin = { end: sg < 0, v: facesEnemy ? 0 : eb };
        if (!facesEnemy) { a.x -= Math.cos(facing) * eb; a.y -= Math.sin(facing) * eb; }
        return true;
      }
    }
    // Both ends are taken or blocked: dig a support trench just behind the line.
    const q0 = segClosest(t, a.x, a.y);
    if (!facesEnemy && dist(q0.x, q0.y, a.x, a.y) < 60) {
      const q = q0;
      a.facing = t.facing;
      a.x = clamp(q.x - Math.cos(t.facing) * 75, 20, C.W - 20); a.y = clamp(q.y - Math.sin(t.facing) * 75, 20, C.H - 20);
    }
    return false;
  }

  function nearestEnemyAnywhere(sim, a) {
    let best = null, bd = Infinity;
    for (const o of sim.armies) if (o.alive && o.side !== a.side) {
      const d = dist(a.x, a.y, o.x, o.y); if (d < bd) { bd = d; best = o; }
    }
    return best;
  }

  /* ---------- one tick ---------- */

  function turnToward(cur, want, max) {
    let d = want - cur;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    return cur + clamp(d, -max, max);
  }

  // A deployed line with no orders shuffles sideways until its end meets the end of the
  // nearest friendly line: gaps close, and lines standing on top of each other move apart.
  function linkUp(sim, a, dt, v) {
    const rxa = -Math.sin(a.facing), rya = Math.cos(a.facing);
    let best = null, bestGap = C.LINK_RANGE, bestDelta = 0, bx = 0, by = 0;
    for (const b of sim.armies) {
      if (!b.alive || b === a || b.side !== a.side || b.mode !== 'line' || b.charge) continue;
      if (Math.cos(a.facing - b.facing) < 0.3) continue;      // facing different ways: not one front
      const fx = Math.cos(b.facing), fy = Math.sin(b.facing), rx = -fy, ry = fx;
      const s = (a.x - b.x) * rx + (a.y - b.y) * ry, f = (a.x - b.x) * fx + (a.y - b.y) * fy;
      if (Math.abs(f) > 320) continue;
      const side = s > 0 ? 1 : s < 0 ? -1 : (a.id > b.id ? 1 : -1);
      const want = b.width / 2 + a.width / 2 * Math.abs(rxa * rx + rya * ry) + 6;
      const gap = Math.abs(s) - want;                          // negative means overlapping
      if (gap < bestGap) { bestGap = gap; best = b; bestDelta = side * want - s; bx = rx; by = ry; }
    }
    if (!best || Math.abs(bestDelta) < 4) return;
    const step = Math.min(Math.abs(bestDelta), v * C.LINE_ADV * dt) * Math.sign(bestDelta);
    const nx = clamp(a.x + bx * step, 20, C.W - 20), ny = clamp(a.y + by * step, 20, C.H - 20);
    // Never shuffle into the enemy.
    for (const k of [-0.5, 0, 0.5]) {
      const ox = rxa * a.width * k, oy = rya * a.width * k;
      const c1 = enemyClear(sim, a.side, nx + ox, ny + oy);
      if (c1 < C.MIN_GAP && c1 < enemyClear(sim, a.side, a.x + ox, a.y + oy)) return;
    }
    a.x = nx; a.y = ny;
  }

  // Slide a line back inside the map if either end hangs over the edge.
  function keepOnMap(a) {
    if (a.entering) { if (a.x > 40 && a.x < C.W - 40) a.entering = false; else return; }    // still marching on from off the map
    const rx = -Math.sin(a.facing), ry = Math.cos(a.facing), m = 12;
    a.width = Math.min(a.width, Math.abs(rx) > 0.02 ? (C.W - 2 * m) / Math.abs(rx) : Infinity, Math.abs(ry) > 0.02 ? (C.H - 2 * m) / Math.abs(ry) : Infinity);
    const hx = Math.abs(rx) * a.width / 2, hy = Math.abs(ry) * a.width / 2;
    a.x = clamp(a.x, m + hx, C.W - m - hx); a.y = clamp(a.y, m + hy, C.H - m - hy);
  }

  function updateState(sim, a, dt) {
    const e = a.near, d = a.nearDist;
    // The ground sets the pace: taken from the way the army moved last tick.
    { const mx = a.x - (a.px === undefined ? a.x : a.px), my = a.y - (a.py === undefined ? a.y : a.py), m = Math.hypot(mx, my);
      if (m > 0.01) a.pace = paceAt(sim, a.x, a.y, mx / m, my / m, a.mode === 'column' && !!a.order);
      else if (a.mode === 'column' && a.order) { const w = a.order.path && a.order.path[0] || a.order, L = Math.hypot(w.x - a.x, w.y - a.y) || 1; a.pace = paceAt(sim, a.x, a.y, (w.x - a.x) / L, (w.y - a.y) / L, true); }
      else a.pace = 1;
      a.px = a.x; a.py = a.y; }
    const v = speedOf(a.dots.length) * (a.pace || 1);
    if (a.rout) {
      // Cohesion comes back with time, or on getting near where it was running to.
      const r = a.rout;
      if (sim.time >= r.until || !a.order || a.mode !== 'column' || dist(a.x, a.y, r.x, r.y) < C.ROUT_NEAR) {
        a.rout = null;
        if (!r.line) { a.order = null; a.withdraw = false; }       // at a fall-back line it carries on and digs in
        sim.events.push({ t: sim.time, side: a.side, text: a.name + ' has rallied and takes orders again', x: a.x, y: a.y });
      }
    }
    if (a.mode === 'column') {
      if (a.rout) a.withdraw = true;
      else if (a.withdraw && (!e || d > C.CONTACT + 80)) a.withdraw = false;
      // Deploy on contact, or as soon as a deployed enemy line has us in range.
      if (e && !a.withdraw && (d < C.CONTACT || (d < rangeOf(e, a) - 25 && e.mode === 'line'))) { deploy(sim, a, e); return; }
      // An enemy battery close by, moving or not: form line and shoot it. (Not while pulling back from a fight.)
      if (a.gunNear && !a.withdraw && !a.rout && !a.entering && a.gunDist < C.FIRE - 10) {
        const g = a.gunNear, chase = a.order && a.order.gun === g.id ? g.id : a.chase;
        deploy(sim, a, { mode: 'line', x: g.x, y: g.y }); a.chase = chase; return;
      }
      // Ordered to attack a battery: keep after it wherever it goes, for as long as it can be seen.
      if (a.order && a.order.gun != null) {
        const g = gunById(sim, a.order.gun);
        if (!g || !sees(sim, a.side, g)) { a.order.gun = null; }
        else if (dist(g.x, g.y, a.order.x, a.order.y) > 50) { a.order.x = g.x; a.order.y = g.y; a.order.path = route(sim, a.x, a.y, g.x, g.y); }
      }
      if (a.order) {
        // March by the planned route, one point after another; the last point is the destination itself.
        const path = a.order.path, final = !path || path.length <= 1, w = final ? a.order : path[0];
        const dx = w.x - a.x, dy = w.y - a.y, L = Math.hypot(dx, dy);
        if (L <= v * dt + 1 && !final) { a.x = w.x; a.y = w.y; path.shift(); }
        else if (L <= v * dt + 1) { a.x = a.order.x; a.y = a.order.y; const dig = a.order.entrench; a.order = null; if (dig) { a.rout = null; entrench(sim, a, true); return; } }
        else {
          a.heading = Math.atan2(dy, dx);
          const nx = a.x + dx / L * v * dt, ny = a.y + dy / L * v * dt;
          // An enemy formation is a wall: a column cannot march through it.
          const c1 = enemyClear(sim, a.side, nx, ny);
          if (c1 < 60 && c1 < enemyClear(sim, a.side, a.x, a.y)) {
            if (!a.rout) { a.order = null; a.withdraw = false; return; }
            // Running men do not stop at an enemy in the way: they shy away from him and look for another way round.
            const q = a.nearPt || a.near, ex = q ? a.x - q.x : 0, ey = q ? a.y - q.y : 0, E = Math.hypot(ex, ey);
            if (E > 1) { const fx = a.x + ex / E * v * dt, fy = a.y + ey / E * v * dt; if (fx > 40 && fy > 40 && fx < C.W - 40 && fy < C.H - 40 && enemyClear(sim, a.side, fx, fy) >= enemyClear(sim, a.side, a.x, a.y)) { a.x = fx; a.y = fy; } }
            a.order.path = null;                                   // the planned way is shut: straight for home from here
            return;
          }
          a.x = nx; a.y = ny;
        }
        const last = a.trail[a.trail.length - 1];
        if (!last || dist(last.x, last.y, a.x, a.y) >= 5) {
          a.trail.push({ x: a.x, y: a.y });
          const maxPts = Math.ceil(a.dots.length / C.COL_ABREAST) * C.COL_RANK / 5 + 12;
          if (a.trail.length > maxPts) a.trail.splice(0, a.trail.length - maxPts);
        }
      }
      return;
    }
    // --- deployed in line ---
    if (a.charge) { updateCharge(sim, a, dt, v); return; }
    if (a.leaving > 0) {
      a.leaving -= dt;
      if (a.leaving <= 0) { a.leaving = 0; leaveTrench(sim, a); a.entrenched = false; a.dig = 0; unTrench(a); }
      return;
    }
    if (a.entrenched) return;                  // immobile, facing fixed
    if (a.digging) {
      if (a.digAt) {                                   // still walking to where the trench will be
        const dx = a.digAt.x - a.x, dy = a.digAt.y - a.y, L = Math.hypot(dx, dy), step = v * dt;
        const arrive = () => { a.digAt = null; a.laidBody = null; if (a.bend) a.bend = limitBend(sim, a, a.bend); trimFriendly(sim, a); trimEnemy(sim, a); };   // the enemy may have moved up meanwhile
        if (L <= step + 1) { a.x = a.digAt.x; a.y = a.digAt.y; arrive(); }
        else {
          // The enemy is a wall on the way there too: a line that would walk into them stops and digs where it stands.
          const mx = dx / L * step, my = dy / L * step; let blocked = false;
          for (const p of a.body) { const c1 = enemyClear(sim, a.side, p.x + mx, p.y + my, true); if (c1 < 60 && c1 < enemyClear(sim, a.side, p.x, p.y, true)) { blocked = true; break; } }
          if (blocked) arrive(); else { a.x += mx; a.y += my; }
        }
        return;
      }
      if (a.formed > 0.8) a.dig += dt / C.DIG_TIME;   // digging starts once the men are in place
      if (a.dig >= 1) {
        a.dig = 1; a.digging = false; a.entrenched = true;
        if (a.bend) a.bend = limitBend(sim, a, a.bend);
        trimFriendly(sim, a); trimEnemy(sim, a);
        if (!a.redug) sim.events.push({ t: sim.time, side: a.side, text: a.name + ' is entrenched' });   // say it once, not on every reshape
        a.redug = false;
      }
      return;
    }
    // A line left with no orders does not stand in the open trading fire with a trench: it digs in opposite.
    if (!a.order && a.firing && e && e.entrenched && !a.parent && !a.noAutoDig && a.formed > 0.8) {
      a.vsTrench = (a.vsTrench || 0) + dt;
      if (a.vsTrench > C.AUTO_DIG) { a.vsTrench = 0; sim.events.push({ t: sim.time, side: a.side, text: a.name + ' is digging in opposite the enemy trench' }); entrench(sim, a); return; }
    } else a.vsTrench = 0;
    const inContact = e && d < Math.max(C.RELEASE, rangeOf(e, a), rangeOf(a, e));   // in touch as long as either side can shoot
    if (inContact) {
      const p = aimPoint(a, e);
      a.facing = turnToward(a.facing, Math.atan2(p.y - a.y, p.x - a.x), C.LINE_TURN * dt);
    }
    // No enemy troops at hand but a battery in reach: front it. One it was sent to attack that has got
    // out of range is followed.
    if (!inContact && a.gunNear && a.gunDist < C.FIRE + 60) a.facing = turnToward(a.facing, Math.atan2(a.gunNear.y - a.y, a.gunNear.x - a.x), C.LINE_TURN * 2 * dt);
    if (a.chase != null && !a.order) {
      const g = gunById(sim, a.chase);
      if (!g || !sees(sim, a.side, g)) a.chase = null;
      else if (!inContact && a.gunNear === g && a.gunDist > C.FIRE - 30) { if (orderMove(sim, a, g.x, g.y) && a.order) a.order.gun = g.id; }
    }
    const want = desiredWidth(a, inContact ? e : null);
    // If an end of the line is running into an enemy formation, pull that end in.
    let squeezed = false;
    {
      const rx = -Math.sin(a.facing), ry = Math.cos(a.facing);
      for (const sg of [-1, 1]) {
        if (enemyClear(sim, a.side, a.x + rx * sg * a.width / 2, a.y + ry * sg * a.width / 2, true) < 70 && a.width > naturalWidth(a.dots.length) * 0.7) {
          squeezed = true; a.width -= 80 * dt; a.x -= rx * sg * 40 * dt; a.y -= ry * sg * 40 * dt;
        }
      }
    }
    if (!squeezed) a.width += clamp(want - a.width, -C.WIDTH_RATE * dt, C.WIDTH_RATE * dt);
    // An idle line does not stand and watch a neighbour being shot up just out of its range.
    if (!a.order && !a.firing && e && d > rangeOf(a, e) - 10 && d < C.SUPPORT_RANGE + 100 && e.firing) {
      const p = aimPoint(a, e), dx = p.x - a.x, dy = p.y - a.y, L = Math.hypot(dx, dy), step = v * C.LINE_ADV * dt;
      if (L > 1) { a.x += dx / L * step; a.y += dy / L * step; }
    } else if (!a.order && !squeezed) linkUp(sim, a, dt, v);
    keepOnMap(a);
    if (a.order) {
      if (!inContact || a.withdraw) { toColumn(a); return; }
      const dx = a.order.x - a.x, dy = a.order.y - a.y, L = Math.hypot(dx, dy);
      const step = v * C.LINE_ADV * dt;
      if (L <= step + 1 || d < C.MIN_GAP) { const dig = a.order.entrench && L <= step + 1; a.order = null; if (dig) entrench(sim, a, true); }
      else { a.x += dx / L * step; a.y += dy / L * step; }
    }
  }

  function updateDots(a, dt) {
    const n = a.dots.length;
    const sp = (speedOf(n) * 1.6 + 25) * dt;
    let formed = 0;
    const g = a.mode === 'line' ? lineGeom(a) : null;
    if (!g) computeRanks(a);
    for (let i = 0; i < n; i++) {
      const s = g ? lineSlot(a, i, g) : columnSlot(a, i);
      const d = a.dots[i];
      if (d.via) {
        // Reinforcements hurry up the supply road, then turn off it to join their army.
        const tx = s ? s.x : a.x, gap = tx - d.x, v = sp * 2.6;
        if (Math.abs(gap) <= 40) d.via = null;
        else { d.x += Math.sign(gap) * Math.min(v, Math.abs(gap)); d.y = roadY(d.via, d.x); continue; }
      }
      if (!s) continue;
      const dx = s.x - d.x, dy = s.y - d.y, L = Math.hypot(dx, dy);
      if (L <= sp) { d.x = s.x; d.y = s.y; formed++; if (d.reinf) d.reinf = false; }
      else { d.x += dx / L * sp; d.y += dy / L * sp; if (L < 14) formed++; }
    }
    a.formed = n ? formed / n : 0;
  }

  // Which way a line fronts at the point of it nearest to p: a bent trench faces different ways along its length.
  function frontAt(t, p) {
    const rx = -Math.sin(t.facing), ry = Math.cos(t.facing), fx = Math.cos(t.facing), fy = Math.sin(t.facing);
    const lat = clamp((p.x - t.x) * rx + (p.y - t.y) * ry, -t.width / 2, t.width / 2);
    const slope = t.bend ? (bendAt(t, Math.min(t.width / 2, lat + 15)) - bendAt(t, Math.max(-t.width / 2, lat - 15))) / 30 : 0;
    const nx = fx - rx * slope, ny = fy - ry * slope, L = Math.hypot(nx, ny) || 1;
    return { x: nx / L, y: ny / L };
  }
  // The two points, one on each formation, that are nearest each other.
  function closest(a, b) {
    let best = Infinity, s = null, t = null;
    for (const p of a.body) for (const q of b.body) {
      const d = (p.x - q.x) * (p.x - q.x) + (p.y - q.y) * (p.y - q.y);
      if (d < best) { best = d; s = p; t = q; }
    }
    return { d: Math.sqrt(best), s, t };
  }
  // An army shoots at every enemy it has in range and divides its fire among them. (Chargers, and
  // anyone with chargers on top of them, fight the nearest enemy only.)
  function fire(sim, a, dt) {
    a.firing = false; a.outOfArc = false; a.targets = [];
    const near = a.near;
    if (!near || a.rout) return;
    let list;
    if (a.charge) list = a.nearDist <= rangeOf(a, near) ? [near] : [];
    else if (near.charge) {
      // Men coming over the top draw every rifle: all the charging parties in range, not just the nearest.
      list = sim.armies.filter(e => e.alive && e.side !== a.side && e.charge && e.body.length && (e === near ? a.nearDist : closest(a, e).d) <= rangeOf(a, e));
    }
    else list = sim.armies.filter(e => e.alive && e.side !== a.side && e.body.length && (e === near ? a.nearDist : closest(a, e).d) <= rangeOf(a, e));
    if (!list.length) return;
    a.firing = true;
    for (const e of list) fireAt(sim, a, e, 1 / list.length, dt);
  }
  function fireAt(sim, a, e, share, dt) {
    const c = closest(a, e), S = c.s, T = c.t;                // where the fire leaves this army and where it lands
    a.targets.push({ id: e.id, s: S, t: T });
    const L = c.d || 1, ux = (T.x - S.x) / L, uy = (T.y - S.y) / L;
    let eff = (a.mode === 'line' ? 0.25 + 0.75 * a.formed : C.COLUMN_FIRE) * share;
    if (a.leaving > 0) eff *= 0.5;
    eff *= 1 - C.SUPP_FIRE * (a.supp || 0);                   // heads down under shellfire
    eff *= 1 - C.TIRED_FIRE * (1 - stamina(sim, a));          // tired men shoot worse
    if (disordered(sim, a)) eff *= C.ROUT_FIRE;
    const ac = a.charge, ec = e.charge;
    if (ac) eff *= ac.phase === 'advance' ? 0.3 : ac.phase === 'retreat' ? 0.1 : 1;
    if (a.mode === 'line' && c.d > 1) {
      const n = frontAt(a, S), ca = n.x * ux + n.y * uy;      // shooting out to a flank or behind is clumsy
      if (ca < C.FLANK_COS) { eff *= ca < C.REAR_COS ? C.REAR_DEALT : C.FLANK_DEALT; if (e === a.near) a.outOfArc = true; }
    }
    // Where does it land on the target: front, flank or rear of that stretch of its line?
    let ce = 1;
    if (e.mode === 'line' && c.d > 1) { const n = frontAt(e, T); ce = -(n.x * ux + n.y * uy); }
    let mult = 1, men = a.dots.length;
    // A charge is the business of the trench it is aimed at. Neighbours along the line can only help
    // from an angle and at longer range, with their own front to watch.
    if (ec && ec.phase !== 'retreat' && ec.target !== a.id && !ac) eff *= C.CHARGE_SUPPORT;
    if (ec && ec.target === a.id && a.entrenched) eff *= trenchHold(a);   // chargers meet only the men on the stretch they hit
    if (ec) {
      mult = ec.phase === 'advance' ? C.CHARGE_EXPOSED : ec.phase === 'retreat' ? C.CHARGE_RETREAT : C.CHARGE_MELEE;
      // A wrecked trench has lost its wire and firing steps: the men storming it cross more cheaply.
      if (ec.phase === 'advance' && ec.target === a.id && a.entrenched) mult -= (C.CHARGE_EXPOSED - C.CHARGE_WRECKED) * (1 - clamp((a.trench - C.TRENCH_FLOOR) / (1 - C.TRENCH_FLOOR), 0, 1));
    }
    else if (ac && ac.phase === 'melee') {
      // Hand to hand the trench gives no cover from fire, only an edge that shrinks as it is wrecked.
      // The state of the trench matters to the chargers alone: everyone else still shoots at full cover.
      const whole = e.entrenched ? clamp((e.trench - C.TRENCH_FLOOR) / (1 - C.TRENCH_FLOOR), 0, 1) : 0;
      mult = C.CHARGE_DEFENDER - (C.CHARGE_DEFENDER - C.MELEE_INTACT) * whole;
      if (e.entrenched || e.digging) {
        // A trench has only so much frontage, shared between every party storming it.
        let all = 0; for (const o of sim.armies) if (o.alive && o.charge && o.charge.phase === 'melee' && o.charge.target === e.id) all += o.dots.length;
        men = Math.min(men, e.dots.length * C.MELEE_FRONT * men / Math.max(men, all));
      }
      if (e.mode === 'line' && behind(e, a)) { mult = C.CHARGE_DEFENDER * C.REAR_MELEE; men = a.dots.length; e.flankedNow = true; e.rearNow = true; }   // taken from behind: the trench is no help at all
    }
    else if (e.mode === 'column') mult = C.COLUMN_VULN;
    else {
      const cover = e.entrenched ? 1 : e.digging && !e.digAt ? e.dig * 0.5 : 0;
      let def = 1 - (1 - C.ENTRENCH_DEF) * cover;
      if (e.entrenched) def = Math.min(1, def / trenchHold(e));          // a thinly held trench shelters its men less
      if (ce < C.REAR_COS) { def = C.REAR_TAKEN; e.flankedNow = true; e.rearNow = true; }            // from behind: devastating, trench or no trench
      else if (ce < C.FLANK_COS) { def = Math.min(1, def * 2) * C.FLANK_TAKEN; e.flankedNow = true; }
      mult = def;
    }
    if (e.rout) mult *= C.ROUT_COVER; else if (disordered(sim, e) && !e.entrenched) mult *= C.DISORDER_TAKEN;
    if (!(ac && ac.phase === 'melee') && ce >= C.REAR_COS) mult *= forestCover(sim, e);   // trees: cover from fire, not from men in the trench or behind
    mult *= 1 - C.HILL_DEF * Math.min(1.6, highGround(e, a));   // shooting uphill: the height shelters them, more so in a trench
    e.pending += C.FIRE_K * men * eff * mult * dt;
  }

  const disordered = (sim, a) => a.routed != null && sim.time - a.routed < C.DISORDER;
  // An army's stamina. An assault party is as tired as the army it came from: they share one meter.
  function stamina(sim, a) { const p = a.parent ? armyById(sim, a.parent) : null, v = (p || a).stamina; return v === undefined ? 1 : v; }
  // Tiredness comes from sustained fighting and goes with rest. Sitting in a trench trading pot shots
  // is rest; charging, being charged, fighting in the open and being pinned by shellfire are not.
  function updateStamina(sim, live, dt) {
    const charged = new Set();
    for (const p of live) if (p.alive && p.charge && p.charge.phase !== 'retreat' && p.charge.phase !== 'take') charged.add(p.charge.target);
    for (const a of live) if (a.alive && !a.parent) {
      if (a.stamina === undefined) a.stamina = 1;
      let d;
      if (detOf(sim, a)) d = -1 / C.TIRE_CHARGE;
      else if (charged.has(a.id)) d = -1 / C.TIRE_STORMED;
      else if (a.entrenched) d = (a.supp || 0) >= 0.4 ? 0 : 1 / C.REST_TRENCH;     // no rest under shellfire, but it does not tire them either
      else if (a.firing || (a.gunShots && a.gunShots.length)) d = -1 / C.TIRE_OPEN;
      else d = 1 / C.REST_IDLE;
      a.stamina = clamp(a.stamina + d * dt, 0, 1); a.tiring = d < 0;
    }
  }
  // Is army `a` behind the line of army `e`?
  function behind(e, a) {
    const o = segClosest(e, a.x, a.y);
    return Math.cos(Math.atan2(a.y - o.y, a.x - o.x) - e.facing) < C.REAR_COS;
  }
  function applyLosses(sim, a) {
    a.dmgAcc += a.pending; a.pending = 0;
    while (a.dmgAcc >= 1 && a.dots.length) {
      a.dmgAcc -= 1;
      const k = Math.floor(sim.rand() * a.dots.length);
      const d = a.dots[k];
      a.dots.splice(k, 1); a.lost++;
      sim.points[1 - a.side] += C.GUN_POINT;
      sim.corpses.push({ x: d.x, y: d.y, side: a.side, t: sim.time });
    }
    const away = a.det ? detOf(sim, a) : null;
    if (a.dots.length + (away ? away.dots.length : 0) <= Math.max(5, C.BREAK_FRAC * a.n0)) {
      for (const d of a.dots) sim.corpses.push({ x: d.x, y: d.y, side: a.side, t: sim.time });
      if (a.entrenched) leaveTrench(sim, a);
      a.dots.length = 0; a.alive = false;
      sim.events.push({ t: sim.time, side: a.side, text: a.name + (a.parent ? ' has been wiped out' : ' has broken'), big: true });
    }
    if (sim.corpses.length > C.MAX_CORPSES) sim.corpses.splice(0, sim.corpses.length - C.MAX_CORPSES);
  }

  /* ---------- artillery ---------- */

  const GUN_NAMES = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th', '10th', '11th', '12th'];
  // Buy a battery with points earned from kills. It comes in from that side's supply base, at the head of a road.
  function buyGun(sim, side) {
    if (sim.points[side] < C.GUN_COST || sim.guns.filter(g => g.alive && g.side === side).length >= C.GUN_MAX) return null;
    sim.points[side] -= C.GUN_COST;
    const r = sim.roads[sim.gunsBought[side] % sim.roads.length];
    const x0 = side === 0 ? 30 : C.W - 30, x1 = side === 0 ? 220 : C.W - 220;
    const g = { id: sim.nextId++, gun: true, side, name: GUN_NAMES[sim.gunsBought[side]++ % 12] + ' Battery', x: x0, y: roadY(r, x0), heading: side === 0 ? 0 : Math.PI,
      hp: C.GUN_HP, state: 'limbered', t: 0, order: null, aim: null, target: null, reload: 2, alive: true, firing: false, underFire: 0, ai: {},
      ammo: C.GUN_AMMO, laid: 0, supply: 1 };
    sim.guns.push(g);
    gunMove(sim, g, x1, roadY(r, x1));
    sim.events.push({ t: sim.time, side, text: g.name + ' has been bought and is coming up from the supply base' });
    return g;
  }
  // March a limbered battery. With `deploy` it unlimbers on arrival.
  function gunMove(sim, g, x, y, deploy) {
    if (!g.alive) return false;
    if (g.state !== 'limbered') {
      if (g.state !== 'packing') gunPack(sim, g);
      // Limbering up takes time: go once ready. (A battery that had not finished setting up is off at once.)
      if (g.state !== 'limbered') { g.next = { x, y, deploy: !!deploy }; return true; }
    }
    x = clamp(x, 30, C.W - 30); y = clamp(y, 30, C.H - 30);
    g.order = { x, y, deploy: !!deploy, path: route(sim, g.x, g.y, x, y) };
    return true;
  }
  function gunDeploy(sim, g) {
    if (!g.alive || g.state !== 'limbered') return false;
    g.order = null; g.next = null; g.state = 'setup'; g.t = C.GUN_SETUP; return true;
  }
  function gunPack(sim, g) {
    if (!g.alive || (g.state !== 'deployed' && g.state !== 'setup')) return false;
    g.next = null;
    if (g.state === 'setup') { g.state = 'limbered'; g.t = 0; return true; }   // never finished setting up: off at once
    g.state = 'packing'; g.t = C.GUN_TEARDOWN; g.firing = false; g.laid = 0; return true;
  }
  const gunToggle = (sim, g) => g.state === 'limbered' ? gunDeploy(sim, g) : gunPack(sim, g);
  // Give a battery something to shoot at: an enemy army or battery ({ army: id } / { gun: id }) or a spot ({ x, y }). null = its own choice.
  function gunTarget(sim, g, aim) { if (!g.alive) return false; g.aim = aim; return true; }

  const gunById = (sim, id) => sim.guns.find(o => o.id === id && o.alive);
  const armyById = (sim, id) => sim.armies.find(o => o.id === id && o.alive);
  // Where a battery would aim at what it has been told to hit, or null if that is gone or out of range.
  function aimAt(sim, g, aim) {
    let p = null;
    if (aim.gun != null) { const o = gunById(sim, aim.gun); if (o && sees(sim, g.side, o)) p = { x: o.x, y: o.y }; }
    else if (aim.army != null) {
      const a = armyById(sim, aim.army);
      if (a && a.dots.length && sees(sim, g.side, a)) {                   // a target lost in the fog cannot be followed
        // The nearest stretch of the army in range: a random man there.
        let best = null, bd = Infinity;
        for (let k = 0; k < 6; k++) { const d = a.dots[Math.floor(sim.rand() * a.dots.length)], r = dist(g.x, g.y, d.x, d.y); if (r >= C.GUN_MIN && r < bd) { bd = r; best = d; } }
        if (best && bd <= C.GUN_RANGE) p = { x: best.x, y: best.y };
      }
    } else p = { x: aim.x, y: aim.y };
    if (!p) return null;
    const r = dist(g.x, g.y, p.x, p.y);
    return r >= C.GUN_MIN && r <= C.GUN_RANGE ? p : null;
  }
  // A battery left to itself shoots at whatever is worth most: troops caught in the open first, then
  // enemy batteries, and a trench only when nothing better is in reach.
  function pickTarget(sim, g) {
    let best = null, bs = 0;
    for (const a of sim.armies) if (a.alive && a.side !== g.side && a.body.length && sees(sim, g.side, a)) {   // only what its side can see
      let r = Infinity; for (const p of a.body) { const d = dist(g.x, g.y, p.x, p.y); if (d >= C.GUN_MIN && d < r) r = d; }
      if (r > C.GUN_RANGE) continue;
      const v = a.dots.length * (a.entrenched ? 0.25 : a.digging ? 0.6 : a.mode === 'column' ? 1.3 : 1);
      const sc = v / (1 + r / 800);
      if (sc > bs) { bs = sc; best = { army: a.id }; }
    }
    for (const o of sim.guns) if (o.alive && o.side !== g.side && sees(sim, g.side, o)) {
      const r = dist(g.x, g.y, o.x, o.y); if (r < C.GUN_MIN || r > C.GUN_RANGE) continue;
      const sc = (o.state === 'deployed' ? 200 : 120) / (1 + r / 800);
      if (sc > bs) { bs = sc; best = { gun: o.id }; }
    }
    return best;
  }
  function gaussian(sim) { let u = 0; for (let i = 0; i < 4; i++) u += sim.rand(); return (u - 2) * 1.73; }  // about normal, sd 1
  function fireGun(sim, g, p) {
    g.spotted = spotted(sim, g.side, p.x, p.y);
    const r = dist(g.x, g.y, p.x, p.y), sd = (C.GUN_SCATTER + C.GUN_SCATTER_K * r) * 0.8 * gunSpread(g) / (g.spotted ? C.SPOT_GAIN : 1);
    const x = clamp(p.x + gaussian(sim) * sd, 0, C.W), y = clamp(p.y + gaussian(sim) * sd, 0, C.H);
    g.heading = Math.atan2(p.y - g.y, p.x - g.x);
    g.aimPt = { x: p.x, y: p.y, sd };
    sim.shells.push({ side: g.side, from: g.id, x0: g.x, y0: g.y, x, y, t0: sim.time, t1: sim.time + 0.6 + dist(g.x, g.y, x, y) / C.GUN_SHELL_SPEED });
    g.shotAt = sim.time;
  }
  // A scout in the air over the target watches the fall of shot and corrects it.
  const spotted = (sim, side, x, y) => sim.planes.some(p => p.alive && p.side === side && p.kind === 'scout' && p.state !== 'landed' && dist(p.x, p.y, x, y) < C.SPOT_RADIUS);
  // How far off a battery's shells land, as a share of normal: wider when it is shot up, tighter the longer it has been ranging in.
  const gunSpread = g => (1 + 0.6 * (1 - g.hp / C.GUN_HP)) * (1 - C.GUN_ZERO_GAIN * Math.min(1, g.laid / C.GUN_ZERO_TIME));
  // Seconds between shells: a damaged battery has lost guns and crews.
  const gunReload = g => C.GUN_RELOAD / (C.GUN_WORN + (1 - C.GUN_WORN) * Math.max(0, g.hp) / C.GUN_HP);
  function killDot(sim, a, k) {
    const d = a.dots[k];
    a.dots.splice(k, 1); a.lost++;
    sim.points[1 - a.side] += C.GUN_POINT; sim.gunKills[1 - a.side]++;
    sim.corpses.push({ x: d.x, y: d.y, side: a.side, t: sim.time });
  }
  function burst(sim, s) {
    sim.impacts.push({ x: s.x, y: s.y, t: sim.time, r: C.GUN_BLAST });
    shellForest(sim, s.x, s.y, C.GUN_BLAST);   // shellfire slowly turns a wood to stumps
    const B2 = C.GUN_BLAST * C.GUN_BLAST;
    for (const a of sim.armies) if (a.alive && a.side !== s.side && a.dots.length) {
      let p;
      if (a.entrenched) {
        const whole = clamp((a.trench - C.TRENCH_FLOOR) / (1 - C.TRENCH_FLOOR), 0, 1);
        p = C.GUN_KILL_WRECKED - (C.GUN_KILL_WRECKED - C.GUN_KILL_DUG) * whole;
        if (a.bunker) p *= C.BUNKER_SHELL;
      } else if (a.mode === 'column') p = C.GUN_KILL_COLUMN * (a.rout ? C.ROUT_COVER : 1);
      else if (a.digging && !a.digAt) p = C.GUN_KILL_OPEN - (C.GUN_KILL_OPEN - C.GUN_KILL_DUG) * a.dig * 0.5;
      else p = C.GUN_KILL_OPEN;
      p *= 1 - C.FOREST_SHELL_COVER * (a.wood || 0);   // trees take some of the blast, while they stand
      let hit = false;
      for (let k = a.dots.length - 1; k >= 0; k--) {
        const d = a.dots[k], q = (d.x - s.x) * (d.x - s.x) + (d.y - s.y) * (d.y - s.y);
        if (q < B2) { hit = true; if (sim.rand() < p * (1 - 0.4 * q / B2)) killDot(sim, a, k); }
      }
      if (hit) {
        // Surprise: a planned barrage pins men harder in its first seconds, if they had not been shelled for a while.
        const pl = s.plan != null ? sim.plans.find(q => q.id === s.plan) : null;
        const surp = pl && pl.id === s.plan && pl.surprise && pl.target === a.id && pl.phase === 'barrage' && sim.time - pl.barrageAt < C.PLAN_SURPRISE_TIME ? C.PLAN_SURPRISE : 1;
        (a.shellBy = a.shellBy || {})[s.from] = sim.time;
        (a.shellHits = a.shellHits || []).push(sim.time, s.from);
        a.shelled = sim.time; a.supp = Math.min(1, (a.supp || 0) + C.SUPP_HIT * surp * (a.entrenched && a.bunker ? 0.5 : 1));
        if (a.entrenched) { a.trench = Math.max(C.TRENCH_FLOOR, a.trench - C.GUN_TRENCH); a.wire = Math.max(0, (a.wire || 0) - C.WIRE_SHELL); a.hitAt = Math.max(a.hitAt || -999, sim.time); }
        applyLosses(sim, a);                    // only to see whether it breaks
      }
    }
    for (const o of sim.guns) if (o.alive && o.side !== s.side) {
      const d = dist(o.x, o.y, s.x, s.y);
      if (d < C.GUN_BLAST) { o.hp -= C.GUN_SHELL_DMG * (1 - 0.5 * d / C.GUN_BLAST); o.shelled = sim.time; }
    }
  }
  /* ---------- shell convoys ---------- */
  // A battery's shells come up from its side's base by wagon: one convoy every CONVOY_EVERY s while it has room,
  // along an open road and then across country to wherever the battery stands. A convoy that runs into the
  // enemy is lost. Where convoys keep passing they wear a dirt track into the ground.
  function sendConvoy(sim, g) {
    if (sim.time < (g.convoyAt || 0)) return;
    const coming = sim.convoys.filter(c => c.gun === g.id).reduce((n, c) => n + c.load, 0);
    if (g.ammo + coming >= C.GUN_AMMO - 1) return;
    g.convoyAt = sim.time + C.CONVOY_EVERY;
    const open = sim.roads.filter(r => !roadBlocked(sim, r, g));
    if (!open.length) return;                                  // every road cut: nothing gets through
    const load = Math.max(1, Math.round(C.CONVOY_LOAD * open.length / sim.roads.length * railBonus(sim, g.side)));
    const x0 = g.side === 0 ? 8 : C.W - 8;
    // The open road whose head is nearest the battery.
    const r = open.slice().sort((p, q) => Math.abs(roadY(p, g.x) - g.y) - Math.abs(roadY(q, g.x) - g.y))[0];
    const y0 = roadY(r, x0);
    sim.convoys.push({ id: sim.nextId++, side: g.side, gun: g.id, gunName: g.name, x: x0, y: y0, heading: g.side === 0 ? 0 : Math.PI, load, to: { x: g.x, y: g.y }, path: route(sim, x0, y0, g.x, g.y), cell: -1, t0: sim.time });
  }
  function updateConvoys(sim, dt) {
    const T = sim.track;
    for (let i = sim.convoys.length - 1; i >= 0; i--) {
      const c = sim.convoys[i], g = gunById(sim, c.gun);
      if (!g) { sim.convoys.splice(i, 1); continue; }           // its battery is gone: the wagons turn back
      // The battery has moved: find the way to where it is now.
      if (dist(g.x, g.y, c.to.x, c.to.y) > 120 && (!c.rerouteAt || sim.time - c.rerouteAt > 3)) { c.rerouteAt = sim.time; c.to = { x: g.x, y: g.y }; c.path = route(sim, c.x, c.y, g.x, g.y); }
      if (enemyClear(sim, c.side, c.x, c.y, true) < C.INTERCEPT) {
        sim.convoys.splice(i, 1);
        sim.corpses.push({ x: c.x, y: c.y, side: c.side, t: sim.time });
        sim.events.push({ t: sim.time, side: c.side, x: c.x, y: c.y, text: 'a shell convoy for ' + c.gunName + ' ran into the enemy and was destroyed' });
        continue;
      }
      let w = c.path && c.path.length ? c.path[0] : g, dx = w.x - c.x, dy = w.y - c.y, L = Math.hypot(dx, dy);
      if (L < 8 && c.path && c.path.length) { c.path.shift(); w = c.path.length ? c.path[0] : g; dx = w.x - c.x; dy = w.y - c.y; L = Math.hypot(dx, dy); }
      if (dist(c.x, c.y, g.x, g.y) < 22) { g.ammo = Math.min(C.GUN_AMMO, g.ammo + c.load); g.lastConvoy = sim.time; sim.convoys.splice(i, 1); continue; }
      if (L < 1) { c.path = []; continue; }
      const ux = dx / L, uy = dy / L, v = C.CONVOY_SPEED * paceAt(sim, c.x, c.y, ux, uy, true) * dt;
      c.x += ux * Math.min(v, L); c.y += uy * Math.min(v, L); c.heading = Math.atan2(uy, ux);
      // Wear the ground: every square entered off the roads gets a little more worn.
      const ci = Math.floor(c.x / T.st), cj = Math.floor(c.y / T.st), k = cj * T.nx + ci;
      if (k !== c.cell && ci >= 0 && cj >= 0 && ci < T.nx && cj < T.ny) {
        const was = c.offCell; c.cell = k; c.offCell = -1;
        if (!onRoad(sim, c.x, c.y)) {
          if (T.w[k] === 0) T.cells.push(k);
          T.w[k] += 1; T.dx[k] += ux; T.dy[k] += uy; T.px[k] += c.x; T.py[k] += c.y;   // where the wagons really went through it
          if (was != null && was >= 0 && was !== k) T.next[was] = k;                     // the track runs on from the square before
          c.offCell = k;
        }
      }
    }
  }
  function updateGuns(sim, dt) {
    for (let i = sim.shells.length - 1; i >= 0; i--) if (sim.shells[i].t1 <= sim.time) { const s = sim.shells[i]; sim.shells.splice(i, 1); burst(sim, s); }
    for (const a of sim.armies) a.gunShots = [];
    for (const g of sim.guns) if (g.alive) {
      // Enemy troops within rifle range shoot the gun crews down.
      g.underFire = 0; let overrun = null;
      for (const a of sim.armies) if (a.alive && a.side !== g.side && a.body.length && !(a.charge && a.charge.phase === 'retreat')) {
        let r = Infinity, from = null; for (const p of a.body) { const d = dist(g.x, g.y, p.x, p.y); if (d < r) { r = d; from = p; } }
        if (r > C.FIRE) continue;
        const eff = (a.mode === 'line' ? 0.25 + 0.75 * a.formed : C.COLUMN_FIRE) * (1 - C.SUPP_FIRE * (a.supp || 0));
        g.hp -= C.GUN_RIFLE * a.dots.length * eff * dt; g.underFire++;
        a.gunShots.push({ id: g.id, s: from, t: { x: g.x, y: g.y } });      // for the picture: who is shooting at which battery
        if (r < C.GUN_OVERRUN) overrun = a;
      }
      // Infantry in among the guns takes them: no battery survives being walked over.
      if (overrun && g.hp > 0) {
        g.alive = false; g.hp = 0; g.order = null;
        sim.events.push({ t: sim.time, side: g.side, text: g.name + ' has been overrun by enemy infantry', big: true });
        continue;
      }
      if (g.hp <= 0) {
        g.alive = false; g.hp = 0; g.order = null;
        sim.events.push({ t: sim.time, side: g.side, text: g.name + ' has been destroyed', big: true });
        continue;
      }
      // Shells come up the supply roads like reinforcements: a road an enemy army sits on brings none.
      if (!g.supplyAt || sim.time - g.supplyAt > 1) { g.supplyAt = sim.time; g.supply = sim.roads.filter(r => !roadBlocked(sim, r, g)).length / sim.roads.length; }
      sendConvoy(sim, g);
      if (g.state === 'setup' || g.state === 'packing') {
        g.t -= dt;
        if (g.t <= 0) {
          g.state = g.state === 'setup' ? 'deployed' : 'limbered'; g.t = 0; g.reload = Math.max(g.reload, 1.5);
          if (g.state === 'limbered' && g.next) { const n = g.next; g.next = null; gunMove(sim, g, n.x, n.y, n.deploy); }
        }
      } else if (g.state === 'limbered' && g.order) {
        const o = g.order;
        let w = o.path && o.path.length ? o.path[0] : o;
        let dx = w.x - g.x, dy = w.y - g.y, L = Math.hypot(dx, dy);
        if (L < 6 && o.path && o.path.length) { o.path.shift(); w = o.path.length ? o.path[0] : o; dx = w.x - g.x; dy = w.y - g.y; L = Math.hypot(dx, dy); }
        if (L < 6) { g.order = null; if (o.deploy) gunDeploy(sim, g); }
        else {
          const ux = dx / L, uy = dy / L, v = C.GUN_SPEED * paceAt(sim, g.x, g.y, ux, uy, true) * dt;
          const nx = g.x + ux * Math.min(v, L), ny = g.y + uy * Math.min(v, L);
          const now = enemyClear(sim, g.side, g.x, g.y), next = enemyClear(sim, g.side, nx, ny);
          // A battery never pushes into or through the enemy's line: it stops short and waits for orders.
          if (next < C.GUN_CLEAR && next < now) { g.order = null; g.blocked = sim.time; sim.events.push({ t: sim.time, side: g.side, text: g.name + ' halted: the enemy line is in the way' }); }
          else { g.x = nx; g.y = ny; g.heading = Math.atan2(uy, ux); }
        }
      } else if (g.state === 'deployed') {
        g.reload -= dt;
        // A battery in a planned offensive does what the plan says: hold its fire to stock shells, or shell the stretch.
        const pa = planGunAim(sim, g);
        if (pa) {
          const pl = pa.plan;
          g.laid += dt; g.planFire = pa.hold ? 'hold' : pl.phase;
          let q = pa.pt || (pa.aim ? aimAt(sim, g, pa.aim) : null);
          if (q && !gunReach(g, q.x, q.y)) q = null;
          g.target = pa.aim || null; g.firing = !!q && g.ammo >= 1;
          if (q && g.reload <= 0 && g.ammo >= 1) {
            fireGun(sim, g, q); g.ammo -= 1; pl.shells++;
            g.reload = gunReload(g) * (pa.fast ? C.PLAN_DRUMFIRE : 1) * (pl.held ? C.PLAN_HOLD_RELOAD : 1);
            sim.shells[sim.shells.length - 1].plan = pl.id;
          }
          continue;
        }
        g.planFire = null;
        let p = g.aim ? aimAt(sim, g, g.aim) : null;
        if (g.aim && !p && g.aim.x == null) {
          const gone = g.aim.gun != null ? !gunById(sim, g.aim.gun) : !armyById(sim, g.aim.army);
          if (gone) g.aim = null;                               // its target is destroyed: back to its own choice
        }
        if (!p && !g.aim) { const t = pickTarget(sim, g); g.target = t; if (t) p = aimAt(sim, g, t); }
        else g.target = g.aim;
        g.laid += dt;
        g.firing = !!p && g.ammo >= 1;
        if (p && g.reload <= 0 && g.ammo >= 1) { fireGun(sim, g, p); g.ammo -= 1; g.reload = gunReload(g); }
      }
    }
  }
  /* ---------- planned offensives ---------- */
  // One order ties assault armies, a follow-up army, batteries and a scout to a stretch of enemy trench and a
  // countdown: moving up, barrage, zero hour, assault, exploitation. Both sides use the same rules and the same
  // fog: a plan can only be laid against a trench its side can see, and its guns fire on what the side sees.
  const BARRAGES = { hurricane: { len: C.PLAN_HURRICANE, name: 'Hurricane' }, standard: { len: C.PLAN_STANDARD, name: 'Standard' }, long: { len: C.PLAN_LONG, name: 'Long' } };
  // A side's live offensives (a big side can run two at once), and one by its id.
  const plansOf = (sim, side) => sim.plans.filter(p => p.side === side);
  const planById = (sim, id) => sim.plans.find(p => p.id === id) || null;
  // The plan a unit is in, if it is in one of its side's live plans.
  function unitPlan(sim, u) {
    for (const p of sim.plans) if (p.side === u.side && (p.assault.includes(u.id) || p.follow === u.id || p.guns.includes(u.id) || p.scout === u.id)) return p;
    return null;
  }
  // How many offensives a side may run at once.
  const planMax = (sim, side) => sim.armies.filter(a => a.alive && a.side === side && !a.parent).length >= C.PLAN_BIG ? C.PLAN_MAX_BIG : 1;
  // The stretch of trench under attack, as it stands now: its centre, its run along the trench and its facing.
  function stretchNow(sim, p) {
    const t = armyById(sim, p.target);
    if (t && sees(sim, p.side, t)) {
      const s = p.stretch, rx = -Math.sin(t.facing), ry = Math.cos(t.facing);
      // Keep the stretch where it was laid: its centre slides along the trench as the trench moves.
      const lat = clamp((s.x - t.x) * rx + (s.y - t.y) * ry, -t.width / 2, t.width / 2), c = segClosest(t, t.x + rx * lat, t.y + ry * lat);
      p.seen = { x: c.x, y: c.y, rx, ry, fx: Math.cos(t.facing), fy: Math.sin(t.facing), half: Math.min(s.half, t.width / 2 + 30), at: sim.time };
    }
    return p.seen;
  }
  // A point to shell along the stretch: a man of the target's in it, or, out of sight, somewhere along where it was.
  function stretchPoint(sim, p, back) {
    const s = stretchNow(sim, p), t = armyById(sim, p.target);
    if (!back && t && sees(sim, p.side, t) && t.dots.length) {
      for (let k = 0; k < 8; k++) {
        const d = t.dots[Math.floor(sim.rand() * t.dots.length)];
        if (Math.abs((d.x - s.x) * s.rx + (d.y - s.y) * s.ry) <= s.half) return { x: d.x, y: d.y };
      }
    }
    const u = (sim.rand() * 2 - 1) * s.half, b = back || 0, lost = !t || !sees(sim, p.side, t);
    // A target lost in the fog is shelled where it was last seen, and the shells are spread wider.
    const j = lost ? (sim.rand() - 0.5) * 120 : 0;
    return { x: s.x + s.rx * (u + j) - s.fx * b, y: s.y + s.ry * (u + j) - s.fy * b };
  }
  // Why a unit cannot take part in an offensive against this target, or '' if it can.
  function planWhy(sim, side, t, u, role) {
    if (!u || !u.alive || u.side !== side) return 'gone';
    if (unitPlan(sim, u)) return 'in another offensive';
    if (role === 'assault') {
      if (u.parent || u.charge || detOf(sim, u)) return 'charging';
      if (u.rout || disordered(sim, u)) return 'disordered';
      if (!u.entrenched) return 'not dug in';
      if (stamina(sim, u) < C.PLAN_REST) return 'tired';
      if (u.dots.length < 60) return 'too weak';
      if (bodyDist(u, t).d > C.CHARGE_RANGE) return 'out of range';
      return '';
    }
    if (role === 'follow') {
      if (u.parent || u.charge || u.rout) return 'busy';
      if (bodyDist(u, t).d > C.PLAN_FOLLOW) return 'too far';
      return '';
    }
    if (role === 'gun') return u.gun || sim.guns.includes(u) ? '' : 'gone';
    if (role === 'scout') return u.plane && u.kind === 'scout' ? '' : 'not a scout';
    return 'gone';
  }
  // Why a side cannot plan an offensive just now, or ''.
  function planBlock(sim, side) {
    const n = plansOf(sim, side).length, max = planMax(sim, side);
    if (n >= max) return max > 1 ? 'Two offensives are already under way' : 'An offensive is already under way' + (n ? ' (with ' + C.PLAN_BIG + ' armies you could run two)' : '');
    const w = (sim.planWon[side] ? C.PLAN_WAIT_WON : C.PLAN_WAIT) - (sim.time - sim.planEnd[side]);
    if (w > 0) return 'The staff need ' + Math.ceil(w) + ' s more before the next offensive';
    return '';
  }
  // A stretch of the target's trench round a point, up to PLAN_STRETCH wide.
  function makeStretch(t, x, y, x2, y2) {
    const rx = -Math.sin(t.facing), ry = Math.cos(t.facing), lat = (px, py) => clamp((px - t.x) * rx + (py - t.y) * ry, -t.width / 2, t.width / 2);
    let a = lat(x, y), b = x2 == null ? null : lat(x2, y2);
    if (b == null || Math.abs(b - a) < 80) { const h = Math.min(C.PLAN_STRETCH, t.width) / 2; a = clamp(a, -t.width / 2 + h, t.width / 2 - h); b = a + h; a -= h; }
    if (a > b) [a, b] = [b, a];
    if (b - a > C.PLAN_STRETCH) { const m = (a + b) / 2; a = m - C.PLAN_STRETCH / 2; b = m + C.PLAN_STRETCH / 2; }
    const m = (a + b) / 2, c = segClosest(t, t.x + rx * m, t.y + ry * m);
    return { x: c.x, y: c.y, half: Math.max(60, (b - a) / 2) };
  }
  // The force the staff would propose: every fit dug-in army in reach, every battery, a scout if one is up.
  function planPropose(sim, side, targetId) {
    const t = armyById(sim, targetId);
    if (!t || t.side === side || !t.entrenched || !sees(sim, side, t)) return null;
    const own = sim.armies.filter(a => a.alive && a.side === side && !a.parent);
    const assault = own.filter(a => !planWhy(sim, side, t, a, 'assault')).sort((p, q) => bodyDist(p, t).d - bodyDist(q, t).d).slice(0, C.PLAN_ASSAULT_MAX).map(a => a.id);
    const guns = sim.guns.filter(g => g.alive && g.side === side && !unitPlan(sim, g)).map(g => g.id);
    const sc = sim.planes.find(p => p.alive && p.side === side && p.kind === 'scout' && !unitPlan(sim, p));
    return { target: t.id, assault, follow: null, followTo: null, guns, scout: sc ? sc.id : null, barrage: 'standard' };
  }
  // What the staff expect, from what the side has seen of the target: wire and trench at zero hour, how
  // pinned the defenders will be, shells fired, and an odds word.
  function planForecast(sim, side, spec) {
    const t = armyById(sim, spec.target);
    if (!t || !sees(sim, side, t)) return null;
    const B = BARRAGES[spec.barrage] || BARRAGES.standard, len = B.len;
    const sp = spec.stretch || makeStretch(t, t.x, t.y);
    let shells = 0, hits = 0, ready = 0, late = 0;
    // When each battery can open fire: those not deployed in reach must march up and unlimber first.
    const arrive = {}; let last = 0;
    for (const id of spec.guns) {
      const g = gunById(sim, id); if (!g) continue;
      const r = dist(g.x, g.y, sp.x, sp.y), inRange = r >= C.GUN_MIN && r <= C.GUN_RANGE;
      let w = 0;
      if (!(inRange && g.state === 'deployed')) {
        const go = r > C.GUN_RANGE ? r - C.GUN_RANGE * 0.8 : r < C.GUN_MIN ? C.GUN_MIN + 250 - r : 0;
        w = go / (C.GUN_SPEED * 0.9) + (g.state === 'setup' ? g.t || 0 : C.GUN_SETUP) + (g.state === 'deployed' && go > 0 ? C.GUN_TEARDOWN : 0);
        if (g.state === 'setup' && !go) w = g.t || 0;
      }
      arrive[id] = w; last = Math.max(last, w);
    }
    // The barrage opens when the last gun is up (or the wait runs out), never so early that zero hour comes before PLAN_MIN.
    const open = Math.max(Math.min(last, C.PLAN_MOVE_MAX), C.PLAN_MIN - len);
    for (const id of spec.guns) {
      const g = gunById(sim, id); if (!g) continue;
      const r = dist(g.x, g.y, sp.x, sp.y), inRange = r >= C.GUN_MIN && r <= C.GUN_RANGE;
      if (inRange && g.state === 'deployed') ready++;
      const fireFor = Math.max(0, len - Math.max(0, arrive[id] - open));
      if (fireFor < len) late++;
      const reload = gunReload(g) * C.PLAN_DRUMFIRE;
      const n = Math.min(fireFor / reload, g.ammo + C.GUN_AMMO_RATE * (g.supply == null ? 1 : g.supply) * railBonus(sim, side) * len);
      shells += n;
      // Share of shells that burst among the men on the stretch: tighter the nearer and better ranged in, much tighter spotted.
      const rr = Math.max(C.GUN_MIN, Math.min(C.GUN_RANGE, r)), sd = (C.GUN_SCATTER + C.GUN_SCATTER_K * rr) * 0.8 * (inRange && g.state === 'deployed' ? gunSpread(g) : 1) / (spec.scout != null ? C.SPOT_GAIN : 1);
      hits += n * clamp(1.1 * C.GUN_BLAST / (sd + C.GUN_BLAST * 0.6), 0.15, 0.95);
    }
    const wire = Math.max(0, (t.wire || 0) - hits * C.WIRE_SHELL);
    const trench = Math.max(C.TRENCH_FLOOR, t.trench - hits * C.GUN_TRENCH);
    const rate = hits / len;   // bursts a second on the stretch
    let pin = clamp(rate * C.SUPP_HIT * C.SUPP_DECAY * 0.7 * (t.bunker ? 0.5 : 1), 0, 1);
    if (spec.barrage === 'hurricane' && sim.time - (t.shelled || -999) > C.PLAN_SURPRISE_QUIET) pin = Math.min(1, pin * C.PLAN_SURPRISE);
    // Men going over the top against men in the stretch.
    let atk = 0;
    for (const id of spec.assault) { const a = armyById(sim, id); if (a) atk += a.dots.length * C.CHARGE_SHARE; }
    // Neighbouring enemy armies the side can see fire on the chargers too, at CHARGE_SUPPORT strength.
    let help = 0;
    for (const o of sim.armies) if (o.alive && o !== t && o.side === t.side && !o.parent && o.dots.length && sees(sim, side, o)) { const c = segClosest(o, sp.x, sp.y); if (o.mode === 'line' && dist(c.x, c.y, sp.x, sp.y) < C.FIRE + sp.half) help += o.dots.length * C.CHARGE_SUPPORT; }
    const share = Math.min(1, (sp.half * 2) / Math.max(1, t.width)), def = Math.max(1, t.dots.length * Math.max(share, 0.6) * trenchHold(t, t.dots.length) + help);
    const kills = hits * C.GUN_BLAST * 0.3 * (C.GUN_KILL_DUG + (C.GUN_KILL_WRECKED - C.GUN_KILL_DUG) * 0.5) * (t.bunker ? C.BUNKER_SHELL : 1);
    // Trench cover: a whole trench whose men are not pinned down makes every defender count for much more.
    const whole = clamp((trench - C.TRENCH_FLOOR) / (1 - C.TRENCH_FLOOR), 0, 1);
    const score = atk / Math.max(1, def - kills) * (1 + 1.2 * pin) * (1 - 0.35 * wire) / (1 + C.PLAN_COVER * whole * (1 - pin)) * C.PLAN_ODDS_K;
    const word = !atk ? 'none' : score < C.PLAN_EVEN ? 'poor' : score < C.PLAN_GOOD ? 'even' : 'good';
    return { wire, trench, pin, shells: Math.round(shells), hits: Math.round(hits), score, word, ready, late, guns: spec.guns.length, bunker: !!t.bunker, wire0: t.wire || 0, trench0: t.trench, attackers: Math.round(atk), defenders: t.dots.length };
  }
  // Confirm an offensive. spec: { target, stretch {x, y, half} or click point, assault [ids], follow, followTo, guns [ids], scout, barrage }.
  function planOffensive(sim, side, spec) {
    const why = planBlock(sim, side); if (why) return { ok: false, why };
    const t = armyById(sim, spec.target);
    if (!t || t.side === side || !t.entrenched || !sees(sim, side, t)) return { ok: false, why: 'Pick an enemy trench you can see' };
    if (plansOf(sim, side).some(q => q.target === t.id)) return { ok: false, why: 'That trench is already the target of an offensive' };
    const assault = (spec.assault || []).filter(id => !planWhy(sim, side, t, armyById(sim, id), 'assault')).slice(0, C.PLAN_ASSAULT_MAX);
    if (!assault.length) return { ok: false, why: 'No assault army: one must be dug in within ' + C.CHARGE_RANGE + ' of the target, at least half rested' };
    let follow = spec.follow != null && !assault.includes(spec.follow) && !planWhy(sim, side, t, armyById(sim, spec.follow), 'follow') ? spec.follow : null;
    const guns = (spec.guns || []).filter(id => gunById(sim, id) && gunById(sim, id).side === side && !unitPlan(sim, gunById(sim, id))).slice(0, C.GUN_MAX);
    const sc = spec.scout != null ? sim.planes.find(p => p.id === spec.scout && p.alive && p.side === side && p.kind === 'scout' && !unitPlan(sim, p)) : null;
    const B = BARRAGES[spec.barrage] ? spec.barrage : 'standard';
    const st = spec.stretch && spec.stretch.half ? spec.stretch : makeStretch(t, (spec.stretch || t).x, (spec.stretch || t).y);
    const lost0 = {}; for (const id of assault.concat(follow != null ? [follow] : [], [t.id])) lost0[id] = armyById(sim, id).lost || 0;
    const p = {
      id: sim.nextId++, side, target: t.id, targetName: t.name, stretch: { x: st.x, y: st.y, half: st.half }, assault, follow, followTo: follow != null ? spec.followTo || null : null,
      guns, scout: sc ? sc.id : null, barrage: B, phase: 'moving', t0: sim.time, barrageAt: null, zero: null, held: false, rehearsed: true,
      lost0, shells: 0, forecast: planForecast(sim, side, Object.assign({}, spec, { assault, guns, stretch: st, barrage: B })), sent: [], ai: !!spec.ai
    };
    sim.plans.push(p);
    stretchNow(sim, p);
    for (const id of guns) { const g = gunById(sim, id); g.aim = null; }
    const names = assault.map(id => armyById(sim, id).name.replace(' Army', '')).join(' and ');
    sim.events.push({ t: sim.time, side, secret: true, text: 'offensive planned against ' + (side === 0 ? 'enemy ' : 'your ') + t.name + ': ' + names + ' to go over the top after a ' + BARRAGES[B].name.toLowerCase() + ' barrage', x: st.x, y: st.y });
    return { ok: true, plan: p };
  }
  // Hold the countdown, or let it run again.
  // id picks one of the side's offensives; without it, the first.
  const pickPlan = (sim, side, id) => id != null ? sim.plans.find(p => p.id === id && p.side === side) : plansOf(sim, side)[0];
  function planHold(sim, side, on, id) {
    const p = pickPlan(sim, side, id); if (!p || p.phase === 'assault' || p.phase === 'exploit') return false;
    p.held = on === undefined ? !p.held : !!on; return true;
  }
  // Zero hour now, with whatever the barrage has done so far. The assault armies lose their rehearsal.
  function planGo(sim, side, id) {
    const p = pickPlan(sim, side, id); if (!p || (p.phase !== 'moving' && p.phase !== 'barrage')) return false;
    p.held = false; p.rehearsed = false; p.zero = sim.time; if (p.phase === 'moving') { p.phase = 'barrage'; p.barrageAt = sim.time; }
    return true;
  }
  // Call it off. Before zero hour it costs only the shells fired; after, the chargers fall back.
  function planCancel(sim, side, why, id) {
    const p = pickPlan(sim, side, id); if (!p) return false;
    if (p.phase === 'assault') for (const id of p.sent) { const q = armyById(sim, id); if (q && q.charge) fallBack(sim, q); }
    endPlan(sim, p, 'called off' + (why ? ' (' + why + ')' : ''), false);
    return true;
  }
  // A unit given other orders leaves the plan.
  function planDrop(sim, id) {
    for (const p of sim.plans) {
      if (p.follow === id) { p.follow = null; p.followTo = null; }
      if (p.scout === id) p.scout = null;
      const g = p.guns.indexOf(id); if (g >= 0) p.guns.splice(g, 1);
      const a = p.assault.indexOf(id); if (a >= 0 && (p.phase === 'moving' || p.phase === 'barrage')) p.assault.splice(a, 1);
    }
  }
  // kind: 'won', 'failed' or 'ended' (the target went for some other reason: neither a win nor a defeat).
  function endPlan(sim, p, result, won, kind) {
    // Losses of the armies in it only: the assault armies, their charging parties and the follow-up, against the target.
    const any = id => sim.armies.find(o => o.id === id);
    let mine = 0, theirs = 0;
    for (const id in p.lost0) { const a = any(Number(id)); if (!a) continue; const d = (a.lost || 0) - p.lost0[id]; if (a.side === p.side) mine += d; else theirs += d; }
    for (const id of p.sent) { const q = any(id); if (q) mine += q.lost || 0; }
    const s = p.seen || p.stretch;
    const tired = p.assault.map(id => armyById(sim, id)).filter(Boolean).map(a => a.name.replace(' Army', '') + ' ' + Math.round(stamina(sim, a) * 100) + '%');
    p.report = { id: p.id, side: p.side, won, kind: kind || (won ? 'won' : 'failed'), result, target: p.targetName, mine: mine * C.MEN_PER_DOT, theirs: theirs * C.MEN_PER_DOT, shells: p.shells, time: Math.round(sim.time - p.t0), x: s.x, y: s.y, t: sim.time, tired, barrage: p.barrage, forecast: p.forecast && p.forecast.word, score: p.forecast && Math.round(p.forecast.score * 100) / 100, sent: p.sent.length };
    sim.reports.push(p.report);
    for (const id of p.guns) { const g = gunById(sim, id); if (g) g.aim = null; }
    const i = sim.plans.indexOf(p); if (i >= 0) sim.plans.splice(i, 1);
    sim.planEnd[p.side] = sim.time; sim.planWon[p.side] = !!won;
    sim.events.push({ t: sim.time, side: p.side, secret: true, big: true, report: p.report,
      text: 'offensive against ' + (p.side === 0 ? 'enemy ' : 'your ') + p.targetName + ' ' + result + ': ' + Math.round(mine * C.MEN_PER_DOT).toLocaleString('en-US') + ' men lost, ' + Math.round(theirs * C.MEN_PER_DOT).toLocaleString('en-US') + ' of theirs', x: s.x, y: s.y });
  }
  // Where a battery in the plan should stand: in reach of the stretch, as far back as it can be.
  function planGunSpot(sim, p, g) {
    const s = p.seen || p.stretch;
    let dx = g.x - s.x, dy = g.y - s.y, L = Math.hypot(dx, dy) || 1; dx /= L; dy /= L;
    const back = p.side === 0 ? -1 : 1;
    if (dx * back < 0.3) { dx = back * 0.8; dy = dy < 0 ? -0.6 : 0.6; }
    for (const r of [Math.min(Math.max(L, C.GUN_MIN + 250), C.GUN_RANGE * 0.8), C.GUN_RANGE * 0.88, C.GUN_RANGE * 0.94]) {
      const x = clamp(s.x + dx * r, 60, C.W - 60), y = clamp(s.y + dy * r, 60, C.H - 60);
      if (enemyClear(sim, p.side, x, y) > C.FIRE + 150) return { x, y };
    }
    return null;
  }
  // What a battery in a live plan does this moment: { hold } to save its shells, { pt } to fire there, or null for its own choice.
  function planGunAim(sim, g) {
    const p = sim.plans.find(q => q.side === g.side && q.guns.includes(g.id)); if (!p) return null;
    const r = planGunAim1(sim, g, p); if (r) r.plan = p;
    return r;
  }
  function planGunAim1(sim, g, p) {
    if (p.phase === 'moving') return { hold: true };
    if (p.phase === 'barrage') return { pt: stretchPoint(sim, p), fast: !p.held };
    if (p.phase === 'assault') {
      // A third of the guns stay on the trench until the chargers are close to it; the rest lift beyond it and onto enemy batteries.
      const k = p.guns.indexOf(g.id), stay = k % 3 === 0 && !p.lifted;
      if (stay) return { pt: stretchPoint(sim, p) };
      if (k % 3 === 1) {
        let best = null, bd = Infinity;
        for (const o of sim.guns) if (o.alive && o.side !== g.side && sees(sim, g.side, o) && gunReach(g, o.x, o.y)) { const d = dist(g.x, g.y, o.x, o.y); if (d < bd) { bd = d; best = o; } }
        if (best) return { pt: { x: best.x, y: best.y } };
      }
      return { pt: stretchPoint(sim, p, C.PLAN_LIFT) };
    }
    if (p.phase === 'exploit') { const t = armyById(sim, p.target); return t && sees(sim, g.side, t) ? { aim: { army: t.id } } : { pt: stretchPoint(sim, p, C.PLAN_LIFT * 2) }; }
    return null;
  }
  function updatePlans(sim, dt) {
    for (const p of sim.plans.slice()) {
      const side = p.side, t = armyById(sim, p.target);
      // Units that are gone or have left the plan.
      p.guns = p.guns.filter(id => gunById(sim, id));
      if (p.scout != null && !sim.planes.some(q => q.id === p.scout && q.alive)) p.scout = null;
      if (p.follow != null && !armyById(sim, p.follow)) p.follow = null;
      if (p.phase === 'moving' || p.phase === 'barrage') {
        p.assault = p.assault.filter(id => { const a = armyById(sim, id); return a && a.entrenched && !a.rout; });
        if (!p.assault.length) { endPlan(sim, p, 'called off: no assault army left', false); continue; }
        if (!t || !(t.entrenched || t.digging)) {
          // The target is out of its trench. If our own barrage did it, that is a win; otherwise the plan just ends.
          const rec = sim.armies.find(o => o.id === p.target), nm = (side === 0 ? 'enemy ' : 'your ') + p.targetName;
          const ours = rec && p.phase === 'barrage' && p.shells > 0 && rec.shellBy && p.guns.some(id => sim.time - (rec.shellBy[id] || -999) < 15);
          const gone = !rec || !rec.alive;
          if (ours) {
            p.phase = 'exploit'; p.exploitAt = sim.time; p.lifted = true;
            p.byBarrage = gone ? 'succeeded: the barrage broke them' : 'succeeded: the barrage drove them out';
            sim.events.push({ t: sim.time, side, secret: true, big: side === 0, text: nm + (gone ? ' has been broken by the barrage before zero hour' : ' has been shelled out of its trench before zero hour') + ': the offensive goes on to exploit it', x: p.seen.x, y: p.seen.y });
            continue;
          }
          endPlan(sim, p, 'ended early: ' + (gone ? 'the defenders were destroyed by other fire' : t.rout ? 'the defenders were driven out by another attack' : 'the defenders left that trench'), false, 'ended');
          continue;
        }
        if (p.held) { if (p.zero != null) p.zero += dt; }
      }
      // The scout goes to the target and circles it.
      if (p.scout != null && (p.phase !== 'exploit') && (!sim.planAir || sim.time - sim.planAir > 2)) {
        const q = sim.planes.find(o => o.id === p.scout), s = p.seen || p.stretch;
        if (q && q.state !== 'returning' && (!q.order || dist(q.order.x, q.order.y, s.x, s.y) > 150) && !(q.state === 'landed' && q.next)) planeTo(sim, q, s.x, s.y);
      }
      if (p.phase === 'moving') {
        // Guns move up and deploy where they can reach the stretch; meanwhile they hold their fire and fill up.
        let ready = 0;
        if (!p.moveAt || sim.time - p.moveAt > 1) {
          p.moveAt = sim.time;
          const s = stretchNow(sim, p);
          for (const id of p.guns) {
            const g = gunById(sim, id), ok = gunReach(g, s.x, s.y);
            if (g.state === 'limbered' && !g.order) { if (ok) gunDeploy(sim, g); else { const sp = planGunSpot(sim, p, g); if (sp) gunMove(sim, g, sp.x, sp.y, true); } }
            else if ((g.state === 'deployed' || g.state === 'setup') && !ok && !g.next) { const sp = planGunSpot(sim, p, g); if (sp) gunMove(sim, g, sp.x, sp.y, true); }
          }
        }
        for (const id of p.guns) { const g = gunById(sim, id), s = p.seen || p.stretch; if (g.state === 'deployed' && gunReach(g, s.x, s.y)) ready++; }
        const allUp = ready === p.guns.length, len = BARRAGES[p.barrage].len;
        // The barrage opens once every gun is up (or the wait has run too long), timed so zero hour is never sooner than the shortest countdown.
        if (!p.held && (allUp || sim.time - p.t0 > C.PLAN_MOVE_MAX) && sim.time >= p.t0 + C.PLAN_MIN - len) {
          p.phase = 'barrage'; p.barrageAt = sim.time; p.zero = sim.time + len;
          if (t) p.surprise = sim.time - (t.shelled || -999) > C.PLAN_SURPRISE_QUIET;
          sim.events.push({ t: sim.time, side, secret: true, text: (p.guns.length ? 'barrage has opened on ' : 'countdown has started against ') + (side === 0 ? 'enemy ' : 'your ') + p.targetName + ': zero hour in ' + Math.round(len) + ' s', x: p.seen.x, y: p.seen.y });
        }
        continue;
      }
      if (p.phase === 'barrage') {
        if (p.held || sim.time < p.zero) continue;
        // Zero hour: every assault army sends its men over the top in the same second.
        p.phase = 'assault'; p.zeroAt = sim.time;
        for (const id of p.assault) {
          const a = armyById(sim, id); if (!a) continue;
          a.chargedAt = undefined;                         // the plan has given it the time it needs
          if (charge(sim, a, t)) { const q = detOf(sim, a); if (q) { if (p.rehearsed) q.charge.brk = C.PLAN_BREAK; q.charge.plan = p.id; p.sent.push(q.id); } }
        }
        sim.events.push({ t: sim.time, side, secret: true, big: side === 0, text: 'zero hour: ' + (p.sent.length ? p.sent.length + (p.sent.length === 1 ? ' assault goes' : ' assaults go') + ' over the top' : 'nobody could go over the top'), x: p.seen.x, y: p.seen.y });
        if (!p.sent.length) endPlan(sim, p, 'failed: nobody went over the top', false);
        continue;
      }
      if (p.phase === 'assault') {
        const parties = p.sent.map(id => sim.armies.find(o => o.id === id)).filter(q => q && q.alive && q.charge);
        if (!p.lifted && parties.some(q => q.charge.reached || (q.near && q.near.id === p.target && q.nearDist < C.PLAN_LIFT_AT))) p.lifted = true;
        // Taken: a party is holding the trench, or the defenders have been thrown out of it.
        const won = parties.some(q => q.charge.phase === 'take') || (t && (t.rout || t.takenBy)) || (!t && p.sent.length && sim.armies.some(o => o.alive && o.side === side && o.entrenched && dist(o.x, o.y, p.seen.x, p.seen.y) < 200));
        if (won) {
          p.phase = 'exploit'; p.exploitAt = sim.time;
          sim.events.push({ t: sim.time, side, secret: true, big: side === 0, text: (side === 0 ? 'enemy ' : 'your ') + p.targetName + ' has been driven from its trench: the offensive has broken in', x: p.seen.x, y: p.seen.y });
          continue;
        }
        if (!parties.length || parties.every(q => q.charge.phase === 'retreat')) endPlan(sim, p, 'failed: the assault was beaten off', false);
        continue;
      }
      if (p.phase === 'exploit') {
        // The follow-up army climbs out and goes through the gap: to the place it was given, dug in there,
        // or after the beaten defenders while they are shaken.
        const f = p.follow != null ? armyById(sim, p.follow) : null;
        if (f && !f.rout && (!p.followAt || sim.time - p.followAt > 3)) {
          p.followAt = sim.time;
          if ((f.entrenched || f.digging) && f.leaving <= 0 && !p.followSent) entrench(sim, f);
          else if (!f.entrenched && f.leaving <= 0 && !f.digging) {
            if (p.followTo) { if (!p.followSent) { orderMove(sim, f, p.followTo.x, p.followTo.y, true); p.followSent = true; } }
            else if (t && t.alive && sees(sim, side, t)) { if (!f.order || dist(f.order.x, f.order.y, t.x, t.y) > 150) orderMove(sim, f, t.x, t.y); p.followSent = true; }
            else if (!p.followSent) { const s = p.seen; orderMove(sim, f, s.x - s.fx * 150, s.y - s.fy * 150, true); p.followSent = true; }
          }
        }
        if (sim.time - p.exploitAt >= C.PLAN_EXPLOIT) endPlan(sim, p, p.byBarrage || 'succeeded: the trench was taken', true);
      }
    }
    // Concentrated shellfire on one army: three or more batteries landing shells on it for a while is a warning sign.
    if (!sim.concAt || sim.time - sim.concAt >= 1) {
      sim.concAt = sim.time;
      for (const a of sim.armies) if (a.alive && !a.parent && a.shellBy) {
        let n = 0; for (const id in a.shellBy) { if (sim.time - a.shellBy[id] < C.PLAN_CONC_WINDOW) n++; else delete a.shellBy[id]; }
        if (n >= C.PLAN_CONC_GUNS) { if (a.concSince == null) a.concSince = sim.time; } else a.concSince = null;
        // A short, heavy burst counts too (a hurricane barrage): two batteries landing five shells in ten seconds.
        const h = a.shellHits || [];
        while (h.length && sim.time - h[0] > C.PLAN_WARN_WINDOW) h.splice(0, 2);
        const from = new Set(); for (let k = 1; k < h.length; k += 2) from.add(h[k]);
        const heavy = from.size >= C.PLAN_WARN_GUNS && h.length / 2 >= C.PLAN_WARN_HITS;
        if ((heavy || (a.concSince != null && sim.time - a.concSince >= C.PLAN_CONC_TIME)) && sim.time - (a.concWarn || -999) > 90) {
          a.concWarn = sim.time;
          const m = Math.max(n, from.size);
          sim.events.push({ t: sim.time, side: a.side, big: true, conc: true, text: a.name + ' is under heavy fire from ' + m + ' enemy batteries: an attack may be coming' });
        }
      }
    }
  }

  /* ---------- the store ---------- */

  const COSTS = { gun: C.GUN_COST, army: C.COST_ARMY, scout: C.COST_SCOUT, fighter: C.COST_FIGHTER };
  // Why an item cannot be bought now, or '' if it can.
  function cantBuy(sim, side, item) {
    if (item === 'gun' && sim.guns.filter(g => g.alive && g.side === side).length >= C.GUN_MAX) return 'You have ' + C.GUN_MAX + ' batteries, the most allowed';
    if (item === 'army' && sim.armies.filter(a => a.alive && a.side === side && !a.parent).length >= C.ARMY_LIMIT) return 'You have ' + C.ARMY_LIMIT + ' armies, the most allowed';
    if ((item === 'scout' || item === 'fighter') && sim.planes.filter(p => p.alive && p.side === side).length >= C.PLANE_MAX) return 'You have ' + C.PLANE_MAX + ' aircraft, the most allowed';
    if (sim.points[side] < COSTS[item]) return 'Needs ' + COSTS[item] + ' points';
    return '';
  }
  function buy(sim, side, item) {
    if (cantBuy(sim, side, item)) return null;
    if (item === 'gun') return buyGun(sim, side);
    sim.points[side] -= COSTS[item];
    if (item === 'army') return buyArmy(sim, side);
    return buyPlane(sim, side, item);
  }
  // A replacement army comes on from the supply base along the road with the fewest columns on it.
  function buyArmy(sim, side) {
    const a = makeArmy(sim, side, 300, side === 0 ? 0 : C.W, C.H / 2, side === 0 ? 0 : Math.PI);
    let best = sim.roads[0], bn = Infinity;
    for (const r of sim.roads) {
      const n = sim.armies.filter(o => o.alive && o !== a && o.side === side && Math.abs(o.y - roadY(r, o.x)) < 60 && (side === 0 ? o.x < 700 : o.x > C.W - 700)).length;
      if (n < bn) { bn = n; best = r; }
    }
    putOnRoad(sim, a, best, -60);
    sim.armiesBought[side]++;
    sim.events.push({ t: sim.time, side, text: a.name + ' (3,000 troops) is coming up the road from the supply base' });
    return a;
  }

  /* ---------- aircraft ---------- */

  // Aircraft are based off the map, behind each side's own edge. They fly on from there and leave that way for repairs.
  const airfield = (sim, side) => ({ x: side === 0 ? -70 : C.W + 70, y: C.H / 2 });
  function buyPlane(sim, side, kind) {
    const T = kind === 'scout' ? C.SCOUT : C.FIGHTER, f = airfield(sim, side);
    const n = sim.planes.filter(p => p.side === side && p.kind === kind).length + 1;
    const p = { id: sim.nextId++, plane: true, kind, side, name: ordinal(n) + (kind === 'scout' ? ' Scout' : ' Fighter'), x: f.x, y: f.y, heading: side === 0 ? 0 : Math.PI,
      hp: T.hp, state: 'landed', order: null, next: null, target: null, alive: true, firing: false, ai: {} };
    sim.planes.push(p);
    sim.planesBought[side]++;
    sim.events.push({ t: sim.time, side, text: p.name + ' is ready to fly' });
    return p;
  }
  // Send an aircraft somewhere. It circles there until told otherwise. One still under repair goes when repaired.
  function planeTo(sim, p, x, y) {
    if (!p.alive) return false;
    x = clamp(x, 60, C.W - 60); y = clamp(y, 60, C.H - 60);
    const T = p.kind === 'scout' ? C.SCOUT : C.FIGHTER;
    if (p.state === 'landed' && p.hp < T.hp) { p.next = { x, y }; return true; }
    p.state = 'air'; p.order = { x, y }; p.next = null; return true;
  }
  function planeHome(sim, p) { if (!p.alive || p.state === 'landed') return false; p.state = 'returning'; p.target = null; return true; }
  function updatePlanes(sim, dt) {
    for (const p of sim.planes) if (p.alive) { p.firing = false; p.hit = false; }
    for (const p of sim.planes) if (p.alive) {
      const T = p.kind === 'scout' ? C.SCOUT : C.FIGHTER, home = airfield(sim, p.side);
      if (p.state === 'landed') {
        p.x = home.x; p.y = home.y; p.target = null;
        p.hp = Math.min(T.hp, p.hp + T.hp * dt / C.PLANE_REPAIR);
        if (p.hp >= T.hp && p.next) { const n = p.next; p.next = null; planeTo(sim, p, n.x, n.y); }
        continue;
      }
      if (p.state === 'air' && p.hp < T.hp * C.PLANE_LOW) { p.state = 'returning'; p.target = null; sim.events.push({ t: sim.time, side: p.side, text: p.name + ' is badly hit and heading home' }); }
      // Enemy aircraft in sight: a fighter goes after the nearest; a scout only takes pot shots at anything close.
      let foe = null, fd = Infinity;
      for (const q of sim.planes) if (q.alive && q.side !== p.side && q.state !== 'landed' && q.x > 0 && q.y > 0 && q.x < C.W && q.y < C.H) { const d = dist(p.x, p.y, q.x, q.y); if (d < fd) { fd = d; foe = q; } }
      const sight = p.kind === 'scout' ? C.VIS_SCOUT : C.VIS_FIGHTER;
      p.target = p.kind === 'fighter' && p.state === 'air' && foe && fd < sight ? foe.id : null;
      let want;
      if (p.state === 'returning') {
        want = Math.atan2(home.y - p.y, home.x - p.x);
        if (dist(p.x, p.y, home.x, home.y) < 30) { p.state = 'landed'; p.order = null; sim.events.push({ t: sim.time, side: p.side, text: p.name + ' has landed for repairs' }); continue; }
      } else if (p.target) {
        // Lead the target a little.
        const lead = fd / T.speed * 0.5 * (foe.kind === 'scout' ? C.SCOUT : C.FIGHTER).speed, tx = foe.x + Math.cos(foe.heading) * lead, ty = foe.y + Math.sin(foe.heading) * lead;
        want = Math.atan2(ty - p.y, tx - p.x);
      } else if (p.order) {
        const o = p.order, d = dist(p.x, p.y, o.x, o.y), toC = Math.atan2(o.y - p.y, o.x - p.x);
        // Far off: fly straight there. Near: fly round the circle, steering in or out to hold its radius.
        want = d > C.ORBIT * 1.6 ? toC : toC - Math.PI / 2 + clamp((d - C.ORBIT) / C.ORBIT, -0.6, 0.6) * 1.2;
      } else want = p.heading;
      // Near the edge of the map an aircraft turns back in, whatever it is chasing, so a dogfight cannot
      // pin it in a corner. (One going home for repairs is let out.)
      if (p.state !== 'returning') {
        const m = 70, out = p.x < m || p.y < m || p.x > C.W - m || p.y > C.H - m;
        if (out) { p.edge = sim.time; }
        if (sim.time - (p.edge === undefined ? -99 : p.edge) < 1.2) want = Math.atan2(clamp(p.y, 300, C.H - 300) - p.y, clamp(p.x, 300, C.W - 300) - p.x);
      }
      // Aircraft of one side keep out of each other's way instead of flying stacked on top of one another.
      for (const q of sim.planes) if (q !== p && q.alive && q.side === p.side && q.state !== 'landed') {
        const d = dist(p.x, p.y, q.x, q.y);
        if (d < 55) { const away = d > 0.5 ? Math.atan2(p.y - q.y, p.x - q.x) : p.heading + (p.id > q.id ? 1.5 : -1.5); want += clamp(Math.atan2(Math.sin(away - want), Math.cos(away - want)), -0.9, 0.9) * (1 - d / 55); }
      }
      p.heading = turnToward(p.heading, want, T.turn * dt);
      const sp = T.speed * (p.state === 'returning' ? 1.2 : 1) * (1 - 0.06 * (p.id % 3));   // a damaged aircraft heading home dives for it at full throttle; no two fly at quite the same speed
      p.x = clamp(p.x + Math.cos(p.heading) * sp * dt, -90, C.W + 90); p.y = clamp(p.y + Math.sin(p.heading) * sp * dt, 10, C.H - 10);
      // Shooting.
      if (foe && fd < T.range && (p.state === 'air' || p.kind === 'scout')) {
        const ang = Math.cos(Math.atan2(foe.y - p.y, foe.x - p.x) - p.heading);
        if (ang >= T.arc) { foe.hp -= T.dps * dt; foe.hit = true; foe.shotBy = p.id; p.firing = true; p.firingAt = foe.id; }
      }
    }
    for (const p of sim.planes) if (p.alive && p.hp <= 0) {
      p.alive = false; p.hp = 0;
      sim.events.push({ t: sim.time, side: p.side, text: p.name + ' has been shot down', big: true });
      sim.impacts.push({ x: p.x, y: p.y, t: sim.time, r: 20, crash: true });
    }
  }

  /* ---------- fog of war ---------- */

  // What one side can see, as a grid of squares: 1 = in sight. Every army, battery and aircraft in the air sees a
  // circle round it. An army touching a road also sees that road, and a strip either side, all the way back to its base.
  function vision(sim, side, out) {
    const st = C.VIS_CELL, nx = Math.ceil(C.W / st), ny = Math.ceil(C.H / st);
    // 1 = in sight, but not into thick woods; 2 = close enough to see into woods too.
    const v = out && out.v.length === nx * ny ? out.v.fill(0) : new Uint8Array(nx * ny);
    const stamp = (x, y, r, val) => {
      val = val || 1;
      const i0 = Math.max(0, Math.floor((x - r) / st)), i1 = Math.min(nx - 1, Math.floor((x + r) / st));
      const j0 = Math.max(0, Math.floor((y - r) / st)), j1 = Math.min(ny - 1, Math.floor((y + r) / st));
      for (let j = j0; j <= j1; j++) { const cy = (j + 0.5) * st - y; for (let i = i0; i <= i1; i++) { const cx = (i + 0.5) * st - x; if (cx * cx + cy * cy <= r * r && v[j * nx + i] < val) v[j * nx + i] = val; } }
    };
    for (const a of sim.armies) if (a.alive && a.side === side) {
      const b = a.body.length ? a.body : [{ x: a.x, y: a.y }];
      for (let k = 0; k < b.length; k += b.length > 4 ? 2 : 1) { stamp(b[k].x, b[k].y, C.VIS_ARMY); stamp(b[k].x, b[k].y, C.VIS_WOOD_ARMY, 2); }
      stamp(b[b.length - 1].x, b[b.length - 1].y, C.VIS_ARMY); stamp(b[b.length - 1].x, b[b.length - 1].y, C.VIS_WOOD_ARMY, 2);
    }
    for (const g of sim.guns) if (g.alive && g.side === side) { stamp(g.x, g.y, C.VIS_GUN); stamp(g.x, g.y, C.VIS_WOOD_ARMY, 2); }
    for (const t of sim.towns || []) if (t.owner === side) stamp(t.x, t.y, C.VIS_TOWN);
    for (const t of sim.depots || []) if (t.owner === side) stamp(t.x, t.y, C.VIS_TOWN);
    for (const p of sim.planes) if (p.alive && p.side === side && p.state !== 'landed') { stamp(p.x, p.y, p.kind === 'scout' ? C.VIS_SCOUT : C.VIS_FIGHTER); stamp(p.x, p.y, Math.min(C.VIS_WOOD_AIR, p.kind === 'scout' ? C.VIS_SCOUT : C.VIS_FIGHTER), 2); }
    sim.roadSight = sim.roadSight || [[], []];
    sim.roadSight[side] = sim.roads.map(r => {
      // The furthest forward point where one of this side's armies touches the road.
      let reach = null;
      for (const a of sim.armies) if (a.alive && a.side === side) for (const q of a.body) {
        if (Math.abs(q.y - roadY(r, q.x)) < C.ROAD_WIDTH + 30 && (reach === null || (side === 0 ? q.x > reach : q.x < reach))) reach = q.x;
      }
      if (reach !== null) for (let x = side === 0 ? 0 : C.W; side === 0 ? x <= reach : x >= reach; x += side === 0 ? st / 2 : -st / 2) stamp(x, roadY(r, x), C.VIS_ROAD);
      return reach;
    });
    // Enemies firing from the woods give themselves away to anyone who can see that far.
    const show = (x, y) => { const i = Math.floor(x / st), j = Math.floor(y / st); if (i >= 0 && j >= 0 && i < nx && j < ny && v[j * nx + i] === 1) v[j * nx + i] = 2; };
    for (const a of sim.armies) if (a.alive && a.side !== side && a.firing) for (const d of a.dots) show(d.x, d.y);
    for (const g of sim.guns) if (g.alive && g.side !== side && g.firing && g.state === 'deployed') { show(g.x, g.y); for (const [ox, oy] of [[-st, 0], [st, 0], [0, -st], [0, st]]) show(g.x + ox, g.y + oy); }
    return { st, nx, ny, v, forest: sim.forest };
  }
  // What each side can see just now, worked out twice a second. Guns and the computer go by this.
  function updateSight(sim) {
    if (sim.sight && sim.time - sim.sightAt < 0.5 && sim.sightAt <= sim.time) return;
    sim.sightAt = sim.time; sim.sight = sim.sight || [null, null];
    for (const side of [0, 1]) sim.sight[side] = vision(sim, side, sim.sight[side]);
  }
  // Can this side see that enemy unit (an army, a battery or an aircraft)?
  function sees(sim, side, u) {
    const vis = sim.sight && sim.sight[side]; if (!vis) return true;
    if (u.dots) { for (let i = 0; i < u.dots.length; i += 4) if (seen(vis, u.dots[i].x, u.dots[i].y)) return true; return u.dots.length ? false : seen(vis, u.x, u.y); }
    return seen(vis, u.x, u.y);
  }
  const seen = (vis, x, y) => {
    const i = Math.floor(x / vis.st), j = Math.floor(y / vis.st);
    if (!(i >= 0 && j >= 0 && i < vis.nx && j < vis.ny)) return false;
    const s = vis.v[j * vis.nx + i];
    if (s !== 1) return s === 2;
    const f = vis.forest; if (!f) return true;                 // only near enough sees into thick woods
    const fi = Math.floor(x / f.st), fj = Math.floor(y / f.st);
    return !(fi >= 0 && fj >= 0 && fi < f.nx && fj < f.ny && f.d[fj * f.nx + fi] >= C.WOOD_HIDE);
  };

  // Can this battery hit that point from where it stands?
  const gunReach = (g, x, y) => { const r = dist(g.x, g.y, x, y); return r >= C.GUN_MIN && r <= C.GUN_RANGE; };

  function step(sim, dt) {
    if (sim.winner !== null) return;
    const live = sim.armies.filter(a => a.alive);
    for (const a of live) { computeBody(a); a.hgt = armyHeight(sim, a); a.wood = armyWood(sim, a); }
    for (const a of live) {
      a.near = null; a.nearDist = Infinity; a.nearPt = null;
      // The nearest enemy battery, too: infantry fights guns it runs into like any other enemy.
      a.gunNear = null; a.gunDist = Infinity;
      for (const g of sim.guns) if (g.alive && g.side !== a.side) { let r = Infinity; for (const p of a.body) { const q = dist(g.x, g.y, p.x, p.y); if (q < r) r = q; } if (r < a.gunDist) { a.gunDist = r; a.gunNear = g; } }
      for (const b of live) if (b.side !== a.side) {
        const r = bodyDist(a, b);
        if (r.d < a.nearDist) { a.nearDist = r.d; a.near = b; a.nearPt = r.pt; }
      }
    }
    for (const a of live) if (a.alive) updateState(sim, a, dt);
    for (const a of live) if (a.alive) updateDots(a, dt);
    interceptReinforcements(sim);
    for (const a of live) { a.flanked = !!a.flankedNow; a.flankedNow = false; a.rear = !!a.rearNow; a.rearNow = false; }
    for (const a of live) if (a.alive) fire(sim, a, dt);
    for (const a of live) { a.flanked = a.flanked || !!a.flankedNow; a.rear = a.rear || !!a.rearNow; if (a.alive) applyLosses(sim, a); }
    for (const a of live) if (a.alive) reface(sim, a, dt);
    updateStamina(sim, live, dt);
    updateSight(sim);
    updatePlans(sim, dt);
    updateGuns(sim, dt);
    updateConvoys(sim, dt);
    updatePlanes(sim, dt);
    for (const a of live) if (a.alive) {
      if (a.supp) { a.supp *= Math.exp(-dt / C.SUPP_DECAY); if (a.supp < 0.01) a.supp = 0; }
      // A wrecked trench is rebuilt slowly, and only once the charges have stopped for a while.
      if (a.entrenched && a.trench < 1 && sim.time - (a.hitAt || -999) > C.TRENCH_REST) a.trench = Math.min(1, a.trench + (1 - C.TRENCH_FLOOR) * dt / C.TRENCH_REPAIR);
      // Short supply grinds an army down: the more of its roads are cut, the faster it wastes away.
      const src = a.parent ? armyById(sim, a.parent) || a : a;
      const roads = src && src.roads;
      a.short = roads ? 1 - roads.length / sim.roads.length : 0;
      if (a.short > 0) {
        a.grindAcc += C.GRIND * a.short * a.dots.length * dt;
        while (a.grindAcc >= 1 && a.dots.length > 1) {
          a.grindAcc -= 1;
          const d = a.dots.splice(Math.floor(sim.rand() * a.dots.length), 1)[0];
          sim.corpses.push({ x: d.x, y: d.y, side: a.side, t: sim.time });
        }
        if (a.dots.length <= Math.max(5, C.BREAK_FRAC * a.n0)) applyLosses(sim, a);
      }
    }
    sim.time += dt;
    updateRoads(sim);
    if (!sim.railAt || sim.time - sim.railAt >= 0.5) { sim.railAt = sim.time; updateRail(sim); }
    // A supply train runs in along the track ahead of each reinforcement, for every side that holds the railway.
    for (const side of [0, 1]) {
      if (!sim.rail.held[side] || sim.nextReinf - sim.time > C.TRAIN_TIME || sim.trains.some(t => t.side === side && t.due === sim.nextReinf)) continue;
      // One train to each depot it holds, from whichever end of the line is nearer.
      for (const d of sim.depots) if (d.owner === side) sim.trains.push({ side, end: d.y < C.H / 2 ? 0 : C.H, y: d.y, t0: sim.time, t1: sim.nextReinf, due: sim.nextReinf });
    }
    for (let i = sim.trains.length - 1; i >= 0; i--) if (sim.time > sim.trains[i].t1 + C.TRAIN_TIME + 6) sim.trains.splice(i, 1);
    if (sim.time >= sim.nextReinf) { sim.nextReinf += C.REINF_EVERY; reinforce(sim, 0); reinforce(sim, 1); }
    const s0 = sim.armies.some(a => a.alive && a.side === 0), s1 = sim.armies.some(a => a.alive && a.side === 1);
    if (!s0 || !s1) sim.winner = s0 ? 0 : s1 ? 1 : -1;
  }

  const strength = (sim, side) => sim.armies.reduce((s, a) => s + (a.alive && a.side === side ? a.dots.length : 0), 0);

  return { C, forestAt, forestCover, create, step, orderMove, halt, entrench, reshape, bendToEnemy, connect, charge, fallBack, detOf, bendAt, roadY, speedOf, naturalWidth, lineGeom, strength, dist, chargeWait, previewDig, shapeTo, heightAt, rangeOf, highGround, route, paceAt, onRoad,
    buyGun, gunMove, gunDeploy, gunPack, gunToggle, gunTarget, gunReach, gunSpread, gunReload,
    buy, cantBuy, COSTS, trenchHold, trenchLen, retreat, setFallback, fortify, cantFortify, workAt, segClosest, disordered, spotted, planeTo, planeHome, airfield, vision, seen, sees, bodyDist, railX, railBonus, stamina,
    planOffensive, planPropose, planForecast, planHold, planGo, planCancel, planDrop, planBlock, trackWear, planWhy, unitPlan, makeStretch, stretchNow, BARRAGES, plansOf, planById, planMax };
})();
