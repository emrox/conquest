import type { PolygonData } from '../src/game/maps/polygons';
import type { MapDefinition } from '../src/game/types';

const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/** Rings of a territory path as integer tenths, so equal corners compare equal. */
export function ringsOf(path: string): [number, number][][] {
  return path
    .split('M')
    .slice(1)
    .map((ring) => {
      let [x, y] = [0, 0];
      return ring
        .replace('Z', '')
        .split(/[l ]/)
        .map((step) => {
          const [dx, dy] = step.split(',').map((value) => Math.round(Number(value) * 10));
          [x, y] = [x + dx, y + dy];
          return [x, y];
        });
    });
}

/** Every pair the map shows as linked: a shared outline edge or a sea lane. */
export function drawnPairs({ shapes, seaLanes }: PolygonData): string[] {
  const ownerOf = new Map<string, string>();
  const touching = new Set<string>();
  for (const [id, path] of Object.entries(shapes)) {
    for (const ring of ringsOf(path)) {
      ring.forEach((point, i) => {
        const edge = pairKey(point.join(), ring[(i + 1) % ring.length].join());
        const other = ownerOf.get(edge);
        if (other && other !== id) touching.add(pairKey(id, other));
        ownerOf.set(edge, id);
      });
    }
  }
  return [...touching, ...seaLanes.map((lane) => pairKey(lane.a, lane.b))].sort();
}

/** Every pair the rules treat as neighbours. */
export function rulePairs(map: MapDefinition): string[] {
  return [...new Set(map.territories.flatMap((t) => t.neighbors.map((n) => pairKey(t.id, n))))].sort();
}
