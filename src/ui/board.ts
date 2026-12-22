import { CAPITAL_BONUS, getAttackTargets, getFreeMoveTargets } from '../game/engine';
import { getPolygons } from '../game/maps';
import type { Climate, GameState, MapDefinition } from '../game/types';
import type { UiState } from './types';
import { escapeHtml } from './dom';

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

/** Everything below the territories: sea, grid, coastlines tinted per continent, unplayable land. */
function renderBackdrop(map: MapDefinition): string {
  const data = getPolygons(map.id);
  const land = `land-${map.id}`;
  const terrain = TERRAIN[map.climate ?? 'temperate'];
  const continentCoasts = map.continents
    .map((continent) => {
      const members = map.territories.filter((t) => t.continent === continent.id);
      return `<path class="continent-coast" stroke="${continent.color}" d="${members.map((t) => data.shapes[t.id]).join('')}" />`;
    })
    .join('');
  return `
      <defs>
        <radialGradient id="sea-${map.id}" cx="50%" cy="42%" r="75%">
          <stop class="sea-center" offset="0%" />
          <stop class="sea-rim" offset="100%" />
        </radialGradient>
        <clipPath id="frame-${map.id}"><rect width="${map.width}" height="${map.height}" rx="10" /></clipPath>
        ${terrain ? `<pattern id="terrain-${map.id}" width="26" height="22" patternUnits="userSpaceOnUse"><path class="terrain" d="${terrain}" /></pattern>` : ''}
        <path id="${land}" d="${Object.values(data.shapes).join('')}${data.scenery}" />
      </defs>
      <rect width="${map.width}" height="${map.height}" fill="url(#sea-${map.id})" />
      <path class="graticule" d="${data.graticule}" />
      <use href="#${land}" class="shallows" stroke-width="16" />
      <use href="#${land}" class="shallows" stroke-width="9" />
      ${continentCoasts}
      <path class="scenery" d="${data.scenery}" />
      <path class="peaks" d="${data.peaks ?? ''}" />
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

  // Highlighted outlines are painted last so a neighbour cannot cover half of them.
  const territoryShapes: string[] = [];
  const highlightedShapes: string[] = [];
  for (const territory of map.territories) {
    const t = state.territories[territory.id];
    const owner = t.owner !== null ? state.players[t.owner] : null;
    const color = owner ? owner.color : '#4b5a6d';
    const continent = map.continents.find((candidate) => candidate.id === territory.continent);
    const classes = ['territory'];
    if (selectedForDisplay === territory.id) classes.push('selected');
    if (actionable.has(territory.id)) classes.push('actionable');
    if (targets.has(territory.id)) classes.push('target');
    if (state.pendingOccupation?.to === territory.id) classes.push('pending-target');
    if (ui.freeMoveTo === territory.id) classes.push('target');
    if (!owner) classes.push('neutral');
    if (ui.lastAttack?.from === territory.id) classes.push('hit-from');
    if (ui.lastAttack?.to === territory.id) classes.push('hit-to');

    const ownerText = owner ? `${owner.name} — ${t.armies} ${t.armies === 1 ? 'army' : 'armies'}` : 'Unclaimed';
    const capitalText = territory.capital ? ` · Capital (+${CAPITAL_BONUS} armies per turn)` : '';
    const tooltip = `${territory.name} · ${continent?.name ?? ''} · ${ownerText}${capitalText}`;
    const highlighted = actionable.has(territory.id) || targets.has(territory.id) || selectedForDisplay === territory.id;

    (highlighted ? highlightedShapes : territoryShapes).push(`
      <g class="${classes.join(' ')}" data-action="territory" data-id="${territory.id}" style="--territory-color:${color}">
        <title>${escapeHtml(tooltip)}</title>
        <path class="territory-shape" d="${data.shapes[territory.id]}" />
      </g>
    `);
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
      <g class="territory-marker" data-action="territory" data-id="${territory.id}">
        <text class="army-count" x="${territory.x}" y="${armyY}" style="font-size:${armies >= 100 ? 12 : 15}px">${territory.capital ? '<tspan class="capital-star">★</tspan> ' : ''}${armies}</text>
        <text class="territory-label">${nameLines}</text>
      </g>
    `;
    })
    .join('');

  return `
    <svg class="board-svg climate-${map.climate ?? 'temperate'}" viewBox="0 0 ${map.width} ${map.height}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${escapeHtml(map.name)} campaign map">
      <g clip-path="url(#frame-${map.id})">
      ${renderBackdrop(map)}
      <g class="territory-layer">${territoryShapes.join('')}</g>
      <path class="continent-border" d="${data.continentBorders}" />
      <g class="territory-layer">${highlightedShapes.join('')}</g>
      ${renderTerrain(map)}
      <g class="lane-layer">${lanes}</g>
      <g class="labels-layer">${labels}</g>
      </g>
    </svg>
  `;
}

export function renderMapPreviewSvg(map: MapDefinition): string {
  const data = getPolygons(map.id);
  const colors = new Map(map.continents.map((continent) => [continent.id, continent.color]));
  const shapes = map.territories
    .map((t) => `<path class="preview-shape" d="${data.shapes[t.id]}" fill="${colors.get(t.continent)}" />`)
    .join('');
  return `
    <svg class="map-preview climate-${map.climate ?? 'temperate'}" viewBox="0 0 ${map.width} ${map.height}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      ${renderBackdrop(map)}
      ${shapes}
      ${renderTerrain(map)}
      <path class="preview-lane" d="${data.seaLanes.map((lane) => lane.path).join('')}" />
    </svg>
  `;
}
