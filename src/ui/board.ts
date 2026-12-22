import { getAttackTargets, getFreeMoveTargets } from '../game/engine';
import type { GameState, MapDefinition } from '../game/types';
import type { UiState } from './types';
import { escapeHtml } from './dom';

const hullCache = new WeakMap<MapDefinition, string>();
const previewCache = new WeakMap<MapDefinition, string>();

interface Point {
  x: number;
  y: number;
}

function cross(origin: Point, a: Point, b: Point): number {
  return (a.x - origin.x) * (b.y - origin.y) - (a.y - origin.y) * (b.x - origin.x);
}

function convexHull(points: Point[]): Point[] {
  if (points.length <= 1) return [...points];
  const sorted = [...points].sort((a, b) => (a.x === b.x ? a.y - b.y : a.x - b.x));
  const lower: Point[] = [];
  for (const point of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], point) <= 0) {
      lower.pop();
    }
    lower.push(point);
  }
  const upper: Point[] = [];
  for (let i = sorted.length - 1; i >= 0; i -= 1) {
    const point = sorted[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], point) <= 0) {
      upper.pop();
    }
    upper.push(point);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

function scaleHull(points: Point[], factor: number): Point[] {
  const center = points.reduce(
    (accumulator, point) => ({ x: accumulator.x + point.x / points.length, y: accumulator.y + point.y / points.length }),
    { x: 0, y: 0 },
  );
  return points.map((point) => ({
    x: center.x + (point.x - center.x) * factor,
    y: center.y + (point.y - center.y) * factor,
  }));
}

function extendSegment(a: Point, b: Point, extension: number): { a: Point; b: Point } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy) || 1;
  const ux = dx / length;
  const uy = dy / length;
  return {
    a: { x: a.x - ux * extension, y: a.y - uy * extension },
    b: { x: b.x + ux * extension, y: b.y + uy * extension },
  };
}

function renderContinentHulls(map: MapDefinition): string {
  const cached = hullCache.get(map);
  if (cached) return cached;

  const parts: string[] = [];
  for (const continent of map.continents) {
    const members = map.territories.filter((territory) => territory.continent === continent.id);
    const points = members.map((territory) => ({ x: territory.x, y: territory.y }));
    if (points.length === 0) continue;
    if (points.length === 1) {
      parts.push(
        `<circle class="continent-hull" cx="${points[0].x}" cy="${points[0].y}" r="54" style="fill:${continent.color};stroke:${continent.color}" />`,
      );
      continue;
    }
    if (points.length === 2) {
      const segment = extendSegment(points[0], points[1], 18);
      parts.push(
        `<line class="continent-hull-line" x1="${segment.a.x.toFixed(1)}" y1="${segment.a.y.toFixed(1)}" x2="${segment.b.x.toFixed(1)}" y2="${segment.b.y.toFixed(1)}" stroke="${continent.color}" />`,
      );
      continue;
    }
    const hull = scaleHull(convexHull(points), 1.16);
    const pointString = hull.map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(' ');
    parts.push(
      `<polygon class="continent-hull" points="${pointString}" style="fill:${continent.color};stroke:${continent.color}" />`,
    );
  }

  const result = `<g class="continent-layer">${parts.join('')}</g>`;
  hullCache.set(map, result);
  return result;
}

function renderLanes(map: MapDefinition): string {
  const seen = new Set<string>();
  const lines: string[] = [];
  const byId = new Map(map.territories.map((territory) => [territory.id, territory]));
  for (const territory of map.territories) {
    for (const neighborId of territory.neighbors) {
      const key = territory.id < neighborId ? `${territory.id}|${neighborId}` : `${neighborId}|${territory.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const neighbor = byId.get(neighborId);
      if (!neighbor) continue;
      const distance = Math.hypot(territory.x - neighbor.x, territory.y - neighbor.y);
      const isSea = distance > 235;
      lines.push(
        `<line class="lane${isSea ? ' sea-lane' : ''}" x1="${territory.x}" y1="${territory.y}" x2="${neighbor.x}" y2="${neighbor.y}" />`,
      );
    }
  }
  return `<g class="lane-layer">${lines.join('')}</g>`;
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

function renderLabelLines(name: string, x: number, y: number): string {
  const lines = wrapLabel(name);
  return lines
    .map((line, index) => {
      const lineY = y + index * 11;
      return `<tspan x="${x}" y="${lineY}">${escapeHtml(line)}</tspan>`;
    })
    .join('');
}

export function renderBoardSvg(state: GameState, map: MapDefinition, ui: UiState): string {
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

  const nodes: string[] = [];
  for (const territory of map.territories) {
    const t = state.territories[territory.id];
    const owner = t.owner !== null ? state.players[t.owner] : null;
    const color = owner ? owner.color : '#64748b';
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
    const tooltip = `${territory.name} · ${continent?.name ?? ''} · ${ownerText}`;
    const armyFontSize = t.armies >= 100 ? 11 : t.armies >= 10 ? 13 : 15;
    const labelY = territory.y + 38;

    nodes.push(`
      <g class="${classes.join(' ')}" data-action="territory" data-id="${territory.id}" style="--territory-color:${color}">
        <title>${escapeHtml(tooltip)}</title>
        <circle class="node-shadow" cx="${territory.x}" cy="${territory.y}" r="23" />
        <circle class="node-ring" cx="${territory.x}" cy="${territory.y}" r="23" />
        <circle class="node-gloss" cx="${territory.x - 7}" cy="${territory.y - 8}" r="6" />
        <text class="army-count" x="${territory.x}" y="${territory.y + 5}" style="font-size:${armyFontSize}px">${t.armies}</text>
        <text class="territory-label" x="${territory.x}" y="${labelY}">${renderLabelLines(territory.name, territory.x, labelY)}</text>
      </g>
    `);
  }

  return `
    <svg class="board-svg" viewBox="0 0 ${map.width} ${map.height}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${escapeHtml(map.name)} campaign map">
      <defs>
        <radialGradient id="board-glow" cx="50%" cy="45%" r="70%">
          <stop offset="0%" stop-color="#1e3a5f" stop-opacity="0.42" />
          <stop offset="100%" stop-color="#060c17" stop-opacity="0" />
        </radialGradient>
        <filter id="node-shadow-filter" x="-40%" y="-40%" width="180%" height="180%">
          <feDropShadow dx="0" dy="3" stdDeviation="3" flood-color="#000000" flood-opacity="0.55" />
        </filter>
      </defs>
      <rect x="0" y="0" width="${map.width}" height="${map.height}" fill="url(#board-glow)" />
      ${renderContinentHulls(map)}
      ${renderLanes(map)}
      <g class="territory-layer">${nodes.join('')}</g>
    </svg>
  `;
}

export function renderMapPreviewSvg(map: MapDefinition): string {
  const cached = previewCache.get(map);
  if (cached) return cached;
  const nodes = map.territories
    .map((territory) => {
      const continent = map.continents.find((candidate) => candidate.id === territory.continent);
      return `<circle class="preview-node" cx="${territory.x}" cy="${territory.y}" r="11" fill="${continent?.color ?? '#94a3b8'}" />`;
    })
    .join('');
  const result = `
    <svg class="map-preview" viewBox="0 0 ${map.width} ${map.height}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      ${renderContinentHulls(map)}
      ${renderLanes(map)}
      <g class="preview-nodes">${nodes}</g>
    </svg>
  `;
  previewCache.set(map, result);
  return result;
}
