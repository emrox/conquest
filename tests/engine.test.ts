import { describe, expect, it } from 'vitest';
import {
  attack,
  createGame,
  deserializeState,
  endAttackPhase,
  endTurn,
  freeMove,
  getAttackBlockReason,
  getAttackTargets,
  getReinforcementBreakdown,
  occupy,
  placeArmies,
} from '../src/game/engine';
import { getMap } from '../src/game/maps';
import type { GameState, NewGameConfig } from '../src/game/types';

const baseConfig = (overrides: Partial<NewGameConfig> = {}): NewGameConfig => ({
  mapId: 'europe',
  players: [
    { name: 'Red', color: '#e5484d', type: 'human', style: 'balanced' },
    { name: 'Blue', color: '#3b82f6', type: 'ai', style: 'balanced' },
  ],
  options: {
    objective: { type: 'conquer-all' },
    attackScoring: 'logic',
    placement: 'random',
    freeMove: 'none',
    maxArmiesPerTerritory: null,
    maxNewArmiesPerTurn: null,
  },
  seed: 1234,
  ...overrides,
});

function setOwner(state: GameState, territoryId: string, owner: number | null, armies: number): void {
  state.territories[territoryId] = { owner, armies };
}

describe('createGame', () => {
  it('assigns every territory and starts the first player in placement', () => {
    const map = getMap('europe');
    const state = createGame(baseConfig());
    expect(state.phase).toBe('placement');
    expect(state.currentPlayerIndex).toBe(0);
    expect(state.round).toBe(1);
    for (const territory of map.territories) {
      const t = state.territories[territory.id];
      expect(t.owner).not.toBeNull();
      expect(t.armies).toBe(1);
    }
    const red = map.territories.filter((territory) => state.territories[territory.id].owner === 0).length;
    const blue = map.territories.filter((territory) => state.territories[territory.id].owner === 1).length;
    expect(red + blue).toBe(map.territories.length);
    expect(Math.abs(red - blue)).toBeLessThanOrEqual(1);
    expect(state.reinforcements).toBeGreaterThanOrEqual(2);
  });

  it('gives fair starts: closer incomes than random, and more armies for later seats', () => {
    const map = getMap('europe');
    const start = (placement: 'random' | 'fair', seed: number) => {
      const players = [0, 1, 2, 3].map((i) => ({ ...baseConfig().players[0], name: `P${i}` }));
      const state = createGame({ ...baseConfig(), players, seed, options: { ...baseConfig().options, placement } });
      const armies = players.map((_, id) =>
        Object.values(state.territories).reduce((sum, t) => sum + (t.owner === id ? t.armies : 0), 0),
      );
      const incomes = players.map((_, id) => getReinforcementBreakdown(state, map, id).raw);
      return { armies, gap: Math.max(...incomes) - Math.min(...incomes) };
    };
    const seeds = Array.from({ length: 20 }, (_, i) => i + 1);
    for (const seed of seeds) {
      const { armies } = start('fair', seed);
      expect(armies).toEqual([...armies].sort((a, b) => a - b));
      expect(armies[3]).toBeGreaterThan(armies[0]);
    }
    const total = (placement: 'random' | 'fair') => seeds.reduce((sum, seed) => sum + start(placement, seed).gap, 0);
    expect(total('fair')).toBeLessThanOrEqual(total('random'));
  });

  it('pays two extra armies for each capital held', () => {
    const map = getMap('random1-7-24-50-4-continents-normal-capitals3');
    const state = createGame({ ...baseConfig(), mapId: map.id });
    const capitals = map.territories.filter((t) => t.capital);
    expect(capitals).toHaveLength(3);
    for (const t of map.territories) state.territories[t.id].owner = 1;
    state.territories[capitals[0].id].owner = 0;
    state.territories[capitals[1].id].owner = 0;
    expect(getReinforcementBreakdown(state, map, 0)).toMatchObject({ base: 2, capitals: 2, total: 6 });
  });

  it('supports partitioned starts with balanced counts', () => {
    const map = getMap('europe');
    const state = createGame(
      baseConfig({
        options: { ...baseConfig().options, placement: 'partitioned' },
        players: [
          { name: 'A', color: '#e5484d', type: 'ai', style: 'balanced' },
          { name: 'B', color: '#3b82f6', type: 'ai', style: 'balanced' },
          { name: 'C', color: '#22c55e', type: 'ai', style: 'balanced' },
        ],
      }),
    );
    const counts = [0, 1, 2].map(
      (id) => map.territories.filter((territory) => state.territories[territory.id].owner === id).length,
    );
    expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1);
    expect(counts.reduce((sum, value) => sum + value, 0)).toBe(map.territories.length);
  });
});

