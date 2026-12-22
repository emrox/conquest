/**
 * Dev-time generator for the territory outlines in `src/game/maps/polygons.ts`.
 *
 * Builds every territory out of real provinces (Natural Earth 1:10m, public
 * domain), projects them into the map's viewBox, and lets mapshaper dissolve and
 * simplify them topologically so neighbouring territories keep one shared border.
 *
 * It fails when the drawing and the rules disagree: two territories that touch on
 * the map must be neighbours, and neighbours that do not touch get a sea lane.
 *
 * Run from the repo root (downloads ~40 MB once into node_modules/.cache):
 *   npx esbuild scripts/generate-map-polygons.ts --bundle --platform=node \
 *     --format=esm --outfile=node_modules/.cache/generate-map-polygons.mjs --log-level=error \
 *     && node node_modules/.cache/generate-map-polygons.mjs
 */

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { MAPS } from '../src/game/maps';
import type { MapDefinition } from '../src/game/types';

const SOURCE_URL =
  'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_10m_admin_1_states_provinces_lakes.geojson';
const CACHE = 'node_modules/.cache/conquest-maps';
const MAPSHAPER = 'mapshaper@0.8.25';

/** Land inside the frame that belongs to no territory; drawn as scenery. */
const SCENERY = '_scenery';

interface Point {
  x: number;
  y: number;
}

type Ring = [number, number][];
type Project = (lon: number, lat: number) => Point;

interface Province {
  properties: { iso_3166_2: string; geonunit: string; adm0_a3: string };
  geometry: { type: 'Polygon'; coordinates: Ring[] } | { type: 'MultiPolygon'; coordinates: Ring[][] };
}

interface MapSource {
  project: Project;
  /**
   * Territory id -> space separated province codes (`RU-PSK`), country codes
   * (`FRA`) or UK nations (`Scotland`). The most specific match wins.
   */
  regions: Record<string, string>;
  /** Codes left off the map entirely. */
  omit: string;
  scenery: boolean;
  /** Degrees between grid lines, and the lon/lat box they cover. */
  graticule: { step: number; lon: [number, number]; lat: [number, number] };
  /** Islands smaller than this many square viewBox units are dropped. */
  minIsland: number;
  /** Water waypoints (lon, lat) for lanes whose straight line would cross land. */
  laneVia?: Record<string, [number, number][]>;
  /** Lanes that leave one side of the map and come back on the other. */
  wrapLanes?: string[];
}

const rad = (degrees: number) => (degrees * Math.PI) / 180;

/**
 * Gall stereographic, with Europe magnified the way printed strategy boards do
 * it: seven territories have to fit where the true scale leaves room for two.
 */
const projectWorld: Project = (lon, lat) => {
  const x = 10 + (lon + 170) * 2.94;
  const y = 424 - 1.7071 * Math.tan(rad(lat) / 2) * 276;
  const center = { x: 557, y: 217 };
  const dx = x - center.x;
  const dy = y - center.y;
  const pull = 0.88 * Math.exp(-(dx * dx) / (2 * 95 * 95) - (dy * dy) / (2 * 75 * 75));
  return { x: x + dx * pull, y: y + dy * pull };
};

/** Lambert conformal conic centred on Central Europe. */
const projectEurope: Project = (lon, lat) => {
  const [phi1, phi2, phi0, lon0] = [rad(43), rad(60), rad(50), 17];
  const t = (phi: number) => Math.tan(Math.PI / 4 + phi / 2);
  const n = Math.log(Math.cos(phi1) / Math.cos(phi2)) / Math.log(t(phi2) / t(phi1));
  const f = (Math.cos(phi1) * t(phi1) ** n) / n;
  const rho = f / t(rad(lat)) ** n;
  const theta = n * rad(lon - lon0);
  const scale = 1160;
  return {
    x: 446 + scale * rho * Math.sin(theta),
    y: 392 - scale * (f / t(phi0) ** n - rho * Math.cos(theta)),
  };
};

