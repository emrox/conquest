import { AI_STYLE_LABELS, ATTACK_SCORING_LABELS, objectiveLabel, PLACEMENT_LABELS } from '../game/config';
import {
  computeReinforcements,
  countArmies,
  countTerritories,
  getOwnedContinents,
} from '../game/engine';
import type { GameState, MapDefinition } from '../game/types';
import { escapeHtml } from './dom';
import type { UiState } from './types';

function renderStandingsTable(state: GameState, map: MapDefinition): string {
  const sorted = [...state.players].sort((a, b) => {
    const territoryDiff = countTerritories(state, map, b.id) - countTerritories(state, map, a.id);
    if (territoryDiff !== 0) return territoryDiff;
    return countArmies(state, map, b.id) - countArmies(state, map, a.id);
  });
  const rows = sorted
    .map((player) => {
      const territories = countTerritories(state, map, player.id);
      const armies = countArmies(state, map, player.id);
      const income = computeReinforcements(state, map, player.id);
      const regions = getOwnedContinents(state, map, player.id);
      return `
        <tr class="${player.alive ? '' : 'eliminated'}${player.id === state.currentPlayerIndex && state.phase !== 'gameover' ? ' current' : ''}">
          <td>
            <span class="table-player" style="--player-color:${player.color}">
              <span class="summary-dot"></span>
              <span>${escapeHtml(player.name)}</span>
              <span class="table-type">${player.type === 'ai' ? `${AI_STYLE_LABELS[player.style]} AI` : 'Human'}</span>
            </span>
          </td>
          <td class="num">${territories}</td>
          <td class="num">${armies}</td>
          <td class="num">+${income}</td>
          <td>${regions.length === 0 ? '<span class="muted">—</span>' : regions.map((region) => `<span class="mini-continent" style="--mini-color:${region.color}">${escapeHtml(region.name)}</span>`).join('')}</td>
        </tr>
      `;
    })
    .join('');

  return `
    <table class="standings-table">
      <thead>
        <tr>
          <th>Commander</th>
          <th class="num">Territories</th>
          <th class="num">Armies</th>
          <th class="num">Income</th>
          <th>Regions held</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
  `;
}

function renderHistoryChart(state: GameState, metric: 'armies' | 'territories'): string {
  if (state.history.length < 2) return '';
  const snapshots = state.history.slice(-30);
  const maxValue = Math.max(
    1,
    ...snapshots.flatMap((snapshot) => (metric === 'armies' ? snapshot.armies : snapshot.territories)),
  );
  const width = 520;
  const height = 150;
  const padLeft = 28;
  const padRight = 10;
  const padTop = 10;
  const padBottom = 22;
  const xFor = (index: number) =>
    padLeft + (index / Math.max(1, snapshots.length - 1)) * (width - padLeft - padRight);
  const yFor = (value: number) => padTop + (1 - value / maxValue) * (height - padTop - padBottom);

  const gridLines = [0, 0.5, 1]
    .map((fraction) => {
      const value = Math.round(maxValue * fraction);
      const y = yFor(value);
      return `
        <line class="chart-grid-line" x1="${padLeft}" y1="${y}" x2="${width - padRight}" y2="${y}" />
        <text class="chart-axis" x="${padLeft - 6}" y="${y + 3}" text-anchor="end">${value}</text>
      `;
    })
    .join('');

  const lines = state.players
    .map((player) => {
      const points = snapshots
        .map((snapshot, index) => {
          const value = metric === 'armies' ? snapshot.armies[player.id] ?? 0 : snapshot.territories[player.id] ?? 0;
          return `${xFor(index).toFixed(1)},${yFor(value).toFixed(1)}`;
        })
        .join(' ');
      return `<polyline class="chart-line" points="${points}" stroke="${player.color}" />`;
    })
    .join('');

  const legend = state.players
    .map(
      (player) =>
        `<span class="chart-legend-item"><span class="legend-dot" style="background:${player.color}"></span>${escapeHtml(player.name)}</span>`,
    )
    .join('');

  return `
    <div class="chart-card">
      <h3>${metric === 'armies' ? 'Armies over time' : 'Territories over time'}</h3>
      <svg class="history-chart" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" role="img" aria-label="${metric} chart">
        ${gridLines}
        ${lines}
      </svg>
      <div class="chart-legend">${legend}</div>
    </div>
  `;
}

