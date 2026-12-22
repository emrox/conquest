import { getMap } from './maps';
import { nextRandom } from './rng';
import type {
  AttackResult,
  ContinentDefinition,
  GameOptions,
  GameState,
  HistorySnapshot,
  LogKind,
  MapDefinition,
  NewGameConfig,
  Player,
  ReinforcementBreakdown,
  TerritoryDefinition,
} from './types';

/** Extra armies per turn for holding a capital. */
export const CAPITAL_BONUS = 2;

const mapIndexCache = new WeakMap<MapDefinition, Map<string, TerritoryDefinition>>();

function territoryIndex(map: MapDefinition): Map<string, TerritoryDefinition> {
  let index = mapIndexCache.get(map);
  if (!index) {
    index = new Map(map.territories.map((territory) => [territory.id, territory]));
    mapIndexCache.set(map, index);
  }
  return index;
}

function territoryDef(map: MapDefinition, id: string): TerritoryDefinition {
  const def = territoryIndex(map).get(id);
  if (!def) {
    throw new Error(`Unknown territory: ${id}`);
  }
  return def;
}

function plural(count: number, singular: string, pluralForm: string): string {
  return count === 1 ? singular : pluralForm;
}

function rollDie(state: GameState): number {
  return Math.floor(nextRandom(state) * 6) + 1;
}

