# Lantern Reef Kart GP

[![make.fun](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/aurorabelle788/best-kart-racer-game-20261222-1600-v1/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/aurorabelle788/best-kart-racer-game-20261222-1600-v1/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)

An original pseudo-3D kart racer for the browser. You are Pip, starting last
of eight on a sunset pier circuit, with three laps to fight through the field.
Drift the hairpins to charge a mini-turbo (blue, then orange), grab the
floating item boxes, and look for the glowing shortcut lane that cuts the
corner on two of the three tracks.

**Tracks:** Lantern Reef (sunset pier, coral bends, dock shortcut) ·
Ember Dunes (dusk desert, mesa slaloms, cactus-cut shortcut) ·
Frostberry Pines (aurora night, snowy pines, boost-pad straights).

**Items** are weighted for comebacks — leaders draw defence, the back of the
field draws speed: Comet Boost, Bubble Bolt, Seeker Pearl, Kelp Slick,
Bubble Shield and the invincible Nova Bloom. Every hit spins you exactly
once, and a shield eats one hit whole.

## How to play

Open `game/index.html` through any static file server (for example
`python3 -m http.server` inside `game/`) in desktop Chrome. No network,
no build step, no downloads — all art and sound are generated in code.

- **← → / A D** steer · **↑ / W** accelerate · **↓ / S** brake
- **SHIFT** (hold while steering) drift · release for the mini-turbo
- **SPACE / E** use item · **P / Esc** pause · **R** restart · **M** mute
- Mouse: click track cards and buttons; hold the left/right third of the
  screen to steer, the middle to accelerate.
- Hold accelerate as the countdown lights go out for a launch boost.

## Layout

- `game/` — the static game: `index.html` plus ES modules in `game/src/`
  (`tracks.js`, `kart.js`, `race.js`, `ai.js`, `items.js`, `render.js`,
  `hud.js`, `input.js`, `audio.js`, `shots.js`, `main.js`).
- `screenshots/` — four renders of the game itself (cover first).
- `main.ts` — hands the entry in: copies `game/` and `screenshots/` to the
  output directory and writes `dossier.json` via `vendor/makefun-game.ts`.
  Local check: `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`.
- Maker flags: `?shot=cover|grid|drift|finish|menu`, `?demo=1` (autopilot),
  `?test=1` (headless full-race playthrough summary).

MIT licensed; see `LICENSE`.