const SOURCES: Record<string, MapSource> = {
  world: {
    project: projectWorld,
    regions: {
      alaska: 'US-AK',
      'northwest-territory': 'CA-YT CA-NT CA-NU',
      greenland: 'GRL',
      alberta: 'CA-BC CA-AB CA-SK',
      ontario: 'CA-MB CA-ON',
      quebec: 'CA-QC CA-NB CA-NL CA-NS CA-PE',
      'western-us': 'US-WA US-OR US-CA US-NV US-ID US-MT US-WY US-UT US-AZ US-CO US-NM US-ND US-SD US-NE US-KS',
      'eastern-us': 'USA',
      'central-america': 'MEX GTM BLZ SLV HND NIC CRI PAN CUB JAM HTI DOM PRI BHS USG',
      venezuela: 'VEN COL GUY SUR FR-GF TTO',
      peru: 'PER ECU BOL',
      brazil: 'BRA',
      argentina: 'ARG CHL URY PRY FLK',
      iceland: 'ISL',
      scandinavia: 'NOR SWE FIN ALD',
      'great-britain': 'GBR IRL IMN',
      'northern-europe': 'DEU DNK NLD BEL LUX CHE LIE AUT CZE SVK POL HUN',
      'western-europe': 'FRA ESP PRT AND MCO GIB',
      'southern-europe': 'ITA SMR VAT MLT SVN HRV BIH SRB MNE KOS MKD ALB GRC BGR ROU',
      ukraine: `UKR UA-43 UA-40 BLR MDA EST LVA LTU RUS`,
      'north-africa': 'MAR SAH DZA TUN MRT MLI NER TCD SEN GMB GNB GIN SLE LBR CIV GHA TGO BEN BFA NGA ES-CE ES-ML',
      egypt: 'EGY LBY',
      'east-africa': 'SDN SDS ERI DJI ETH SOM SOL KEN UGA RWA BDI TZA',
      congo: 'COD COG GAB GNQ CMR CAF',
      'south-africa': 'ZAF NAM BWA ZWE ZMB MWI MOZ AGO LSO SWZ',
      madagascar: 'MDG',
      ural: 'RU-KO RU-PER RU-SVE RU-CHE RU-BA RU-KGN RU-TYU RU-KHM RU-YAN RU-OMS RU-NVS RU-TOM RU-ALT RU-NEN RU-ORE KZ-VOS',
      siberia: 'RU-KYA RU-KEM RU-KK RU-TY RU-AL',
      yakutsk: 'RU-SA',
      kamchatka: 'RU-KAM RU-MAG RU-CHU RU-KHA RU-PRI RU-AMU RU-YEV RU-SAK',
      irkutsk: 'RU-IRK RU-BU RU-ZAB',
      mongolia: 'MNG CN-NM CN-HL CN-JL CN-LN PRK KOR',
      japan: 'JPN',
      afghanistan: 'AFG KAZ KAB UZB TKM KGZ TJK',
      china: 'CHN HKG MAC TWN MN-071 MN-043 MN-046',
      'middle-east': 'TUR CYP CYN ESB WSB SYR LBN ISR PSX JOR IRQ IRN SAU KWT BHR QAT ARE OMN YEM GEO ARM AZE',
      india: 'IND PAK NPL BTN BGD LKA KAS',
      siam: 'MMR THA LAO KHM VNM MY-01 MY-02 MY-03 MY-04 MY-05 MY-06 MY-07 MY-08 MY-09 MY-10 MY-11 MY-14 MY-16 SGP',
      indonesia: 'IDN MYS BRN TLS PHL',
      'new-guinea': 'PNG ID-PA ID-PB SLB',
      'western-australia': 'AU-WA AU-NT AU-SA',
      'eastern-australia': 'AUS NZL',
    },
    omit: 'ATA NO-21 NO-X01~ ES-TF ES-GC FR-RE FR-YT FR-MQ FR-GP PT-20 PT-30 US-HI AU-X03~ NL-BQ1 NL-BQ2 NL-BQ3 TR-22 TR-39 TR-59 TR-34',
    scenery: false,
    graticule: { step: 15, lon: [-180, 195], lat: [-75, 84] },
    minIsland: 7,
    laneVia: { 'greenland|ontario': [[-82, 60], [-76, 62.6], [-66, 60.6]] },
    wrapLanes: ['alaska|kamchatka'],
  },
  europe: {
    project: projectEurope,
    regions: {
      ireland: 'IRL Northern_Ireland',
      scotland: 'Scotland',
      england: 'GBR IMN',
      portugal: 'PRT',
      spain: 'ESP AND GIB',
      france: 'FRA MCO',
      'low-countries': 'NLD BEL LUX',
      germany: 'DEU',
      switzerland: 'CHE LIE',
      denmark: 'DNK',
      norway: 'NOR',
      sweden: 'SWE',
      finland: 'FIN ALD',
      poland: 'POL',
      czechoslovakia: 'CZE SVK',
      austria: 'AUT',
      hungary: 'HUN',
      romania: 'ROU MDA',
      italy: 'ITA SMR VAT MLT',
      yugoslavia: 'SVN HRV BIH SRB MNE KOS MKD',
      greece: 'GRC ALB',
      bulgaria: 'BGR',
      'baltic-states': 'EST LVA LTU RU-KGD',
      belarus: 'BLR',
      ukraine: 'UKR UA-43 UA-40',
      'western-russia': 'RUS',
      moscow: 'RU-SMO RU-BRY RU-KLU RU-MOW RU-MOS RU-TUL RU-ORL RU-KRS RU-TVE RU-LIP RU-RYA RU-VLA',
    },
    omit: 'ISL FRO NO-21 NO-X01~ ES-TF ES-GC ES-CE ES-ML PT-20 PT-30 FR-GF FR-RE FR-YT FR-MQ FR-GP NL-BQ1 NL-BQ2 NL-BQ3',
    scenery: true,
    graticule: { step: 5, lon: [-40, 75], lat: [25, 80] },
    minIsland: 9,
  },
};

