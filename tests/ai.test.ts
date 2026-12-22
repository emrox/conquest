import { describe, expect, it } from 'vitest';
import { chooseAttack, chooseFreeMove, chooseOccupyCount, planAiPlacement } from '../src/game/ai';
import {
  attack,
  createGame,
  currentPlayer,
  endAttackPhase,
  freeMove,
  occupy,
  placeArmies,
  skipFreeMove,
} from '../src/game/engine';
import { getMap } from '../src/game/maps';
import type { AttackScoring, GameOptions, GameState } from '../src/game/types';

function simulate(
  options: Partial<GameOptions>,
  scoring: AttackScoring,
  playerCount = 3,
  mapId = 'europe',
): GameState {
  const players = Array.from({ length: playerCount }, (_, index) => ({
    name: `Bot ${index + 1}`,
    color: ['#e5484d', '#3b82f6', '#22c55e', '#f59e0b'][index],
    type: 'ai' as const,
    style: (['balanced', 'aggressive', 'defensive'] as const)[index % 3],
  }));
  const state = createGame({
    mapId,
    players,
    options: {
      objective: { type: 'conquer-all' },
      attackScoring: scoring,
      placement: 'random',
      freeMove: 'always',
      maxArmiesPerTerritory: null,
      maxNewArmiesPerTurn: null,
      ...options,
    },
    seed: 777,
  });
  const map = getMap(mapId);

  let steps = 0;
  while (state.phase !== 'gameover' && steps < 30000) {
    steps += 1;
    const player = currentPlayer(state);
    expect(player.type).toBe('ai');

    if (state.pendingOccupation) {
      occupy(state, map, chooseOccupyCount(state, map));
      continue;
    }
    if (state.phase === 'placement') {
      const plan = planAiPlacement(state, map);
      expect(plan.length).toBeGreaterThan(0);
      for (const move of plan) {
        if (state.phase !== 'placement') break;
        placeArmies(state, map, move.territoryId, move.count);
      }
      continue;
    }
    if (state.phase === 'attack') {
      const move = chooseAttack(state, map);
      if (move) attack(state, map, move.fromId, move.toId);
      else endAttackPhase(state, map);
      continue;
    }
    if (state.phase === 'freemove') {
      const move = chooseFreeMove(state, map);
      if (move) freeMove(state, map, move.fromId, move.toId, move.count);
      else skipFreeMove(state, map);
    }
  }
  expect(steps).toBeLessThan(30000);
  return state;
}

describe('AI simulation', () => {
  it('finishes a pure-logic game', () => {
    const state = simulate({}, 'logic');
    expect(state.phase).toBe('gameover');
    expect(state.winnerId).not.toBeNull();
  });

  it('finishes a weighted-armies game', () => {
    const state = simulate({}, 'weighted');
    expect(state.phase).toBe('gameover');
    expect(state.winnerId).not.toBeNull();
  });

  it('finishes a dice game', () => {
    const state = simulate({}, 'dice');
    expect(state.phase).toBe('gameover');
    expect(state.winnerId).not.toBeNull();
  });

  it.each(['random1-11-12-20-4-pangaea-few', 'random1-12-60-80-10-islands-few', 'random1-13-36-55-6-continents-many', 'random1-14-40-50-6-pangaea-normal-waste30-mixed-capitals8-wrap'])(
    'finishes a game on %s',
    (mapId) => {
      expect(simulate({}, 'weighted', 4, mapId).winnerId).not.toBeNull();
    },
  );

  it('finishes a game on the world map', () => {
    const state = simulate({}, 'weighted', 4, 'world');
    expect(state.phase).toBe('gameover');
    expect(state.winnerId).not.toBeNull();
  });
});
