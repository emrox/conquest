# AGENTS.md

Guidance for agents working in this repository.

## Project overview

Conquest — Browser Edition is a static browser adaptation of the 1994 DOS game
Conquest v2.1 (a Risk-like strategy game). It is a Vite + TypeScript app with
vanilla DOM/SVG rendering and **zero runtime dependencies**. There is no backend
or database; persistence is `localStorage`.

`original/` (gitignored) contains the DOS-era reference files. The app does not
load them; map and rule implementations live in `src/game/`. Do not add
dependencies on `original/`.

## Essential commands

```bash
npm install          # install dev dependencies (vite, typescript, vitest)
npm run dev          # start Vite dev server (default http://localhost:5173)
npm run build        # tsc --noEmit && vite build -> dist/
npm run preview      # serve dist/
npm test             # vitest run (all tests, node environment)
npm run test:watch   # vitest watch mode
npm run typecheck    # tsc --noEmit
```

TypeScript is strict with `noUnusedLocals` and `noUnusedParameters` enabled.
`npm run build` runs typecheck first. No linter/formatter is configured.

## Architecture

### Pure game layer — `src/game/` (never import DOM/browser APIs here)

- `types.ts` — all core interfaces: `MapDefinition`, `GameState`, `Player`,
  `GameOptions`, `AttackResult`, `LogEntry`, etc.
- `config.ts` — player color palette/names, default options, option labels,
  objective presets and conversion helpers.
- `rng.ts` — the seeded `nextRandom` step shared by combat and the map generator.
- `maps/` — map definitions:
  - `world.ts` — 42 territories / 6 continents.
  - `europe.ts` — 27 territories / 7 regions.
  - `index.ts` — `MAPS`, `getMap(id)`, and `validateMap(map)`.
  - `random.ts` — random map generator (see "Random maps").
  - `path.ts` — `line()`, SVG path data shared by `random.ts` and the generator script.
  - `polygons.ts` — generated territory outlines (see below). Do not hand-edit;
    regenerate with `scripts/generate-map-polygons.ts`.
- `engine.ts` — the complete rules engine. Mutates `GameState` in place and
  throws plain `Error`s with user-facing messages for rule violations.
  Key exports: `createGame`, `placeArmies`, `getAttackBlockReason`, `canAttack`,
  `getAttackTargets`, `attack`, `occupy`, `endAttackPhase`, `freeMove`,
  `skipFreeMove`, `endTurn`, plus read helpers (`getReinforcementBreakdown`,
  `getOwnedContinents`, `countTerritories`, `countArmies`,
  `getFreeMoveTargets`, `describeObjectiveState`, `deserializeState`).
- `ai.ts` — deterministic AI heuristics: `planAiPlacement`,
  `chooseAttack`, `chooseOccupyCount`, `chooseFreeMove`. Uses a hash-based
  `noise()` derived from `state.rngState`/`turnCount` (not `Math.random`).
- `persistence.ts` — `localStorage` wrappers. Keys:
  `conquest.save.v1` (in-progress `GameState`) and `conquest.setup.v1`
  (setup defaults). Guards against missing/corrupt storage by returning `null`.

### UI layer — `src/ui/`

- `app.ts` — `ConquestApp` controller. Mounts three sibling roots inside `#app`:
  `#screen`, `#overlay-root`, `#toast-root`. A single delegated listener on the
  root handles `click` (`data-action`), `input` (`data-input`/`data-field`), and
  `change` (`data-field`). Do not attach listeners to re-rendered elements.
- `setupView.ts` — setup screen HTML, `defaultSetup()`, `normalizeSetup()`
  (defensive parsing of stored setup data).
- `board.ts` — pure SVG string rendering for the board, the setup map and the taskbar
  thumbnails: shallow water, region-tinted coastlines, territory outlines with owner fill,
  sea lanes, army count/name labels (also click targets), and interaction state classes
  (`selected`, `actionable`, `target`, `hit-from`/`hit-to`; the selected territory gets an
  extra `selected-ring` path, targets an `ants` path).
