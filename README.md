# The Great War

A real-time strategy prototype set in the Great War. You command armies on rolling hills against a computer opponent. Armies march in columns, deploy into lines when they meet the enemy, and can dig in to hold a continuous trench line across the map.

![Two trench lines face each other across hills, woods and a railway, under fog of war](docs/screenshots/4-the-trench-line.jpg)

Each army is drawn as many small dots, and each dot is 10 troops. Judge strength by how many dots there are and how thickly they stand. Big armies hit harder but march slower. Small armies are faster but weaker.

## What a battle looks like

**Columns on the march.** Each army starts off-map and marches in along the roads as a column of dots. Every dot is ten men.

![Columns marching along a road past a town](docs/screenshots/1-columns-on-the-march.jpg)

**First contact.** When columns meet the enemy, both sides deploy into firing lines and start to dig. Dashed arrows show who is firing on whom.

![Armies deploying into lines and digging in on first contact](docs/screenshots/2-first-contact.jpg)

**Over the top.** Half of a dug-in army charges across no man's land while the other half holds the trench. Charges are costly and only sometimes break through.

![An assault going over the top under fire](docs/screenshots/3-over-the-top.jpg)

**The trench line.** Within minutes the front settles into a continuous line of trenches across hills, woods and the railway. Fog of war hides everything your troops and aircraft cannot see.

![A wide view of opposing trench lines across the map, edged by fog of war](docs/screenshots/4-the-trench-line.jpg)

**Artillery.** Batteries deploy behind the line and range in over time. Their craters scar the ground for the rest of the battle.

![Batteries behind the line and shell craters around a rail depot](docs/screenshots/5-artillery-and-craters.jpg)

**Aircraft.** Scouts circle over the front to spot for the guns, and fighters hunt enemy planes.

![Scout planes circling over the trenches](docs/screenshots/6-aircraft-over-the-front.jpg)

**The interface.** A roster of your armies and batteries with warnings, a clickable battle log, and the command bar.

![The full game screen with the army roster and battle log](docs/screenshots/7-the-interface.jpg)

**Roads.** Besides the main roads, side roads join neighbouring main roads and lead to every rail depot. Supply runs along any open road.

![The whole map with main roads, a side road joining them, and roads to the rail depots](docs/screenshots/8-road-network.jpg)

**Engineers.** An engineering company of 500 men builds, breaks and repairs roads, digs reserve trenches, wires trenches, builds bunkers, and wrecks or repairs rail depots. Here a company lays a road round the end of the enemy line to an army out on a wide flank. The dashed line is the road still to be laid, and the ring shows how far the job has got.

![Engineers laying a road toward a cut-off army on the flank](docs/screenshots/9-road-to-a-flank.jpg)

Once the road reaches the flanking army, it is supplied along it again, and its reinforcements and shell convoys come that way.

![The finished road reaching the flanking army](docs/screenshots/10-flank-supplied.jpg)

**Falling back.** Engineers wreck a rail depot before the enemy can take it, break the road behind the line, and dig an empty reserve trench for the army to fall back into. A wrecked depot pays nobody until engineers repair it.

![A wrecked depot, a broken road and a reserve trench being dug](docs/screenshots/11-depot-wrecked-road-broken.jpg)

**Occupying an old trench.** With armies selected, hover an empty old trench: it lights up and the cursor turns into a spade over a trench. A right click marches the army there and moves it in, most of the digging already done. Several armies split the trench between them, and meeting the enemy on the way does not cancel the order.

![Hovering an old trench with an army selected: the trench lights up and the cursor changes](docs/screenshots/13-occupy-old-trench.jpg)

**Job queue.** Hold Shift while giving engineers a job and it joins their queue. Here a company is digging a reserve trench, with three more jobs queued: wire that trench (2), then a road off the main road (3), then a second road on from the end of the first (4).

![An engineering company with a reserve trench under way and three numbered jobs queued](docs/screenshots/14-engineer-job-queue.jpg)

**Trains under fire.** Rifles and shells can destroy trains. A supply train shot up on its way in never arrives, and its depot's share of the next reinforcements is lost. Every five to nine minutes each side also gets an armoured train. It runs along the line and stops to fire a short-range cannon at troops it can see, then pulls back when it has fought long enough or is badly hurt.

![An enemy armoured train shelling a dug-in army beside the railway](docs/screenshots/15-armoured-train.jpg)

