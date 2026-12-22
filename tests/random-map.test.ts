import { describe, expect, it } from 'vitest';
import { createGame, deserializeState } from '../src/game/engine';
import { DEFAULT_OPTIONS } from '../src/game/config';
import { validateMap } from '../src/game/maps';
import {
  generateRandomMap,
  maxRegions,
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
      regions: Math.min(3 + t * 2, maxRegions(territories)),
      landform,
      seaRoutes: (['few', 'normal', 'many'] as const)[(t + w) % 3],
    })),
  ),
);

/** Share of the map not covered by territories, from the drawn outlines (holes wind the other way). */
function waterShare({ map, polygons }: ReturnType<typeof generateRandomMap>): number {
  let doubled = 0;
  for (const ring of Object.values(polygons.shapes).flatMap(ringsOf)) {
    ring.forEach(([x, y], i) => {
      const [nx, ny] = ring[(i + 1) % ring.length];
      doubled += (x * ny - nx * y) / 100;
    });
  }
  return 100 - (Math.abs(doubled) / 2 / (map.width * map.height)) * 100;
}

describe('random maps', () => {
  it.each(configs.map((config) => [randomMapId(config), config] as const))('%s honours its settings', (id, config) => {
    const random = generateRandomMap(config);
    const { map, polygons } = random;
    expect(map.id).toBe(id);
    expect(validateMap(map)).toEqual([]);
    expect(map.territories).toHaveLength(config.territories);
    expect(map.continents).toHaveLength(config.regions);
    for (const region of map.continents) {
      expect(map.territories.filter((t) => t.continent === region.id).length).toBeGreaterThanOrEqual(2);
    }
    expect(new Set(map.territories.map((t) => t.name)).size).toBe(config.territories);
    expect(drawnPairs(polygons)).toEqual(rulePairs(map));
    expect(Math.abs(waterShare(random) - config.water)).toBeLessThan(4);
  });

  it('gives the same map for the same code and another one for another seed', () => {
    const config = configs[4];
    expect(generateRandomMap(config)).toEqual(generateRandomMap(config));
    expect(generateRandomMap({ ...config, seed: 999 }).polygons).not.toEqual(generateRandomMap(config).polygons);
  });

  it('reads back its own codes, clamps settings and rejects anything else', () => {
    for (const config of configs) expect(parseRandomMapId(randomMapId(config))).toEqual(config);
    expect(randomMapId({ ...configs[0], seed: NaN, territories: 500, water: -5, regions: 99 })).toBe(
      'random1-1-60-20-10-pangaea-few',
    );
    for (const bad of ['', 'world', 'random0-1-36-50-6-islands-few', 'random1-1-9999-50-6-islands-few', 'random1-01-36-50-6-islands-few']) {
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
