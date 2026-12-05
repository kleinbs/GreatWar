# Great War Game

A real-time strategy prototype set in the Great War. You command armies on an open plain against a computer opponent. Armies march in columns, deploy into lines when they meet the enemy, and can dig in to hold a continuous trench line across the map.

Each army is drawn as many small dots, and each dot is 10 troops. Judge strength by how many dots there are and how thickly they stand. Big armies hit harder but march slower. Small armies are faster but weaker.

## Play

Open `index.html` in a browser. It is a single self-contained page with no dependencies.

## Build

The game is plain JavaScript. `index.html` is built by concatenating `src/sim.js`, `src/ai.js` and `src/ui.js` into `src/shell.html`.

```sh
sh src/build.sh && mv src/index.html index.html
```

This needs `python3`. The script writes `index.html` next to itself, so move it up to the repo root.

## Layout

- `src/sim.js`: the rules and simulation (no DOM).
- `src/ai.js`: the computer opponent. It uses the same commands as the player.
- `src/ui.js`: drawing and input.
- `src/charge.js`, `src/cross.js`: headless checks for charges and for trenches never crossing.
- `src/shell.html`: page markup and CSS.
- `src/test.js`: headless matches.

```sh
node src/test.js aivai    # also: turtle, rush, idle
node src/cross.js
```

Tuning numbers are in the `C` block at the top of `src/sim.js`.

## Controls

| Input | Action |
| --- | --- |
| Left click / drag box | Select (`Shift` adds, `Tab` cycles) |
| Right click | March |
| `E` | Entrench / climb out |
| `G`, then click | March to a spot and dig in (or `Alt` + right click) |
| `R`, then draw | Reshape a trench |
| `C` | Curve a trench to face the enemy again |
| `L`, then click | Join two of your trenches |
| `T` | Over the top: charge the nearest enemy |
| `H` | Halt |
| `Space` | Pause |
| `1` to `4` | Game speed |
| Wheel / `WASD` / arrows | Zoom / pan |
| `F` | Fit the map |

Win by destroying the enemy army. Supply roads run from off-map bases on each side. An enemy army sitting across a road cuts it, and reinforcements on the march are destroyed if they run into an enemy.

## License

MIT. See [LICENSE](LICENSE).
