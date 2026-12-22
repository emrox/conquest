export interface Point {
  x: number;
  y: number;
}

/** Everything the board draws for a map. All strings are SVG path data in its viewBox. */
export interface PolygonData {
  shapes: Record<string, string>;
  seaLanes: { a: string; b: string; path: string }[];
  continentBorders: string;
  /** Land that belongs to no territory. */
  scenery: string;
  /** Mountain symbols on impassable land. */
  peaks?: string;
  /** Meridians and parallels. */
  graticule: string;
}

const tenths = (value: number) => Math.round(value * 10);

/**
 * SVG path data with relative steps, about 40% smaller than absolute coordinates.
 * Points are rounded before the steps are taken, so shared borders stay identical.
 */
export function line(points: Point[]): string {
  let [px, py] = [0, 0];
  const steps = points.map((p, i) => {
    const [x, y] = [tenths(p.x), tenths(p.y)];
    const step = `${(x - px) / 10},${(y - py) / 10}`;
    [px, py] = [x, y];
    return (i === 0 ? 'M' : i === 1 ? 'l' : ' ') + step;
  });
  return steps.join('');
}