function shuffled<T>(items: T[], state: GameState): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(nextRandom(state) * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function addLog(state: GameState, kind: LogKind, text: string, playerId?: number): void {
  state.log.push({
    id: state.nextLogId,
    round: state.round,
    kind,
    text,
    playerId,
  });
  state.nextLogId += 1;
  if (state.log.length > 250) {
    state.log.splice(0, state.log.length - 250);
  }
}

export function currentPlayer(state: GameState): Player {
  return state.players[state.currentPlayerIndex];
}

export function getPlayerTerritories(
  state: GameState,
  map: MapDefinition,
  playerId: number,
): TerritoryDefinition[] {
  return map.territories.filter((territory) => state.territories[territory.id].owner === playerId);
}

export function getPlayerTerritoryIds(state: GameState, map: MapDefinition, playerId: number): string[] {
  return getPlayerTerritories(state, map, playerId).map((territory) => territory.id);
}

export function countTerritories(state: GameState, map: MapDefinition, playerId: number): number {
  let count = 0;
  for (const territory of map.territories) {
    if (state.territories[territory.id].owner === playerId) count += 1;
  }
  return count;
}

export function countArmies(state: GameState, map: MapDefinition, playerId: number): number {
  let count = 0;
  for (const territory of map.territories) {
    const t = state.territories[territory.id];
    if (t.owner === playerId) count += t.armies;
  }
  return count;
}

export function getOwnedContinents(
  state: GameState,
  map: MapDefinition,
  playerId: number,
): ContinentDefinition[] {
  return map.continents.filter((continent) => {
    const members = map.territories.filter((territory) => territory.continent === continent.id);
    return members.length > 0 && members.every((territory) => state.territories[territory.id].owner === playerId);
  });
}

export function getReinforcementBreakdown(
  state: GameState,
  map: MapDefinition,
  playerId: number,
): ReinforcementBreakdown {
  const territoryCount = countTerritories(state, map, playerId);
  if (territoryCount === 0) {
    return { territoryCount: 0, base: 0, continents: [], capitals: 0, raw: 0, capped: false, total: 0 };
  }
  const base = Math.max(2, Math.floor(territoryCount / 3));
  const continents = getOwnedContinents(state, map, playerId);
  const capitals = map.territories.filter((t) => t.capital && state.territories[t.id].owner === playerId).length;
  const raw = base + continents.reduce((sum, continent) => sum + continent.bonus, 0) + capitals * CAPITAL_BONUS;
  const cap = state.options.maxNewArmiesPerTurn;
  const total = cap !== null ? Math.min(raw, cap) : raw;
  return {
    territoryCount,
    base,
    continents,
    capitals,
    raw,
    capped: cap !== null && raw > cap,
    total,
  };
}

export function computeReinforcements(state: GameState, map: MapDefinition, playerId: number): number {
  return getReinforcementBreakdown(state, map, playerId).total;
}

function canPlaceAnyArmies(state: GameState, map: MapDefinition, playerId: number): boolean {
  const cap = state.options.maxArmiesPerTerritory;
  if (cap === null) return countTerritories(state, map, playerId) > 0;
  return getPlayerTerritories(state, map, playerId).some(
    (territory) => state.territories[territory.id].armies < cap,
  );
}

function assignStartingTerritories(state: GameState, map: MapDefinition): void {
  const playerCount = state.players.length;
  const ids = map.territories.map((territory) => territory.id);
  const shuffledIds = shuffled(ids, state);

  if (state.options.placement === 'partitioned') {
    const remaining = new Set(shuffledIds);
    const ownedBy: Set<string>[] = state.players.map(() => new Set<string>());
    const counts = state.players.map(() => 0);
    const seeds = shuffledIds.slice(0, playerCount);
    for (let playerIndex = 0; playerIndex < playerCount; playerIndex += 1) {
      const id = seeds[playerIndex];
      remaining.delete(id);
      ownedBy[playerIndex].add(id);
      counts[playerIndex] += 1;
      state.territories[id] = { owner: playerIndex, armies: 1 };
    }

    let cursor = 0;
    while (remaining.size > 0) {
      let chosen = -1;
      for (let offset = 0; offset < playerCount; offset += 1) {
        const candidate = (cursor + offset) % playerCount;
        if (chosen === -1 || counts[candidate] < counts[chosen]) {
          chosen = candidate;
        }
      }
      cursor = (chosen + 1) % playerCount;

      const frontier = new Set<string>();
      for (const ownedId of ownedBy[chosen]) {
        for (const neighbor of territoryDef(map, ownedId).neighbors) {
          if (remaining.has(neighbor)) frontier.add(neighbor);
        }
      }
      const pool = frontier.size > 0 ? [...frontier] : [...remaining];
      const pick = pool[Math.floor(nextRandom(state) * pool.length)];
      remaining.delete(pick);
      ownedBy[chosen].add(pick);
      counts[chosen] += 1;
      state.territories[pick] = { owner: chosen, armies: 1 };
    }
    return;
  }

  shuffledIds.forEach((id, index) => {
    const owner = index % playerCount;
    state.territories[id] = { owner, armies: 1 };
  });
  if (state.options.placement === 'fair') balanceStart(state, map);
}

/** Rough worth of a position: income now, regions within reach, and how well it holds together. */
function positionValue(state: GameState, map: MapDefinition, playerId: number): number {
  let value = getReinforcementBreakdown(state, map, playerId).raw * 3;
  for (const continent of map.continents) {
    const members = map.territories.filter((t) => t.continent === continent.id);
    const share = members.filter((t) => state.territories[t.id].owner === playerId).length / members.length;
    value += share * share * continent.bonus * 2;
  }
  for (const territory of getPlayerTerritories(state, map, playerId)) {
    for (const neighbor of territory.neighbors) {
      value += state.territories[neighbor].owner === playerId ? 0.25 : -0.15;
    }
  }
  return value;
}

/**
 * Extra starting armies for the last player to move, as a share of one turn's base
 * income; earlier seats get proportionally less. Moving first is a big advantage: in
 * simulated games between equal AIs the first of two players won 4 out of 5 without
 * this. 0.85 brought every seat close to an even share with 2, 3, 4 and 6 players.
 */
const LATE_START_SHARE = 0.85;

/**
 * Trades territories between players while that brings their positions closer
 * together, then evens out armies and makes up for moving later in the round.
 */
function balanceStart(state: GameState, map: MapDefinition): void {
  const values = state.players.map((player) => positionValue(state, map, player.id));
  const spread = (list: number[]) => {
    const mean = list.reduce((sum, value) => sum + value, 0) / list.length;
    return list.reduce((sum, value) => sum + (value - mean) * (value - mean), 0);
  };
  const pick = <T>(list: T[]): T => list[Math.floor(nextRandom(state) * list.length)];
  for (let attempt = 0; attempt < 800; attempt += 1) {
    const [a, b] = [pick(map.territories), pick(map.territories)].map((t) => state.territories[t.id]);
    const [ownerA, ownerB] = [a.owner!, b.owner!];
    if (ownerA === ownerB) continue;
    [a.owner, b.owner] = [ownerB, ownerA];
    const traded = values.map((value, id) =>
      id === ownerA || id === ownerB ? positionValue(state, map, id) : value,
    );
    if (spread(traded) < spread(values)) values.splice(0, values.length, ...traded);
    else [a.owner, b.owner] = [ownerA, ownerB];
  }
  const most = Math.max(...state.players.map((player) => countArmies(state, map, player.id)));
  for (const { id } of state.players) {
    const owned = getPlayerTerritoryIds(state, map, id);
    const income = getReinforcementBreakdown(state, map, id).base;
    const lateStart = Math.round((LATE_START_SHARE * income * id) / (state.players.length - 1));
    for (let missing = most + lateStart - owned.length; missing > 0; missing -= 1) {
      state.territories[pick(owned)].armies += 1;
    }
  }
}

export function createGame(config: NewGameConfig): GameState {
  if (config.players.length < 2) {
    throw new Error('Conquest needs at least two players.');
  }
  if (config.players.length > 8) {
    throw new Error('Conquest supports at most eight players.');
  }

  const map = getMap(config.mapId);
  const seed = config.seed !== undefined ? config.seed >>> 0 : Math.floor(Math.random() * 0xffffffff) >>> 0;
  const options: GameOptions = {
    ...config.options,
    objective: { ...config.options.objective },
  };

  const state: GameState = {
    mapId: map.id,
    players: config.players.map((player, id) => ({
      id,
      name: player.name.trim() || `Player ${id + 1}`,
      color: player.color,
      type: player.type,
      style: player.style,
      alive: true,
    })),
    territories: Object.fromEntries(
      map.territories.map((territory) => [territory.id, { owner: null, armies: 0 }]),
    ),
    currentPlayerIndex: 0,
    phase: 'placement',
    round: 1,
    turnCount: 0,
    attacksThisTurn: 0,
    reinforcements: 0,
    pendingOccupation: null,
    conqueredThisTurn: false,
    freeMoveUsed: false,
    winnerId: null,
    winReason: null,
    log: [],
    nextLogId: 1,
    rngState: seed,
    history: [],
    options,
  };

  assignStartingTerritories(state, map);
  addLog(state, 'system', `Campaign begins on ${map.name} with ${state.players.length} players.`);
  startPlayerTurn(state, map, 0);
  return state;
}

function startPlayerTurn(state: GameState, map: MapDefinition, playerIndex: number): void {
  state.currentPlayerIndex = playerIndex;
  state.phase = 'placement';
  state.attacksThisTurn = 0;
  state.pendingOccupation = null;
  state.conqueredThisTurn = false;
  state.freeMoveUsed = false;
  state.reinforcements = computeReinforcements(state, map, playerIndex);
  const player = state.players[playerIndex];
  addLog(
    state,
    'turn',
    `Round ${state.round}: ${player.name} begins with ${state.reinforcements} new ${plural(
      state.reinforcements,
      'army',
      'armies',
    )}.`,
    player.id,
  );

  if (!canPlaceAnyArmies(state, map, playerIndex)) {
    state.reinforcements = 0;
    state.phase = 'attack';
    addLog(state, 'phase', `${player.name} has no territory able to hold more armies; attack phase begins.`, player.id);
  }
}

export function placeArmies(state: GameState, map: MapDefinition, territoryId: string, count: number): void {
  if (state.phase !== 'placement') {
    throw new Error('Armies can only be placed during the placement phase.');
  }
  const player = currentPlayer(state);
  const territoryState = state.territories[territoryId];
  if (!territoryState) {
    throw new Error(`Unknown territory: ${territoryId}`);
  }
  if (territoryState.owner !== player.id) {
    throw new Error('You can only place armies on your own territories.');
  }
  if (!Number.isInteger(count) || count < 1) {
    throw new Error('You must place at least one army.');
  }
  if (count > state.reinforcements) {
    throw new Error(`Only ${state.reinforcements} armies remain to be placed.`);
  }
  const cap = state.options.maxArmiesPerTerritory;
  if (cap !== null && territoryState.armies + count > cap) {
    throw new Error(`No territory may hold more than ${cap} armies.`);
  }

  territoryState.armies += count;
  state.reinforcements -= count;
  const def = territoryDef(map, territoryId);
  addLog(
    state,
    'place',
    `${player.name} deployed ${count} ${plural(count, 'army', 'armies')} to ${def.name}.`,
    player.id,
  );

  if (state.reinforcements === 0 || !canPlaceAnyArmies(state, map, player.id)) {
    state.reinforcements = 0;
    state.phase = 'attack';
    addLog(state, 'phase', `${player.name} moves to the attack phase.`, player.id);
  }
}

export function getAttackBlockReason(
  state: GameState,
  map: MapDefinition,
  fromId: string,
  toId: string,
): string | null {
  if (state.phase !== 'attack') return 'You can only attack during the attack phase.';
  if (state.pendingOccupation) return 'Finish occupying the conquered territory first.';
  const player = currentPlayer(state);
  const from = state.territories[fromId];
  const to = state.territories[toId];
  if (!from || !to) return 'Unknown territory.';
  if (from.owner !== player.id) return 'You can only attack from your own territory.';
  if (to.owner === player.id) return 'You already own that territory.';
  if (to.owner === null) return 'That territory is not controlled by another player.';
  const fromDef = territoryDef(map, fromId);
  const toDef = territoryDef(map, toId);
  if (!fromDef.neighbors.includes(toId)) {
    return `${fromDef.name} does not border ${toDef.name}.`;
  }
  if (from.armies < 2) {
    return `${fromDef.name} needs at least 2 armies to attack.`;
  }
  if (state.options.attackScoring === 'even' && from.armies < to.armies) {
    return 'Even Chances requires at least as many armies as the defender.';
  }
  if (state.options.attackScoring === 'logic' && from.armies < to.armies + 2) {
    return 'Pure Logic requires two more armies than the defender.';
  }
  return null;
}

export function canAttack(state: GameState, map: MapDefinition, fromId: string, toId: string): boolean {
  return getAttackBlockReason(state, map, fromId, toId) === null;
}

export function getAttackTargets(state: GameState, map: MapDefinition, fromId: string): string[] {
  const def = territoryIndex(map).get(fromId);
  if (!def) return [];
  return def.neighbors.filter((neighborId) => canAttack(state, map, fromId, neighborId));
}

export function attack(state: GameState, map: MapDefinition, fromId: string, toId: string): AttackResult {
  const blockReason = getAttackBlockReason(state, map, fromId, toId);
  if (blockReason) {
    throw new Error(blockReason);
  }

  const attacker = currentPlayer(state);
  const fromDef = territoryDef(map, fromId);
  const toDef = territoryDef(map, toId);
  const fromState = state.territories[fromId];
  const toState = state.territories[toId];
  const defenderId = toState.owner!;
  const defender = state.players[defenderId];

  let attackerLost = 0;
  let defenderLost = 0;
  let attackerDice: number[] | undefined;
  let defenderDice: number[] | undefined;

  switch (state.options.attackScoring) {
    case 'even': {
      if (nextRandom(state) < 0.5) defenderLost = 1;
      else attackerLost = 1;
      break;
    }
    case 'weighted': {
      const attackerChance = fromState.armies / (fromState.armies + toState.armies);
      if (nextRandom(state) < attackerChance) defenderLost = 1;
      else attackerLost = 1;
      break;
    }
    case 'random': {
      const attackerChance = 0.15 + nextRandom(state) * 0.7;
      if (nextRandom(state) < attackerChance) defenderLost = 1;
      else attackerLost = 1;
      break;
    }
    case 'dice': {
      attackerDice = Array.from({ length: Math.min(3, fromState.armies - 1) }, () => rollDie(state)).sort(
        (a, b) => b - a,
      );
      defenderDice = Array.from({ length: Math.min(2, toState.armies) }, () => rollDie(state)).sort(
        (a, b) => b - a,
      );
      const pairs = Math.min(attackerDice.length, defenderDice.length);
      for (let i = 0; i < pairs; i += 1) {
        if (attackerDice[i] > defenderDice[i]) defenderLost += 1;
        else attackerLost += 1;
      }
      break;
    }
    case 'logic': {
      attackerLost = 1;
      defenderLost = 1;
      break;
    }
  }

  attackerLost = Math.min(attackerLost, fromState.armies - 1);
  defenderLost = Math.min(defenderLost, toState.armies);

  fromState.armies -= attackerLost;
  toState.armies -= defenderLost;
  state.attacksThisTurn += 1;

  const diceText =
    attackerDice && defenderDice
      ? ` (dice ${attackerDice.join(',')} vs ${defenderDice.join(',')})`
      : '';
  addLog(
    state,
    'attack',
    `${attacker.name} attacked ${toDef.name} from ${fromDef.name}: lost ${attackerLost}, ${defender.name} lost ${defenderLost}${diceText}.`,
    attacker.id,
  );

  let conquered = false;
  if (toState.armies <= 0) {
    toState.armies = 0;
    toState.owner = attacker.id;
    const max = fromState.armies - 1;
    if (max < 1) {
      throw new Error('Internal error: attacker has no army left to occupy the territory.');
    }
    state.pendingOccupation = { from: fromId, to: toId, max };
    conquered = true;
    addLog(
      state,
      'capture',
      `${attacker.name} conquered ${toDef.name} from ${defender.name}.`,
      attacker.id,
    );
  }

  return {
    from: fromId,
    to: toId,
    attackerId: attacker.id,
    defenderId,
    attackerLost,
    defenderLost,
    conquered,
    attackerDice,
    defenderDice,
  };
}

export function occupy(state: GameState, map: MapDefinition, count: number): void {
  if (state.phase !== 'attack') {
    throw new Error('Occupation can only happen during the attack phase.');
  }
  const pending = state.pendingOccupation;
  if (!pending) {
    throw new Error('There is no conquered territory to occupy.');
  }
  if (!Number.isInteger(count) || count < 1 || count > pending.max) {
    throw new Error(`You must move between 1 and ${pending.max} armies into the conquered territory.`);
  }
  const player = currentPlayer(state);
  const fromState = state.territories[pending.from];
  const toState = state.territories[pending.to];
  if (fromState.owner !== player.id || toState.owner !== player.id) {
    throw new Error('The occupation no longer belongs to the current player.');
  }

  fromState.armies -= count;
  toState.armies = count;
  state.pendingOccupation = null;
  state.conqueredThisTurn = true;

  const fromDef = territoryDef(map, pending.from);
  const toDef = territoryDef(map, pending.to);
  addLog(
    state,
    'move',
    `${player.name} moved ${count} ${plural(count, 'army', 'armies')} from ${fromDef.name} into ${toDef.name}.`,
    player.id,
  );

  for (const candidate of state.players) {
    if (!candidate.alive) continue;
    if (countTerritories(state, map, candidate.id) === 0) {
      candidate.alive = false;
      addLog(state, 'elimination', `${candidate.name} has been eliminated.`, player.id);
    }
  }

  evaluateConquestVictory(state, map);
}

function requiredTerritories(state: GameState, map: MapDefinition): number | null {
  const objective = state.options.objective;
  if (objective.type === 'conquer-all') return map.territories.length;
  if (objective.type === 'percent') {
    return Math.ceil((map.territories.length * objective.percent) / 100);
  }
  return null;
}

function finishGame(state: GameState, winnerId: number, reason: string): void {
  const winner = state.players[winnerId];
  state.winnerId = winnerId;
  state.winReason = reason;
  state.phase = 'gameover';
  state.pendingOccupation = null;
  addLog(state, 'victory', `${winner.name} wins: ${reason}`, winnerId);
}

function evaluateConquestVictory(state: GameState, map: MapDefinition): void {
  const alive = state.players.filter((player) => player.alive);
  if (alive.length === 1) {
    finishGame(state, alive[0].id, 'All rival powers have been eliminated.');
    return;
  }
  if (alive.length === 0) return;

  const required = requiredTerritories(state, map);
  if (required === null) return;
  const player = currentPlayer(state);
  const owned = countTerritories(state, map, player.id);
  if (owned >= required) {
    const objective = state.options.objective;
    const reason =
      objective.type === 'percent'
        ? `${player.name} controls ${owned} of ${map.territories.length} territories, reaching the ${objective.percent}% target.`
        : `${player.name} controls every territory on ${map.name}.`;
    finishGame(state, player.id, reason);
  }
}

export function getFreeMovePairs(
  state: GameState,
  map: MapDefinition,
  playerId: number,
): { from: string; to: string }[] {
  const pairs: { from: string; to: string }[] = [];
  for (const def of map.territories) {
    const fromState = state.territories[def.id];
    if (fromState.owner !== playerId || fromState.armies < 2) continue;
    for (const neighborId of def.neighbors) {
      if (state.territories[neighborId].owner === playerId) {
        pairs.push({ from: def.id, to: neighborId });
      }
    }
  }
  return pairs;
}

export function getFreeMoveTargets(state: GameState, map: MapDefinition, fromId: string): string[] {
  if (state.phase !== 'freemove' || state.freeMoveUsed) return [];
  const player = currentPlayer(state);
  const fromState = state.territories[fromId];
  if (!fromState || fromState.owner !== player.id || fromState.armies < 2) return [];
  const def = territoryDef(map, fromId);
  return def.neighbors.filter((neighborId) => state.territories[neighborId].owner === player.id);
}

export function endAttackPhase(state: GameState, map: MapDefinition): void {
  if (state.phase !== 'attack') {
    throw new Error('You are not in the attack phase.');
  }
  if (state.pendingOccupation) {
    throw new Error('Occupy the conquered territory before ending the attack phase.');
  }
  const player = currentPlayer(state);
  const option = state.options.freeMove;
  const freeMoveAllowed = option === 'always' || (option === 'after-conquest' && state.conqueredThisTurn);

  if (!freeMoveAllowed || getFreeMovePairs(state, map, player.id).length === 0) {
    addLog(state, 'phase', `${player.name} ends the attack phase.`, player.id);
    endTurn(state, map);
    return;
  }

  state.phase = 'freemove';
  state.freeMoveUsed = false;
  addLog(state, 'phase', `${player.name} may reposition one army group.`, player.id);
}

export function freeMove(
  state: GameState,
  map: MapDefinition,
  fromId: string,
  toId: string,
  count: number,
): void {
  if (state.phase !== 'freemove') {
    throw new Error('Free moves are only available during the freemove phase.');
  }
  if (state.freeMoveUsed) {
    throw new Error('You have already used your free move this turn.');
  }
  const player = currentPlayer(state);
  const fromState = state.territories[fromId];
  const toState = state.territories[toId];
  if (!fromState || !toState) {
    throw new Error('Unknown territory.');
  }
  if (fromState.owner !== player.id || toState.owner !== player.id) {
    throw new Error('You can only move between your own territories.');
  }
  const fromDef = territoryDef(map, fromId);
  const toDef = territoryDef(map, toId);
  if (!fromDef.neighbors.includes(toId)) {
    throw new Error(`${fromDef.name} does not border ${toDef.name}.`);
  }
  if (!Number.isInteger(count) || count < 1 || count >= fromState.armies) {
    throw new Error(`You must leave at least one army behind (move 1 to ${fromState.armies - 1}).`);
  }

  fromState.armies -= count;
  toState.armies += count;
  state.freeMoveUsed = true;
  addLog(
    state,
    'move',
    `${player.name} repositioned ${count} ${plural(count, 'army', 'armies')} from ${fromDef.name} to ${toDef.name}.`,
    player.id,
  );
  endTurn(state, map);
}

export function skipFreeMove(state: GameState, map: MapDefinition): void {
  if (state.phase !== 'freemove') {
    throw new Error('You are not in the freemove phase.');
  }
  const player = currentPlayer(state);
  addLog(state, 'phase', `${player.name} skips the free move.`, player.id);
  endTurn(state, map);
}

function recordHistory(state: GameState, map: MapDefinition): void {
  const snapshot: HistorySnapshot = {
    turn: state.turnCount + 1,
    round: state.round,
    territories: state.players.map((player) => countTerritories(state, map, player.id)),
    armies: state.players.map((player) => countArmies(state, map, player.id)),
  };
  state.history.push(snapshot);
  if (state.history.length > 120) {
    state.history.splice(0, state.history.length - 120);
  }
}

function evaluateTimedObjective(state: GameState, map: MapDefinition): boolean {
  const objective = state.options.objective;
  if (objective.type !== 'most-armies' && objective.type !== 'most-territories') return false;
  if (state.round < objective.rounds) return false;

  const alive = state.players.filter((player) => player.alive);
  if (alive.length === 0) return false;
  const primary = (player: Player) =>
    objective.type === 'most-armies'
      ? countArmies(state, map, player.id)
      : countTerritories(state, map, player.id);
  const secondary = (player: Player) =>
    objective.type === 'most-armies'
      ? countTerritories(state, map, player.id)
      : countArmies(state, map, player.id);

  alive.sort((a, b) => {
    const primaryDiff = primary(b) - primary(a);
    if (primaryDiff !== 0) return primaryDiff;
    const secondaryDiff = secondary(b) - secondary(a);
    if (secondaryDiff !== 0) return secondaryDiff;
    return a.id - b.id;
  });

  const winner = alive[0];
  const value = primary(winner);
  const unit = objective.type === 'most-armies' ? plural(value, 'army', 'armies') : plural(value, 'territory', 'territories');
  const reason = `Most ${objective.type === 'most-armies' ? 'armies' : 'territories'} after ${objective.rounds} rounds (${value} ${unit}).`;
  finishGame(state, winner.id, reason);
  return true;
}

export function endTurn(state: GameState, map: MapDefinition): void {
  if (state.pendingOccupation) {
    throw new Error('Occupy the conquered territory before ending the turn.');
  }
  recordHistory(state, map);
  state.turnCount += 1;

  const aliveIndices = state.players.filter((player) => player.alive).map((player) => player.id);
  if (aliveIndices.length === 1) {
    finishGame(state, aliveIndices[0], 'All rival powers have been eliminated.');
    return;
  }
  if (aliveIndices.length === 0) {
    return;
  }

  const currentIndex = state.currentPlayerIndex;
  const nextHigher = aliveIndices.find((index) => index > currentIndex);
  if (nextHigher === undefined) {
    if (evaluateTimedObjective(state, map)) return;
    state.round += 1;
    startPlayerTurn(state, map, aliveIndices[0]);
    return;
  }
  startPlayerTurn(state, map, nextHigher);
}

export function describeObjectiveState(state: GameState, map: MapDefinition): string {
  const objective = state.options.objective;
  if (objective.type === 'conquer-all') return `Conquer all ${map.territories.length} territories`;
  if (objective.type === 'percent') {
    const required = Math.ceil((map.territories.length * objective.percent) / 100);
    return `Control ${required} territories (${objective.percent}% of the map)`;
  }
  if (objective.type === 'most-armies') return `Lead in armies after round ${objective.rounds}`;
  return `Lead in territories after round ${objective.rounds}`;
}

export function deserializeState(raw: unknown): GameState | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as GameState;
  if (typeof candidate.mapId !== 'string') return null;
  try {
    const map = getMap(candidate.mapId);
    if (!Array.isArray(candidate.players) || !candidate.territories || !Array.isArray(candidate.log)) return null;
    if (!map.territories.every((territory) => territory.id in candidate.territories)) return null;
    if (candidate.options && candidate.options.objective === undefined) return null;
    return candidate;
  } catch {
    return null;
  }
}
