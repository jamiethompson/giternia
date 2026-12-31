# Giternia

[Enter Giternia](https://jamiethompson.github.io/giternia/) to wander a shared isometric pixel world. Anyone can be anyone.

Enter a name to generate a character, roll the dice for a suggestion, or pick someone from **Existing characters**. The same name brings back the same appearance and last saved position. Names have up to 24 characters and use A–Z and spaces. Lowercase letters become uppercase and extra spaces collapse. Tap your portrait to change characters at any time.

## Play

- Tap or click a destination to walk there. You can also use WASD or the arrow keys.
- Drag the map to look around. Walking brings the camera back. Use the wheel or the + and − buttons to zoom.
- Pick a tool, then tap a tile to place a tree, flowers, rock, lantern, campfire or path. The shovel clears a tile. Use keys 1 through 8 to select tools. Escape returns to walking.
- Open the gear to refresh the world or see its [commit history](https://github.com/jamiethompson/giternia/commits/world/world.json).

## How the world persists

GitHub Pages serves the game from `main`. The browser draws the landscape from a fixed seed. [world.json](https://github.com/jamiethompson/giternia/blob/world/world.json) on the `world` branch stores characters and edited tiles. The first save of an older, color-only world retains the square’s color.

Play updates the screen immediately. Each tab batches the latest position per character and the final edit per tile. Automatic saves target 1.2 seconds of idle time or 6 seconds of continuous play, with at least 5 seconds between routine writes. The browser also attempts a save when the tab is hidden. Unsent actions stay in tab storage across reloads until GitHub confirms them.

Each save sends a commit through the GitHub Contents API. If another player committed first, Giternia reads the new file and replays the batch. Separate edits coexist. For competing edits to one tile or moves of one character, the last successful write wins. An active connected tab checks for changes about every 15 seconds when idle. Visitors without write access check about once a minute and play in their own tab.

The game has no player accounts or ownership checks. A GitHub credential controls writes to the repository. A reusable token carries the same permissions as the original token. Any credential served with a public site is available to visitors. Displaying settings in uppercase leaves their actual values intact.

## Run locally

Run `python3 -m http.server 8000 --bind 127.0.0.1` from the repository root.

- [Local preview](http://127.0.0.1:8000/?preview=1) keeps a separate sandbox in this browser and makes no GitHub requests.
- [Shared world](http://127.0.0.1:8000/) uses the same connection as the published game.

Run `node --test tests/world.test.mjs` with a recent Node.js installation to test names, migration, batching, and conflict handling.

The interface uses [Jersey 10](assets/Jersey-10-LICENSE.txt), distributed under the SIL Open Font License.