function renderStatsModal(state: GameState, map: MapDefinition): string {
  const charts =
    state.history.length >= 2
      ? `<div class="chart-grid">${renderHistoryChart(state, 'armies')}${renderHistoryChart(state, 'territories')}</div>`
      : `<p class="hint">History graphs appear after the first completed turn.</p>`;
  return `
    <div class="modal-card modal-wide" role="dialog" aria-modal="true" aria-label="Standings">
      <div class="modal-head">
        <div>
          <div class="eyebrow">Campaign report</div>
          <h2>Standings</h2>
        </div>
        <button type="button" class="icon-btn" data-action="close-modal" aria-label="Close standings">×</button>
      </div>
      ${renderStandingsTable(state, map)}
      ${charts}
    </div>
  `;
}

function renderHelpModal(): string {
  return `
    <div class="modal-card modal-wide" role="dialog" aria-modal="true" aria-label="How to play">
      <div class="modal-head">
        <div>
          <div class="eyebrow">Field manual</div>
          <h2>How to Play</h2>
        </div>
        <button type="button" class="icon-btn" data-action="close-modal" aria-label="Close rules">×</button>
      </div>
      <div class="help-body">
        <section>
          <h3>Objective</h3>
          <p>Conquer the map, reach a set percentage of territories, or lead in armies or territories after the chosen number of rounds. A player with no territories is eliminated. The last commander standing always wins.</p>
        </section>
        <section>
          <h3>Each turn has three phases</h3>
          <ol>
            <li><strong>Placement.</strong> You receive <code>max(2, territories ÷ 3)</code> armies plus bonuses for every region you control entirely and <code>+2</code> for every capital (★) you hold. Click one of your territories, choose how many armies to send there, then deploy. You must deploy all reinforcements before attacking.</li>
            <li><strong>Attack.</strong> Click one of your territories with at least 2 armies, then click a bordering enemy territory. One battle is resolved per click. If you wipe out the defending armies, you choose how many armies to move into the captured territory (at least one, and at least one must remain behind).</li>
            <li><strong>Freemove.</strong> You may move armies once between two bordering territories you own, leaving at least one army in the origin. When free moves are disabled, your turn ends after the attack phase.</li>
          </ol>
        </section>
        <section>
          <h3>Attack scoring</h3>
          <ul>
            <li><strong>Even Chances.</strong> A coin-flip for each battle; an attacker must have at least as many armies as the defender to attack.</li>
            <li><strong>Weighted by Armies.</strong> Each battle favours whoever has more armies on the two territories involved.</li>
            <li><strong>Wildly Random.</strong> Every battle has an unpredictable chance of favouring either side.</li>
            <li><strong>Simulated Dice.</strong> Up to three attacking dice against up to two defending dice. Highest rolls are compared; ties favour the defender.</li>
            <li><strong>Pure Logic.</strong> Each battle costs both sides one army. An attacker needs at least two more armies than the defender.</li>
          </ul>
        </section>
        <section>
          <h3>Options and tips</h3>
          <ul>
            <li><strong>Partitioned placement</strong> starts each commander in a clustered region instead of scattering armies randomly.</li>
            <li><strong>Fair placement</strong> evens out income, regions within reach and capitals. Commanders who move later start with a few extra armies.</li>
            <li><strong>Random maps</strong> can have wasteland nobody can enter, capitals worth extra armies, and sea routes that leave one side of the map and return on the other.</li>
            <li><strong>Maximum armies per territory</strong> prevents huge stacks, while <strong>maximum new armies per turn</strong> slows runaway leaders.</li>
            <li>Watch your borders. An army sitting in the interior is only useful once it gets to the front, and freemoves move armies one border at a time.</li>
            <li>An enemy commander with one territory left is one conquest away from elimination.</li>
          </ul>
        </section>
        <p class="credits">Based on Conquest v2.1 by David Burns (1994). This browser edition preserves the classic risk-style rules and three-phase turn structure.</p>
      </div>
    </div>
  `;
}

