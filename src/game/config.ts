import type { Edges, Landform, SeaRoutes, TerritorySize } from './maps/random';
import type { AiStyle, AttackScoring, Climate, GameOptions, Objective, PlacementMode } from './types';

export const PLAYER_COLORS = [
  '#e5484d',
  '#3b82f6',
  '#22c55e',
  '#f59e0b',
  '#a855f7',
  '#06b6d4',
  '#ec4899',
  '#84cc16',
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
  even: 'Even Chances',
  weighted: 'Weighted by Armies',
  random: 'Wildly Random',
  dice: 'Simulated Dice',
  logic: 'Pure Logic',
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
