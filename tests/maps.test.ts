import { describe, expect, it } from 'vitest';
import { MAPS, validateMap } from '../src/game/maps';
import { MAP_POLYGONS } from '../src/game/maps/polygons';
import { drawnPairs, rulePairs } from './outlines';

describe('maps', () => {
  it('contains the expected maps', () => {
    expect(MAPS.map((map) => map.id)).toEqual(['world', 'europe']);
  });

  for (const map of MAPS) {
    describe(map.name, () => {
      it('passes graph and bounds validation', () => {
        expect(validateMap(map)).toEqual([]);
      });

      it('has at least two continents and two territories per continent', () => {
        expect(map.continents.length).toBeGreaterThanOrEqual(2);
        for (const continent of map.continents) {
          const members = map.territories.filter((territory) => territory.continent === continent.id);
          expect(members.length).toBeGreaterThanOrEqual(2);
        }
      });

      it('draws every neighbour as either a shared border or a sea lane', () => {
        expect(drawnPairs(MAP_POLYGONS[map.id])).toEqual(rulePairs(map));
      });

      it('has unique territory names', () => {
        const names = map.territories.map((territory) => territory.name);
        expect(new Set(names).size).toBe(names.length);
      });
    });
  }

  it('has expected territory counts', () => {
    expect(MAPS.find((map) => map.id === 'world')!.territories).toHaveLength(42);
    expect(MAPS.find((map) => map.id === 'europe')!.territories).toHaveLength(27);
  });
});
