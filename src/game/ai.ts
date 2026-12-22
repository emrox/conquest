import {
  countTerritories,
  currentPlayer,
  getAttackTargets,
  getFreeMovePairs,
  getPlayerTerritories,
} from './engine';
import type { GameState, MapDefinition, Player, TerritoryDefinition } from './types';

function noise(state: GameState, key: string): number {
  let hash = (state.rngState ^ Math.imul(state.turnCount + 1, 2654435761)) >>> 0;
  for (let i = 0; i < key.length; i += 1) {
    hash = Math.imul(hash ^ key.charCodeAt(i), 16777619) >>> 0;
  }
  return (hash % 1000) / 1000;
}

function enemyNeighborIds(
  state: GameState,
  territory: TerritoryDefinition,
  playerId: number,
): string[] {
  return territory.neighbors.filter((neighborId) => {
    const owner = state.territories[neighborId].owner;
    return owner !== null && owner !== playerId;
  });
}

function continentStats(
  state: GameState,
  map: MapDefinition,
  continentId: string,
  playerId: number,
): { owned: number; total: number; bonus: number } {
  const members = map.territories.filter((territory) => territory.continent === continentId);
  const continent = map.continents.find((candidate) => candidate.id === continentId);
  const owned = members.filter((territory) => state.territories[territory.id].owner === playerId).length;
  return { owned, total: members.length, bonus: continent?.bonus ?? 0 };
}

function scorePlacementTarget(
  state: GameState,
  map: MapDefinition,
  player: Player,
  territory: TerritoryDefinition,
): number {
  const enemies = enemyNeighborIds(state, territory, player.id);
  const enemyArmies = enemies.reduce((sum, id) => sum + state.territories[id].armies, 0);
  const continent = continentStats(state, map, territory.continent, player.id);

  let score = 1;
  if (enemies.length > 0) {
    score += 8 + enemies.length * 3;
    score += (player.style === 'defensive' ? 0.55 : 0.3) * Math.min(enemyArmies, 24);
  } else {
    score += 0.15 * state.territories[territory.id].armies;
  }

  const missing = continent.total - continent.owned;
  if (missing === 0) {
    score += 3 + continent.bonus;
  } else if (missing === 1) {
    score += 9 + continent.bonus * 2;
  } else if (missing === 2) {
    score += 4 + continent.bonus;
  }

  if (territory.capital && enemies.length > 0) score += 5;
  if (player.style === 'aggressive' && enemies.length > 0) score += 2;
  if (player.style === 'defensive' && enemies.length > 0) score += 2.5;

  return score;
}

export function planAiPlacement(
  state: GameState,
  map: MapDefinition,
): { territoryId: string; count: number }[] {
  const player = currentPlayer(state);
  const owned = getPlayerTerritories(state, map, player.id);
  if (owned.length === 0 || state.reinforcements <= 0) return [];

  const cap = state.options.maxArmiesPerTerritory;
  const assigned = new Map<string, number>(owned.map((territory) => [territory.id, 0]));
  const baseScores = new Map<string, number>(
    owned.map((territory) => [territory.id, scorePlacementTarget(state, map, player, territory)]),
  );

  let remaining = state.reinforcements;
  while (remaining > 0) {
    let bestId: string | null = null;
    let bestScore = -Infinity;
    for (const territory of owned) {
      const currentState = state.territories[territory.id];
      const placed = assigned.get(territory.id) ?? 0;
      if (cap !== null && currentState.armies + placed >= cap) continue;
      const base = baseScores.get(territory.id) ?? 1;
      const score = base / (1 + placed * 0.75);
      if (score > bestScore) {
        bestScore = score;
        bestId = territory.id;
      }
    }
    if (bestId === null) break;
    assigned.set(bestId, (assigned.get(bestId) ?? 0) + 1);
    remaining -= 1;
  }

  return owned
    .map((territory) => ({ territoryId: territory.id, count: assigned.get(territory.id) ?? 0 }))
    .filter((move) => move.count > 0)
    .sort((a, b) => b.count - a.count);
}

