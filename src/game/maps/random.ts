import { nextRandom } from '../rng';
import type { ContinentDefinition, MapDefinition, TerritoryDefinition } from '../types';
import { line, type Point } from './path';
import type { PolygonData } from './polygons';

export type Landform = 'pangaea' | 'continents' | 'islands';
export type SeaRoutes = 'few' | 'normal' | 'many';

export interface RandomMapConfig {
  seed: number;
  territories: number;
  /** Share of the map covered by water, in percent. */
  water: number;
  regions: number;
  landform: Landform;
  seaRoutes: SeaRoutes;
}

export const RANDOM_MAP_LIMITS = {
  seed: { min: 1, max: 999999 },
  territories: { min: 12, max: 60 },
  water: { min: 20, max: 80 },
  regions: { min: 2, max: 10 },
} as const;

/**
 * Bump when a change makes existing codes produce a different map. Saved games
 * hold only the code, so an old one is then rejected instead of silently redrawn.
 */
const VERSION = 'random1';
const CODE = new RegExp(`^${VERSION}-(\\d+)-(\\d+)-(\\d+)-(\\d+)-(pangaea|continents|islands)-(few|normal|many)$`);

function clampTo(value: number, { min, max }: { min: number; max: number }): number {
  return Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : min;
}

export function maxRegions(territories: number): number {
  return Math.min(RANDOM_MAP_LIMITS.regions.max, Math.floor(territories / 3));
}

/** The map id doubles as the full recipe: the same code always gives the same map. */
export function randomMapId(config: RandomMapConfig): string {
  const territories = clampTo(config.territories, RANDOM_MAP_LIMITS.territories);
  const regions = Math.min(clampTo(config.regions, RANDOM_MAP_LIMITS.regions), maxRegions(territories));
  const seed = clampTo(config.seed, RANDOM_MAP_LIMITS.seed);
  const water = clampTo(config.water, RANDOM_MAP_LIMITS.water);
  return [VERSION, seed, territories, water, regions, config.landform, config.seaRoutes].join('-');
}

export function parseRandomMapId(id: string): RandomMapConfig | null {
  const match = CODE.exec(id);
  if (!match) return null;
  const [seed, territories, water, regions] = match.slice(1, 5).map(Number);
  const config: RandomMapConfig = {
    seed,
    territories,
    water,
    regions,
    landform: match[5] as Landform,
    seaRoutes: match[6] as SeaRoutes,
  };
  return randomMapId(config) === id ? config : null;
}

// ---------------------------------------------------------------------------
// The land is a fine grid of pointy-top hexagons. Every territory is a set of
// cells, and outlines run along the shared cell corners, so neighbours always
// have exactly the same border. Only + - * / and sqrt are used on coordinates:
// other Math functions may differ between browsers and would break shared codes.
// ---------------------------------------------------------------------------

const HEX = 6;
const HALF_WIDTH = (HEX * Math.sqrt(3)) / 2;
/** Corner offsets in units of (HALF_WIDTH, HEX / 2), clockwise from the top. */
const CORNERS = [[0, -2], [1, -1], [1, 1], [0, 2], [-1, 1], [-1, -1]] as const;
const WATER = -1;

type Random = () => number;
type Noise = (x: number, y: number) => number;

const distance = (a: Point, b: Point) => Math.sqrt((a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y));
const pairKey = (a: number, b: number) => (a < b ? `${a}|${b}` : `${b}|${a}`);

function minBy<T>(items: Iterable<T>, score: (item: T) => number): T {
  let best: T | undefined;
  let bestScore = Infinity;
  for (const item of items) {
    const value = score(item);
    if (best === undefined || value < bestScore) [best, bestScore] = [item, value];
  }
  if (best === undefined) throw new Error('minBy needs at least one item');
  return best;
}

class HexGrid {
  readonly cols: number;
  readonly rows: number;
  readonly cells: number[];
  readonly centers: Point[];

  constructor(readonly width: number, readonly height: number) {
    this.cols = Math.floor(width / (2 * HALF_WIDTH) - 0.5);
    this.rows = Math.floor((height / (HEX / 2) - 1) / 3);
    this.cells = Array.from({ length: this.cols * this.rows }, (_, cell) => cell);
    this.centers = this.cells.map((cell) => {
      const [gx, gy] = this.lattice(cell);
      return { x: gx * HALF_WIDTH, y: gy * (HEX / 2) };
    });
  }

