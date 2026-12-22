import { CAPITAL_BONUS, getAttackTargets, getFreeMoveTargets } from '../game/engine';
import { getPolygons } from '../game/maps';
import type { Climate, GameState, MapDefinition } from '../game/types';
import type { UiState } from './types';
import { escapeHtml } from './dom';
import { CROWN } from './windows';

/** The class that colours sea, wasteland and ground for a map. The sea itself is the page background. */
export function climateClass(map: MapDefinition): string {
  return `climate-${map.climate ?? 'temperate'}`;
}

/** Land nobody owns yet. */
const NEUTRAL = '#aeb6c4';

/** A third of the way to white, for the selected territory. */
function lighten(color: string): string {
  const channels = [1, 3, 5].map((start) => parseInt(color.slice(start, start + 2), 16));
  return `rgb(${channels.map((channel) => Math.round(channel + (255 - channel) / 3)).join()})`;
}

function wrapLabel(name: string): string[] {
  const words = name.split(' ');
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if (!current) current = word;
    else if (current.length + 1 + word.length <= 13) current = `${current} ${word}`;
    else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  if (lines.length > 2) {
    return [lines[0], lines.slice(1).join(' ')];
  }
  return lines;
}

/** Small ground symbols per climate, tiled over the land. */
const TERRAIN: Record<Climate, string> = {
  temperate: '',
  ice: 'M5,3v6M2.4,4.5l5.2,3M7.6,4.5l-5.2,3M18,14v6M15.4,15.5l5.2,3M20.6,15.5l-5.2,3',
  desert: 'M1,7q3,-4 6,0t6,0M13,18q3,-4 6,0t6,0',
  jungle: 'M5,9v-3M2,6q3,-6 6,0zM18,20v-3M15,17q3,-6 6,0z',
};

function renderTerrain(map: MapDefinition): string {
  if (!TERRAIN[map.climate ?? 'temperate']) return '';
  return `<use href="#land-${map.id}" class="terrain-cover" fill="url(#terrain-${map.id})" />`;
}

/** Everything below the territories: shallow water, unplayable land and its mountains. */
function renderBackdrop(map: MapDefinition): string {
  const data = getPolygons(map.id);
  const land = `land-${map.id}`;
  const terrain = TERRAIN[map.climate ?? 'temperate'];
  return `
      <defs>
        ${terrain ? `<pattern id="terrain-${map.id}" width="26" height="22" patternUnits="userSpaceOnUse"><path class="terrain" d="${terrain}" /></pattern>` : ''}
        <path id="${land}" d="${Object.values(data.shapes).join('')}${data.scenery}" />
      </defs>
      <use href="#${land}" class="shallows outer" />
      <use href="#${land}" class="shallows inner" />
      <path class="scenery" d="${data.scenery}" />
      <path class="peaks" d="${data.peaks ?? ''}" />
  `;
}

/** Routes that leave the map run on across the open sea, so it is clear they come back on the other side. */
function renderOpenSeaRoutes(map: MapDefinition): string {
  const lanes = getPolygons(map.id).seaLanes.map((lane) => lane.path).join('');
  let path = '';
  for (const [, x, y, dx, dy] of lanes.matchAll(/M([-\d.]+),([-\d.]+)l([-\d.]+),([-\d.]+)/g)) {
    for (const [endX, endY] of [[Number(x), Number(y)], [Number(x) + Number(dx), Number(y) + Number(dy)]]) {
      if (endX < 1) path += `M${endX},${endY}h-900`;
      if (endX > map.width - 1) path += `M${endX},${endY}h900`;
    }
  }
  return `<path class="sea-lane" d="${path}" />`;
}

function renderSvg(map: MapDefinition, className: string, content: string): string {
  const frame = `M0,0H${map.width}V${map.height}H0z`;
  return `
    <svg class="${className}" viewBox="0 0 ${map.width} ${map.height}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${escapeHtml(map.name)} map">
      ${map.cropped ? `<clipPath id="frame-${map.id}"><path d="${frame}" /></clipPath><g clip-path="url(#frame-${map.id})">` : ''}
      ${renderBackdrop(map)}
      ${content}
      ${map.cropped ? `</g><path class="map-frame" d="${frame}" />` : ''}
    </svg>
  `;
}

