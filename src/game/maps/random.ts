import { nextRandom } from '../rng';
import type { Climate, ContinentDefinition, MapDefinition, TerritoryDefinition } from '../types';
import { line, type Point, type PolygonData } from './path';

export type Landform = 'pangaea' | 'continents' | 'islands';
export type SeaRoutes = 'few' | 'normal' | 'many';
export type TerritorySize = 'even' | 'mixed';
export type Edges = 'closed' | 'wrap';

export interface RandomMapConfig {
  seed: number;
  territories: number;
  /** Share of the map covered by water, in percent. */
  water: number;
  regions: number;
  landform: Landform;
  seaRoutes: SeaRoutes;
  /** Share of the land nobody can enter, in percent. */
  wasteland: number;
  territorySize: TerritorySize;
  capitals: number;
  edges: Edges;
  climate: Climate;
}

export const RANDOM_MAP_LIMITS = {
  seed: { min: 1, max: 999999 },
  territories: { min: 12, max: 60 },
  water: { min: 20, max: 80 },
  regions: { min: 2, max: 10 },
  wasteland: { min: 0, max: 30 },
  capitals: { min: 0, max: 8 },
} as const;

/**
 * Bump when a change makes existing codes produce a different map. Saved games
 * hold only the code, so an old one is then rejected instead of silently redrawn.
 */
const VERSION = 'random1';
const CODE = new RegExp(
  `^${VERSION}-(\\d+)-(\\d+)-(\\d+)-(\\d+)-(pangaea|continents|islands)-(few|normal|many)` +
    '(?:-waste(\\d+))?(-mixed)?(?:-capitals(\\d+))?(-wrap)?(?:-(ice|desert|jungle))?$',
);

function clampTo(value: number, { min, max }: { min: number; max: number }): number {
  return Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : min;
}

/** Small maps have room for fewer regions and capitals. */
function clampToSize(value: number, limits: { min: number; max: number }, territories: number): number {
  return Math.min(clampTo(value, limits), Math.floor(territories / 3));
}

/**
 * The map id doubles as the full recipe: the same code always gives the same map.
 * Extras are only written when used, so codes from before they existed stay valid.
 */