const DISPLAY_PRECISION = 0.1;
const MIN_LANE = 13;

async function loadProvinces(): Promise<Province[]> {
  mkdirSync(CACHE, { recursive: true });
  const file = `${CACHE}/provinces-v5.1.2.geojson`;
  if (!existsSync(file)) {
    console.log(`Downloading ${SOURCE_URL}`);
    const response = await fetch(SOURCE_URL);
    if (!response.ok) throw new Error(`Download failed: HTTP ${response.status}`);
    writeFileSync(file, Buffer.from(await response.arrayBuffer()));
  }
  return JSON.parse(readFileSync(file, 'utf8')).features;
}

function codesOf(list: string): string[] {
  return list.split(/\s+/).filter(Boolean).map((code) => code.replace('_', ' '));
}

function polygonsOf(geometry: Province['geometry']): Ring[][] {
  return geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
}

/** Keeps Chukotka on the Asian side and the Aleutians on the American side. */
function unwrapDateline(polygon: Ring[], country: string): Ring[] {
  const lon = polygon[0][0][0];
  const shift = country === 'RUS' && lon < -100 ? 360 : country === 'USA' && lon > 100 ? -360 : 0;
  return shift === 0 ? polygon : polygon.map((ring) => ring.map(([x, y]) => [x + shift, y]));
}

function buildShapes(map: MapDefinition, source: MapSource, provinces: Province[]): Map<string, Ring[][]> {
  const territoryByCode = new Map<string, string | null>();
  for (const code of codesOf(source.omit)) territoryByCode.set(code, null);
  for (const [id, list] of Object.entries(source.regions)) {
    for (const code of codesOf(list)) {
      if (territoryByCode.has(code)) throw new Error(`[${map.name}] ${code} is assigned twice`);
      territoryByCode.set(code, id);
    }
  }

  const used = new Set<string>();
  const features = provinces.flatMap(({ properties, geometry }) => {
    const code = [properties.iso_3166_2, properties.geonunit, properties.adm0_a3].find((c) =>
      territoryByCode.has(c),
    );
    if (code) used.add(code);
    const territory = code ? territoryByCode.get(code) : source.scenery ? SCENERY : null;
    if (!territory || !geometry) return [];
    const coordinates = polygonsOf(geometry).map((polygon) =>
      unwrapDateline(polygon, properties.adm0_a3).map((ring) =>
        ring.map(([lon, lat]) => {
          const p = source.project(lon, Math.max(-85, Math.min(85, lat)));
          return [p.x, p.y];
        }),
      ),
    );
    return [{ type: 'Feature', properties: { territory }, geometry: { type: 'MultiPolygon', coordinates } }];
  });
  const unknown = [...territoryByCode.keys()].filter((code) => !used.has(code));
  if (unknown.length > 0) throw new Error(`[${map.name}] unknown codes: ${unknown.join(', ')}`);

  const input = `${CACHE}/${map.id}-in.json`;
  const output = `${CACHE}/${map.id}-out.json`;
  writeFileSync(input, JSON.stringify({ type: 'FeatureCollection', features }));
  execFileSync(
    'npx',
    [
      '-y', MAPSHAPER,
      '-i', input, 'snap',
      '-clip', `bbox=0,0,${map.width},${map.height}`,
      '-dissolve', 'territory',
      '-simplify', 'weighted', 'interval=1.1', 'keep-shapes',
      '-clean', 'gap-fill-area=2',
      '-filter-islands', `min-area=${source.minIsland}`, 'remove-empty',
      '-o', output, 'format=geojson', `precision=${DISPLAY_PRECISION}`, 'force',
    ],
    { stdio: ['ignore', 'ignore', 'inherit'] },
  );

  const shapes = new Map<string, Ring[][]>();
  for (const feature of JSON.parse(readFileSync(output, 'utf8')).features) {
    shapes.set(feature.properties.territory, polygonsOf(feature.geometry));
  }
  for (const territory of map.territories) {
    if (!shapes.has(territory.id)) throw new Error(`[${map.name}] ${territory.id} has no land`);
  }
  return shapes;
}