export function renderBoardSvg(state: GameState, map: MapDefinition, ui: UiState): string {
  const data = getPolygons(map.id);
  const player = state.players[state.currentPlayerIndex];
  const humanTurn = player?.type === 'human' && state.phase !== 'gameover';

  const actionable = new Set<string>();
  const targets = new Set<string>();
  const selectedForDisplay = state.phase === 'freemove' ? ui.freeMoveFrom : ui.selectedId;

  if (humanTurn) {
    if (state.phase === 'placement') {
      const cap = state.options.maxArmiesPerTerritory;
      for (const territory of map.territories) {
        const t = state.territories[territory.id];
        if (t.owner !== player.id) continue;
        if (cap === null || t.armies < cap) actionable.add(territory.id);
      }
    } else if (state.phase === 'attack') {
      if (state.pendingOccupation) {
        targets.add(state.pendingOccupation.to);
      } else if (ui.selectedId) {
        for (const targetId of getAttackTargets(state, map, ui.selectedId)) targets.add(targetId);
      } else {
        for (const territory of map.territories) {
          const t = state.territories[territory.id];
          if (t.owner !== player.id || t.armies < 2) continue;
          if (getAttackTargets(state, map, territory.id).length > 0) actionable.add(territory.id);
        }
      }
    } else if (state.phase === 'freemove') {
      if (ui.freeMoveFrom) {
        for (const targetId of getFreeMoveTargets(state, map, ui.freeMoveFrom)) targets.add(targetId);
        if (ui.freeMoveTo) targets.add(ui.freeMoveTo);
      } else {
        for (const territory of map.territories) {
          const t = state.territories[territory.id];
          if (t.owner !== player.id || t.armies < 2) continue;
          if (getFreeMoveTargets(state, map, territory.id).length > 0) actionable.add(territory.id);
        }
      }
    }
  }

  const colorOf = (id: string): string => {
    const { owner } = state.territories[id];
    const color = owner !== null ? state.players[owner].color : NEUTRAL;
    return id === selectedForDisplay ? lighten(color) : color;
  };

  // Highlighted outlines are painted last so a neighbour cannot cover half of them, the selected one on top.
  const territoryShapes: string[] = [];
  const highlightedShapes: string[] = [];
  let selectedShape = '';
  for (const territory of map.territories) {
    const t = state.territories[territory.id];
    const owner = t.owner !== null ? state.players[t.owner] : null;
    const continent = map.continents.find((candidate) => candidate.id === territory.continent);
    const classes = ['territory'];
    if (selectedForDisplay === territory.id) classes.push('selected');
    if (actionable.has(territory.id)) classes.push('actionable');
    if (targets.has(territory.id)) classes.push('target');
    if (state.pendingOccupation?.to === territory.id) classes.push('pending-target');
    if (!owner) classes.push('neutral');
    if (ui.lastAttack?.from === territory.id) classes.push('hit-from');
    if (ui.lastAttack?.to === territory.id) classes.push('hit-to');

    const ownerText = owner ? `${owner.name} — ${t.armies} ${t.armies === 1 ? 'army' : 'armies'}` : 'Unclaimed';
    const capitalText = territory.capital ? ` · Capital (+${CAPITAL_BONUS} armies per turn)` : '';
    const tooltip = `${territory.name} · ${continent?.name ?? ''} · ${ownerText}${capitalText}`;
    const highlighted = actionable.has(territory.id) || targets.has(territory.id);
    const shape = `
      <g class="${classes.join(' ')}" data-action="territory" data-id="${territory.id}" style="--territory-color:${colorOf(territory.id)}">
        <title>${escapeHtml(tooltip)}</title>
        <path class="territory-shape" d="${data.shapes[territory.id]}" />
        ${selectedForDisplay === territory.id ? `<path class="selected-ring" d="${data.shapes[territory.id]}" />` : ''}
        ${targets.has(territory.id) ? `<path class="ants" d="${data.shapes[territory.id]}" />` : ''}
      </g>
    `;
    if (selectedForDisplay === territory.id) selectedShape = shape;
    else (highlighted ? highlightedShapes : territoryShapes).push(shape);
  }

  const lanes = data.seaLanes
    .map(({ a, b, path }) => {
      const open =
        (selectedForDisplay === a && targets.has(b)) || (selectedForDisplay === b && targets.has(a));
      return `<path class="sea-lane${open ? ' open' : ''}" d="${path}" />`;
    })
    .join('');

  const labels = map.territories
    .map((territory) => {
      const { armies } = state.territories[territory.id];
      const lines = wrapLabel(territory.name);
      const armyY = territory.y - (lines.length * 11 - 9) / 2;
      const nameLines = lines
        .map((line, index) => `<tspan x="${territory.x}" y="${armyY + 12 + index * 11}">${escapeHtml(line)}</tspan>`)
        .join('');
      return `
      <g class="territory-marker" data-action="territory" data-id="${territory.id}" style="--territory-color:${colorOf(territory.id)}">
        ${territory.capital ? `<path class="capital" transform="translate(${territory.x - 10 - String(armies).length * 4.5 - 6},${armyY - 11}) scale(0.72)" d="${CROWN}" />` : ''}
        <text class="army-count" x="${territory.x + (territory.capital ? 6 : 0)}" y="${armyY}" style="font-size:${armies >= 100 ? 13 : 16}px">${armies}</text>
        <text class="territory-label">${nameLines}</text>
      </g>
    `;
    })
    .join('');

  const coasts = map.continents
    .map((continent) => {
      const members = map.territories.filter((territory) => territory.continent === continent.id);
      return `<path class="continent-coast" stroke="${continent.color}" d="${members.map((t) => data.shapes[t.id]).join('')}" />`;
    })
    .join('');

  return renderSvg(
    map,
    'board-svg',
    `
      ${coasts}
      ${renderOpenSeaRoutes(map)}
      <g class="lane-layer">${lanes}</g>
      <g class="territory-layer">${territoryShapes.join('')}</g>
      <path class="continent-border" d="${data.continentBorders}" />
      <g class="territory-layer">${highlightedShapes.join('')}${selectedShape}</g>
      ${renderTerrain(map)}
      <g class="labels-layer">${labels}</g>`,
  );
}

