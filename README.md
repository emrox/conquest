# Conquest — Browser Edition

A browser adaptation of **Conquest v2.1** (1994) by David Burns, the classic
risk-style strategy game of conquering territories and eliminating rival
commanders.

The game runs entirely in the browser as a static single-page app: no backend,
no accounts, and no runtime dependencies.

## Quick start

```bash
npm install
npm run dev
```

Open the URL printed by Vite (usually `http://localhost:5173`).

```bash
npm test        # unit, engine, AI simulation, and render tests
npm run build   # typecheck and produce dist/
npm run preview # serve the production build
```

## Features

- **Two maps:** World (42 territories, 6 regions) and Europe (27 territories,
  7 regions), drawn from real coastlines and borders with dotted sea lanes.
  Map data: [Natural Earth](https://www.naturalearthdata.com) (public domain).
- **Random maps:** choose territories (12–60), water (20–80%), regions, land shape,
  sea routes, map edges, territory size and climate look, plus optional wasteland and
  capitals. The same settings and seed always give the same map.
- **Fair starts:** starting positions are balanced on every map by default.
- **2–8 players:** mix local human commanders with computer opponents.
- **AI commanders:** Balanced, Aggressive, and Defensive styles.
- **Three-phase turns:** Placement, Attack, and Free move, like the original.
- **Victory objective:** conquer all territories, reach a percentage target, or
  lead in armies/territories after a set number of rounds.
- **Attack scoring modes:** Even chances, Weighted by armies, Wildly random,
  Simulated dice (Risk-style dice), and Pure logic.
- **Campaign options:** fair, random or partitioned starting positions, optional
  free-move restrictions, maximum armies per territory, and maximum new armies
  per turn.
- **Automatic saves:** campaigns are saved to `localStorage` after every action
  and can be resumed from the setup screen.
- **Standings and history graphs:** inspect territories, armies, income, held
  regions, and per-turn history.
- **A desktop of its own:** the map fills the screen like a 90s desktop, with windows
  you can fold away and a taskbar. Works on desktops, tablets and phones.

## How to play

1. Choose a map and configure commanders and campaign rules.
2. **Placement:** deploy all of your new armies. Income is
   `max(2, territories ÷ 3)` plus bonuses for every complete region you hold.
3. **Attack:** click one of your territories with at least 2 armies, then click a
   highlighted bordering enemy territory. When you defeat the defenders, choose
   how many armies to move into the captured territory. At least one army must
   stay in every territory.
4. **Free move:** optionally move armies once between two bordering owned
   territories, leaving at least one behind, then end your turn.
5. Eliminate all rivals or complete the chosen victory objective.

Click **Rules** in the game or **How to play** on the setup screen for the full
rules, including each attack-scoring mode.

## Project layout

```text
src/
  game/            Pure game logic, maps, AI, persistence (no DOM)
  ui/              Setup screen, SVG board, game view, modals, controller
  main.ts          Entry point
  style.css        All styling
  assets/          Archivo typeface (SIL Open Font License, see archivo-LICENSE.txt)
tests/             Vitest test suites
```

See [AGENTS.md](./AGENTS.md) for architecture details, invariants, and
contribution notes.

## Original game files

The `original/` directory (gitignored) contains the DOS-era Conquest v2.1
reference files (`CONQUEST.EXE`, help text, maps, etc.). They are included only
as design reference; the browser edition does not load or depend on them.

## Credits

Based on **Conquest v2.1** by David Burns (1994). This browser edition preserves
the spirit of the original three-phase risk-style game.
