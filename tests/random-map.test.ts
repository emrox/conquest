import { describe, expect, it } from 'vitest';
import { createGame, deserializeState } from '../src/game/engine';
import { DEFAULT_OPTIONS } from '../src/game/config';
import { validateMap } from '../src/game/maps';
import {
  generateRandomMap,
  parseRandomMapId,
  randomMapId,
  type RandomMapConfig,
} from '../src/game/maps/random';
import { drawnPairs, ringsOf, rulePairs } from './outlines';

const configs: RandomMapConfig[] = (['pangaea', 'continents', 'islands'] as const).flatMap((landform, l) =>
  [12, 25, 42, 60].flatMap((territories, t) =>
    [20, 50, 80].map((water, w) => ({
      seed: 1 + l * 100 + t * 10 + w,
      territories,
      water,
      regions: Math.min(3 + t * 2, territories / 3),
      landform,
      seaRoutes: (['few', 'normal', 'many'] as const)[(t + w) % 3],
      wasteland: [0, 12, 30][(l + t + w) % 3],
      territorySize: (['even', 'mixed'] as const)[(t + w) % 2],
      capitals: [0, 2, 4][(l + w) % 3],
      edges: (['closed', 'wrap'] as const)[(l + t) % 2],
      climate: (['temperate', 'ice', 'desert', 'jungle'] as const)[(l + t + w) % 4],
    })),
  ),
);

/** Area inside the drawn outlines (holes wind the other way). */
function areaOf(paths: string[]): number {
  let doubled = 0;
  for (const ring of paths.flatMap(ringsOf)) {
    ring.forEach(([x, y], i) => {
      const [nx, ny] = ring[(i + 1) % ring.length];
      doubled += (x * ny - nx * y) / 100;
    });
  }
  return Math.abs(doubled) / 2;
}

describe('random maps', () => {
  it.each(configs.map((config) => [randomMapId(config), config] as const))('%s honours its settings', (id, config) => {
    const { map, polygons } = generateRandomMap(config);
    expect(map.id).toBe(id);
    expect(validateMap(map)).toEqual([]);
    expect(map.territories).toHaveLength(config.territories);
    expect(map.continents).toHaveLength(config.regions);
    for (const region of map.continents) {
      expect(map.territories.filter((t) => t.continent === region.id).length).toBeGreaterThanOrEqual(2);
    }
    expect(new Set(map.territories.map((t) => t.name)).size).toBe(config.territories);
    expect(drawnPairs(polygons)).toEqual(rulePairs(map));
    expect(map.climate).toBe(config.climate);
    expect(map.territories.filter((t) => t.capital)).toHaveLength(config.capitals);
    const wrapLanes = polygons.seaLanes.filter((lane) => lane.path.split('M').length > 2);
    expect(wrapLanes.length > 0).toBe(config.edges === 'wrap');

    const settled = areaOf(Object.values(polygons.shapes));
    const waste = areaOf([polygons.scenery]);
    expect(Math.abs(100 - ((settled + waste) / (map.width * map.height)) * 100 - config.water)).toBeLessThan(4);
    expect(Math.abs((waste / (settled + waste)) * 100 - config.wasteland)).toBeLessThan(5);
    const smallest = Math.min(...Object.values(polygons.shapes).map((path) => areaOf([path])));
    expect(smallest).toBeGreaterThan(400);
  });

  it('gives the same map for the same code and another one for another seed', () => {
    const config = configs[4];
    expect(generateRandomMap(config)).toEqual(generateRandomMap(config));
    expect(generateRandomMap({ ...config, seed: 999 }).polygons).not.toEqual(generateRandomMap(config).polygons);
  });

  it('mixes huge and tiny territories only when asked to', () => {
    const variation = (territorySize: 'even' | 'mixed') => {
      const { polygons } = generateRandomMap({ ...configs[8], wasteland: 0, territorySize });
      const areas = Object.values(polygons.shapes).map((path) => areaOf([path]));
      const mean = areas.reduce((a, b) => a + b, 0) / areas.length;
      return Math.sqrt(areas.reduce((sum, area) => sum + (area - mean) ** 2, 0) / areas.length) / mean;
    };
    expect(variation('mixed')).toBeGreaterThan(variation('even') * 1.3);
  });

  it('keeps drawing published codes the same way', () => {
    // Saved games store only the code. If this fails on purpose, bump VERSION in random.ts.
    const fingerprint = (id: string) => {
      const { map, polygons } = generateRandomMap(parseRandomMapId(id)!);
      const regions = map.continents.map(({ id, name, bonus }) => ({ id, name, bonus })); // colours may change
      const text = JSON.stringify([map.territories, regions, polygons.shapes, polygons.seaLanes, polygons.scenery]);
      return [...text].reduce((hash, char) => Math.imul(hash ^ char.charCodeAt(0), 16777619) >>> 0, 2166136261);
    };
    expect(fingerprint('random1-4711-36-55-6-continents-normal')).toBe(2051017925);
    expect(fingerprint('random1-4711-36-55-6-continents-normal-waste15-mixed-capitals4-wrap-ice')).toBe(1760810109);
  });

  it('reads back its own codes, clamps settings and rejects anything else', () => {
    for (const config of configs) expect(parseRandomMapId(randomMapId(config))).toEqual(config);
    expect(randomMapId({ ...configs[0], seed: NaN, territories: 500, water: -5, regions: 99 })).toBe(
      'random1-1-60-20-10-pangaea-few',
    );
    for (const bad of ['', 'world', 'random0-1-36-50-6-islands-few', 'random1-1-9999-50-6-islands-few', 'random1-01-36-50-6-islands-few', 'random1-1-36-50-6-islands-few-waste0', 'random1-1-36-50-6-islands-few-waste99']) {
      expect(parseRandomMapId(bad)).toBeNull();
    }
  });

  it('restores a saved game on a random map', () => {
    const state = createGame({
      mapId: randomMapId(configs[5]),
      players: ['A', 'B'].map((name) => ({ name, color: '#e5484d', type: 'human', style: 'balanced' })),
      options: DEFAULT_OPTIONS,
      seed: 1,
    });
    expect(deserializeState(JSON.parse(JSON.stringify(state)))).toEqual(state);
  });
});