  private lattice(cell: number): [number, number] {
    const row = Math.floor(cell / this.cols);
    return [(cell % this.cols) * 2 + (row & 1) + 1, row * 3 + 2];
  }

  isRim(cell: number): boolean {
    const row = Math.floor(cell / this.cols);
    const col = cell % this.cols;
    return row < 2 || col < 2 || row >= this.rows - 2 || col >= this.cols - 2;
  }

  /** Six neighbours; number `i` lies across the edge from corner `i` to `i + 1`. Not for rim cells. */
  neighbors(cell: number): number[] {
    const shift = Math.floor(cell / this.cols) & 1;
    const [up, down] = [cell - this.cols + shift, cell + this.cols + shift];
    return [up, cell + 1, down, down - 1, cell - 1, up - 1];
  }

  corner(cell: number, index: number): number {
    const [gx, gy] = this.lattice(cell);
    const [dx, dy] = CORNERS[index % 6];
    return (gy + dy) * (this.cols * 2 + 4) + gx + dx;
  }

  cornerPoint(corner: number): Point {
    const stride = this.cols * 2 + 4;
    return { x: (corner % stride) * HALF_WIDTH, y: Math.floor(corner / stride) * (HEX / 2) };
  }

  cellAt(p: Point): number {
    const row = Math.min(this.rows - 1, Math.max(0, Math.round((p.y / (HEX / 2) - 2) / 3)));
    const col = Math.round((p.x / HALF_WIDTH - 1 - (row & 1)) / 2);
    return row * this.cols + Math.min(this.cols - 1, Math.max(0, col));
  }
}