describe('reinforcements', () => {
  it('awards base armies plus completed continent bonuses', () => {
    const map = getMap('europe');
    const state = createGame(baseConfig());
    // Give player 0 all three British Isles territories plus two others.
    for (const territory of map.territories) {
      setOwner(state, territory.id, 1, 1);
    }
    setOwner(state, 'ireland', 0, 1);
    setOwner(state, 'scotland', 0, 1);
    setOwner(state, 'england', 0, 1);
    setOwner(state, 'spain', 0, 1);
    setOwner(state, 'france', 0, 1);

    const breakdown = getReinforcementBreakdown(state, map, 0);
    expect(breakdown.territoryCount).toBe(5);
    expect(breakdown.base).toBe(2);
    expect(breakdown.continents.map((continent) => continent.id)).toEqual(['british-isles']);
    expect(breakdown.total).toBe(4);
  });

  it('respects the max new armies per turn cap', () => {
    const map = getMap('europe');
    const state = createGame(
      baseConfig({
        options: { ...baseConfig().options, maxNewArmiesPerTurn: 3 },
      }),
    );
    for (const territory of map.territories) setOwner(state, territory.id, 1, 1);
    for (const territory of map.territories) {
      if (territory.continent === 'british-isles') setOwner(state, territory.id, 0, 1);
    }
    const breakdown = getReinforcementBreakdown(state, map, 0);
    expect(breakdown.raw).toBe(4);
    expect(breakdown.capped).toBe(true);
    expect(breakdown.total).toBe(3);
  });
});

describe('placement', () => {
  it('requires placing all armies before advancing to attack', () => {
    const map = getMap('europe');
    const state = createGame(baseConfig());
    state.reinforcements = 3;
    const owned = map.territories.find((territory) => state.territories[territory.id].owner === 0)!;
    placeArmies(state, map, owned.id, 2);
    expect(state.reinforcements).toBe(1);
    expect(state.phase).toBe('placement');
    placeArmies(state, map, owned.id, 1);
    expect(state.reinforcements).toBe(0);
    expect(state.phase).toBe('attack');
  });

  it('rejects placement on enemy territory and over-allocation', () => {
    const map = getMap('europe');
    const state = createGame(baseConfig());
    const enemy = map.territories.find((territory) => state.territories[territory.id].owner === 1)!;
    expect(() => placeArmies(state, map, enemy.id, 1)).toThrow(/own territories/);
    const owned = map.territories.find((territory) => state.territories[territory.id].owner === 0)!;
    expect(() => placeArmies(state, map, owned.id, state.reinforcements + 1)).toThrow(/Only/);
  });

  it('enforces the max armies per territory option', () => {
    const map = getMap('europe');
    const state = createGame(
      baseConfig({ options: { ...baseConfig().options, maxArmiesPerTerritory: 2 } }),
    );
    state.reinforcements = 2;
    const owned = map.territories.find((territory) => state.territories[territory.id].owner === 0)!;
    placeArmies(state, map, owned.id, 1);
    expect(() => placeArmies(state, map, owned.id, 1)).toThrow(/more than 2/);
  });
});

