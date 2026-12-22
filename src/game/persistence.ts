import { deserializeState } from './engine';
import { getMap } from './maps';
import type { GameOptions, GameState, PlayerConfig } from './types';

const GAME_KEY = 'conquest.save.v1';
const SETUP_KEY = 'conquest.setup.v1';

export interface SetupConfig {
  mapId: string;
  /** Code of the random map on offer, kept while another map is selected. */
  randomMapId: string;
  players: PlayerConfig[];
  options: GameOptions;
}

function storageAvailable(): boolean {
  return typeof localStorage !== 'undefined';
}

export function saveGame(state: GameState): void {
  if (!storageAvailable() || state.phase === 'gameover') return;
  try {
    localStorage.setItem(GAME_KEY, JSON.stringify(state));
  } catch {
    // Storage can be full or unavailable (private browsing); the game still works in-memory.
  }
}

export function loadGame(): GameState | null {
  if (!storageAvailable()) return null;
  try {
    const raw = localStorage.getItem(GAME_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    const state = deserializeState(parsed);
    if (!state || state.phase === 'gameover') return null;
    return state;
  } catch {
    return null;
  }
}

export function clearSavedGame(): void {
  if (!storageAvailable()) return;
  try {
    localStorage.removeItem(GAME_KEY);
  } catch {
    // Ignore storage errors.
  }
}

export function saveSetup(setup: SetupConfig): void {
  if (!storageAvailable()) return;
  try {
    localStorage.setItem(SETUP_KEY, JSON.stringify(setup));
  } catch {
    // Ignore storage errors.
  }
}

export function loadSetup(): SetupConfig | null {
  if (!storageAvailable()) return null;
  try {
    const raw = localStorage.getItem(SETUP_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SetupConfig;
    if (!parsed || typeof parsed.mapId !== 'string' || !Array.isArray(parsed.players) || !parsed.options) {
      return null;
    }
    if (!parsed.players.every((player) => player && typeof player.name === 'string' && typeof player.color === 'string')) {
      return null;
    }
    getMap(parsed.mapId);
    return parsed;
  } catch {
    return null;
  }
}
