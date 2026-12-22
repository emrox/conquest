export type PlayerType = 'human' | 'ai';

export type AiStyle = 'balanced' | 'aggressive' | 'defensive';

export type Phase = 'placement' | 'attack' | 'freemove' | 'gameover';

export type AttackScoring = 'even' | 'weighted' | 'random' | 'dice' | 'logic';

export type PlacementMode = 'random' | 'partitioned' | 'fair';

/** Colours only; no effect on the rules. */
export type Climate = 'temperate' | 'ice' | 'desert' | 'jungle';

export type FreeMoveMode = 'always' | 'after-conquest' | 'none';

export type Objective =
  | { type: 'conquer-all' }
  | { type: 'percent'; percent: number }
  | { type: 'most-armies'; rounds: number }
  | { type: 'most-territories'; rounds: number };

export interface GameOptions {
  objective: Objective;
  attackScoring: AttackScoring;
  placement: PlacementMode;
  freeMove: FreeMoveMode;
  maxArmiesPerTerritory: number | null;
  maxNewArmiesPerTurn: number | null;
}

export interface PlayerConfig {
  name: string;
  color: string;
  type: PlayerType;
  style: AiStyle;
}

export interface NewGameConfig {
  mapId: string;
  players: PlayerConfig[];
  options: GameOptions;
  seed?: number;
}

export interface Player {
  id: number;
  name: string;
  color: string;
  type: PlayerType;
  style: AiStyle;
  alive: boolean;
}

export interface ContinentDefinition {
  id: string;
  name: string;
  bonus: number;
  color: string;
}

export interface TerritoryDefinition {
  id: string;
  name: string;
  continent: string;
  x: number;
  y: number;
  neighbors: string[];
  /** Worth `CAPITAL_BONUS` extra armies per turn to its owner. */
  capital?: boolean;
}

export interface MapDefinition {
  id: string;
  name: string;
  description: string;
  width: number;
  height: number;
  continents: ContinentDefinition[];
  territories: TerritoryDefinition[];
  climate?: Climate;
  /** The land runs on beyond the map, so it is drawn inside a frame. */
  cropped?: boolean;
}

export interface TerritoryState {
  owner: number | null;
  armies: number;
}

export interface PendingOccupation {
  from: string;
  to: string;
  max: number;
}

export type LogKind =
  | 'system'
  | 'turn'
  | 'phase'
  | 'place'
  | 'attack'
  | 'combat'
  | 'capture'
  | 'move'
  | 'elimination'
  | 'victory';

export interface LogEntry {
  id: number;
  round: number;
  kind: LogKind;
  text: string;
  playerId?: number;
}

export interface HistorySnapshot {
  turn: number;
  round: number;
  territories: number[];
  armies: number[];
}

export interface GameState {
  mapId: string;
  players: Player[];
  territories: Record<string, TerritoryState>;
  currentPlayerIndex: number;
  phase: Phase;
  round: number;
  turnCount: number;
  attacksThisTurn: number;
  reinforcements: number;
  pendingOccupation: PendingOccupation | null;
  conqueredThisTurn: boolean;
  freeMoveUsed: boolean;
  winnerId: number | null;
  winReason: string | null;
  log: LogEntry[];
  nextLogId: number;
  rngState: number;
  history: HistorySnapshot[];
  options: GameOptions;
}

export interface AttackResult {
  from: string;
  to: string;
  attackerId: number;
  defenderId: number;
  attackerLost: number;
  defenderLost: number;
  conquered: boolean;
  attackerDice?: number[];
  defenderDice?: number[];
}

export interface ReinforcementBreakdown {
  territoryCount: number;
  base: number;
  continents: ContinentDefinition[];
  /** Number of capitals held. */
  capitals: number;
  raw: number;
  capped: boolean;
  total: number;
}