export function randomMapId(config: RandomMapConfig): string {
  const territories = clampTo(config.territories, RANDOM_MAP_LIMITS.territories);
  const regions = clampToSize(config.regions, RANDOM_MAP_LIMITS.regions, territories);
  const capitals = clampToSize(config.capitals, RANDOM_MAP_LIMITS.capitals, territories);
  const wasteland = clampTo(config.wasteland, RANDOM_MAP_LIMITS.wasteland);
  const seed = clampTo(config.seed, RANDOM_MAP_LIMITS.seed);
  const water = clampTo(config.water, RANDOM_MAP_LIMITS.water);
  const extras = [
    wasteland > 0 && `waste${wasteland}`,
    config.territorySize === 'mixed' && 'mixed',
    capitals > 0 && `capitals${capitals}`,
    config.edges === 'wrap' && 'wrap',
    config.climate !== 'temperate' && config.climate,
  ].filter(Boolean);
  return [VERSION, seed, territories, water, regions, config.landform, config.seaRoutes, ...extras].join('-');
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
    wasteland: Number(match[7] ?? 0),
    territorySize: match[8] ? 'mixed' : 'even',
    capitals: Number(match[9] ?? 0),
    edges: match[10] ? 'wrap' : 'closed',
    climate: (match[11] as Climate | undefined) ?? 'temperate',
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
const WASTE = -2;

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

/**
 * Mountain ridges nobody can enter. A ridge is only kept if its land mass stays in
 * one piece with access to the sea, so it makes passes but never cuts anyone off.
 */
function raiseWasteland(grid: HexGrid, land: number[], percent: number, random: Random): Set<number> {
  const waste = new Set<number>();
  const goal = Math.round((land.length * percent) / 100);
  const isLand = new Set(land);
  const masses = connectedGroups(grid, land);

  const ridgeFrom = (start: number): Set<number> => {
    const ridge = new Set<number>();
    let at = grid.centers[start];
    let heading = { x: random() - 0.5, y: random() - 0.5 };
    for (let steps = 6 + Math.floor(random() * 14); steps > 0; steps -= 1) {
      const middle = grid.cellAt(at);
      if (!isLand.has(middle)) break;
      ridge.add(middle);
      for (const cell of grid.neighbors(middle)) {
        if (!isLand.has(cell)) continue;
        ridge.add(cell);
        if (random() < 0.45) for (const outer of grid.neighbors(cell)) if (isLand.has(outer)) ridge.add(outer);
      }
      const bend = (random() - 0.5) * 1.1;
      const turned = { x: heading.x - heading.y * bend, y: heading.y + heading.x * bend };
      const length = distance(turned, { x: 0, y: 0 }) || 1;
      heading = { x: turned.x / length, y: turned.y / length };
      at = { x: at.x + heading.x * HEX * 1.7, y: at.y + heading.y * HEX * 1.7 };
    }
    return ridge;
  };

  for (let attempt = 0; attempt < 90 && waste.size < goal; attempt += 1) {
    const start = land[Math.floor(random() * land.length)];
    const mass = masses.find((cells) => cells.includes(start))!;
    const ridge = ridgeFrom(start);
    const open = mass.filter((cell) => !waste.has(cell) && !ridge.has(cell));
    const [main = [], ...pockets] = connectedGroups(grid, open);
    const lost = pockets.flat();
    const reachesSea = main.some((cell) => grid.neighbors(cell).some((next) => !isLand.has(next)));
    if (lost.length > 30 || main.length < mass.length * 0.55 || !reachesSea) continue;
    for (const cell of [...ridge, ...lost]) waste.add(cell);
  }
  // Specks of rock would read as drawing errors, so they turn back into normal land.
  return new Set(connectedGroups(grid, waste).filter((group) => group.length >= 10).flat());
}

/** Mountain symbols, spread over the inside of the wasteland. */
function drawPeaks(grid: HexGrid, waste: Set<number>, random: Random): string {
  const peaks: Point[] = [];
  for (const cell of waste) {
    const at = grid.centers[cell];
    const inside = grid.neighbors(cell).every((next) => waste.has(next));
    if (inside && peaks.every((peak) => distance(peak, at) > 17)) peaks.push(at);
  }
  return peaks
    .map(({ x, y }) => {
      const size = 5 + random() * 3;
      return `${line([{ x: x - size, y: y + size * 0.6 }, { x, y: y - size * 0.8 }, { x: x + size, y: y + size * 0.6 }])}Z`;
    })
    .join('');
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

/**
 * Splits one land mass into `count` connected territories with ragged borders. They
 * come out similar in size, or very different when some spread faster than others.
 */
function splitMass(
  grid: HexGrid,
  mass: number[],
  count: number,
  size: TerritorySize,
  protectSmall: boolean,
  random: Random,
  noise: Noise,
): number[][] {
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

  const slowness = seeds.map(() => (size === 'mixed' ? 0.4 + random() * random() * 3 : 1));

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
          if (step !== undefined && !taken.has(next)) (queue[spent + Math.max(1, Math.round(step * slowness[part]))] ??= []).push([next, part]);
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
  // Every territory has to stay visible and clickable, so squeezed ones get to spread faster.
  const smallest = (mass.length / count) * 0.25;
  for (let retry = 0; protectSmall && retry < 25 && parts.some((part) => part.length < smallest); retry += 1) {
    parts.forEach((part, i) => {
      if (part.length < smallest) slowness[i] *= 0.6;
    });
    parts = grow();
  }
  return parts;
}

function settle(grid: HexGrid, land: number[], config: RandomMapConfig, random: Random): number[][] {
  const masses = connectedGroups(grid, land);
  const shares = shareOut(masses.map((mass) => mass.length), config.territories);
  const noise = createNoise(random, 45);
  // Plain maps go without, because codes published before this existed must not change.
  const protectSmall = config.territorySize === 'mixed' || config.wasteland > 0;
  const territories = masses.flatMap((mass, i) =>
    shares[i] > 0 ? splitMass(grid, mass, shares[i], config.territorySize, protectSmall, random, noise) : [],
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
  /** One line, or two for a lane that leaves the map and comes back on the other side. */
  parts: [Point, Point][];
  length: number;
}

/** Whether a line stays on water, apart from the shores of the two territories it joins. */
function isOpenWater(grid: HexGrid, owner: Int16Array, { a, b, parts }: Lane): boolean {
  return parts.every(([from, to]) => {
    const steps = Math.ceil(distance(from, to) / HEX);
    return Array.from({ length: steps }, (_, i) => i / steps).every((t) => {
      const at = owner[grid.cellAt({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t })];
      return at === WATER || at === a || at === b;
    });
  });
}

function coastCells(grid: HexGrid, territories: number[][], owner: Int16Array): number[] {
  return territories.flat().filter((cell) => grid.neighbors(cell).some((next) => owner[next] === WATER));
}

/** Sea lanes that make every territory reachable, plus shortcuts across open water. */
function chartLanes(
  grid: HexGrid,
  territories: number[][],
  owner: Int16Array,
  borders: Map<string, number>,
  seaRoutes: SeaRoutes,
): Lane[] {
  const coast = coastCells(grid, territories, owner);
  const crossings = new Map<number, Lane>();
  coast.forEach((from, i) => {
    for (let j = i + 1; j < coast.length; j += 1) {
      const [a, b] = [owner[from], owner[coast[j]]];
      if (a === b) continue;
      // Coast cells are grouped by territory, so a < b always holds here.
      const key = a * territories.length + b;
      const [start, end] = [grid.centers[from], grid.centers[coast[j]]];
      const length = distance(start, end);
      const known = crossings.get(key);
      if (!known) crossings.set(key, { a, b, parts: [[start, end]], length });
      else if (length < known.length) [known.parts, known.length] = [[[start, end]], length];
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
  // Lanes behind a mountain range are only used when nothing else connects two shores.
  const clear = candidates.filter((lane) => isOpenWater(grid, owner, lane));
  for (const lane of [...clear, ...candidates]) if (group[lane.a] !== group[lane.b]) open(lane);

  let extra = Math.ceil(territories.length * { few: 0, normal: 0.12, many: 0.3 }[seaRoutes]);
  for (const lane of clear) {
    if (extra === 0 || lane.length > grid.width * 0.25) break;
    const alreadyClose = links[lane.a].has(lane.b) || [...links[lane.a]].some((n) => links[lane.b].has(n));
    if (alreadyClose || laneCount[lane.a] > 2 || laneCount[lane.b] > 2) continue;
    open(lane);
    extra -= 1;
  }
  return lanes;
}

/** Lanes that leave the map on one side and come back on the other. */
function chartWrapLanes(grid: HexGrid, territories: number[][], owner: Int16Array, linked: Set<string>): Lane[] {
  const coast = coastCells(grid, territories, owner);
  const west = coast.filter((cell) => grid.centers[cell].x < grid.width * 0.35);
  const east = coast.filter((cell) => grid.centers[cell].x > grid.width * 0.65);
  const crossings = new Map<string, Lane>();
  for (const from of west) {
    for (const to of east) {
      const [a, b] = [owner[from], owner[to]];
      const [start, end] = [grid.centers[from], grid.centers[to]];
      const across = start.x + grid.width - end.x;
      const length = Math.sqrt(across * across + (end.y - start.y) * (end.y - start.y));
      const known = crossings.get(pairKey(a, b));
      if (a === b || linked.has(pairKey(a, b)) || (known && known.length <= length)) continue;
      const y = start.y + ((end.y - start.y) * start.x) / across;
      crossings.set(pairKey(a, b), { a, b, length, parts: [[start, { x: 0, y }], [end, { x: grid.width, y }]] });
    }
  }
  const lanes: Lane[] = [];
  const wanted = 1 + Math.floor(territories.length / 20);
  for (const lane of [...crossings.values()].sort((p, q) => p.length - q.length)) {
    if (lanes.length === wanted) break;
    const busy = lanes.some(({ a, b }) => [a, b].includes(lane.a) || [a, b].includes(lane.b));
    if (!busy && isOpenWater(grid, owner, lane)) lanes.push(lane);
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

/** Spreads the capitals out: each new one is the territory furthest from all others. */
function pickCapitals(spots: Point[], count: number, random: Random): Set<number> {
  const capitals = new Set<number>();
  if (count > 0) capitals.add(Math.floor(random() * spots.length));
  while (capitals.size < count) {
    capitals.add(
      minBy(spots.keys(), (t) => -Math.min(...[...capitals].map((c) => distance(spots[c], spots[t])))),
    );
  }
  return capitals;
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
  const scale = Math.max(1, Math.sqrt((config.territories * 4200 * 100) / (100 - config.wasteland) / landArea));
  const grid = new HexGrid(Math.round(1080 * scale), Math.round(700 * scale));

  const land = raiseLand(grid, config, random);
  const waste = config.wasteland > 0 ? raiseWasteland(grid, land, config.wasteland, random) : new Set<number>();
  const territories = settle(grid, land.filter((cell) => !waste.has(cell)), config, random);
  const owner = new Int16Array(grid.cells.length).fill(WATER);
  territories.forEach((cells, t) => cells.forEach((cell) => (owner[cell] = t)));
  for (const cell of waste) owner[cell] = WASTE;

  const borders = new Map<string, number>();
  const borderEdges = new Map<string, [number, number][]>();
  for (const cell of territories.flat()) {
    grid.neighbors(cell).forEach((neighbor, i) => {
      const [a, b] = [owner[cell], owner[neighbor]];
      if (b < 0 || a >= b) return;
      const key = pairKey(a, b);
      borders.set(key, (borders.get(key) ?? 0) + 1);
      borderEdges.set(key, [...(borderEdges.get(key) ?? []), [grid.corner(cell, i), grid.corner(cell, i + 1)]]);
    });
  }
  const lanes = chartLanes(grid, territories, owner, borders, config.seaRoutes);
  // Regions form before wrap lanes exist, so none is torn between both sides of the map.
  const regions = formRegions(territories.length, config.regions, borders, lanes);
  if (config.edges === 'wrap') {
    const linked = new Set([...borders.keys(), ...lanes.map(({ a, b }) => pairKey(a, b))]);
    lanes.push(...chartWrapLanes(grid, territories, owner, linked));
  }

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
  const wasteRings = traceRings(grid, [...waste]);
  const corners = drawCorners(grid, [...rings.flat(), ...wasteRings], random);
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

  const capitals = pickCapitals(definitions, config.capitals, random);
  for (const t of capitals) definitions[t].capital = true;

  return {
    map: {
      id: randomMapId(config),
      name: worldName,
      description: `A generated world of ${territories.length} territories.`,
      width: grid.width,
      height: grid.height,
      continents,
      territories: definitions,
      climate: config.climate,
    },
    polygons: {
      shapes: Object.fromEntries(rings.map((loops, t) => [id(t), loops.map((ring) => `${line(outline(ring))}Z`).join('')])),
      seaLanes: lanes.map(({ a, b, parts }) => ({ a: id(a), b: id(b), path: parts.map(line).join('') })),
      continentBorders: [...borderEdges]
        .filter(([key]) => {
          const [a, b] = key.split('|').map(Number);
          return regionOf[a] !== regionOf[b];
        })
        .flatMap(([, edges]) => edges.map((edge) => line(outline(edge))))
        .join(''),
      scenery: wasteRings.map((ring) => `${line(outline(ring))}Z`).join(''),
      peaks: waste.size > 0 ? drawPeaks(grid, waste, random) : '',
      graticule: [
        ...Array.from({ length: Math.floor(grid.width / 90) }, (_, i) => `M${(i + 1) * 90},0V${grid.height}`),
        ...Array.from({ length: Math.floor(grid.height / 90) }, (_, i) => `M0,${(i + 1) * 90}H${grid.width}`),
      ].join(''),
    },
  };
}