function renderRegionShapes(map: MapDefinition): string {
  const data = getPolygons(map.id);
  const colors = new Map(map.continents.map((continent) => [continent.id, continent.color]));
  return map.territories
    .map((t) => `<path class="preview-shape" d="${data.shapes[t.id]}" fill="${colors.get(t.continent)}" />`)
    .join('');
}

/** The map before a game: coloured by region, with region names and bonuses written on the land. */
export function renderMapPreviewSvg(map: MapDefinition): string {
  const labels = map.continents
    .map((continent) => {
      const members = map.territories.filter((t) => t.continent === continent.id);
      const [x, y] = [0, 1].map((axis) => members.reduce((sum, t) => sum + [t.x, t.y][axis], 0) / members.length);
      const distance = (t: { x: number; y: number }) => (t.x - x) * (t.x - x) + (t.y - y) * (t.y - y);
      // The most central territory without a capital marker has a spot that is surely on land.
      const [spot] = [...members].sort((a, b) => Number(!!a.capital) - Number(!!b.capital) || distance(a) - distance(b));
      return `<text class="region-label" x="${spot.x}" y="${spot.y + 6}" style="--territory-color:${continent.color}">${escapeHtml(continent.name)} <tspan class="region-bonus">+${continent.bonus}</tspan></text>`;
    })
    .join('');
  const capitals = map.territories
    .filter((t) => t.capital)
    .map((t) => `<g class="capital-badge" transform="translate(${t.x},${t.y})"><circle r="13" /><path transform="translate(-7.7,-5.6) scale(0.7)" d="${CROWN}" /></g>`)
    .join('');
  return renderSvg(
    map,
    'map-preview',
    `
      ${renderOpenSeaRoutes(map)}
      <path class="sea-lane" d="${getPolygons(map.id).seaLanes.map((lane) => lane.path).join('')}" />
      ${renderRegionShapes(map)}
      ${renderTerrain(map)}
      ${capitals}
      ${labels}`,
  );
}

/** A tiny picture of the map for its taskbar button. */
export function renderMapThumb(map: MapDefinition): string {
  return `<svg class="map-thumb ${climateClass(map)}" viewBox="0 0 ${map.width} ${map.height}" aria-hidden="true"><path class="scenery" d="${getPolygons(map.id).scenery}" />${renderRegionShapes(map)}</svg>`;
}
