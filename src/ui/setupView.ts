import {
  AI_STYLE_LABELS,
  ATTACK_SCORING_LABELS,
  CLIMATE_LABELS,
  DEFAULT_OPTIONS,
  EDGE_LABELS,
  FREE_MOVE_LABELS,
  LANDFORM_LABELS,
  OBJECTIVE_PRESETS,
  PLACEMENT_LABELS,
  PLAYER_COLORS,
  PLAYER_NAMES,
  SEA_ROUTE_LABELS,
  TERRITORY_SIZE_LABELS,
  objectiveToPresetId,
  playerKindLabel,
  presetIdToObjective,
} from '../game/config';
import { getMap, MAPS } from '../game/maps';
import { parseRandomMapId, RANDOM_MAP_LIMITS, randomMapId, type RandomMapConfig } from '../game/maps/random';
import type { SetupConfig } from '../game/persistence';
import type { AiStyle, AttackScoring, FreeMoveMode, GameOptions, MapDefinition, PlacementMode, PlayerConfig } from '../game/types';
import { climateClass, renderMapPreviewSvg, renderMapThumb } from './board';
import { escapeHtml } from './dom';
import { renderCross, renderCrown, renderSlider, renderWindow, renderWordmark } from './windows';

export function defaultPlayer(index: number, type: PlayerConfig['type'] = index === 0 ? 'human' : 'ai'): PlayerConfig {
  return {
    name: PLAYER_NAMES[index % PLAYER_NAMES.length],
    color: PLAYER_COLORS[index % PLAYER_COLORS.length],
    type,
    style: 'balanced',
  };
}

export function randomSeed(): number {
  return 1 + Math.floor(Math.random() * RANDOM_MAP_LIMITS.seed.max);
}

function defaultRandomMapId(): string {
  return randomMapId({
    seed: randomSeed(),
    territories: 36,
    water: 55,
    regions: 6,
    landform: 'continents',
    seaRoutes: 'normal',
    wasteland: 0,
    territorySize: 'even',
    capitals: 0,
    edges: 'closed',
    climate: 'temperate',
  });
}

/** Every setting drawn at random. The optional extras are switched off half of the time. */
export function surpriseMapId(): string {
  const between = (min: number, max: number) => min + Math.floor(Math.random() * (max - min + 1));
  const oneOf = <T extends string>(labels: Record<T, string>): T => {
    const keys = Object.keys(labels) as T[];
    return keys[between(0, keys.length - 1)];
  };
  const maybe = (value: number) => (Math.random() < 0.5 ? 0 : value);
  const { territories, water, regions, capitals } = RANDOM_MAP_LIMITS;
  return randomMapId({
    seed: randomSeed(),
    territories: between(territories.min, territories.max),
    water: between(water.min, water.max),
    regions: between(regions.min, regions.max),
    landform: oneOf(LANDFORM_LABELS),
    seaRoutes: oneOf(SEA_ROUTE_LABELS),
    wasteland: maybe(between(5, 25)),
    territorySize: oneOf(TERRITORY_SIZE_LABELS),
    capitals: maybe(between(2, capitals.max)),
    edges: oneOf(EDGE_LABELS),
    climate: oneOf(CLIMATE_LABELS),
  });
}

export function defaultSetup(): SetupConfig {
  return {
    mapId: 'world',
    randomMapId: defaultRandomMapId(),
    players: [defaultPlayer(0, 'human'), defaultPlayer(1, 'ai'), defaultPlayer(2, 'ai'), defaultPlayer(3, 'ai')],
    options: {
      ...DEFAULT_OPTIONS,
      objective: { ...DEFAULT_OPTIONS.objective },
    },
  };
}

function validScoring(value: unknown): AttackScoring {
  return value === 'even' || value === 'weighted' || value === 'random' || value === 'dice' || value === 'logic'
    ? value
    : DEFAULT_OPTIONS.attackScoring;
}