const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
const tenths = (value: number) => Math.round(value * 10);

/** Path data with relative steps, about 40% smaller than absolute coordinates. */
function line(points: Point[]): string {
  let [px, py] = [0, 0];
  const steps = points.map((p, i) => {
    const [x, y] = [tenths(p.x), tenths(p.y)];
    const step = `${(x - px) / 10},${(y - py) / 10}`;
    [px, py] = [x, y];
    return (i === 0 ? 'M' : i === 1 ? 'l' : ' ') + step;
  });
  return steps.join('');
}

function shapePath(polygons: Ring[][]): string {
  return polygons
    .flat()
    .map((ring) => `${line(ring.slice(0, -1).map(([x, y]) => ({ x, y })))}Z`)
    .join('');
}

/** Border segments shared by exactly two territories, grouped by pair. */
function sharedBorders(shapes: Map<string, Ring[][]>): Map<string, [Point, Point][]> {
  const ownerOf = new Map<string, string>();
  const borders = new Map<string, [Point, Point][]>();
  for (const [id, polygons] of shapes) {
    for (const ring of polygons.flat()) {
      for (let i = 1; i < ring.length; i += 1) {
        const key = pairKey(ring[i - 1].join(), ring[i].join());
        const other = ownerOf.get(key);
        if (other === undefined) {
          ownerOf.set(key, id);
        } else if (other !== id) {
          const pair = pairKey(id, other);
          const segment: [Point, Point] = [
            { x: ring[i - 1][0], y: ring[i - 1][1] },
            { x: ring[i][0], y: ring[i][1] },
          ];
          borders.set(pair, [...(borders.get(pair) ?? []), segment]);
        }
      }
    }
  }
  return borders;
}

/** Meridians and parallels, as curves the projection bends along with the land. */
function graticulePath({ project, graticule }: MapSource, map: MapDefinition): string {
  const { step, lon, lat } = graticule;
  const range = ([from, to]: [number, number], by: number) =>
    Array.from({ length: Math.floor((to - from) / by) + 1 }, (_, i) => from + i * by);
  const inFrame = (p: Point) => p.x > -40 && p.x < map.width + 40 && p.y > -40 && p.y < map.height + 40;
  const curves = [
    ...range(lon, step).map((x) => range(lat, 3).map((y) => project(x, y))),
    ...range(lat, step).map((y) => range(lon, 3).map((x) => project(x, y))),
  ];
  return curves
    .map((curve) => curve.filter(inFrame))
    .filter((curve) => curve.length > 1)
    .map(line)
    .join('');
}

function closestPoint(target: Point, polygons: Ring[][]): { point: Point; distance: number } {
  let best = { point: target, distance: Infinity };
  for (const [ring] of polygons) {
    for (const [x, y] of ring) {
      const distance = Math.hypot(x - target.x, y - target.y);
      if (distance < best.distance) best = { point: { x, y }, distance };
    }
  }
  return best;
}

function shortestCrossing(a: Ring[][], b: Ring[][]): [Point, Point] {
  let best: { ends: [Point, Point]; distance: number } | null = null;
  for (const [ring] of a) {
    for (const [x, y] of ring) {
      const { point, distance } = closestPoint({ x, y }, b);
      if (!best || distance < best.distance) best = { ends: [{ x, y }, point], distance };
    }
  }
  return best!.ends;
}

/** Narrow straits would hide the lane, so it reaches onto the shore at both ends. */
function widen([a, b]: [Point, Point]): [Point, Point] {
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const reach = Math.max(0, (MIN_LANE - length) / 2);
  const ux = ((b.x - a.x) / length) * reach;
  const uy = ((b.y - a.y) / length) * reach;
  return [{ x: a.x - ux, y: a.y - uy }, { x: b.x + ux, y: b.y + uy }];
}

