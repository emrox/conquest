import { ATTACK_SCORING_LABELS, FREE_MOVE_LABELS, objectiveLabel, PLACEMENT_LABELS, playerKindLabel } from '../game/config';
import {
  computeReinforcements,
  countArmies,
  countTerritories,
  getOwnedContinents,
} from '../game/engine';
import type { GameState, MapDefinition } from '../game/types';
import { escapeHtml } from './dom';
import type { UiState } from './types';
import { renderCross } from './windows';

/** A window on top of everything else. Only the end of a campaign cannot be closed. */
function renderDialog(title: string, body: string, { wide = false, closable = true } = {}): string {
  return `
    <section class="window dialog${wide ? ' wide' : ''}" role="dialog" aria-modal="true" aria-label="${title}">
      <header class="title-bar">
        <h2>${title}</h2>
        ${closable ? `<button type="button" data-action="close-modal" aria-label="Close">${renderCross()}</button>` : ''}
      </header>
      <div class="window-body">${body}</div>
    </section>
  `;
}

function renderStandingsTable(state: GameState, map: MapDefinition): string {
  const sorted = [...state.players].sort((a, b) => {
    const territoryDiff = countTerritories(state, map, b.id) - countTerritories(state, map, a.id);
    if (territoryDiff !== 0) return territoryDiff;
    return countArmies(state, map, b.id) - countArmies(state, map, a.id);
  });
  const rows = sorted
    .map((player) => {
      const regions = getOwnedContinents(state, map, player.id);
      const current = player.id === state.currentPlayerIndex && state.phase !== 'gameover';
      return `
        <tr class="${current ? 'current' : ''}${player.alive ? '' : ' eliminated'}"${current ? ' aria-current="true"' : ''}>
          <th scope="row"><span class="swatch" style="background:${player.color}"></span>${escapeHtml(player.name)}<small>${player.alive ? playerKindLabel(player) : 'Eliminated'}</small></th>
          <td>${countTerritories(state, map, player.id)}</td>
          <td>${countArmies(state, map, player.id)}</td>
          <td>+${computeReinforcements(state, map, player.id)}</td>
          <td class="regions">${regions.length > 0 ? regions.map((region) => escapeHtml(region.name)).join(', ') : 'None'}</td>
        </tr>
      `;
    })
    .join('');

  return `
    <table class="data-table">
      <thead>
        <tr>
          <th scope="col">Commander</th>
          <th scope="col">Territories</th>
          <th scope="col">Armies</th>
          <th scope="col">Income</th>
          <th scope="col" class="regions">Regions held</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
  `;
}

function renderHistoryChart(state: GameState, metric: 'armies' | 'territories'): string {
  const snapshots = state.history.slice(-30);
  const maxValue = Math.max(
    1,
    ...snapshots.flatMap((snapshot) => (metric === 'armies' ? snapshot.armies : snapshot.territories)),
  );
  const width = 360;
  const height = 150;
  const padLeft = 32;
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
      return `<polyline class="chart-outline" points="${points}" /><polyline class="chart-line" points="${points}" stroke="${player.color}" />`;
    })
    .join('');

  const legend = state.players
    .map(
      (player) =>
        `<li><span class="swatch" style="background:${player.color}"></span>${escapeHtml(player.name)}</li>`,
    )
    .join('');

  return `
    <div>
      <h3>${metric === 'armies' ? 'Armies over time' : 'Territories over time'}</h3>
      <svg class="history-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="${metric} chart">
        ${gridLines}
        ${lines}
      </svg>
      <ul class="chart-legend">${legend}</ul>
    </div>
  `;
}

function renderCharts(state: GameState): string {
  return state.history.length >= 2
    ? `<div class="chart-grid">${renderHistoryChart(state, 'armies')}${renderHistoryChart(state, 'territories')}</div>`
    : '<p class="note">History graphs appear after the first completed turn.</p>';
}

function renderStatsModal(state: GameState, map: MapDefinition): string {
  return renderDialog('Standings', renderStandingsTable(state, map) + renderCharts(state), { wide: true });
}

