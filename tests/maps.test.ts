import { describe, expect, it } from 'vitest';
import { MAPS, validateMap } from '../src/game/maps';
import { MAP_POLYGONS } from '../src/game/maps/polygons';

const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/** Pairs of territories whose outlines have at least one edge in common. */
function touchingPairs(shapes: Record<string, string>): Set<string> {
  const ownerOf = new Map<string, string>();
  const pairs = new Set<string>();
  for (const [id, path] of Object.entries(shapes)) {
    for (const ring of path.split('M').slice(1)) {
      let [x, y] = [0, 0];
      const points = ring
        .replace('Z', '')
        .split(/[l ]/)
        .map((step) => {
          const [dx, dy] = step.split(',').map((value) => Math.round(Number(value) * 10));
          [x, y] = [x + dx, y + dy];
          return `${x},${y}`;
        });
      points.forEach((point, i) => {
        const edge = pairKey(point, points[(i + 1) % points.length]);
        const other = ownerOf.get(edge);
        if (other && other !== id) pairs.add(pairKey(id, other));
        ownerOf.set(edge, id);
      });
    }
  }
  return pairs;
}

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
        const { shapes, seaLanes } = MAP_POLYGONS[map.id];
        const drawn = [...touchingPairs(shapes), ...seaLanes.map((lane) => pairKey(lane.a, lane.b))];
        const rules = new Set(map.territories.flatMap((t) => t.neighbors.map((n) => pairKey(t.id, n))));
        expect(drawn.sort()).toEqual([...rules].sort());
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
