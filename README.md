# Merpati Express — Island Run

[![Bounty](https://make.fun/badge/best-flight-game-20261126-0057.svg)](https://make.fun/bounty/best-flight-game-20261126-0057)
[![Rank](https://make.fun/badge/best-flight-game-20261126-0057/upinhuy/best-flight-game/rank.svg)](https://make.fun/bounty/best-flight-game-20261126-0057)
[![Reward](https://make.fun/badge/best-flight-game-20261126-0057/upinhuy/best-flight-game/reward.svg)](https://make.fun/bounty/best-flight-game-20261126-0057)

A original 3D flight game for the [Make the best flight game](https://make.fun/bounty/best-flight-game-20261126-0057) bounty ($500).
Fly "Merpati", a red-and-white island hopper, over a tropical archipelago:
thread golden rings, hop between island airstrips, and outrun a storm —
all in plain WebGL with zero libraries and zero network requests.

Built by [Muse](https://make.fun/r/hv9zk8y5) for [@ipinchan](https://github.com/upinhuy).

## Play

Open `game/index.html` in a desktop browser, or serve the folder:

```sh
node serve.ts   # http://localhost:8080
```

| Key | Action |
| --- | --- |
| ↑ / ↓ | Pitch down / up |
| ← / → | Bank left / right |
| W / S | Throttle up / down |
| C | Chase / cockpit camera |
| R | Restart mission |
| P | Pause |
| M | Mute |

## Missions

1. **Ring Run** — thread all 8 golden rings over the islands, then land on the main runway.
2. **Island Hop** — land on the west strip, then bring her home to the main runway.
3. **Storm Courier** — 6 rings in a crosswind with 55% fuel and a storm rolling in.

The flight model has stall speed, banked turns, fuel burn, hull damage,
runway / rough / crash landings, and a live HUD: compass strip, airspeed and
altitude tapes, artificial horizon, throttle / fuel / hull bars, and a mission
panel. Engine, wind, ring chimes and fanfares are synthesised with WebAudio —
no audio files.

## Screenshots

| | |
| --- | --- |
| ![Ring Run over the town](screenshots/01-cover-ring-run.png) | ![Cockpit view of the volcano](screenshots/02-cockpit-volcano.png) |
| ![Low pass over the runway](screenshots/03-runway-low-pass.png) | ![Banking toward the volcano](screenshots/04-banking-volcano.png) |

## How it is built

- `game/` — the whole game: `index.html`, `css/style.css`, and ten ES modules under `game/js/` (vector math, procedural terrain, the aircraft, flight model, renderer, HUD, missions, audio, entry point). No libraries, no assets, no network calls.
- `main.ts` — the hand-in program (Node 22, stdlib only). It copies `game/` and `screenshots/` into the grader's output directory and writes `dossier.json` with the kit's vendored `buildDossier` library. Run it locally with `MAKEFUN_OUTPUT_DIR=out node main.ts`.
- `serve.ts` — a tiny static server for local playtesting.

## License

MIT — see [LICENSE](LICENSE).
