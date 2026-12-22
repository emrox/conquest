import type { MapDefinition } from '../types';
import { europeMap } from './europe';
import type { PolygonData } from './path';
import { MAP_POLYGONS } from './polygons';
import { generateRandomMap, parseRandomMapId, type RandomMap } from './random';
import { worldMap } from './world';

export const MAPS: MapDefinition[] = [worldMap, europeMap];

// One entry is enough: the setup preview and the running game never need two at once.
let lastRandom: RandomMap | null = null;

function getRandomMap(mapId: string): RandomMap | null {
  if (lastRandom?.map.id !== mapId) {
    const config = parseRandomMapId(mapId);
    if (!config) return null;
    lastRandom = generateRandomMap(config);
  }
  return lastRandom;
}

/** Finds a built-in map, or rebuilds a random one from its code. */
export function getMap(mapId: string): MapDefinition {
  const map = MAPS.find((candidate) => candidate.id === mapId) ?? getRandomMap(mapId)?.map;
  if (!map) {
    throw new Error(`Unknown map: ${mapId}`);
  }
  return map;
}

export function getPolygons(mapId: string): PolygonData {
  const polygons = MAP_POLYGONS[mapId] ?? getRandomMap(mapId)?.polygons;
  if (!polygons) {
    throw new Error(`No outlines for map: ${mapId}`);
  }
  return polygons;
}

export function validateMap(map: MapDefinition): string[] {
  const errors: string[] = [];
  const ids = new Set<string>();
  const continentIds = new Set(map.continents.map((continent) => continent.id));

  for (const territory of map.territories) {
    if (ids.has(territory.id)) {
      errors.push(`Duplicate territory id: ${territory.id}`);
    }
    ids.add(territory.id);
    if (!continentIds.has(territory.continent)) {
      errors.push(`Territory ${territory.id} references unknown continent ${territory.continent}`);
    }
    if (territory.x < 0 || territory.x > map.width || territory.y < 0 || territory.y > map.height) {
      errors.push(`Territory ${territory.id} is outside map bounds`);
    }
    if (territory.neighbors.includes(territory.id)) {
      errors.push(`Territory ${territory.id} borders itself`);
    }
  }

  for (const territory of map.territories) {
    for (const neighborId of territory.neighbors) {
      if (!ids.has(neighborId)) {
        errors.push(`Territory ${territory.id} references missing neighbor ${neighborId}`);
        continue;
      }
      const neighbor = map.territories.find((candidate) => candidate.id === neighborId)!;
      if (!neighbor.neighbors.includes(territory.id)) {
        errors.push(`Adjacency is not symmetric: ${territory.id} -> ${neighborId}`);
      }
    }
  }

  if (map.territories.length > 0) {
    const visited = new Set<string>();
    const first = map.territories[0].id;
    const queue = [first];
    visited.add(first);
    while (queue.length > 0) {
      const currentId = queue.shift()!;
      const current = map.territories.find((candidate) => candidate.id === currentId)!;
      for (const neighborId of current.neighbors) {
        if (!visited.has(neighborId)) {
          visited.add(neighborId);
          queue.push(neighborId);
        }
      }
    }
    if (visited.size !== map.territories.length) {
      errors.push(`Map graph is not connected (${visited.size}/${map.territories.length} reachable)`);
    }
  }

  for (const continent of map.continents) {
    const members = map.territories.filter((territory) => territory.continent === continent.id);
    if (members.length === 0) {
      errors.push(`Continent ${continent.id} has no territories`);
    }
    if (continent.bonus < 0) {
      errors.push(`Continent ${continent.id} has a negative bonus`);
    }
  }

  return errors;
}