function validPlacement(value: unknown): PlacementMode {
  return typeof value === 'string' && Object.hasOwn(PLACEMENT_LABELS, value)
    ? (value as PlacementMode)
    : DEFAULT_OPTIONS.placement;
}

function validFreeMove(value: unknown): FreeMoveMode {
  return value === 'always' || value === 'after-conquest' || value === 'none' ? value : DEFAULT_OPTIONS.freeMove;
}

function validStyle(value: unknown): AiStyle {
  return value === 'balanced' || value === 'aggressive' || value === 'defensive' ? value : 'balanced';
}

function normalizeOptions(candidate: Partial<GameOptions> | undefined): GameOptions {
  if (!candidate) return { ...DEFAULT_OPTIONS, objective: { ...DEFAULT_OPTIONS.objective } };
  const presetId = candidate.objective ? objectiveToPresetId(candidate.objective) : 'conquer-all';
  return {
    objective: presetIdToObjective(presetId),
    attackScoring: validScoring(candidate.attackScoring),
    placement: validPlacement(candidate.placement),
    freeMove: validFreeMove(candidate.freeMove),
    maxArmiesPerTerritory:
      typeof candidate.maxArmiesPerTerritory === 'number' && candidate.maxArmiesPerTerritory > 0
        ? candidate.maxArmiesPerTerritory
        : null,
    maxNewArmiesPerTurn:
      typeof candidate.maxNewArmiesPerTurn === 'number' && candidate.maxNewArmiesPerTurn > 0
        ? candidate.maxNewArmiesPerTurn
        : null,
  };
}

export function normalizeSetup(candidate: SetupConfig | null): SetupConfig {
  if (!candidate) return defaultSetup();
  const randomId = parseRandomMapId(String(candidate.randomMapId)) ? candidate.randomMapId : defaultRandomMapId();
  const mapId = [randomId, ...MAPS.map((map) => map.id)].includes(candidate.mapId) ? candidate.mapId : 'world';
  const sourcePlayers = Array.isArray(candidate.players) ? candidate.players : [];
  const players: PlayerConfig[] = sourcePlayers.slice(0, 8).map((player, index) => {
    const fallback = defaultPlayer(index);
    const color = PLAYER_COLORS.includes(player?.color) ? player.color : fallback.color;
    return {
      name: typeof player?.name === 'string' ? player.name.slice(0, 18) : fallback.name,
      color,
      type: player?.type === 'human' || player?.type === 'ai' ? player.type : fallback.type,
      style: validStyle(player?.style),
    };
  });
  while (players.length < 2) {
    players.push(defaultPlayer(players.length));
  }
  return {
    mapId,
    randomMapId: randomId,
    players,
    options: normalizeOptions(candidate.options),
  };
}

export const RANDOM_SLIDERS = ['territories', 'water', 'regions', 'wasteland', 'capitals'] as const;

export function randomSliderText(config: RandomMapConfig, field: (typeof RANDOM_SLIDERS)[number]): string {
  if (config[field] === 0) return 'Off';
  return field === 'water' || field === 'wasteland' ? `${config[field]}%` : String(config[field]);
}

/** One line about the chosen map for the end of the taskbar. */
export function renderMapFacts(map: MapDefinition): string {
  return `${escapeHtml(map.name)}: ${map.territories.length} territories, ${map.continents.length} regions`;
}

/** Says how many extras are in use, so they are noticed while the section is closed. */
export function renderMoreSummary(config: RandomMapConfig): string {
  const active = [
    config.wasteland > 0,
    config.capitals > 0,
    config.edges === 'wrap',
    config.territorySize === 'mixed',
    config.climate !== 'temperate',
  ].filter(Boolean).length;
  return `More options${active > 0 ? ` <span class="active-count">${active} active</span>` : ''}`;
}

function renderRow(label: string, control: string): string {
  return `<label class="row"><span>${label}</span>${control}</label>`;
}