![The burnt-out wreck of a supply train shot up by riflemen beside the track](docs/screenshots/16-supply-train-wrecked.jpg)

**Strafing.** An aircraft sent over the enemy's roads dives on the supply columns it can see. Shell convoys lose shells, reinforcements still on the march lose men, and supply trains are shot up. The computer sends a fighter hunting when the sky is clear.

![A fighter strafing a column of enemy reinforcements on the road](docs/screenshots/17-strafing.jpg)

**Charging in the open.** An army that is not dug in charges with `T` instead of going over the top. The whole army goes in, closes fast and fights hand to hand; if it loses about a quarter of its men it breaks off. Lines in the open rush any enemy battery within rifle range that has no troops guarding it, and a battery under rifle fire shoots at half pace, so a lone deployed gun can no longer beat an infantry column. The computer charges in the open and rushes guns too.

![An army charging across open ground into an enemy line](docs/screenshots/18-charge-in-the-open.jpg)

**Repairing guns.** A battery that has not been hit for 30 seconds is slowly mended by its crew: a full repair takes about five minutes, half pace while firing, three times faster with engineers standing by. The computer pulls badly hurt batteries back to mend.

**Battle stats.** When an offensive ends, a report card says whether it succeeded and what it cost: men lost in the attack and along the whole front on both sides, armies broken, batteries and aircraft lost, and the exchange rate. Enemy offensives against your line get a card too. Press `I` at any time for the whole battle's losses by unit type and cause; the end-of-battle card shows the same with the enemy's numbers and each side's most effective units.

![The report card after a failed offensive](docs/screenshots/20-offensive-report.jpg)

![The end-of-battle stats](docs/screenshots/19-end-of-battle-stats.jpg)

Engineering companies are bought in the store, at most two at a time.

![The store with the engineering company](docs/screenshots/12-store.jpg)

## Play

Open `index.html` in a browser. It is a single self-contained page with no dependencies. Every battle starts paused so you can look over the field. Press `?` in the game for the full key list.

## Features

- **Columns and lines.** Armies march in columns, deploy into lines on contact, and dig in to hold trenches that are very hard to shift from the front.
- **Free trench shaping.** Drag any handle in any direction, draw a new shape, curve a trench to face the enemy, or join two trenches into one line. Only the enemy blocks you.
- **Over the top.** Half a dug-in army charges. Chargers take heavy losses, every charge wears the trench down, and defenders who lose about a fifth of their men are driven out. Barrages pin defenders and give charges a real chance.
- **Hills and roads.** A topographic map with hills. Hills give defence and range, more when dug in. Armies pick the quickest route: slow uphill, fast on roads. One to three roads per match.
- **Supply and roads.** Off-map bases send reinforcements along the main roads. Side roads join main roads and lead to every depot, and supply runs along any open road: an army is supplied when a route along open roads leads home to it. An enemy army sitting on a road closes it there, and reinforcements on the march are destroyed if they meet an enemy.
- **Charging in the open.** Armies out of trenches charge with the whole army and overrun guns they reach. Lines rush unguarded batteries in rifle range.
- **Artillery.** Batteries deploy before firing, range in over time, need shells by road, and can counter-battery. Guns pin down trenches. Crews repair a battery when it has been left alone for a while; engineers speed it up.
- **Store.** Kills earn points to spend on batteries, scout and fighter planes, replacement armies and engineering companies.
- **Engineers.** A 500-man company that fights and holds a short trench but never charges. Its jobs: build roads (they wind round hills and can supply an army on a wide flank), break roads (open ground for marching, half supply over the break), repair roads, dig empty reserve trenches, wire and bunker any of your trenches, and wreck or repair rail depots. Shift + click queues jobs: the company works through them in order. The computer uses engineers too, under the same rules and fog.
- **Aircraft.** Scouts see far, fighters hunt planes, and both strafe supply columns (shell convoys, marching reinforcements, supply trains) near where they are sent. Planes fly off the map for repairs and launch from the tiles at the top right.
- **Fog of war.** You only see near your own units and along roads your armies touch. Seen-then-lost enemies show as fading ghosts. The computer plays under the same fog.
- **Railway and towns.** Each rail depot on the north-south railway adds a third to its holder's reinforcements and shells, so losing one is not the end of the battle. A depot pays nothing while it is wrecked or shut by shelling; a captured depot pays as soon as you hold it. Every depot has a road leading to it. An army that retreats from a depot wrecks it. Trains can be shot up by rifles and shells (a lost supply train costs its depot's share of the next reinforcements), and now and then an armoured train with a short-range cannon comes onto the line for each side. Towns pay points.
- **Forests.** Slow to cross, strong cover, hide troops, and stripped by shellfire.
- **Trench works.** Wire, bunkers, old trenches either side can re-occupy (right click one to march in), retreats and fall-back lines, and a tiredness meter.
- **Planned offensives.** Plan a target, count down, barrage, then go over the top. The computer plans them too.
- **Stats.** Offensive report cards with losses on both sides, and battle stats (`I`, and at the end) with losses by unit type and cause and the most effective units.
- **Interface.** Army roster, warnings, clickable event log, hover tips, waypoints and groups, and distinct move and attack markers.

