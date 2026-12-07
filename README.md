# Great War Game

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

## Play

Open `index.html` in a browser. It is a single self-contained page with no dependencies. Every battle starts paused so you can look over the field. Press `?` in the game for the full key list.

## Features

- **Columns and lines.** Armies march in columns, deploy into lines on contact, and dig in to hold trenches that are very hard to shift from the front.
- **Free trench shaping.** Drag any handle in any direction, draw a new shape, curve a trench to face the enemy, or join two trenches into one line. Only the enemy blocks you.
- **Over the top.** Half a dug-in army charges. Chargers take heavy losses, every charge wears the trench down, and defenders who lose about a fifth of their men are driven out. Barrages pin defenders and give charges a real chance.
- **Hills and roads.** A topographic map with hills. Hills give defence and range, more when dug in. Armies pick the quickest route: slow uphill, fast on roads. One to three roads per match.
- **Supply.** Off-map bases send reinforcements along roads. An enemy army sitting on a road cuts it, and reinforcements on the march are destroyed if they meet an enemy.
- **Artillery.** Batteries deploy before firing, range in over time, need shells by road, and can counter-battery. Guns pin down trenches.
- **Store.** Kills earn points to spend on batteries, scout and fighter planes, and replacement armies.
- **Aircraft.** Scouts see far, fighters hunt planes. Planes fly off the map for repairs and launch from the tiles at the top right.
- **Fog of war.** You only see near your own units and along roads your armies touch. Seen-then-lost enemies show as fading ghosts. The computer plays under the same fog.
- **Railway and towns.** Rail depots decide who runs the north-south railway, which doubles supply. Towns pay points.
- **Forests.** Slow to cross, strong cover, hide troops, and stripped by shellfire.
- **Trench works.** Wire, bunkers, old trenches either side can re-occupy, retreats and fall-back lines, and a tiredness meter.
- **Planned offensives.** Plan a target, count down, barrage, then go over the top. The computer plans them too.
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
- `src/fingerprint.js`: hashes the battle state for fixed seeds. Run it before and after a refactor; the output must not change.

```sh
node src/test.js aivai    # also: turtle, rush, idle
node src/cross.js
node src/review-checks.js # every line should say ok
node src/fingerprint.js src 3 600
```

## Controls

| Input | Action |
| --- | --- |
| Left click / drag box | Select (`Shift` adds, `Tab` cycles) |
| Right click | March there, or attack an enemy |
| `Shift` + right click | Add a stop to the march |
| `Alt` + right click | March there and dig in |
| `E` | Entrench / leave trench (guns: deploy / limber up) |
| `G`, then click | March and dig in (guns: march and deploy) |
| `R`, then draw | Draw a new trench shape |
| `C` | Curve a trench to face the enemy again |
| `L`, then click | Join two of your trenches |
| `T` | Over the top / call the charge off |
| `X`, then click | Guns: pick a target |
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