- `windows.ts` — parts shared by all screens: wordmark (an outlined path, no font), crown,
  `renderWindow` (a `<details>`, so folding needs no script), `renderSlider`.
- `gameView.ts` — game shell HTML: map with legend, windows (turn, forces, dispatches), taskbar.
- `modals.ts` — overlay rendering via `renderDialog`: standings + history charts, rules,
  campaign menu/settings, game over with standings/charts.
- `dom.ts` — `escapeHtml`, `clamp`, `formatNumber`.
- `types.ts` — `UiState` (`selectedId`, freemove selection, slider counts,
  modal kind, `lastAttack` for hit animation).

`src/main.ts` mounts the app. `src/style.css` is the single stylesheet; it uses
CSS custom properties. The one font, Archivo, is bundled in `src/assets/` with its licence;
nothing is loaded from other servers.

### Tests — `tests/`

Run in Vitest's `node` environment (see `vite.config.ts`, which imports
`defineConfig` from `vitest/config`).

- `maps.test.ts` — runs `validateMap` on every map plus structural checks.
- `engine.test.ts` — rules tests; directly mutates fixture state to set up
  deterministic scenarios.
- `random-map.test.ts` — random maps honour every setting across a grid of configs.
- `ai.test.ts` — full synchronous AI simulations; each must reach gameover in
  fewer than 30,000 steps.
- `ui-render.test.ts` — exercises pure HTML render functions and XSS escaping;
  no DOM required.

## Important invariants and gotchas

### Map data

- Territory ids are kebab-case, names are title case, coordinates are in the
  map's `width`/`height` SVG viewBox.
- Adjacency **must be symmetric** (if A lists B, B must list A). `validateMap`
  checks this, self-edges, missing neighbors, bounds, and graph connectivity.
- Every territory must belong to a defined continent, and every continent must
  have at least 2 territories (tests enforce this).
- Adding a map: create definition file, register in `maps/index.ts` `MAPS`, add its
  geography to `SOURCES` in the generator, regenerate, run `npm test` to validate.
- Territory shapes are rendered from `maps/polygons.ts`, which
  `scripts/generate-map-polygons.ts` builds from real provinces (Natural Earth
  1:10m, public domain; downloaded once into `node_modules/.cache`, needs network).
  The script's `SOURCES` table says which provinces/countries form each territory
  and how each map is projected. The world projection deliberately magnifies Europe.
- A territory's `x`/`y` is the centre of its army count and name label. It can be
  tuned by hand but must lie on the territory's own land (the generator checks).
- The drawing must match the rules: territories that touch must be neighbours, and
  neighbours that do not touch get a dotted sea lane. The generator reports
  mismatches and `maps.test.ts` fails on them, so after changing adjacency,
  `width`/`height` or the province table, regenerate:
  `npx esbuild scripts/generate-map-polygons.ts --bundle --platform=node --format=esm --outfile=node_modules/.cache/generate-map-polygons.mjs --log-level=error && node node_modules/.cache/generate-map-polygons.mjs`

### Random maps