## Build

The game is plain JavaScript with no dependencies. The source is split into one file per system:

- `src/sim/`: the rules and simulation (no DOM). `tuning.js` holds every tuning number, `step.js` runs one tick.
- `src/ai/`: the computer opponent. It uses the same commands as the player, under the same fog.
- `src/ui/`: drawing and input.
- `src/shell.html`: page markup and CSS.
- `src/files.json`: the order the files are joined in.

`src/build.sh` joins them into `src/sim.js`, `src/ai.js`, `src/ui.js` (generated, read by the headless checks) and `src/index.html`. Edit the files in the folders, never the generated ones.

```sh
sh src/build.sh && mv src/index.html index.html
```

This needs `python3`. See `src/README.md` for where each system lives and how to add a new one.

## Checks

- `src/test.js`: headless matches.
- `src/charge.js`, `src/cross.js`, `src/review-checks.js`, `src/checks5/`: headless checks for charges, for lines never crossing, for earlier bug fixes, and for offensives and convoys.
- `src/checks6/`: engineers and roads. `flank.js` cuts off a flanking army, builds an engineer road to it and breaks the road again; `eng.js` runs computer-against-computer matches and logs every engineer job; `bal.js src aivai|turtle <seed> <seconds>` plays one match for balance counts.
- `src/fingerprint.js`: hashes the battle state for fixed seeds. Run it before and after a refactor; the output must not change.

```sh
node src/test.js aivai    # also: turtle, rush, idle
node src/cross.js
node src/review-checks.js # every line should say ok
node src/fingerprint.js src 3 600
node src/checks6/flank.js
```

## Controls

| Input | Action |
| --- | --- |
| Left click / drag box | Select (`Shift` adds, `Tab` cycles) |
| Right click | March there, or attack an enemy |
| Right click an old trench | March there and occupy it (the cursor changes over one) |
| `Shift` + right click | Add a stop to the march |
| `Alt` + right click | March there and dig in |
| `E` | Entrench / leave trench (guns: deploy / limber up) |
| `G`, then click | March and dig in (guns: march and deploy) |
| `R`, then draw | Draw a new trench shape |
| `C` | Curve a trench to face the enemy again |
| `L`, then click | Join two of your trenches |
| `T` | Charge (over the top from a trench) / call the charge off |
| `X`, then click | Guns: pick a target |
| `I` | Battle stats |
| `N`, then drag from a road | Engineers: build a road |
| `Shift` + any engineer job | Add the job to the company's queue (the job mode stays on) |
| `J`, then click | Engineers: break a road, or repair a broken stretch |
| `U`, then click or drag | Engineers: dig a reserve trench |
| `W` / `K`, then click a trench | Engineers: wire it / build bunkers (without engineers selected: instant wire / bunkers for a dug-in army) |
| `Y`, then click a depot | Engineers: wreck it, or repair it if wrecked |
| `V` | General retreat (wrecks a depot the army was holding alone) |
| `Z`, then click | Set a fall-back line |
| `Q` | Aircraft: leave the map for repairs |
| `B` | Store |
| `H` | Halt |
| `Shift` + `1`-`9` | Save the selection as a group |
| `1`-`9` | Select a group (twice to find it) |
| `Space`, `-`, `+` | Pause, slower, faster |
| Wheel / `WASD` | Zoom / pan |
| `F` | Fit the map |
| `Esc` | Cancel / deselect |

Win by destroying the enemy army.

## License

MIT. See [LICENSE](LICENSE).