function renderSelect(field: string, options: { value: string; label: string }[], selected: string, attributes = ''): string {
  return `
    <select data-field="${field}" ${attributes}>
      ${options
        .map((option) => `<option value="${option.value}"${option.value === selected ? ' selected' : ''}>${option.label}</option>`)
        .join('')}
    </select>`;
}

function fromLabels(labels: Record<string, string>): { value: string; label: string }[] {
  return Object.entries(labels).map(([value, label]) => ({ value, label }));
}

function renderRandomWindow(setup: SetupConfig): string {
  const config = parseRandomMapId(setup.randomMapId)!;
  const slider = (field: (typeof RANDOM_SLIDERS)[number], label: string) => {
    const { min, max } = RANDOM_MAP_LIMITS[field];
    return `
      <label class="row slider-row">
        <span>${label}</span>
        ${renderSlider(config[field], min, max, `data-field="random-${field}"`)}
        <output id="random-${field}-value">${randomSliderText(config, field)}</output>
      </label>`;
  };
  const select = (
    field: 'landform' | 'seaRoutes' | 'territorySize' | 'edges' | 'climate',
    label: string,
    labels: Record<string, string>,
  ) => renderRow(label, renderSelect(`random-${field}`, fromLabels(labels), config[field]));
  const { min, max } = RANDOM_MAP_LIMITS.seed;
  return renderWindow(
    'map-window',
    'Random map',
    `
      ${slider('territories', 'Territories')}
      ${slider('water', 'Water')}
      ${slider('regions', 'Regions')}
      ${select('landform', 'Land', LANDFORM_LABELS)}
      ${select('seaRoutes', 'Sea routes', SEA_ROUTE_LABELS)}
      <details class="more-options" id="more-options">
        <summary id="random-more-summary">${renderMoreSummary(config)}</summary>
        ${slider('wasteland', 'Wasteland')}
        ${slider('capitals', 'Capitals')}
        ${select('edges', 'Map edges', EDGE_LABELS)}
        ${select('territorySize', 'Territory size', TERRITORY_SIZE_LABELS)}
        ${select('climate', 'Climate', CLIMATE_LABELS)}
      </details>
      ${renderRow('Seed', `<input type="number" min="${min}" max="${max}" value="${config.seed}" data-field="random-seed" />`)}
      <div class="button-row">
        <button type="button" class="btn" data-action="surprise-map">Surprise me</button>
        <button type="button" class="btn" data-action="shuffle-map">Shuffle</button>
      </div>
    `,
  );
}

function renderFixedMapWindow(map: MapDefinition): string {
  const regions = map.continents
    .map((continent) => {
      const size = map.territories.filter((territory) => territory.continent === continent.id).length;
      return `
        <tr>
          <th scope="row"><span class="swatch" style="background:${continent.color}"></span>${escapeHtml(continent.name)}</th>
          <td>${size}</td>
          <td>+${continent.bonus}</td>
        </tr>`;
    })
    .join('');
  return renderWindow(
    'map-window',
    escapeHtml(map.name),
    `
      <p>${escapeHtml(map.description)}</p>
      <table class="data-table">
        <thead><tr><th scope="col">Region</th><th scope="col">Territories</th><th scope="col">Bonus</th></tr></thead>
        <tbody>${regions}</tbody>
      </table>
    `,
  );
}

/** Who can play a seat: a person, or the computer in one of its styles. */
const PLAYER_KINDS = [
  { value: 'human', label: 'Human' },
  ...(Object.keys(AI_STYLE_LABELS) as AiStyle[]).map((style) => ({ value: style as string, label: playerKindLabel({ type: 'ai', style }) })),
];