- A random map's id is its complete recipe (`random1-seed-territories-water-regions-
  landform-seaRoutes`, then only the extras in use: `-waste15-mixed-capitals4-wrap-ice`). `getMap(id)`/`getPolygons(id)` rebuild it on demand, so saves
  and rematches store nothing else. Outlines must always be read via `getPolygons`.
- Any change to `random.ts` that alters what an existing code produces must bump
  `VERSION`; saves on old codes are then rejected instead of loading a different map.
  A fingerprint test guards this. New settings avoid a bump by drawing no random
  numbers and writing no suffix while they are off.
- Wasteland is `scenery` with `peaks`: no territory, blocks sea lanes, and is only
  placed where the land around it stays connected. `climate` changes colours only
  (`.climate-*` in `style.css`, ground symbols in `board.ts`).
- Generation must stay deterministic across browsers: take randomness only from the
  passed `random`, and use only `+ - * /` and `Math.sqrt` on coordinates.
- The setup form updates in place (`applyRandomMap` in `app.ts`), because a full
  `renderScreen` would drop the slider being dragged. It is only on screen while the
  random map is selected.
- Every `<details>` (windows, "More options") needs an `id`: `renderScreen` rebuilds them
  and restores their open state by id from `unfolded`.

### Rules engine behavior

- Income is `max(2, territories / 3)` plus bonuses of fully owned continents plus
  `CAPITAL_BONUS` per `capital` territory held (only random maps have capitals).
- `placement: 'fair'` (the default) trades territories until positions are about equal, then gives
  later seats extra armies (`LATE_START_SHARE`, tuned with AI-only simulations; re-tune
  it when combat, income or the AI change noticeably).

- `GameState` is mutated in place; UI/persistence rely on that. Clone with
  `JSON.parse(JSON.stringify(state))`/`structuredClone` if you need a copy.
- Seeded RNG: `createGame({ seed })` sets `state.rngState`; combat RNG uses a
  mulberry32 implementation that advances `state.rngState`. Pass a seed in tests
  for determinism. If omitted, a random seed is generated.
- Attack preconditions (`getAttackBlockReason`): attack phase, no pending
  occupation, own source, enemy target, bordering, source has ≥2 armies.
  - `even` scoring additionally requires `fromArmies >= toArmies`.
  - `logic` scoring requires `fromArmies >= toArmies + 2` (prevents an invalid
    occupation state where attacker has no army to move).
- Combat:
  - `logic`: both sides lose 1 per battle.
  - `even`: 50/50 single loss.
  - `weighted`: attacker wins with probability `from/(from+to)`.
  - `random`: per-battle attacker chance between 0.15 and 0.85.
  - `dice`: attacker rolls `min(3, from-1)` dice, defender rolls `min(2, to)`
    dice, sorted descending and compared pairwise; ties favour defender.
- When an attack reduces defenders to 0, the target's owner becomes the
  attacker with `armies: 0` and `state.pendingOccupation` is set
  (`{from, to, max}`). The target is **not** finalized until `occupy(state, map,
  count)` is called (`1..max`). Elimination and conquest/percentage victory
  checks run in `occupy`, not in `attack`.
- Any function that changes phases (`attack`, `endAttackPhase`, `endTurn`,
  `freeMove`, `skipFreeMove`, `placeArmies`) throws if called at the wrong time.
  `endAttackPhase`/`endTurn` throw while `pendingOccupation` is set.
- Placement auto-advances to `'attack'` when reinforcements reach 0, or when no
  owned territory can hold more armies (`maxArmiesPerTerritory`). `startPlayerTurn`
  skips placement immediately if every owned territory is already capped.
- Free move availability: `options.freeMove` is `'always'`, `'after-conquest'`
  (requires `conqueredThisTurn`), or `'none'`. `endAttackPhase` auto-ends the
  turn if free moves are disallowed or no owned adjacent pair can move.
  `freeMove` and `skipFreeMove` call `endTurn` internally.
- Victory:
  - Last surviving player wins immediately on elimination (checked in
    `occupy`).
  - `conquer-all` and `percent` objectives are checked in `occupy` after
    elimination check. Percent target is `ceil(territories * percent / 100)`.
  - Timed objectives (`most-armies`/`most-territories` after N rounds) are
    checked in `endTurn` only when the turn wraps past the last alive player
    (i.e., round completion), with ties broken by the secondary metric then
    lower player id.
  - `winnerId`, `winReason`, `phase = 'gameover'` are set by `finishGame`.
- `history` snapshots are appended once per completed turn in `endTurn` (pruned
  to 120) and feed the standings chart.

### AI

- `planAiPlacement` returns a full list of `{territoryId, count}` moves summing
  to the remaining reinforcements (respecting the per-territory cap). The
  controller executes all of them in one AI step.
- `chooseAttack` evaluates valid targets using style-based thresholds for each
  scoring mode, caps attacks per turn by style (`aggressive` 30, `balanced` 18,
  `defensive` 10), and prefers eliminations and continent completions.
- `chooseOccupyCount` keeps roughly half the armies behind if the source still
  borders other enemies; otherwise moves the maximum.
- AI simulation tests require the game to finish; if you change AI or combat,
  run `tests/ai.test.ts` and make sure all three scoring simulations terminate.

### UI / controller gotchas

- State changes should go through `afterStateChange()` so the game is
  autosaved, screens re-render, and AI turns are scheduled. When
  `phase === 'gameover'`, `afterStateChange` calls `clearSavedGame()`;
  `saveGame` also refuses to write gameover states, and `loadGame()` rejects
  them.
- AI scheduling uses `aiTimer` + an incrementing `aiGeneration` token; always use
  `cancelAi()` when leaving a game/restarting so stale timers cannot fire.
- Full screen re-render (`renderScreen`) rebuilds HTML on every action; sliders
  update their labels directly via `handleInput` to avoid re-rendering during
  drag. Selection cleanup after actions is done in `app.ts` handlers (e.g.,
  clearing `selectedId` when the source drops below 2 armies or has no targets).
- `renderOverlay` is independent of `renderScreen`; modals live in
  `#overlay-root`. Modal backdrop uses `data-action="modal-backdrop"` and only
  closes when the click target is the backdrop itself (clicks inside the card
  must not close it).