function seaLane(pair: string, map: MapDefinition, source: MapSource, shapes: Map<string, Ring[][]>): string {
  const [a, b] = pair.split('|').map((id) => shapes.get(id)!);
  if (source.wrapLanes?.includes(pair)) {
    const west = closestPoint({ x: 0, y: 130 }, a).point;
    const east = closestPoint({ x: map.width, y: 130 }, b).point;
    return line([west, { x: 0, y: west.y }]) + line([east, { x: map.width, y: east.y }]);
  }
  const via = source.laneVia?.[pair]?.map(([lon, lat]) => source.project(lon, lat));
  if (!via) return line(widen(shortestCrossing(a, b)));
  const start = closestPoint(via[0], a).distance < closestPoint(via[0], b).distance ? a : b;
  const end = start === a ? b : a;
  return line([closestPoint(via[0], start).point, ...via, closestPoint(via[via.length - 1], end).point]);
}

function contains(polygons: Ring[][], p: Point): boolean {
  let inside = false;
  for (const ring of polygons.flat()) {
    for (let i = 1; i < ring.length; i += 1) {
      const [x1, y1] = ring[i - 1];
      const [x2, y2] = ring[i];
      if (y1 > p.y !== y2 > p.y && p.x < ((x2 - x1) * (p.y - y1)) / (y2 - y1) + x1) inside = !inside;
    }
  }
  return inside;
}

function generateMap(map: MapDefinition, provinces: Province[]): string {
  const source = SOURCES[map.id];
  if (!source) throw new Error(`No geography configured for map ${map.id}`);
  const shapes = buildShapes(map, source, provinces);
  const scenery = shapes.get(SCENERY) ?? [];
  shapes.delete(SCENERY);

  const borders = sharedBorders(shapes);
  const neighbours = new Set(map.territories.flatMap((t) => t.neighbors.map((n) => pairKey(t.id, n))));
  const problems: string[] = [];
  for (const [pair, segments] of borders) {
    const length = segments.reduce((sum, [p, q]) => sum + Math.hypot(p.x - q.x, p.y - q.y), 0);
    if (!neighbours.has(pair)) problems.push(`${pair} touch (${length.toFixed(1)}) but are not neighbours`);
    else if (length < 6) problems.push(`${pair} share a border too short to see (${length.toFixed(1)})`);
  }
  for (const t of map.territories) {
    if (!contains(shapes.get(t.id)!, t)) problems.push(`${t.id} label (${t.x}, ${t.y}) is off its land`);
  }

  const continentOf = new Map(map.territories.map((t) => [t.id, t.continent]));
  const continentBorders = [...borders]
    .filter(([pair]) => {
      const [a, b] = pair.split('|');
      return continentOf.get(a) !== continentOf.get(b);
    })
    .flatMap(([, segments]) => segments.map(line))
    .join('');

  const lanes = [...neighbours].filter((pair) => !borders.has(pair)).sort();
  console.log(`[${map.name}] ${shapes.size} territories, ${borders.size} land borders, ${lanes.length} sea lanes`);
  if (problems.length > 0) {
    console.error(problems.map((p) => `  - ${p}`).join('\n'));
    process.exitCode = 1;
  }

  const entries = map.territories.map((t) => `      '${t.id}': '${shapePath(shapes.get(t.id)!)}',`);
  const laneEntries = lanes.map((pair) => {
    const [a, b] = pair.split('|');
    return `      { a: '${a}', b: '${b}', path: '${seaLane(pair, map, source, shapes)}' },`;
  });
  return `  '${map.id}': {
    shapes: {
${entries.join('\n')}
    },
    seaLanes: [
${laneEntries.join('\n')}
    ],
    continentBorders: '${continentBorders}',
    scenery: '${shapePath(scenery)}',
    graticule: '${graticulePath(source, map)}',
  },`;
}

const provinces = await loadProvinces();
const sections = MAPS.map((map) => generateMap(map, provinces));

writeFileSync(
  'src/game/maps/polygons.ts',
  `// This file is generated by scripts/generate-map-polygons.ts. Do not edit by hand.
// Geography: Natural Earth (public domain), https://www.naturalearthdata.com

/** All strings are SVG path data in the map's viewBox. */
export interface PolygonData {
  shapes: Record<string, string>;
  seaLanes: { a: string; b: string; path: string }[];
  continentBorders: string;
  /** Land that belongs to no territory. */
  scenery: string;
  /** Meridians and parallels. */
  graticule: string;
}

export const MAP_POLYGONS: Record<string, PolygonData> = {
${sections.join('\n')}
};
`,
);
