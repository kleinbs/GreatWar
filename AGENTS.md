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

## Building

Edit the files in `src/sim/`, `src/ai/`, `src/ui/` and `src/shell.html`; the joined `src/*.js` and `index.html` are generated. See `README.md` ("Build" and "Version") and `src/README.md`.