export function chooseAttack(
  state: GameState,
  map: MapDefinition,
): { fromId: string; toId: string } | null {
  if (state.phase !== 'attack' || state.pendingOccupation) return null;
  const player = currentPlayer(state);
  const maxAttacks = player.style === 'aggressive' ? 30 : player.style === 'balanced' ? 18 : 10;
  if (state.attacksThisTurn >= maxAttacks) return null;

  const candidates: { fromId: string; toId: string; score: number }[] = [];

  for (const territory of getPlayerTerritories(state, map, player.id)) {
    const fromState = state.territories[territory.id];
    if (fromState.armies < 2) continue;
    for (const toId of getAttackTargets(state, map, territory.id)) {
      const toState = state.territories[toId];
      const toDef = map.territories.find((candidate) => candidate.id === toId)!;
      const defenderId = toState.owner!;
      const defender = state.players[defenderId];
      if (!defender || !defender.alive) continue;

      const fromArmies = fromState.armies;
      const toArmies = toState.armies;
      const advantage = fromArmies - toArmies;
      const scoring = state.options.attackScoring;
      const eliminates = countTerritories(state, map, defenderId) === 1;
      const targetContinent = continentStats(state, map, toDef.continent, player.id);
      const completesContinent =
        targetContinent.owned + 1 === targetContinent.total && state.territories[toId].owner !== player.id;

      let acceptable = false;
      if (scoring === 'logic') {
        acceptable = true;
      } else if (scoring === 'even') {
        if (player.style === 'defensive') {
          acceptable = toArmies === 1 ? fromArmies >= 3 : fromArmies >= toArmies + 2;
        } else if (player.style === 'aggressive') {
          acceptable = fromArmies >= toArmies;
        } else {
          acceptable = fromArmies >= toArmies + 1 || (toArmies === 1 && fromArmies >= 2);
        }
      } else if (scoring === 'weighted') {
        const winChance = fromArmies / (fromArmies + toArmies);
        const threshold = player.style === 'defensive' ? 0.68 : player.style === 'balanced' ? 0.57 : 0.5;
        acceptable = winChance >= threshold;
      } else if (scoring === 'dice') {
        if (player.style === 'defensive') {
          acceptable = fromArmies >= toArmies * 2 || (toArmies === 1 && fromArmies >= 3);
        } else if (player.style === 'aggressive') {
          acceptable = fromArmies >= toArmies || toArmies === 1;
        } else {
          acceptable = fromArmies >= toArmies + 1 || (toArmies === 1 && fromArmies >= 2);
        }
      } else {
        // wildly random
        if (player.style === 'defensive') {
          acceptable = fromArmies >= toArmies * 2 || (toArmies === 1 && fromArmies >= 3);
        } else if (player.style === 'aggressive') {
          acceptable = fromArmies >= toArmies || toArmies === 1;
        } else {
          acceptable = fromArmies >= toArmies + 1 || (toArmies === 1 && fromArmies >= 2);
        }
      }

      if (toArmies <= 1 && fromArmies >= 2 && (eliminates || completesContinent)) {
        acceptable = true;
      }
      if (!acceptable) continue;

      if (player.style === 'defensive' && advantage < 2 && !eliminates && !completesContinent) {
        continue;
      }

      let score = advantage * 1.5 + (20 - toArmies) * 0.3;
      if (toArmies === 1) score += 5;
      if (eliminates) score += 25;
      if (toDef.capital) score += 7;
      if (completesContinent) score += 18 + targetContinent.bonus * 2;
      else if (targetContinent.owned >= targetContinent.total - 2) score += 4;
      if (scoring === 'weighted' && fromArmies > toArmies) score += 1.5;
      if (player.style === 'aggressive') score += 2;
      score += noise(state, `${territory.id}-${toId}`) * 1.5;

      candidates.push({ fromId: territory.id, toId, score });
    }
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.score - a.score);
  return { fromId: candidates[0].fromId, toId: candidates[0].toId };
}

export function chooseOccupyCount(state: GameState, map: MapDefinition): number {
  const pending = state.pendingOccupation;
  if (!pending) return 0;
  const player = currentPlayer(state);
  const fromState = state.territories[pending.from];
  const fromDef = map.territories.find((territory) => territory.id === pending.from);
  if (!fromDef) return 1;

  const otherEnemies = enemyNeighborIds(state, fromDef, player.id).filter((id) => id !== pending.to);
  if (otherEnemies.length === 0) {
    return pending.max;
  }
  const move = Math.max(1, Math.floor(fromState.armies / 2));
  return Math.min(pending.max, Math.max(1, move));
}

export function chooseFreeMove(
  state: GameState,
  map: MapDefinition,
): { fromId: string; toId: string; count: number } | null {
  if (state.phase !== 'freemove' || state.freeMoveUsed) return null;
  const player = currentPlayer(state);
  const pairs = getFreeMovePairs(state, map, player.id);
  if (pairs.length === 0) return null;

  let best: { fromId: string; toId: string; score: number } | null = null;
  for (const pair of pairs) {
    const fromDef = map.territories.find((territory) => territory.id === pair.from)!;
    const toDef = map.territories.find((territory) => territory.id === pair.to)!;
    const donorThreat = enemyNeighborIds(state, fromDef, player.id).length;
    const receiverThreat = enemyNeighborIds(state, toDef, player.id).length;
    const armies = state.territories[pair.from].armies;
    if (armies < 2) continue;
    let score = (donorThreat === 0 ? 10 : -donorThreat * 3) + receiverThreat * 5 + (armies - 1) * 0.4;
    score += noise(state, `${pair.from}-${pair.to}`) * 0.5;
    if (!best || score > best.score) {
      best = { fromId: pair.from, toId: pair.to, score };
    }
  }
  if (!best || best.score <= 1) return null;
  const fromState = state.territories[best.fromId];
  const count = fromState.armies - 1;
  if (count < 1) return null;
  return { fromId: best.fromId, toId: best.toId, count };
}