describe('combat', () => {
  it('blocks invalid attacks', () => {
    const map = getMap('europe');
    const state = createGame(baseConfig());
    state.phase = 'attack';
    for (const territory of map.territories) setOwner(state, territory.id, 0, 3);
    setOwner(state, 'france', 1, 1);
    // Low armies at source.
    setOwner(state, 'spain', 0, 1);
    expect(getAttackBlockReason(state, map, 'spain', 'france')).toMatch(/at least 2/);
    // Non-adjacent.
    expect(getAttackBlockReason(state, map, 'poland', 'france')).toMatch(/does not border/);
    // Own territory.
    expect(getAttackBlockReason(state, map, 'germany', 'poland')).toMatch(/already own/);
  });

  it('requires two extra armies for pure logic attacks', () => {
    const map = getMap('europe');
    const state = createGame(baseConfig());
    state.phase = 'attack';
    setOwner(state, 'spain', 0, 2);
    setOwner(state, 'france', 1, 1);
    expect(getAttackBlockReason(state, map, 'spain', 'france')).toMatch(/two more armies/);
    setOwner(state, 'spain', 0, 3);
    expect(getAttackTargets(state, map, 'spain')).toContain('france');
  });

  it('requires at least as many armies as defender for even chances', () => {
    const map = getMap('europe');
    const state = createGame(
      baseConfig({ options: { ...baseConfig().options, attackScoring: 'even' } }),
    );
    state.phase = 'attack';
    setOwner(state, 'spain', 0, 2);
    setOwner(state, 'france', 1, 3);
    expect(getAttackBlockReason(state, map, 'spain', 'france')).toMatch(/Even Chances/);
    setOwner(state, 'spain', 0, 3);
    expect(getAttackBlockReason(state, map, 'spain', 'france')).toBeNull();
  });

  it('resolves pure logic battles, occupation, and elimination', () => {
    const map = getMap('europe');
    const state = createGame(baseConfig());
    state.phase = 'attack';
    for (const territory of map.territories) setOwner(state, territory.id, null, 0);
    setOwner(state, 'spain', 0, 4);
    setOwner(state, 'france', 1, 1);

    const result = attack(state, map, 'spain', 'france');
    expect(result.attackerLost).toBe(1);
    expect(result.defenderLost).toBe(1);
    expect(result.conquered).toBe(true);
    expect(state.territories.spain.armies).toBe(3);
    expect(state.territories.france.owner).toBe(0);
    expect(state.territories.france.armies).toBe(0);
    expect(state.pendingOccupation).toEqual({ from: 'spain', to: 'france', max: 2 });

    expect(() => attack(state, map, 'spain', 'portugal')).toThrow(/occupying/);
    expect(() => occupy(state, map, 3)).toThrow(/between 1 and 2/);
    occupy(state, map, 2);
    expect(state.territories.france.armies).toBe(2);
    expect(state.territories.spain.armies).toBe(1);
    expect(state.pendingOccupation).toBeNull();
    expect(state.players[1].alive).toBe(false);
    expect(state.phase).toBe('gameover');
    expect(state.winnerId).toBe(0);
  });

  it('uses dice when simulated dice scoring is selected', () => {
    const map = getMap('europe');
    const state = createGame(
      baseConfig({ options: { ...baseConfig().options, attackScoring: 'dice' } }),
    );
    state.phase = 'attack';
    setOwner(state, 'spain', 0, 6);
    setOwner(state, 'france', 1, 5);
    const result = attack(state, map, 'spain', 'france');
    expect(result.attackerDice?.length).toBeLessThanOrEqual(3);
    expect(result.defenderDice?.length).toBeLessThanOrEqual(2);
    expect(result.attackerLost + result.defenderLost).toBeGreaterThanOrEqual(1);
    expect(state.territories.spain.armies).toBeGreaterThanOrEqual(1);
  });

  it('awards victory when a percentage objective is reached', () => {
    const map = getMap('europe');
    const state = createGame(
      baseConfig({
        options: { ...baseConfig().options, objective: { type: 'percent', percent: 60 } },
      }),
    );
    state.phase = 'attack';
    for (const territory of map.territories) setOwner(state, territory.id, null, 0);
    // 16 owned before the conquest; 60% of 27 is 17. Blue keeps Moscow so it is not eliminated.
    const ownedByRed = map.territories
      .filter((territory) => territory.id !== 'france' && territory.id !== 'moscow')
      .slice(0, 16);
    for (const territory of ownedByRed) setOwner(state, territory.id, 0, 1);
    setOwner(state, 'spain', 0, 4);
    setOwner(state, 'france', 1, 1);
    setOwner(state, 'moscow', 1, 1);

    attack(state, map, 'spain', 'france');
    occupy(state, map, 1);
    expect(state.phase).toBe('gameover');
    expect(state.winnerId).toBe(0);
    expect(state.winReason).toMatch(/60%/);
  });
});

