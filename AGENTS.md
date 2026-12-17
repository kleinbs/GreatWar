# Instructions for agents working on Empire of the Infantry

## Every pull request carries a version number

The game is in alpha. Its version lives in `src/VERSION` (for example `0.1.0-alpha`) and is shown in the game at the bottom of the map. So that anyone can see which features arrived in which version:

1. **Bump `src/VERSION` in every pull request**, from the version on `main` when the PR is opened:
   - **Patch** (`0.1.0` to `0.1.1`): bug fixes, balance tweaks, docs, build or tooling changes.
   - **Minor** (`0.1.1` to `0.2.0`, patch back to `0`): new gameplay, units, systems or UI features.
   - Keep the `-alpha` suffix until the owner says the game has left alpha. Never bump the major number without the owner's say-so.
2. **Put the new version at the start of the PR title**, in square brackets: `[0.1.1-alpha] Fix guns firing out of range`.
3. **Say it in the PR description** too, on its own line near the top: `Version: 0.1.1-alpha (patch)`.
4. **Rebuild `index.html`** after bumping (`sh src/build.sh && mv src/index.html index.html`), so the committed page shows the new version.
5. If `main` moves on and another PR has already taken your number, take the next free number, and update `src/VERSION`, the title and the description to match before merging.

One version per pull request: don't bump twice in one PR, and don't share a number between two PRs.

## Batch changes into fewer pull requests

The owner wants few pull requests, not many small ones. Before opening a new PR, look at the open ones (`gh api repos/kleinbs/greatwar/pulls`):

- If a related change is already in an open PR (same system, same bug report, same round of fixes), add your commits to that PR's branch instead of opening another, and update its title, description and version bump to cover everything in it.
- Group the fixes from one playtest or one bug report into a single PR.
- Open a separate PR only for unrelated work, or when the owner asks for one.
- When you fold an open PR into another, close it with a comment that links the PR it went into.

## Where to edit

Change only the files in `src/sim/`, `src/ai/`, `src/ui/` and `src/shell.html` (plus `src/files.json` when you add a file), then run `sh src/build.sh`. Never hand-edit the generated `src/sim.js`, `src/ai.js`, `src/ui.js` or `index.html`: the next build overwrites them. Commit the rebuilt root `index.html` (`sh src/build.sh && mv src/index.html index.html`). `src/README.md` says where each system lives and how to add one.

## Naming

Use plain-English names: `army`, `enemy`, `gun`, `plan`, `bestDistance`, `score`, never short ones like `a`, `e`, `g`, `p`, `bd` or `sc`. Short names are fine only for coordinates and loop indices (`x`, `y`, `dx`, `dy`, `i`, `j`, `k`), `dt`, `sim`, `C`, `ctx` and `cam` (see `src/README.md`, "Naming").

## Checks before opening a pull request

Run these from `src/` after building:

- **Refactors and renames** (anything that should not change play): `node fingerprint.js . 3 600` before and after the change. The output must be identical.
- **Headless matches**: `node test.js aivai`, plus `turtle`, `rush` or `idle` where the change touches them. No `NaN`, no crash.
- **Lines never crossing**: `node cross.js`. It must report no crossings.
- Any check under `src/charge.js`, `src/review-checks.js` or `src/checks5/` to `src/checks9/` that covers the system you changed.

Say in the PR which checks you ran and what they showed.

## Game rules that must always hold

- **Opposing lines and trenches never cross.** An enemy line is a hard boundary: armies, trenches and trench redraws stop short of it. A trench is a wall: a charge stops at the first enemy trench in its path and never goes over it to reach another. The one overlap allowed is a charging party fighting inside the trench it is storming (it jumps in and mixes with the defenders); `cross.js` does not count that.
- **The computer does not cheat.** It plays under the same fog of war as the player, sees only what its own units, aircraft and roads reveal, and gives orders only through the same commands the player has.

A change that breaks either of these is a bug, even if the owner asked for something that seems to need it: raise it with the owner instead.

## Tuning numbers

Every tuning number lives in `src/sim/tuning.js` (the `C` block), not inline in the code. When you pick a value yourself rather than the owner giving it, list it under "Guessed numbers" in the PR description so the owner can confirm or change it.

## README

When gameplay changes, update `README.md` in the same PR: describe the new rules in plain words and add or retake screenshots in `docs/screenshots/` (`docs/screenshots/capture.js` takes them).

## Playtest

Every round of changes is followed by a playtest of the published build: play it, look for bugs and balance problems, and report findings to the owner before the next round. A playtest is review only; it does not change the code.
