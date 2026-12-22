import type { Edges, Landform, SeaRoutes, TerritorySize } from './maps/random';
import type { AiStyle, AttackScoring, Climate, FreeMoveMode, GameOptions, Objective, PlacementMode, PlayerConfig } from './types';

export const PLAYER_COLORS = [
  '#ef5f55',
  '#5b8cf0',
  '#4fbf6a',
  '#f5bd3d',
  '#a684e0',
  '#38a5b5',
  '#ef86c0',
  '#c3dc55',
];

export const PLAYER_NAMES = [
  'Crimson',
  'Azure',
  'Verdant',
  'Amber',
  'Violet',
  'Teal',
  'Rose',
  'Lime',
];

export const DEFAULT_OPTIONS: GameOptions = {
  objective: { type: 'conquer-all' },
  attackScoring: 'weighted',
  placement: 'fair',
  freeMove: 'always',
  maxArmiesPerTerritory: null,
  maxNewArmiesPerTurn: null,
};

export const ATTACK_SCORING_LABELS: Record<AttackScoring, string> = {
  even: 'Even chances',
  weighted: 'Weighted by armies',
  random: 'Wildly random',
  dice: 'Simulated dice',
  logic: 'Pure logic',
};

export const LANDFORM_LABELS: Record<Landform, string> = {
  pangaea: 'One main continent',
  continents: 'Several continents',
  islands: 'Many islands',
};

export const SEA_ROUTE_LABELS: Record<SeaRoutes, string> = {
  few: 'Only where needed',
  normal: 'Some shortcuts',
  many: 'Many shortcuts',
};

export const TERRITORY_SIZE_LABELS: Record<TerritorySize, string> = {
  even: 'Similar',
  mixed: 'Mixed: huge and tiny',
};

export const EDGE_LABELS: Record<Edges, string> = {
  closed: 'End of the world',
  wrap: 'Wrap around',
};

export const CLIMATE_LABELS: Record<Climate, string> = {
  temperate: 'Temperate',
  ice: 'Ice age',
  desert: 'Desert',
  jungle: 'Jungle',
};

/** Who plays a seat, as one label. */
export function playerKindLabel({ type, style }: Pick<PlayerConfig, 'type' | 'style'>): string {
  return type === 'human' ? 'Human' : `Computer, ${AI_STYLE_LABELS[style].toLowerCase()}`;
}

export const FREE_MOVE_LABELS: Record<FreeMoveMode, string> = {
  always: 'At end of turn',
  'after-conquest': 'After a conquest',
  none: 'Never',
};

export const PLACEMENT_LABELS: Record<PlacementMode, string> = {
  fair: 'Fair (balanced starts)',
  random: 'Random',
  partitioned: 'Partitioned (clustered)',
};

export const AI_STYLE_LABELS: Record<AiStyle, string> = {
  balanced: 'Balanced',
  aggressive: 'Aggressive',
  defensive: 'Defensive',
};

export const OBJECTIVE_PRESETS: { id: string; label: string; objective: Objective }[] = [
  { id: 'conquer-all', label: 'Conquer all territories', objective: { type: 'conquer-all' } },
  { id: 'percent-60', label: 'Conquer 60% of territories', objective: { type: 'percent', percent: 60 } },
  { id: 'percent-75', label: 'Conquer 75% of territories', objective: { type: 'percent', percent: 75 } },
  { id: 'percent-90', label: 'Conquer 90% of territories', objective: { type: 'percent', percent: 90 } },
  { id: 'armies-10', label: 'Most armies after 10 rounds', objective: { type: 'most-armies', rounds: 10 } },
  { id: 'armies-15', label: 'Most armies after 15 rounds', objective: { type: 'most-armies', rounds: 15 } },
  {
    id: 'territories-10',
    label: 'Most territories after 10 rounds',
    objective: { type: 'most-territories', rounds: 10 },
  },
  {
    id: 'territories-15',
    label: 'Most territories after 15 rounds',
    objective: { type: 'most-territories', rounds: 15 },
  },
];

export function objectiveToPresetId(objective: Objective): string {
  const match = OBJECTIVE_PRESETS.find((preset) => JSON.stringify(preset.objective) === JSON.stringify(objective));
  return match?.id ?? 'conquer-all';
}

export function presetIdToObjective(id: string): Objective {
  const match = OBJECTIVE_PRESETS.find((preset) => preset.id === id);
  return match ? match.objective : { type: 'conquer-all' };
}

export function objectiveLabel(objective: Objective): string {
  switch (objective.type) {
    case 'conquer-all':
      return 'Conquer all territories';
    case 'percent':
      return `Conquer ${objective.percent}% of territories`;
    case 'most-armies':
      return `Most armies after ${objective.rounds} rounds`;
    case 'most-territories':
      return `Most territories after ${objective.rounds} rounds`;
  }
}