- Player-provided names must always pass through `escapeHtml` in rendered HTML.
- Board clicks use `data-action="territory"` + `data-id`; action buttons use
  `data-action="..."`; setup inputs use `data-field`; sliders use `data-input`.
- SVG territory interaction classes are computed in `board.ts` from phase,
  current player type (only human turns get actionable/target highlights), and
  `UiState`.
- Visual language: the map is the desktop. Flat sea as page background (`--sea`, per
  `.climate-*`), square light windows with navy title bars, a taskbar below, navy as the
  selection colour in lists. A selected territory keeps its owner's colour, lighter and
  with a navy outline. No gradients, glass, rounded cards or small labels above headings.
  Icons are drawn as SVG. Avoid external fonts/assets and `color-mix`.
- Map labels are dark (`#0d2a33`) on the owner's or region's colour, so new commander and
  region colours need a contrast of at least 4.5 against it. `normalizeSetup` replaces
  stored commander colours that are not in `PLAYER_COLORS`.
- `MapDefinition.cropped` draws a frame around maps whose land is cut off at the edge (Europe).
- The game is responsive: the setup windows move below the map at 1180px, the game windows
  at 900px, and below 680px everything is one column with finger-sized controls.

## Common tasks

- **Add an option/preset:** update `types.ts` (`GameOptions`/`Objective`), add
  labels/presets in `config.ts`, wire the select in `setupView.ts` (markup and
  `normalizeSetup`), handle `change` in `app.ts`, and use it in `engine.ts`/`ai.ts`.
- **Change rules:** implement in `engine.ts`, update/extend `tests/engine.test.ts`,
  and run `npm test`. Keep `attack`/`occupy` separation intact.
- **Tweak visuals:** `board.ts` for SVG structure/classes, `gameView.ts`/
  `modals.ts`/`setupView.ts` for markup, `style.css` for presentation. Verify
  with `npm run build` and ideally `npm run dev`.
- **Browser verification:** no browser test runner is part of the repo. Use
  `npm run dev` and exercise setup, deployment, attacks/occupation, freemove,
  menu/save/resume, standings, rules, and game-over flows manually or with an
  external headless browser script (Chrome is available on this machine).