function booleanLabel(value: string | number | null): string {
  return value === null ? 'No limit' : String(value);
}

function renderMenuModal(state: GameState, map: MapDefinition): string {
  const freeMoveLabel =
    state.options.freeMove === 'always'
      ? 'At end of turn'
      : state.options.freeMove === 'after-conquest'
        ? 'After a conquest'
        : 'Never';
  return `
    <div class="modal-card" role="dialog" aria-modal="true" aria-label="Campaign menu">
      <div class="modal-head">
        <div>
          <div class="eyebrow">${escapeHtml(map.name)} · ${map.territories.length} territories</div>
          <h2>Campaign Menu</h2>
        </div>
        <button type="button" class="icon-btn" data-action="close-modal" aria-label="Close menu">×</button>
      </div>
      <dl class="settings-list">
        <div><dt>Objective</dt><dd>${escapeHtml(objectiveLabel(state.options.objective))}</dd></div>
        <div><dt>Attack scoring</dt><dd>${escapeHtml(ATTACK_SCORING_LABELS[state.options.attackScoring])}</dd></div>
        <div><dt>Placement</dt><dd>${PLACEMENT_LABELS[state.options.placement]}</dd></div>
        <div><dt>Free move</dt><dd>${freeMoveLabel}</dd></div>
        <div><dt>Max armies / territory</dt><dd>${booleanLabel(state.options.maxArmiesPerTerritory)}</dd></div>
        <div><dt>Max new armies / turn</dt><dd>${booleanLabel(state.options.maxNewArmiesPerTurn)}</dd></div>
      </dl>
      <p class="hint">Progress is saved automatically in this browser. Returning to setup keeps this campaign resumable.</p>
      <div class="button-row">
        <button type="button" class="btn primary" data-action="close-modal">Resume Campaign</button>
        <button type="button" class="btn subtle" data-action="return-setup">Return to Setup</button>
      </div>
    </div>
  `;
}

function renderGameOverModal(state: GameState, map: MapDefinition): string {
  const winner = state.winnerId !== null ? state.players[state.winnerId] : null;
  return `
    <div class="modal-card modal-wide modal-gameover" role="dialog" aria-modal="true" aria-label="Campaign over">
      <div class="victory-banner" style="--winner-color:${winner?.color ?? '#f5c451'}">
        <div class="eyebrow">Campaign complete</div>
        <h2>${winner ? escapeHtml(winner.name) : 'No winner'} prevails</h2>
        <p>${state.winReason ? escapeHtml(state.winReason) : ''}</p>
      </div>
      <div class="gameover-body">
        ${renderStandingsTable(state, map)}
        ${state.history.length >= 2 ? `<div class="chart-grid single">${renderHistoryChart(state, 'territories')}</div>` : ''}
        <div class="button-row center">
          <button type="button" class="btn primary btn-lg" data-action="rematch">Rematch</button>
          <button type="button" class="btn secondary btn-lg" data-action="new-setup">New Setup</button>
        </div>
      </div>
    </div>
  `;
}

export function renderOverlay(state: GameState | null, map: MapDefinition | null, ui: UiState): string {
  if (state && map && state.phase === 'gameover') {
    return `<div class="modal-backdrop gameover-backdrop">${renderGameOverModal(state, map)}</div>`;
  }
  if (!ui.modal) return '';
  let content = '';
  if (ui.modal === 'help') content = renderHelpModal();
  else if (ui.modal === 'stats' && state && map) content = renderStatsModal(state, map);
  else if (ui.modal === 'menu' && state && map) content = renderMenuModal(state, map);
  if (!content) return '';
  return `<div class="modal-backdrop" data-action="modal-backdrop">${content}</div>`;
}