function renderHelpModal(): string {
  return renderDialog(
    'How to play',
    `
      <div class="help-body">
        <section>
          <h3>Objective</h3>
          <p>Conquer the map, reach a set percentage of territories, or lead in armies or territories after the chosen number of rounds. A player with no territories is eliminated. The last commander standing always wins.</p>
        </section>
        <section>
          <h3>Each turn has three phases</h3>
          <ol>
            <li><strong>Placement.</strong> You receive <code>max(2, territories ÷ 3)</code> armies plus bonuses for every region you control entirely and <code>+2</code> for every capital you hold. Click one of your territories, choose how many armies to send there, then deploy. You must deploy all reinforcements before attacking.</li>
            <li><strong>Attack.</strong> Click one of your territories with at least 2 armies, then click a bordering enemy territory. One battle is resolved per click. If you wipe out the defending armies, you choose how many armies to move into the captured territory (at least one, and at least one must remain behind).</li>
            <li><strong>Free move.</strong> You may move armies once between two bordering territories you own, leaving at least one army in the origin. When free moves are disabled, your turn ends after the attack phase.</li>
          </ol>
        </section>
        <section>
          <h3>Attack scoring</h3>
          <ul>
            <li><strong>Even chances.</strong> A coin-flip for each battle; an attacker must have at least as many armies as the defender to attack.</li>
            <li><strong>Weighted by armies.</strong> Each battle favours whoever has more armies on the two territories involved.</li>
            <li><strong>Wildly random.</strong> Every battle has an unpredictable chance of favouring either side.</li>
            <li><strong>Simulated dice.</strong> Up to three attacking dice against up to two defending dice. Highest rolls are compared; ties favour the defender.</li>
            <li><strong>Pure logic.</strong> Each battle costs both sides one army. An attacker needs at least two more armies than the defender.</li>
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
        <p class="note">Based on Conquest v2.1 by David Burns (1994). This browser edition preserves the classic risk-style rules and three-phase turn structure.</p>
      </div>
    `,
    { wide: true },
  );
}

function booleanLabel(value: string | number | null): string {
  return value === null ? 'No limit' : String(value);
}

function renderMenuModal(state: GameState, map: MapDefinition): string {
  return renderDialog(
    'Campaign menu',
    `
      <p><strong>${escapeHtml(map.name)}</strong>, ${map.territories.length} territories</p>
      <dl class="settings-list">
        <div><dt>Objective</dt><dd>${escapeHtml(objectiveLabel(state.options.objective))}</dd></div>
        <div><dt>Attack scoring</dt><dd>${escapeHtml(ATTACK_SCORING_LABELS[state.options.attackScoring])}</dd></div>
        <div><dt>Placement</dt><dd>${PLACEMENT_LABELS[state.options.placement]}</dd></div>
        <div><dt>Free move</dt><dd>${FREE_MOVE_LABELS[state.options.freeMove]}</dd></div>
        <div><dt>Max armies / territory</dt><dd>${booleanLabel(state.options.maxArmiesPerTerritory)}</dd></div>
        <div><dt>Max new armies / turn</dt><dd>${booleanLabel(state.options.maxNewArmiesPerTurn)}</dd></div>
      </dl>
      <p class="note">Progress is saved automatically in this browser. Returning to setup keeps this campaign resumable.</p>
      <div class="button-row">
        <button type="button" class="btn primary" data-action="close-modal">Keep playing</button>
        <button type="button" class="btn" data-action="return-setup">Return to setup</button>
      </div>
    `,
  );
}

function renderGameOverModal(state: GameState, map: MapDefinition): string {
  const winner = state.winnerId !== null ? state.players[state.winnerId] : null;
  return renderDialog(
    'Campaign complete',
    `
      <p class="victor"><span class="swatch" style="background:${winner?.color ?? 'transparent'}"></span>${winner ? escapeHtml(winner.name) : 'Nobody'} prevails</p>
      ${state.winReason ? `<p>${escapeHtml(state.winReason)}</p>` : ''}
      ${renderStandingsTable(state, map)}
      ${renderCharts(state)}
      <div class="button-row">
        <button type="button" class="btn primary" data-action="rematch">Rematch</button>
        <button type="button" class="btn" data-action="new-setup">New campaign</button>
      </div>
    `,
    { wide: true, closable: false },
  );
}

export function renderOverlay(state: GameState | null, map: MapDefinition | null, ui: UiState): string {
  if (state && map && state.phase === 'gameover') {
    return `<div class="modal-backdrop">${renderGameOverModal(state, map)}</div>`;
  }
  if (!ui.modal) return '';
  let content = '';
  if (ui.modal === 'help') content = renderHelpModal();
  else if (ui.modal === 'stats' && state && map) content = renderStatsModal(state, map);
  else if (ui.modal === 'menu' && state && map) content = renderMenuModal(state, map);
  if (!content) return '';
  return `<div class="modal-backdrop" data-action="modal-backdrop">${content}</div>`;
}