describe('turn flow', () => {
  it('transitions to freemove and ends the turn after a free move', () => {
    const map = getMap('europe');
    const state = createGame(
      baseConfig({ options: { ...baseConfig().options, freeMove: 'always' } }),
    );
    state.phase = 'attack';
    for (const territory of map.territories) setOwner(state, territory.id, 0, 1);
    setOwner(state, 'moscow', 1, 1);
    setOwner(state, 'spain', 0, 4);
    setOwner(state, 'france', 1, 1);
    endAttackPhase(state, map);
    expect(state.phase).toBe('freemove');
    expect(state.currentPlayerIndex).toBe(0);

    expect(() => freeMove(state, map, 'spain', 'france', 1)).toThrow(/own territories/);
    setOwner(state, 'france', 0, 1);
    expect(() => freeMove(state, map, 'spain', 'france', 4)).toThrow(/leave at least one/);
    freeMove(state, map, 'spain', 'france', 3);
    expect(state.territories.spain.armies).toBe(1);
    expect(state.territories.france.armies).toBe(4);
    expect(state.currentPlayerIndex).toBe(1);
    expect(state.phase).toBe('placement');
    expect(state.round).toBe(1);
  });

  it('skips freemove when free moves are disabled', () => {
    const map = getMap('europe');
    const state = createGame(baseConfig());
    state.phase = 'attack';
    endAttackPhase(state, map);
    expect(state.currentPlayerIndex).toBe(1);
    expect(state.phase).toBe('placement');
  });

  it('increments rounds after the last player acts', () => {
    const map = getMap('europe');
    const state = createGame(baseConfig());
    state.phase = 'attack';
    endTurn(state, map);
    expect(state.currentPlayerIndex).toBe(1);
    expect(state.round).toBe(1);
    state.phase = 'attack';
    endTurn(state, map);
    expect(state.currentPlayerIndex).toBe(0);
    expect(state.round).toBe(2);
    expect(state.history).toHaveLength(2);
  });

  it('finishes a timed objective after the final round', () => {
    const map = getMap('europe');
    const state = createGame(
      baseConfig({
        options: { ...baseConfig().options, objective: { type: 'most-armies', rounds: 1 } },
      }),
    );
    state.phase = 'attack';
    endTurn(state, map);
    state.phase = 'attack';
    endTurn(state, map);
    expect(state.phase).toBe('gameover');
    expect(state.winnerId).not.toBeNull();
    expect(state.winReason).toMatch(/Most armies after 1 rounds/);
  });

  it('round-trips through deserializeState', () => {
    const state = createGame(baseConfig());
    const restored = deserializeState(JSON.parse(JSON.stringify(state)));
    expect(restored).not.toBeNull();
    expect(restored!.players.map((player) => player.name)).toEqual(['Red', 'Blue']);
    expect(restored!.territories.spain).toEqual(state.territories.spain);
  });
});