/** Fractal value noise in [0, 1). `scale` is the size of the largest features. */
function createNoise(random: Random, scale: number): Noise {
  const salt = Math.floor(random() * 4294967296);
  const lattice = (ix: number, iy: number) => {
    let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ salt;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const layer = (x: number, y: number) => {
    const [ix, iy] = [Math.floor(x), Math.floor(y)];
    const [tx, ty] = [x - ix, y - iy].map((t) => t * t * (3 - 2 * t));
    const top = lattice(ix, iy) * (1 - tx) + lattice(ix + 1, iy) * tx;
    const bottom = lattice(ix, iy + 1) * (1 - tx) + lattice(ix + 1, iy + 1) * tx;
    return top * (1 - ty) + bottom * ty;
  };
  return (x, y) => {
    let [sum, total, weight, size] = [0, 0, 1, scale];
    for (let octave = 0; octave < 5; octave += 1) {
      sum += layer(x / size, y / size) * weight;
      total += weight;
      weight *= 0.55;
      size /= 2;
    }
    return sum / total;
  };
}

const LANDFORM_SHAPE: Record<Landform, { masses: number; roughness: number }> = {
  pangaea: { masses: 1, roughness: 2.6 },
  continents: { masses: 4, roughness: 3 },
  islands: { masses: 14, roughness: 2.6 },
};

/** Connected groups of cells, largest first. */
function connectedGroups(grid: HexGrid, cells: Iterable<number>): number[][] {
  const open = new Set(cells);
  const groups: number[][] = [];
  for (const start of open) {
    open.delete(start);
    const group = [start];
    for (const cell of group) {
      for (const next of grid.neighbors(cell)) if (open.delete(next)) group.push(next);
    }
    groups.push(group);
  }
  return groups.sort((a, b) => b.length - a.length);
}

/** Picks the land cells: highest ground around a few land masses, up to the requested share. */
function raiseLand(grid: HexGrid, config: RandomMapConfig, random: Random): number[] {
  const { width, height } = grid;
  const { masses, roughness } = LANDFORM_SHAPE[config.landform];
  const reach = Math.sqrt((width * height) / masses) / 2;
  const noise = createNoise(random, Math.min(170, reach * 0.8));
  const [bendX, bendY] = [createNoise(random, 150), createNoise(random, 150)];

  const spot = (): Point => ({ x: width * (0.12 + random() * 0.76), y: height * (0.14 + random() * 0.72) });
  const centers: { at: Point; size: number }[] = [];
  for (let i = 0; i < masses; i += 1) {
    const clearance = (p: Point) => minBy(centers.map((c) => distance(c.at, p)), (d) => d);
    const at =
      masses === 1
        ? { x: width / 2, y: height / 2 }
        : i === 0
          ? spot()
          : minBy(Array.from({ length: 15 }, spot), (p) => -clearance(p));
    centers.push({ at, size: 0.75 + random() * 0.5 });
  }

  const elevation = ({ x, y }: Point): number => {
    // Bending the plane first keeps masses, straits and map edges from looking like circles and lines.
    const p = { x: x + (bendX(x, y) - 0.5) * 260, y: y + (bendY(x, y) - 0.5) * 260 };
    const stretched = masses === 1 ? { x: width / 2 + ((p.x - width / 2) * height) / width, y: p.y } : p;
    const [near, second = Infinity] = centers
      .map((c) => distance(c.at, stretched) / (reach * c.size))
      .sort((a, b) => a - b);
    // Straits between land masses stay open even when there is little water.
    const strait = Math.max(0, 1 - (second - near) / 0.3) * 0.7;
    const edge = Math.min(p.x, p.y, width - p.x, height - p.y);
    const margin = Math.min(x, y, width - x, height - y);
    const shore = Math.max(0, 1 - edge / 90) * 1.3 + Math.max(0, 1 - margin / 35) * 2;
    return noise(x, y) * roughness - near - strait - shore;
  };

  const inland = grid.cells
    .filter((cell) => !grid.isRim(cell))
    .map((cell) => ({ cell, height: elevation(grid.centers[cell]) }))
    .sort((a, b) => b.height - a.height || a.cell - b.cell);
  const landCells = Math.round((grid.cells.length * (100 - config.water)) / 100);
  const land = new Set(inland.slice(0, landCells).map(({ cell }) => cell));

  // Puddles become land and specks of land sink; both would only look like dirt.
  const water = inland.filter(({ cell }) => !land.has(cell)).map(({ cell }) => cell);
  const isOpen = (group: number[]) => group.some((cell) => grid.neighbors(cell).some((n) => grid.isRim(n)));
  const ponds = connectedGroups(grid, water).filter((group) => group.length < 14 && !isOpen(group));
  for (const cell of ponds.flat()) land.add(cell);
  return connectedGroups(grid, land).filter((group) => group.length >= 5).flat();
}

/** How many territories each land mass gets, by size; 0 means it joins a territory elsewhere. */
function shareOut(sizes: number[], territories: number): number[] {
  const average = sizes.reduce((sum, size) => sum + size, 0) / territories;
  const shares = sizes.map((size, i) =>
    i === 0 || (i < territories && size >= average * 0.4) ? Math.max(1, Math.round(size / average)) : 0,
  );
  const indices = sizes.map((_, i) => i).filter((i) => shares[i] > 0);
  for (let total = shares.reduce((a, b) => a + b, 0); total !== territories; ) {
    if (total < territories) {
      shares[minBy(indices, (i) => -sizes[i] / (shares[i] + 1))] += 1;
      total += 1;
    } else {
      shares[minBy(indices.filter((i) => shares[i] > 1), (i) => sizes[i] / shares[i])] -= 1;
      total -= 1;
    }
  }
  return shares;
}

/** Splits one land mass into `count` connected territories of similar size with ragged borders. */
function splitMass(grid: HexGrid, mass: number[], count: number, random: Random, noise: Noise): number[][] {
  const at = (cell: number) => grid.centers[cell];
  // Expensive cells act like hills: borders tend to settle on them instead of running straight.
  const hills = (cell: number) => noise(at(cell).x, at(cell).y);
  const cost = new Map(mass.map((cell) => [cell, 1 + Math.floor(hills(cell) * hills(cell) * 24)]));

  const gap = new Map(mass.map((cell) => [cell, Infinity]));
  let seeds: number[] = [];
  for (let next = mass[Math.floor(random() * mass.length)]; seeds.length < count; ) {
    seeds.push(next);
    for (const cell of mass) gap.set(cell, Math.min(gap.get(cell)!, distance(at(cell), at(next))));
    next = minBy(mass, (cell) => -gap.get(cell)!);
  }

  const grow = (): number[][] => {
    const parts: number[][] = seeds.map(() => []);
    const taken = new Set<number>();
    const queue: [cell: number, part: number][][] = [seeds.map((cell, part) => [cell, part])];
    for (let spent = 0; spent < queue.length; spent += 1) {
      for (const [cell, part] of queue[spent] ?? []) {
        if (taken.has(cell)) continue;
        taken.add(cell);
        parts[part].push(cell);
        for (const next of grid.neighbors(cell)) {
          const step = cost.get(next);
          if (step !== undefined && !taken.has(next)) (queue[spent + step] ??= []).push([next, part]);
        }
      }
    }
    return parts;
  };

  let parts = grow();
  for (let pass = 0; pass < 3; pass += 1) {
    seeds = parts.map((part) => {
      const middle = {
        x: part.reduce((sum, cell) => sum + at(cell).x, 0) / part.length,
        y: part.reduce((sum, cell) => sum + at(cell).y, 0) / part.length,
      };
      return minBy(part, (cell) => distance(at(cell), middle));
    });
    parts = grow();
  }
  return parts;
}

function settle(grid: HexGrid, land: number[], config: RandomMapConfig, random: Random): number[][] {
  const masses = connectedGroups(grid, land);
  const shares = shareOut(masses.map((mass) => mass.length), config.territories);
  const noise = createNoise(random, 45);
  const territories = masses.flatMap((mass, i) =>
    shares[i] > 0 ? splitMass(grid, mass, shares[i], random, noise) : [],
  );
  const mainland = territories.map((cells) => [...cells]);
  masses.forEach((islet, i) => {
    if (shares[i] > 0) return;
    const from = grid.centers[islet[0]];
    const reach = mainland.map((cells) => Math.min(...cells.map((cell) => distance(grid.centers[cell], from))));
    territories[minBy(reach.keys(), (t) => reach[t])].push(...islet);
  });
  return territories;
}

interface Lane {
  a: number;
  b: number;
  ends: [Point, Point];
  length: number;
}

/** Sea lanes that make every territory reachable, plus shortcuts across open water. */
function chartLanes(
  grid: HexGrid,
  territories: number[][],
  owner: Int16Array,
  borders: Map<string, number>,
  seaRoutes: SeaRoutes,
): Lane[] {
  const coast = territories.flat().filter((cell) => grid.neighbors(cell).some((n) => owner[n] === WATER));
  const crossings = new Map<number, Lane>();
  coast.forEach((from, i) => {
    for (let j = i + 1; j < coast.length; j += 1) {
      const [a, b] = [owner[from], owner[coast[j]]];
      if (a === b) continue;
      // Coast cells are grouped by territory, so a < b always holds here.
      const key = a * territories.length + b;
      const ends: [Point, Point] = [grid.centers[from], grid.centers[coast[j]]];
      const length = distance(...ends);
      const known = crossings.get(key);
      if (!known) crossings.set(key, { a, b, ends, length });
      else if (length < known.length) [known.ends, known.length] = [ends, length];
    }
  });
  const candidates = [...crossings.values()]
    .filter(({ a, b }) => !borders.has(pairKey(a, b)))
    .sort((p, q) => p.length - q.length);

  const links: Set<number>[] = territories.map(() => new Set());
  const group = territories.map((_, i) => i);
  const link = (a: number, b: number) => {
    links[a].add(b);
    links[b].add(a);
    const [keep, drop] = [group[a], group[b]];
    group.forEach((g, i) => {
      if (g === drop) group[i] = keep;
    });
  };
  for (const key of borders.keys()) {
    const [a, b] = key.split('|').map(Number);
    link(a, b);
  }

  const lanes: Lane[] = [];
  const laneCount = territories.map(() => 0);
  const open = (lane: Lane) => {
    link(lane.a, lane.b);
    lanes.push(lane);
    laneCount[lane.a] += 1;
    laneCount[lane.b] += 1;
  };
  for (const lane of candidates) if (group[lane.a] !== group[lane.b]) open(lane);

  const overOpenWater = ({ a, b, ends: [from, to], length }: Lane) => {
    const steps = Math.ceil(length / HEX);
    return Array.from({ length: steps }, (_, i) => i / steps).every((t) => {
      const at = owner[grid.cellAt({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t })];
      return at === WATER || at === a || at === b;
    });
  };
  let extra = Math.ceil(territories.length * { few: 0, normal: 0.12, many: 0.3 }[seaRoutes]);
  for (const lane of candidates) {
    if (extra === 0 || lane.length > grid.width * 0.25) break;
    const alreadyClose = links[lane.a].has(lane.b) || [...links[lane.a]].some((n) => links[lane.b].has(n));
    if (alreadyClose || laneCount[lane.a] > 2 || laneCount[lane.b] > 2 || !overOpenWater(lane)) continue;
    open(lane);
    extra -= 1;
  }
  return lanes;
}

/** Merges the smallest group into its smallest neighbour until only `regions` are left. */
function formRegions(count: number, regions: number, borders: Map<string, number>, lanes: Lane[]): number[][] {
  let groups = Array.from({ length: count }, (_, i) => [i]);
  for (;;) {
    const smallest = minBy(groups, (group) => group.length);
    if (groups.length <= regions && smallest.length >= 2) return groups;
    const others = groups.filter((group) => group !== smallest);
    const contact = (group: number[]) =>
      group.reduce((sum, a) => sum + smallest.reduce((s, b) => s + (borders.get(pairKey(a, b)) ?? 0), 0), 0);
    const byLand = others.filter((group) => contact(group) > 0);
    const bySea = others.filter((group) =>
      lanes.some(({ a, b }) => (smallest.includes(a) && group.includes(b)) || (smallest.includes(b) && group.includes(a))),
    );
    const partner = minBy(byLand.length > 0 ? byLand : bySea, (group) => group.length - contact(group) / 1000);
    groups = [...others.filter((group) => group !== partner), [...partner, ...smallest]];
  }
}

const NAME_STARTS = 'Al Ar Bel Bor Cal Cor Dal Dor El Er Fal Gal Gor Hal Hel Il Is Kal Kor Lan Lor Mar Mor Nar Nor Or Os Pel Ral Ros Sal Sar Tal Tor Ul Val Var Vel Wes Yar Zan Zor'.split(' ');
const NAME_ENDS = 'adia amar ania aria athia avia dor dova en enia eth gard grad holm ia land mark mere mond nia oria os ovar ria stan th thia tova una und ur vale via wick'.split(' ');

function createNamer(random: Random): () => string {
  const used = new Set<string>();
  const pick = (list: string[]) => list[Math.floor(random() * list.length)];
  return () => {
    for (;;) {
      const name = pick(NAME_STARTS) + pick(NAME_ENDS);
      if (!used.has(name)) {
        used.add(name);
        return name;
      }
    }
  };
}

const REGION_COLORS = [
  '#60a5fa', '#34d399', '#a78bfa', '#fbbf24', '#f87171', '#22d3ee', '#f472b6', '#a3e635', '#fb923c', '#cbd5e1',
];

/** Corner loops around a set of cells. Three cells meet at a corner, so each loop is unambiguous. */
function traceRings(grid: HexGrid, cells: number[]): number[][] {
  const inside = new Set(cells);
  const next = new Map<number, number>();
  for (const cell of cells) {
    grid.neighbors(cell).forEach((neighbor, i) => {
      if (!inside.has(neighbor)) next.set(grid.corner(cell, i), grid.corner(cell, i + 1));
    });
  }
  const rings: number[][] = [];
  for (const start of next.keys()) {
    const ring: number[] = [];
    for (let corner: number | undefined = start; corner !== undefined && next.has(corner); ) {
      ring.push(corner);
      const following: number = next.get(corner)!;
      next.delete(corner);
      corner = following;
    }
    if (ring.length > 0) rings.push(ring);
  }
  return rings;
}

/** Final corner positions: shaken loose from the grid, then relaxed along the borders. */
function drawCorners(grid: HexGrid, rings: number[][], random: Random): Map<number, Point> {
  const linked = new Map<number, Set<number>>();
  for (const ring of rings) {
    ring.forEach((corner, i) => {
      const next = ring[(i + 1) % ring.length];
      for (const [from, to] of [[corner, next], [next, corner]]) {
        if (!linked.has(from)) linked.set(from, new Set());
        linked.get(from)!.add(to);
      }
    });
  }
  let points = new Map<number, Point>();
  for (const corner of linked.keys()) {
    const p = grid.cornerPoint(corner);
    points.set(corner, { x: p.x + (random() - 0.5) * HEX * 1.4, y: p.y + (random() - 0.5) * HEX * 1.4 });
  }
  for (let pass = 0; pass < 2; pass += 1) {
    const relaxed = new Map<number, Point>();
    for (const [corner, around] of linked) {
      const p = points.get(corner)!;
      const near = [...around].map((c) => points.get(c)!);
      relaxed.set(corner, {
        x: (p.x + near.reduce((sum, q) => sum + q.x, 0) / near.length) / 2,
        y: (p.y + near.reduce((sum, q) => sum + q.y, 0) / near.length) / 2,
      });
    }
    points = relaxed;
  }
  return points;
}

/** Centre of the largest label-shaped box that fits inside the outline. */
function labelSpot(grid: HexGrid, cells: number[], outline: Point[], name: string): Point {
  const [halfWidth, halfHeight] = [name.length * 3.1, 13];
  const best = minBy(cells, (cell) => {
    const c = grid.centers[cell];
    let room = Infinity;
    for (const p of outline) {
      room = Math.min(room, Math.max(Math.abs(p.x - c.x) / halfWidth, Math.abs(p.y - c.y) / halfHeight));
    }
    return -room;
  });
  return { x: Math.round(grid.centers[best].x), y: Math.round(grid.centers[best].y) };
}

export interface RandomMap {
  map: MapDefinition;
  polygons: PolygonData;
}

export function generateRandomMap(config: RandomMapConfig): RandomMap {
  const source = { rngState: Math.imul(config.seed, 2654435761) >>> 0 };
  const random: Random = () => nextRandom(source);

  // Many territories on little land would be too small to label, so the map grows instead.
  const landArea = (1080 * 700 * (100 - config.water)) / 100;
  const scale = Math.max(1, Math.sqrt((config.territories * 4200) / landArea));
  const grid = new HexGrid(Math.round(1080 * scale), Math.round(700 * scale));

  const territories = settle(grid, raiseLand(grid, config, random), config, random);
  const owner = new Int16Array(grid.cells.length).fill(WATER);
  territories.forEach((cells, t) => cells.forEach((cell) => (owner[cell] = t)));

  const borders = new Map<string, number>();
  const borderEdges = new Map<string, [number, number][]>();
  for (const cell of territories.flat()) {
    grid.neighbors(cell).forEach((neighbor, i) => {
      const [a, b] = [owner[cell], owner[neighbor]];
      if (b === WATER || a >= b) return;
      const key = pairKey(a, b);
      borders.set(key, (borders.get(key) ?? 0) + 1);
      borderEdges.set(key, [...(borderEdges.get(key) ?? []), [grid.corner(cell, i), grid.corner(cell, i + 1)]]);
    });
  }
  const lanes = chartLanes(grid, territories, owner, borders, config.seaRoutes);
  const regions = formRegions(territories.length, config.regions, borders, lanes);

  const pairs = [...[...borders.keys()].map((key) => key.split('|').map(Number)), ...lanes.map(({ a, b }) => [a, b])];
  const neighbors = territories.map((_, t) => pairs.filter((p) => p.includes(t)).map(([a, b]) => (a === t ? b : a)));
  const regionOf = territories.map((_, t) => regions.findIndex((members) => members.includes(t)));

  const name = createNamer(random);
  const worldName = name();
  const continents: ContinentDefinition[] = regions.map((members, r) => {
    const gateways = members.filter((t) => neighbors[t].some((n) => regionOf[n] !== r)).length;
    return {
      id: `region-${r + 1}`,
      name: name(),
      // Close to the hand-made maps: big regions with many gateways are harder to hold.
      bonus: Math.max(1, Math.round(members.length * 0.42 + gateways * 0.4)),
      color: REGION_COLORS[r],
    };
  });

  const rings = territories.map((cells) => traceRings(grid, cells));
  const corners = drawCorners(grid, rings.flat(), random);
  const outline = (ring: number[]) => ring.map((corner) => corners.get(corner)!);
  const id = (t: number) => `territory-${t + 1}`;

  const definitions: TerritoryDefinition[] = territories.map((cells, t) => {
    const label = name();
    return {
      id: id(t),
      name: label,
      continent: continents[regionOf[t]].id,
      ...labelSpot(grid, cells, rings[t].flatMap(outline), label),
      neighbors: neighbors[t].map(id),
    };
  });

  return {
    map: {
      id: randomMapId(config),
      name: worldName,
      description: `A generated world of ${territories.length} territories.`,
      width: grid.width,
      height: grid.height,
      continents,
      territories: definitions,
    },
    polygons: {
      shapes: Object.fromEntries(rings.map((loops, t) => [id(t), loops.map((ring) => `${line(outline(ring))}Z`).join('')])),
      seaLanes: lanes.map(({ a, b, ends }) => ({ a: id(a), b: id(b), path: line(ends) })),
      continentBorders: [...borderEdges]
        .filter(([key]) => {
          const [a, b] = key.split('|').map(Number);
          return regionOf[a] !== regionOf[b];
        })
        .flatMap(([, edges]) => edges.map((edge) => line(outline(edge))))
        .join(''),
      scenery: '',
      graticule: [
        ...Array.from({ length: Math.floor(grid.width / 90) }, (_, i) => `M${(i + 1) * 90},0V${grid.height}`),
        ...Array.from({ length: Math.floor(grid.height / 90) }, (_, i) => `M0,${(i + 1) * 90}H${grid.width}`),
      ].join(''),
    },
  };
}
