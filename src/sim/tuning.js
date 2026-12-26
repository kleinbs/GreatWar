  // FILE sim/tuning.js : the C block: every tuning number in the game (C).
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
    TRENCH_FRONT_REACH: 700,   // a new trench fronts an enemy formation it can see within this of its line (else the enemy's side of the map)
    TRENCH_COLUMN_FAR: 2.5,    // and an enemy column counts as this many times as far off as it is, so the trench fronts the enemy line
    TRENCH_END_SNAP: 120,      // a trench end dragged or drawn this close to the open end of another of your trenches snaps onto it (guess, as for roads)
    TRENCH_JOIN_TIP: 14,       // two trenches whose tips meet this close are joined end to end, not crossing
    TRENCH_GAP: 120,           // a new trench keeps this far from a friendly one, so two never cover the same stretch
    DIG_ROOM_SHARE: 0.5,       // (12-21) a trench laid shorter than this share of the army's frontage looks for more room along its line or a little back first (guess)
    CLEAR: 100,                // trenches and lines keep at least this far from any enemy formation
    CHARGE_SPEED: 0.7,         // chargers cross open ground at this share of march speed
    SUPPORT_RANGE: 520,        // an idle line steps forward to help when an enemy this close is shooting
    CHARGE_EXPOSED: 2.6,       // losses multiplier while crossing open ground in a charge
    BRIDGE_ASSAULT_EXPOSED: 1.5,  // and this much more again while crowded onto a bridge deck in a charge (playtest 14)
    BRIDGE_ASSAULT_REACH: 320,    // a charge goes over a bridge only if each end of it is this close to its own side of the fight
    BRIDGE_ASSAULT_WIDTH: 12,     // the width of the line of men crossing a bridge deck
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
    RIVER_GIVE_UP: 8,          // (12-19) seconds a column keeps walking into water it cannot cross before it ends its march there
    CHARGE_NARROW: 0.33,       // (12-19) chargers bunch up to this share of their natural width to keep off a neighbouring trench
    CHARGE_REACH: 55,          // chargers stop this close to the enemy line
    CHARGE_WRAP_BACK: 1, CHARGE_WRAP_MIN: 60,   // (12-21) a charging line laps round a trench by pulling a stretch back at most this share of its width (or this far, if more) (guess)
    MASH_DEPTH: 60,            // (Brian 12-17) in an open-field hand-to-hand fight both sides' men mix over this depth of ground (guess)
    MASH_SPREAD: 14,           // ... and this far either way along it from their place in the line (guess)
    MASH_REACH: 60,            // the men of a charged line this close to the chargers' line join the scrum (guess)
    // (Brian 12-08) Infantry out of the trenches charges as a whole army, at enemy troops or at a battery. Guesses.
    OPEN_CHARGE_RANGE: 450,    // furthest enemy an army in the open can charge
    OPEN_CHARGE_SPEED: 1.1,    // share of march speed: a rush, faster than crossing no man's land
    OPEN_CHARGE_BREAK: 0.25,   // it gives up at this share of casualties
    OPEN_MELEE: 1.5,           // losses multiplier for troops in the open caught hand to hand by a charge (no trench to help them)
    OPEN_SHOCK: 0.22,          // troops in the open that lose this share of their men to a charge break and run (scaled by how they outnumber the chargers)
    GUN_RUSH: 1,               // an army in line with an enemy battery in rifle range and no enemy troops near rushes it (1 = on)
    TRENCH_BREAK: 0.2,        // defenders who lose this share of their men while chargers are in their trench are driven out of it
    ROUT_FIRE: 0.4,            // a disordered army (see DISORDER) fires at this share of its strength
    SUPP_HIT: 0.16,           // (12-08 Brian: shells 0.8 as effective, was 0.2) every shell burst among an army's men pins it down this much more (0 = steady, 1 = fully pinned)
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
    CAPTURE_WIDEN_TIME: 120,    // a captured trench laid as a stub keeps trying to spread to its proper frontage for this long (s)
    CAPTURE_MIN_SHARE: 0.6,    // ...aiming for at least this share of the army's proper trench frontage
    SHAPE_MAX: 2.5,            // a hand-shaped trench can be stretched to this many times its proper length
    MAX_BEND: 900,             // furthest a trench can bow forward or back from its straight line
    JOIN_RANGE: 260,           // entrenching this close to the open end of a friendly trench extends that trench

    // Artillery. Points are earned by killing enemy troops and spent on guns. All of these are first guesses.
    GUN_POINT: 1,              // points earned for every enemy dot (10 troops) killed, by any means but short supply
    GUN_COST: 200,             // points a battery costs (2,000 enemy troops killed)
    GUN_MAX: 8,                // most batteries a side can have on the field at once
    // (12-08) Storm of steel: for a short time a battery fires as fast as the crews can load, emptying its stock. All guesses.
    // (12-08, playtest 13) Batteries get out of the way of enemy infantry. Guesses.
    GUN_DANGER: 500,           // enemy infantry this close, with no friendly line between, makes a battery pull back (and stops one marching up)
    GUN_PULLBACK: 450,         // how far back it goes before deploying again
    STORM_RELOAD: 0.25,        // a storming battery reloads in this share of the time (4x the rate)
    STORM_TIME: 30,            // seconds a storm lasts (sooner over if the shells run out)
    STORM_COOLDOWN: 90,        // seconds after a storm before the crews can do it again
    STORM_SCATTER: 1.25,       // shells fired that fast land this much wider
    STORM_MIN_AMMO: 10,        // shells needed to start one
    GUN_HP: 100,               // a battery's health
    GUN_UNDER_RIFLES: 2,       // (12-08) a battery under rifle fire takes this many times longer between shells: the crews are being shot down
    // (Brian 12-08) Repairing a battery. Guesses: its crews mend it once it has been left alone for a while and
    // supplies get through; an engineering company standing by does it much faster.
    GUN_REPAIR_QUIET: 30,      // seconds without being shelled or shot at before repairs start
    GUN_REPAIR_TIME: 300,      // seconds to mend a wrecked battery fully, resting
    GUN_REPAIR_FIRING: 0.5,    // ... at this share of the pace while it keeps firing
    GUN_REPAIR_ENG: 3,         // ... this many times faster with your engineers within GUN_REPAIR_ENG_RANGE (and not busy fighting)
    GUN_REPAIR_ENG_RANGE: 160,
    GUN_SPEED: 20,             // march speed of a limbered battery (12-08 Brian: slower than any infantry, even a 4,200 army charging; was 24)
    GUN_SETUP: 15,             // seconds to unlimber and lay the guns before they can fire
    GUN_TEARDOWN: 25,          // seconds to limber up again before the battery can move
    GUN_RANGE: 1200,           // furthest a battery can fire
    GUN_MIN: 220,              // closest it can fire: anything nearer is too close for the guns
    GUN_RELOAD: 3,             // seconds between shells (12-08 Brian: fire rate doubled, was 6)
    GUN_SCATTER: 30,           // inaccuracy: shells land this far off on average, plus GUN_SCATTER_K x the range
    GUN_SCATTER_K: 0.11,
    GUN_SHELL_SPEED: 650,      // world units a second a shell flies (it lands a second or two after firing)
    GUN_BLAST: 45,             // radius of a shell burst
    GUN_KILL_OPEN: 0.28,         // chance a man in the burst is hit, standing in a line in the open
    GUN_KILL_COLUMN: 0.4,      // ... marching in column
    GUN_KILL_DUG: 0.048,        // ... in a whole trench
    GUN_KILL_WRECKED: 0.112,    // ... in a trench wrecked to the floor
    GUN_TRENCH: 0.0096,         // every burst on a trench knocks this off it (and holds up repairs, like a charge)
    GUN_SHELL_DMG: 36,         // damage to a battery at the centre of a burst (half that at the edge)
    GUN_RIFLE: 0.04,           // damage per second to a battery from each enemy dot firing on it from rifle range
    GUN_OVERRUN: 45,           // enemy infantry this close to a battery overruns it
    GUN_CLEAR: 80,             // a battery on the march stops this far short of an enemy formation
    GUN_WORN: 0.4,             // a battery shot to pieces fires at this share of its full rate (and scatters 60% wider)
    GUN_ZERO_TIME: 90,         // seconds deployed in one place for the gunners to range in fully
    GUN_ZERO_GAIN: 0.5,        // fully ranged in, shells scatter this much less (half as far off)
    GUN_AMMO: 80,              // shells a battery can hold (12-08: room to stockpile for a storm of steel, was 30)
    GUN_AMMO_RATE: 0.4,        // shells a second the supply roads bring up with every road open: a bit more than it fires (used by the forecast)
    // Shell convoys (Brian 12-06): wagons bring the shells up from the base. All first guesses.
    CONVOY_EVERY: 30,          // seconds between convoys to each battery, while it has room for more shells
    CONVOY_LOAD: 12,           // shells a convoy carries with every road open (12 every 30 s = GUN_AMMO_RATE); fewer as roads are cut, double with the railway
    CONVOY_SPEED: 70,          // march speed of a convoy (a limbered battery does 24, a fresh army about 41)
    TRACK_WEAR: 8,             // convoys passing a square this many times wear a dirt track into it
    TRACK_FULL: 20,            // ... and this many make it a well-worn track
    TRACK_SPEED: 1.2,          // anything moving along a worn track goes this much faster (roads 1.6)
    // (Brian 12-24) Wagons are slow off the roads. Their pace, as a share of CONVOY_SPEED (a road is ROAD_SPEED, 1.6):
    CONVOY_OPEN_PACE: 0.5,     // over open ground with no track (guess)
    CONVOY_TRACK_PACE: 1.1,    // along a well-worn dirt track: faster than open ground, slower than a road (guess)
    CONVOY_SLOW_WAIT: 2,       // every second a convoy loses off the road (against the same trip all by road) holds the next one back this long: out and back (guess)
    CONVOY_GAP_MAX: 120,       // ... but convoys still leave at least this often, in seconds (guess)
    CONVOY_OPEN_STRAFE: 2,     // a convoy crawling over open ground loses shells to strafing this many times as fast (guess)
    STRAFE_OPEN_HUNT: 3,       // ... and aircraft go after one within this many orbit radii of where they were sent (others STRAFE_HUNT) (guess)
    AI_GUN_ROAD_AFTER: 90,     // the computer has its engineers lay a road to a battery that has stood deployed this long, in seconds (guess)
    AI_GUN_ROAD_FAR: 160,      // ... when the nearest open road is farther from it than this (guess)

    // The store. Prices in points (a point for every 10 enemy troops killed). First guesses.
    COST_ARMY: 600,            // a replacement army of 3,000 troops
    COST_SCOUT: 120,
    COST_FIGHTER: 180,
    ARMY_LIMIT: 8,             // most armies a side can have in the field (Brian 12-06: start with 4, build up to 8)
    PLANE_MAX: 4,              // most aircraft a side can have, in the air or at the airfield
    AI_ANSWER_GUNS: 2,         // the computer answers enemy aircraft it has seen with a pair of fighters once it has this many batteries (guess)
    AI_PATROL_GUNS: 3,         // and keeps a standing pair of fighters from this many batteries, even if the enemy never flies (guess)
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
    // (Brian 12-08) Aircraft strafe supply columns: shell convoys, reinforcements on the march and supply trains. Guesses.
    STRAFE_RANGE: 80,          // how close it must pass
    STRAFE_HUNT: 1.6,          // it goes after columns within this many orbit radii of where it was sent
    STRAFE_FIGHTER: { men: 1.5, shells: 1.5, train: 12 },  // (12-08, playtest 13: was 0.5/0.6/6, did almost nothing)   // a second: reinforcement dots killed, convoy shells lost, train damage
    STRAFE_SCOUT: { men: 0.5, shells: 0.5, train: 4 },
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

    // Marshes (Brian 2026-12-19: the Eastern Front has marshes). All numbers first guesses.
    MARSH_ST: 20,              // size of the squares the marsh is kept in
    MARSH_SLOW: 2.6,           // speed is divided by 1 + this x marsh wetness (full marsh: 28% speed). Roads cross on causeways
    MARSH_TRENCH: 0.5,         // a trench dug in marsh fills with water: losses up by this x the share of its line in the marsh
    MARSH_CLEAR: 50,           // marshes keep this far from roads, the railway, towns and depots
    MARSH_LOW: 0.3,            // ... and lie only on low ground: no marsh above this height

    // Snow (Brian 2026-12-20: snow from late fall to early spring, more likely the higher the ground, and a morale hit
    // to men moving through it). Morale here is the stamina meter: marching in snow tires the men instead of resting them.
    // All numbers first guesses.
    SNOW_LINE: { 11: [0.45, 0.7], 12: [0.0, 0.55], 1: [-0.3, 0.55], 2: [-0.2, 0.55], 3: [0.4, 0.7] },   // month: [lowest snow line, + up to this]. Height 0 = plain, about 1 = a full hill
    SNOW_FADE: 0.35,           // the snow thins from full to none over this much height around the line
    SNOW_PATCHY: 0.25,         // drifts and bare patches: depth moves up or down by up to this
    SNOW_ST: 20,               // size of the squares the snow is kept in
    SNOW_TRODDEN: 0.25,        // roads, the railway and towns keep only this share of the snow around them
    SNOW_CLEAR: 22,            // the railway is trodden clear this far either side
    SNOW_TIRE: 240,            // seconds of moving through deep snow to go from fresh to exhausted (no rest while doing it)
    SNOW_MOVING: 2,            // an army moving faster than this (world units a second) counts as moving through the snow

    // (Brian 2026-12-19) Each front grows its own ground. A front with no entry here (the Italian Front, until its
    // mountains are designed) uses the standard map, as does a battle made with no front at all (the headless checks).
    // hills: hills a half (mirrored); hillHeight: their height x this; forests: woods a half; forestSize: x their size;
    // roadsMin, roadsMax: supply roads a battle; extraTowns: pairs of towns added on the roads, one in each half;
    // cityChance: share of battles with a city; marshes: marshes a half (mirrored); marshSize: x their size.
    FRONT_LAND: {
      western: { hills: 2, hillHeight: 0.7, forests: 1, forestSize: 0.6, roadsMin: 2, roadsMax: 3, extraTowns: 3, cityChance: 0.5, marshes: 0, marshSize: 1 },
      eastern: { hills: 2, hillHeight: 0.8, forests: 4, forestSize: 1.35, roadsMin: 1, roadsMax: 2, extraTowns: 0, cityChance: 0.1, marshes: 2, marshSize: 1 },
      // (12-19) The Isonzo: two ridges with passes and a river down the valley (sim/mountains.js); fewer, smaller woods, below the rock.
      italian: { mountains: true, forests: 2, forestSize: 0.8, roadsMin: 1, roadsMax: 3, extraTowns: 0, cityChance: 0.3, marshes: 0, marshSize: 1 },
    },
    // (12-19) The Italian Front's mountains (sim/mountains.js). All first guesses from the mountain proposal.
    RIDGE_X: 0.25,             // each side's ridge spine stands this share of the map in from its own edge ...
    RIDGE_X_RAND: 0.04,        // ... plus up to this much more
    RIDGE_LOW: 1.2,            // a ridge summit is this high (a standard hill is 0.65 to 1.05) ...
    RIDGE_HIGH: 1.8,           // ... up to this
    RIDGE_CREST: 1.0,          // the unbroken crest between the summits stands about this high
    RIDGE_WIDTH: 165,          // how far a ridge reaches across, from its crest (the mound's half-width)
    RIDGE_MOUNDS_MIN: 8,       // mounds along each ridge
    RIDGE_MOUNDS_MAX: 12,
    SPURS_MIN: 2,              // shorter, lower arms off each ridge
    SPURS_MAX: 4,
    PASSES_MAX: 3,             // passes over each ridge: 1 to this, and never fewer than the roads
    PASS_HEIGHT: 0.4,          // a pass is a saddle about this high
    PASS_WIDTH: 120,           // how far along the ridge a pass's notch reaches
    PASS_APART: 420,           // passes on one ridge are at least this far apart
    HEIGHT_CELL: 20,           // the grid the mountain heights are stored on
    MOUNTAIN_GROUND: 0.3,      // above this height is mountain ground (below is the valley floor)
    ROCK_LINE: 1.0,            // above this height is bare rock
    CLIFF_SHARE: 0.12,         // the steepest share of mountain ground that is cliff (Brian picked 10 to 15%)
    CLIFF_CLEAR: 70,           // no cliff this close to a road or the railway
    CLIFF_MIN_CELLS: 6,        // a scrap of cliff smaller than this many water squares is left out
    // (12-19) Round one of the mountain rules. All first guesses from the proposal.
    ROCK_DIG: 3,               // digging in on rock takes this many times as long (42 s, not 14)
    ROCK_TRENCH_SHELL: 0.5,    // share of the shell losses a trench cut into rock still takes
    ROCK_TRENCH_WEAR: 0.5,     // ... and of the wear each shell does to it
    ROCK_SPLINTER: 1.5,        // shell losses to men out of a trench on rock, from rock splinters
    MULE_TRACK_PACE: 1 / 3,    // engineers cut a road up a mountain slope (a mule track) at this share of the pace (3 a second, not 9)
    SUPPLY_REACH_SLOPE: 200,   // on a mountain slope an army is supplied only from a road this close ...
    SUPPLY_REACH_ROCK: 120,    // ... and on rock from one this close (on the valley floor any open way up will do)
    EYE_HEIGHT: 0.04,          // how far above the ground a man's eye is, in height units, for seeing over a crest
    CREST_MARGIN: 0.04,        // a crest hides what is behind it only if it stands this much above both ends
    SIGHT_SNAP: 30,            // what can be seen from a spot is worked out from the nearest point of a grid this fine, and kept
    SIGHT_CACHE: 1500,         // ... for this many spots at most (then the store starts afresh)
    // (Brian 12-19) Named summits on the Isonzo, worth holding (sim/peaks.js). Guesses.
    PEAKS_PER_RIDGE: 2,        // named summits on each ridge
    PEAK_APART: 500,           // at least this far apart
    SUMMIT_HOLD: 170,          // an army this close to a summit, with no enemy as close, holds it
    SUMMIT_POINTS: 15,         // points a held summit pays with every convoy (a town pays 12)
    SUMMIT_SIGHT: 900,         // how far a held summit sees, over the crests
    SUMMIT_SPOT: 600,          // its holder's batteries are spotted for (SPOT_GAIN) at anything this close to it (Brian 12-22: cut
                               // from 1100, which covered the whole valley; 600 is its own slope and the near valley)
    AI_SUMMIT_GUARD: 1500,     // the computer puts an army on a summit of its own once an enemy is this close to it
    AI_SUMMIT_REACH: 2200,     // and sends one no further than this to a summit
    // (Brian 12-24) Bridges and bridgeheads (ai/tactics.js bridgeStep). Guesses.
    AI_BRIDGE_REACH: 2200,     // the computer sends an army no further than this to hold a bridge or cross it
    AI_BRIDGE_AT: 160,         // an army dug in with any of its line this close to the spot off a bridge's end holds that end
    AI_BRIDGE_TIME: 300,       // seconds an army sent to a bridge has to get there and dig in
    AI_BRIDGEHEAD_CLEAR: 400,  // it crosses for a bridgehead only with no enemy known this close to the far end
    AI_BRIDGEHEAD_LOOK: 900,   // and no more enemy men known within this of the far end than
    AI_BRIDGEHEAD_ODDS: 1.5,   // this x the men it sends
    AI_BRIDGE_KEEP: 1400,      // a computer army holding a bridge or a pass stays dug in while an enemy is this close to it
    AI_BRIDGE_ENEMY: 1200,     // and it sends one to a bridge only with an enemy known this close (below KEEP, so it doesn't loop)
    AI_BRIDGE_MASS: 450,       // (12-25) its men with their line this close to its end of a bridge count toward storming the far end
    AI_BRIDGE_STORM_ODDS: 1.25, // it storms a held far end once it has this x the enemy men known about it (the plan's forecast still vetoes a poor one)
    AI_BRIDGE_MASS_BACK: 150,  // short of that, one more army digs in this far behind its end of the bridge
    GUN_FOOT: 0.08,            // a battery may stand this far up the foot of a slope off the road (its route keeps to the valley floor)
    PASS_MOUTH: 280,           // the mouth of a pass, where an army digs in to hold it, is this far from the crest toward the valley
    AI_UPHILL_CHARGE: 1.0,     // the computer wants 1 + this x the height it would charge up (0 to 1) as many more men for a charge uphill

    // The railway and the towns. All first guesses.
    RAIL_CHANCE: 0.7,          // (Brian 12-24) share of battles with a railway (a guess)
    DEPOTS: 3,                 // most rail depots along the line (Brian 12-24: 3 is the max). Whoever holds more of them than the enemy runs the railway
    DEPOTS_MIN: 1,             // fewest depots on a map that has a railway; each count from here to DEPOTS is as likely (a guess)
    DEPOT_HOLD: 150,           // an army this close to a depot, with no enemy as close, holds it
    RAIL_PER_DEPOT: 1 / 3,     // (Brian 12-07) every depot that pays adds this share to its holder's reinforcements and shells (all 3: double)
    DEPOT_WRECK_REACH: 230,    // an army leaving with any part of its line this close to a depot it holds wrecks it (was measured from its centre)
    DEPOT_LINK: 140,           // the map lays a road to any depot further than about 0.6 of this from a road
    DEPOT_SHELL: 70,           // a shell bursting this close to a depot ...
    DEPOT_SHUT: 40,            // ... shuts it for this many seconds
    TRAIN_TIME: 14,            // seconds a supply train takes to run in before each reinforcement
    // (Brian 12-08) Trains can be destroyed, and armoured trains come now and then. All guesses.
    TRAIN_HP: 100,             // a supply train's strength
    TRAIN_RIFLE: 2,            // damage a second from every 100 dots (1,000 men) with a car in range
    TRAIN_SHELL: 32,           // damage from a shell bursting on a train (half at the edge of the blast)
    TRAIN_POINTS: 20,          // points for destroying an enemy supply train
    TRAIN_WRECK_TIME: 90,      // seconds the burnt-out cars stay on the line
    ARMOURED_HP: 400,
    ARMOURED_RIFLE: 0.4,       // armour: share of rifle damage it takes
    ARMOURED_SHELL: 0.6,       // ... and of shell damage
    ARMOURED_POINTS: 60,
    ARMOURED_EVERY: 300,       // seconds between armoured trains for a side, plus up to ARMOURED_EVERY_RAND more
    ARMOURED_EVERY_RAND: 240,
    ARMOURED_FIRST: 180,       // the first one comes at least this long into the battle, plus up to ARMOURED_EVERY_RAND
    ARMOURED_SPEED: 35,        // along the track, a little faster than a marching column
    ARMOURED_RANGE: 280,       // its cannon's reach: short (a battery's is 1,200), just inside rifle range so troops can shoot back
    ARMOURED_MIN: 30,
    ARMOURED_EDGE: 30,         // an armoured train stops to fight only once every car is this far onto the map
    ARMOURED_RELOAD: 4,        // seconds between shots
    ARMOURED_SCATTER: 18, ARMOURED_SCATTER_K: 0.06,   // fairly accurate at that range
    ARMOURED_STAY: 100,        // seconds of stopping to fight before it pulls back down the line
    ARMOURED_FLEE: 0.35,       // ... or once it is down to this share of its strength
    VIS_TRAIN: 450,            // how far an armoured train sees
    TOWN_HOLD: 170,            // an army this close to a town, with no enemy as close, holds it
    TOWN_POINTS: 12,           // points each town pays its holder with every reinforcement (every 30 s)
    VIS_TOWN: 260,             // a town you hold sees this far
    // (Brian 12-10) Some battles have one large city where the railway crosses a road. Guesses.
    CITY_CHANCE: 0.35,         // share of battles with a city
    CITY_RADIUS: 400,          // how far the built-up streets reach from the city centre (roughly; the edge is ragged)
    CITY_HOLD: 330,            // an army this close to the city centre, with no enemy as close, holds it
    CITY_POINTS: 36,           // points the city pays its holder with every reinforcement (three towns' worth)
    VIS_CITY: 440,             // a city you hold sees this far
    CONTEST_SHARE: 1 / 3,      // (playtest 17) contested only while the weaker side has at least this share of the stronger side's men inside
    CONTEST_DELAY: 10,         // seconds a place must stay contested, or stop being contested, before it changes
    CONTEST_TELL: 60,          // at most one "is contested" message a minute for each place
    CITY_ROADS: 4,             // (Brian 12-10) side roads out of the city besides the main road: this many plus up to two more
    CITY_ROAD_REACH: 420,      // ... each reaching about this far past the city's edge (and up to as far again)

    // Old trenches, wire and bunkers. All first guesses.
    WORKS_MAX: 60,             // abandoned trenches kept on the map (the oldest goes first)
    REOCCUPY: 90,              // an army told to dig in this close to an old trench moves into it instead
    REOCCUPY_DIG: 0.75,        // ... and starts with this share of the digging already done
    // (Brian 12-19) Trench works are no longer bought: a trench improves itself the longer it is held.
    // 1 the trench, 2 barbed wire, 3 a reinforced trench, 4 bunkers. Seconds dug in (guesses).
    WORKS_WIRE_AT: 60,         // wire goes up after this long in the trench
    WORKS_REINFORCED_AT: 150,  // the trench is reinforced after this long
    WORKS_BUNKER_AT: 270,      // bunkers are built after this long
    WORKS_UNDER_FIRE: 0.25,    // work goes on at this pace while the trench is shelled or charged (within TRENCH_REST)
    WIRE_STRING: 40,           // seconds to string the wire from nothing to whole, and to restring what is cut (at the same pace as other work)
    REINFORCED_COVER: 0.8,     // men in a reinforced trench take this share of the rifle fire they would otherwise take
    REINFORCED_WEAR: 0.6,      // shells and charges wreck a reinforced trench at this share of the usual rate
    // (Brian 12-19, playtest of the fronts) Upgrades make a trench a bit harder to charge, not only to shell. Guesses.
    WIRE_EXPOSED: 0.6,         // chargers caught in whole wire take this much more fire (less as the wire is cut)
    REINFORCED_MELEE: 0.75,    // defenders' losses hand to hand in a reinforced trench (stage 3) ...
    BUNKER_MELEE: 0.8,         // ... and again once it has bunkers (stage 4): 0.6 in all
    BUNKER_HOLD: 1.25,         // defenders with bunkers are driven out only after this many times the usual losses (TRENCH_BREAK)
    WIRE_DEPTH: 200,           // chargers are in the wire for this far in front of the trench (Brian 12-17: wire badly slows them in no man's land; was 130, guess)
    WIRE_SLOW: 0.85,           // whole wire slows them by this share of their speed (Brian 12-17: "massively"; was 0.6, guess)
    WIRE_SHELL: 0.032,          // every shell burst on the trench cuts this much of its wire
    WIRE_CHARGE: 0.34,         // every charge that reaches the trench tramples this much of it
    BUNKER_SHELL: 0.4,         // shells kill this share as many men in a trench with bunkers, and pin them half as much

    // Machine gun crews (Brian 12-17): bought for an army and kept by it, working only from a trench.
    COST_MG: 120,              // points: about what a scout plane costs (Brian)
    MG_COVER: 0.8,             // a trench with machine guns takes this share of the rifle fire it would otherwise take (guess)
    MG_FIRE: 1.1,              // its fire at an enemy that sits still: the guns sweep no man's land now and then (guess)
    MG_CHARGE_FIRE: 1.6,       // its fire at men coming at it across no man's land (guess)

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

    // The road network (Brian 12-07: richer roads, side roads joining main roads, a road to every depot). First guesses.
    NET_STEP: 40,              // main roads are joined up as points this far apart
    LANE_STEP: 20,             // side roads are laid as points this far apart
    LANE_JOIN: 60,             // a side road whose end is this close to another road joins it
    LANE_REACH: 300,           // an army this close to a side road can be supplied along it
    TRENCH_BEND_SHARE: 0.6, TRENCH_BEND_MIN: 60,   // a line or trench curves forward or back at most this share of its width (or this far, if more): no spikes (playtest 15)
    RIVER_SUPPLY_REACH: 400,   // on a river map, any road point on the army's own bank this close can supply it (playtest 14)
    STRIP_TRENCH: 60,          // a trench dug on a strip of dry land between two river channels keeps at least this much of the strip before the bank margins come off (guess)
    LANE_BACK: 60,             // supply along a main road is reckoned from this far behind the army
    // Engineers (Brian 12-07: about 500 men; fight and hold a short trench; build, break and repair roads). The rest are guesses.
    ENG_DOTS: 50,              // an engineering company: 500 men, and reinforced up to that
    ENG_COST: 150,
    ENG_LIMIT: 2,              // most engineering companies a side can have
    ENG_ROAD_RATE: 9,          // world units of road laid a second (an 800-long road takes about 90 s)
    ENG_ROAD_MAX: 1800,        // longest road one order can lay
    ENG_SNAP: 140,             // a new road starts from the nearest road point this close to where you start it
    CUT_ROAD_PULSE: 1.8,       // (Brian 12-10) seconds for one pulse of the red glow on your cut-off roads (guess)
    ENG_END_SNAP: 120,         // and ends on the end of a bridge or pontoon, or on another road, this close to where you drop it (guess)
    ENG_BREAK: 25,             // seconds to break a stretch of road
    ENG_REPAIR: 25,            // seconds to repair one
    BREAK_LEN: 110,            // length of road one break wrecks
    BREAK_SUPPLY: 0.5,         // supply that has to come over a broken stretch arrives at this share (Brian 12-17: keep it at half; 0 would cut it)
    ENG_TRENCH: 45,            // seconds to dig an empty reserve trench
    ENG_TRENCH_WIDTH: 420,     // its length if you just click (the trench of about 1,900 men); drag to set it
    ENG_TRENCH_MAX: 700,
    ENG_WRECK: 20,             // seconds to wreck a rail depot
    ENG_FIX_DEPOT: 120,        // seconds to repair a wrecked one (either side's engineers)
    ENG_SITE: 45,              // engineers work within this distance of the job
    ENG_QUEUE_MAX: 8,          // jobs a company can have waiting after its current one (my guess)
    // (Brian 12-24) Engineers can share a trench with an army, and engineers in a trench upgrade it fast. Guesses:
    ENG_WORKS_PACE: 4,         // trench works (wire, reinforcing, bunkers) go up this many times faster with engineers in the trench
    ENG_JOIN_REACH: 70,        // a company steps into the army's trench once it is this close to the line
    ENG_JOIN_BEHIND: 25,       // it marches to a spot this far behind the line

    // (Brian 12-08) Rivers, streams and bridges. All numbers here are guesses unless Brian gave them.
    WATER_CELL: 20,            // size of the squares the water is kept in
    WATER_PLAN: 40,            // size of the squares rivers and streams find their way over when the map is made
    WATER_DRY_SHARE: 0.2,      // share of battles with no water at all
    WATER_RIVERS_ONLY_SHARE: 0.15,   // ... with rivers but no streams
    WATER_STREAMS_ONLY_SHARE: 0.25,  // ... with streams but no river (the rest have both)
    RIVER_MIDDLE_SHARE: 0.5,   // when there is a river: one winding down the middle (else one in each side's half)
    RIVER_WIDTH: 44,           // a river is this wide; men cannot wade it
    RIVER_HILL_FOOT: 0.15,     // (Brian 12-19: rivers can't cross mountains) a river keeps below this height (a standard hilltop is 0.65 to 1.05) ...
    RIVER_HILL_COST: 400,      // ... each 0.1 of height above it costs a river's path as much as 40 squares of plain (guess)
    RIVER_ROAD_COST: 0.25,     // a river's path pays this x (90 - its distance from a road) a square near a road, so it crosses roads and does not run along them (was 1/18; guess)
    RIVER_KEEP_OFF: 820,       // rivers keep this far from the map edges where each side's armies start
    STREAM_WIDTH: 14,          // a stream is this wide
    STREAMS_MIN: 2, STREAMS_MAX: 4,  // streams in each half of the map, when there are streams
    STREAM_SLOW: 0.3,          // wading a stream: movement cut by 70% (Brian)
    STREAM_TRENCH: 0.4,        // a trench across a stream: losses up by this x the share of its line in the water
    FOOTBRIDGE_HOUSES: 3,      // (Brian 12-19) a town with at least this many houses on each bank of a river gets a footbridge (a city two) (guess)
    FOOTBRIDGE_APART: 90,      // a footbridge stands at least this far from any other bridge (guess)
    BRIDGE_DECK: 24,           // width of a bridge deck
    BRIDGE_HOLD: 220,          // a bridge belongs to the side with troops this close when the enemy has none
    ENG_BLOW_BRIDGE: 30,       // seconds for engineers to blow a bridge
    ENG_FIX_BRIDGE: 60,        // seconds to repair a blown bridge (under fire it goes on at ENG_FIRE_BRIDGE pace)
    ENG_FIRE_BRIDGE: 0.25,     // bridge repair under fire runs at this pace (Brian: "cuts it by 75%")
    AI_BRIDGE_MEMORY: 240,     // the computer leaves a bridge it blew down this long (and while the enemy is near), and one it repaired standing this long
    // (Brian 12-17) The computer closes gaps in its own line and goes round the open ends of the enemy's. Guesses.
    AI_GAP_MIN: 400,           // a stretch of front at least this wide with none of its line in it is a gap (map edges count)
    AI_FRONT_REACH: 900,       // an army within this of a known enemy is part of the front line
    AI_GAP_REACH: 1200,        // a gap is worth closing when a known enemy is this close to it
    AI_PLUG_TIME: 150,         // seconds a reserve may take to reach a gap before it thinks again
    AI_FLANK_ODDS: 0.8,        // going round the open end of a trench, this share of the defenders' numbers is enough
    AI_FLANK_CHARGE: 1.0,      // ... and once beside or behind it, a charge needs this many men per defender
    // (Brian 12-24) A computer trench hit from the flank or rear swings round to face it, or falls back. Guesses.
    AI_SIDE_HIT_AFTER: 4,      // seconds of fire from the side or behind before it reacts
    AI_SIDE_HIT_WAIT: 45,      // and then not again for this long (a swung trench takes a few seconds to re-dig)
    AI_SIDE_HIT_MEN: 0.2,      // enemies on the flank with fewer men than this share of the army's own are not worth moving for
    AI_SWING_TURN: 80,         // degrees: the furthest it swings its trench in one go (a reshape may not turn its back)
    AI_SWING_GAIN: 0.35,       // a swing is only worth it if this share of the danger, or less, is still on the flank afterwards
    AI_SWING_BACK: 80,         // one of the lines tried is set back this far from the old one
    AI_FALLBACK_CLEAR: 120,    // falling back, it digs in at least rifle range plus this from every enemy it can see
    AI_FALLBACK_PATH: 150,     // ... by a way that never comes closer than this to one
    AI_FALLBACK_TIME: 120,     // seconds it gives itself to get there before it thinks again
    ENG_PONTOON: 150,          // seconds to float a pontoon bridge (longer than a repair, Brian)
    PONTOON_GAP: 120,          // no pontoon bridge this close to another bridge
    PONTOON_TRACK: 500,        // a new pontoon gets a track from each bank to a road this close

    // (Brian 12-09) Shellfire knocks town buildings down to rubble. Looks only: towns give no cover. Guesses.
    RUBBLE_NEAR: 18,           // a shell landing this close to a building (not on it) counts as one hit
    RUBBLE_HITS: 3,            // hits before a building falls; a shell landing on the building brings it down at once
    // (Brian 12-10) Ruined towns give cover, so a flattened town becomes a strongpoint. Standing buildings give none. Guesses.
    RETREAT_MIN_WIDTH: 0.25,   // (playtest 16) a charging party falling back closes up to this share of its natural width, at most, to clear enemy lines
    RETREAT_KNOT: 30,          // (Brian 12-17: a trench is a wall) ... and closes up to this width if it still cuts an enemy trench (guess)
    RUIN_ST: 20,               // size of the squares the rubble is kept in
    RUIN_REACH: 14,            // rubble spills this far round a fallen building's footprint, into the street
    RUIN_FULL: 150,            // square units of fallen building that make one square full rubble (a house is about 150)
    RUIN_COVER: 0.35,          // a line standing in full rubble takes this much less rifle fire
    RUIN_DUG: 0.5,             // ... dug in there, this much less on top of the trench
    RUIN_SHELL_COVER: 0.3,     // shells kill this much less among full rubble

    BREAK_FRAC: 0.12,          // an army breaks when it falls to this share of its starting strength
    LINE_TURN: 0.2,            // radians per second a deployed line can wheel
    LINE_ADV: 0.4,             // a deployed line advances at this share of march speed
    WIDTH_RATE: 30,
    MAX_CORPSES: 1400
  };

