import {
  AI_STYLE_LABELS,
  ATTACK_SCORING_LABELS,
  DEFAULT_OPTIONS,
  OBJECTIVE_PRESETS,
  PLAYER_COLORS,
  PLAYER_NAMES,
  objectiveToPresetId,
  presetIdToObjective,
} from '../game/config';
import { MAPS } from '../game/maps';
import type { SetupConfig } from '../game/persistence';
import type { AiStyle, AttackScoring, FreeMoveMode, GameOptions, PlacementMode, PlayerConfig } from '../game/types';
import { renderMapPreviewSvg } from './board';
import { escapeHtml } from './dom';

export function defaultPlayer(index: number, type: PlayerConfig['type'] = index === 0 ? 'human' : 'ai'): PlayerConfig {
  return {
    name: PLAYER_NAMES[index % PLAYER_NAMES.length],
    color: PLAYER_COLORS[index % PLAYER_COLORS.length],
    type,
    style: 'balanced',
  };
}

export function defaultSetup(): SetupConfig {
  return {
    mapId: 'world',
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
  return value === 'random' || value === 'partitioned' ? value : DEFAULT_OPTIONS.placement;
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
  const mapId = MAPS.some((map) => map.id === candidate.mapId) ? candidate.mapId : 'world';
  const sourcePlayers = Array.isArray(candidate.players) ? candidate.players : [];
  const players: PlayerConfig[] = sourcePlayers.slice(0, 8).map((player, index) => {
    const fallback = defaultPlayer(index);
    const color =
      typeof player?.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(player.color)
        ? player.color
        : fallback.color;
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
    players,
    options: normalizeOptions(candidate.options),
  };
}

export function renderSetupScreen(setup: SetupConfig, hasSavedGame: boolean): string {
  const selectedMap = MAPS.find((map) => map.id === setup.mapId) ?? MAPS[0];
  const mapCards = MAPS.map((map) => {
    const selected = map.id === setup.mapId;
    const continentChips = map.continents
      .map(
        (continent) =>
          `<span class="continent-chip"><span class="continent-dot" style="background:${continent.color}"></span>${escapeHtml(continent.name)} <b>+${continent.bonus}</b></span>`,
      )
      .join('');
    return `
      <button type="button" class="map-card${selected ? ' selected' : ''}" data-action="select-map" data-map-id="${map.id}" aria-pressed="${selected}">
        <div class="map-preview-wrap">${renderMapPreviewSvg(map)}</div>
        <div class="map-card-body">
          <div class="map-card-head">
            <span class="map-card-title">${escapeHtml(map.name)}</span>
            <span class="map-chip">${map.territories.length} territories</span>
          </div>
          <p class="map-description">${escapeHtml(map.description)}</p>
          <div class="continent-chips">${continentChips}</div>
        </div>
      </button>
    `;
  }).join('');

  const playerRows = setup.players
    .map((player, index) => {
      const ai = player.type === 'ai';
      const styleOptions = (Object.keys(AI_STYLE_LABELS) as AiStyle[])
        .map(
          (style) =>
            `<option value="${style}"${player.style === style ? ' selected' : ''}>${AI_STYLE_LABELS[style]}</option>`,
        )
        .join('');
      return `
        <div class="player-row">
          <button type="button" class="color-swatch" data-action="cycle-color" data-player-index="${index}" style="background:${player.color}" title="Change colour" aria-label="Change colour for ${escapeHtml(player.name)}"></button>
          <input class="player-name-input" type="text" value="${escapeHtml(player.name)}" data-field="player-name" data-player-index="${index}" maxlength="18" aria-label="Commander name" />
          <select class="player-type-select" data-field="player-type" data-player-index="${index}" aria-label="Player type">
            <option value="human"${player.type === 'human' ? ' selected' : ''}>Human</option>
            <option value="ai"${player.type === 'ai' ? ' selected' : ''}>Computer</option>
          </select>
          ${
            ai
              ? `<select class="player-style-select" data-field="player-style" data-player-index="${index}" aria-label="Computer style">${styleOptions}</select>`
              : `<span class="player-tag human-tag">Local</span>`
          }
          <button type="button" class="icon-btn remove-btn" data-action="remove-player" data-player-index="${index}" ${setup.players.length <= 2 ? 'disabled' : ''} title="Remove commander" aria-label="Remove commander">×</button>
        </div>
      `;
    })
    .join('');

  const scoringOptions = (Object.keys(ATTACK_SCORING_LABELS) as AttackScoring[])
    .map(
      (scoring) =>
        `<option value="${scoring}"${setup.options.attackScoring === scoring ? ' selected' : ''}>${ATTACK_SCORING_LABELS[scoring]}</option>`,
    )
    .join('');

  const objectiveOptions = OBJECTIVE_PRESETS.map(
    (preset) =>
      `<option value="${preset.id}"${objectiveToPresetId(setup.options.objective) === preset.id ? ' selected' : ''}>${preset.label}</option>`,
  ).join('');

  const maxArmyChoices = [
    { value: '', label: 'No limit' },
    { value: '10', label: '10 per territory' },
    { value: '15', label: '15 per territory' },
    { value: '20', label: '20 per territory' },
    { value: '30', label: '30 per territory' },
  ]
    .map(
      (choice) =>
        `<option value="${choice.value}"${String(setup.options.maxArmiesPerTerritory ?? '') === choice.value ? ' selected' : ''}>${choice.label}</option>`,
    )
    .join('');

  const maxNewChoices = [
    { value: '', label: 'No limit' },
    { value: '5', label: '5 per turn' },
    { value: '8', label: '8 per turn' },
    { value: '10', label: '10 per turn' },
    { value: '15', label: '15 per turn' },
  ]
    .map(
      (choice) =>
        `<option value="${choice.value}"${String(setup.options.maxNewArmiesPerTurn ?? '') === choice.value ? ' selected' : ''}>${choice.label}</option>`,
    )
    .join('');

  return `
    <div class="setup-screen">
      <header class="setup-header">
        <div class="eyebrow">1994 classic · browser edition</div>
        <h1 class="title">CONQUEST</h1>
        <p class="tagline">Command your armies. Conquer the world.</p>
      </header>

      <div class="setup-grid">
        <section class="panel map-panel">
          <div class="panel-heading">
            <h2>Arena</h2>
            <span class="panel-subtitle">Choose your battlefield</span>
          </div>
          <div class="map-cards">${mapCards}</div>
        </section>

        <section class="panel players-panel">
          <div class="panel-heading">
            <h2>Commanders</h2>
            <span class="panel-subtitle">Up to 8 players, human or computer</span>
          </div>
          <div class="player-rows">${playerRows}</div>
          <button type="button" class="btn subtle add-player-btn" data-action="add-player" ${setup.players.length >= 8 ? 'disabled' : ''}>+ Add commander</button>
          <p class="hint">Pass one screen between human commanders, or wage war against the computer. At least two commanders are required.</p>
        </section>

        <section class="panel options-panel">
          <div class="panel-heading">
            <h2>Campaign Rules</h2>
            <span class="panel-subtitle">Tune the war to your liking</span>
          </div>
          <div class="options-grid">
            <label class="field">
              <span>Victory objective</span>
              <select data-field="objective">${objectiveOptions}</select>
            </label>
            <label class="field">
              <span>Attack scoring</span>
              <select data-field="attack-scoring">${scoringOptions}</select>
            </label>
            <label class="field">
              <span>Territory placement</span>
              <select data-field="placement">
                <option value="random"${setup.options.placement === 'random' ? ' selected' : ''}>Random</option>
                <option value="partitioned"${setup.options.placement === 'partitioned' ? ' selected' : ''}>Partitioned (clustered)</option>
              </select>
            </label>
            <label class="field">
              <span>Free move</span>
              <select data-field="free-move">
                <option value="always"${setup.options.freeMove === 'always' ? ' selected' : ''}>At end of turn</option>
                <option value="after-conquest"${setup.options.freeMove === 'after-conquest' ? ' selected' : ''}>After a conquest</option>
                <option value="none"${setup.options.freeMove === 'none' ? ' selected' : ''}>Never</option>
              </select>
            </label>
            <label class="field">
              <span>Max armies per territory</span>
              <select data-field="max-armies">${maxArmyChoices}</select>
            </label>
            <label class="field">
              <span>Max new armies per turn</span>
              <select data-field="max-new-armies">${maxNewChoices}</select>
            </label>
          </div>
          <p class="hint">The selected arena has <strong>${selectedMap.territories.length}</strong> territories grouped into <strong>${selectedMap.continents.length}</strong> regions.</p>
        </section>
      </div>

      <footer class="setup-footer">
        <button type="button" class="btn primary btn-lg" data-action="start-game">Start Campaign</button>
        ${hasSavedGame ? `<button type="button" class="btn secondary btn-lg" data-action="resume-game">Resume Saved Campaign</button>` : ''}
        <button type="button" class="btn ghost btn-lg" data-action="open-help">How to Play</button>
      </footer>
      <p class="credits">A browser adaptation of Conquest v2.1 by David Burns (1994).</p>
    </div>
  `;
}