function renderCommandersWindow(setup: SetupConfig): string {
  const rows = setup.players
    .map((player, index) => {
      const name = escapeHtml(player.name);
      return `
        <div class="player-row">
          <button type="button" class="swatch" data-action="cycle-color" data-player-index="${index}" style="background:${player.color}" title="Change colour" aria-label="Change colour for ${name}"></button>
          <input type="text" value="${name}" data-field="player-name" data-player-index="${index}" maxlength="18" aria-label="Commander name" />
          ${renderSelect('player-kind', PLAYER_KINDS, player.type === 'human' ? 'human' : player.style, `data-player-index="${index}" aria-label="Played by"`)}
          <button type="button" class="remove" data-action="remove-player" data-player-index="${index}" ${setup.players.length <= 2 ? 'disabled title="A campaign needs two commanders"' : 'title="Remove"'} aria-label="Remove ${name}">${renderCross()}</button>
        </div>
      `;
    })
    .join('');
  return renderWindow(
    'commanders-window',
    'Commanders',
    `
      ${rows}
      <button type="button" class="btn" data-action="add-player" ${setup.players.length >= 8 ? 'disabled' : ''}>Add commander</button>
    `,
  );
}

function renderRulesWindow({ options }: SetupConfig): string {
  const limits = (counts: number[], unit: string) => [
    { value: '', label: 'No limit' },
    ...counts.map((count) => ({ value: String(count), label: `${count} ${unit}` })),
  ];
  return renderWindow(
    'rules-window',
    'Campaign rules',
    `
      ${renderRow('Objective', renderSelect('objective', OBJECTIVE_PRESETS.map(({ id, label }) => ({ value: id, label })), objectiveToPresetId(options.objective)))}
      ${renderRow('Attack scoring', renderSelect('attack-scoring', fromLabels(ATTACK_SCORING_LABELS), options.attackScoring))}
      ${renderRow('Placement', renderSelect('placement', fromLabels(PLACEMENT_LABELS), options.placement))}
      ${renderRow('Free move', renderSelect('free-move', fromLabels(FREE_MOVE_LABELS), options.freeMove))}
      ${renderRow('Max armies', renderSelect('max-armies', limits([10, 15, 20, 30], 'per territory'), String(options.maxArmiesPerTerritory ?? '')))}
      ${renderRow('New armies', renderSelect('max-new-armies', limits([5, 8, 10, 15], 'per turn'), String(options.maxNewArmiesPerTurn ?? '')))}
    `,
  );
}

export function renderSetupScreen(setup: SetupConfig, hasSavedGame: boolean): string {
  const map = getMap(setup.mapId);
  const isRandom = setup.mapId === setup.randomMapId;
  const choices = [...MAPS, getMap(setup.randomMapId)]
    .map((choice) => {
      const random = choice.id === setup.randomMapId;
      return `
        <button type="button" class="btn map-choice" data-action="select-map" data-map-id="${choice.id}" aria-pressed="${choice.id === setup.mapId}">
          <span${random ? ' id="random-map-thumb"' : ''}>${renderMapThumb(choice)}</span>${random ? 'Random map' : escapeHtml(choice.name)}
        </button>`;
    })
    .join('');

  return `
    <div class="desk setup ${climateClass(map)}">
      <main class="desk-main">
        <div class="desk-column">
          <header>
            ${renderWordmark()}
            <p>After the 1994 game by David Burns</p>
          </header>
          ${renderCommandersWindow(setup)}
          ${renderRulesWindow(setup)}
        </div>
        <div class="map-area" id="map-preview">${renderMapPreviewSvg(map)}</div>
        <div class="desk-column">${isRandom ? renderRandomWindow(setup) : renderFixedMapWindow(map)}</div>
      </main>
      <footer class="taskbar">
        <button type="button" class="btn primary start" data-action="start-game">${renderCrown()}Start campaign</button>
        <div class="map-choices" role="group" aria-label="Map">${choices}</div>
        ${hasSavedGame ? '<button type="button" class="btn" data-action="resume-game">Resume</button>' : ''}
        <button type="button" class="btn" data-action="open-help">How to play</button>
        <span class="tray" id="map-facts">${renderMapFacts(map)}</span>
      </footer>
    </div>
  `;
}
