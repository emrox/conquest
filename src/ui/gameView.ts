import { playerKindLabel } from '../game/config';
import {
  computeReinforcements,
  countArmies,
  countTerritories,
  currentPlayer,
  describeObjectiveState,
  getAttackTargets,
  getOwnedContinents,
  getReinforcementBreakdown,
  CAPITAL_BONUS,
} from '../game/engine';
import type { AttackScoring, GameState, MapDefinition, Player } from '../game/types';
import { climateClass, renderBoardSvg } from './board';
import { clamp, escapeHtml } from './dom';
import type { UiState } from './types';
import { renderCrown, renderSlider, renderWindow } from './windows';

const PHASE_LABELS = {
  placement: 'Placement',
  attack: 'Attack',
  freemove: 'Free move',
  gameover: 'Campaign over',
} as const;

const PHASES = ['placement', 'attack', 'freemove'] as const;

function territoryName(map: MapDefinition, id: string): string {
  return map.territories.find((territory) => territory.id === id)?.name ?? id;
}

/** The line that says what to do now. */
function renderInstruction(html: string): string {
  return `<p class="instruction">${html}</p>`;
}

function renderCount(id: 'deploy' | 'occupy' | 'move', count: number, max: number, label: string): string {
  return `
    <div class="count-row">
      ${renderSlider(count, 1, max, `data-input="${id}-count" aria-label="${label}"`)}
      <output id="${id}-count-value">${count}</output>
    </div>`;
}

function renderIncome(breakdown: ReturnType<typeof getReinforcementBreakdown>): string {
  const parts = [
    `Base +${breakdown.base}`,
    ...breakdown.continents.map((continent) => `${escapeHtml(continent.name)} +${continent.bonus}`),
    ...(breakdown.capitals > 0 ? [`Capitals +${breakdown.capitals * CAPITAL_BONUS}`] : []),
    ...(breakdown.capped ? [`capped at ${breakdown.total}`] : []),
  ];
  return `<p class="note">${parts.join(', ')}</p>`;
}

function renderHumanPlacement(state: GameState, map: MapDefinition, ui: UiState, player: Player): string {
  const selected = ui.selectedId ? state.territories[ui.selectedId] : null;
  const total = `
    <p class="big-number"><b>${state.reinforcements}</b> ${state.reinforcements === 1 ? 'army' : 'armies'} to deploy</p>
    ${renderIncome(getReinforcementBreakdown(state, map, player.id))}`;
  if (!ui.selectedId || selected?.owner !== player.id) {
    return total + renderInstruction('Choose one of your outlined territories.');
  }

  const name = escapeHtml(territoryName(map, ui.selectedId));
  const cap = state.options.maxArmiesPerTerritory;
  const maxAdd = Math.min(
    state.reinforcements,
    cap !== null ? Math.max(0, cap - selected.armies) : state.reinforcements,
  );
  if (maxAdd < 1) {
    return `
      ${total}
      ${renderInstruction(`<strong>${name}</strong> is at its army limit. Choose another territory.`)}
      <div class="button-row"><button type="button" class="btn" data-action="deselect">Deselect</button></div>
    `;
  }
  const count = clamp(ui.deployCount, 1, maxAdd);
  return `
    ${total}
    ${renderInstruction(`<strong>${name}</strong> holds ${selected.armies}. Send how many?`)}
    ${renderCount('deploy', count, maxAdd, 'Armies to deploy')}
    <div class="button-row">
      <button type="button" class="btn primary" data-action="deploy">Deploy ${count}</button>
      <button type="button" class="btn" data-action="deploy-max">Deploy all ${maxAdd}</button>
    </div>
  `;
}

const SCORING_NOTES: Partial<Record<AttackScoring, string>> = {
  even: 'Even chances: attack with at least as many armies as the defender.',
  logic: 'Pure logic: attack with at least two armies more than the defender.',
  dice: 'Dice: up to 3 for the attacker, up to 2 for the defender. Ties favour the defender.',
};

function renderHumanAttack(state: GameState, map: MapDefinition, ui: UiState, player: Player): string {
  if (state.pendingOccupation) {
    const { from, to, max } = state.pendingOccupation;
    const count = clamp(ui.occupyCount, 1, max);
    return `
      ${renderInstruction(`<strong>${escapeHtml(territoryName(map, to))}</strong> is yours. How many armies move in from ${escapeHtml(territoryName(map, from))}?`)}
      ${renderCount('occupy', count, max, 'Armies to move into conquered territory')}
      <div class="button-row"><button type="button" class="btn primary" data-action="occupy-confirm">Occupy with ${count}</button></div>
    `;
  }

  const note = SCORING_NOTES[state.options.attackScoring];
  let instruction = 'Choose one of your outlined territories to attack from.';
  let deselect = '';
  if (ui.selectedId && state.territories[ui.selectedId]?.owner === player.id) {
    const targets = getAttackTargets(state, map, ui.selectedId).length;
    instruction = `<strong>${escapeHtml(territoryName(map, ui.selectedId))}</strong> has ${state.territories[ui.selectedId].armies} armies and ${targets} ${targets === 1 ? 'target' : 'targets'}. Click a target once for each battle.`;
    deselect = '<button type="button" class="btn" data-action="deselect">Deselect</button>';
  }
  return `
    ${renderInstruction(instruction)}
    ${note ? `<p class="note">${note}</p>` : ''}
    <div class="button-row">
      ${deselect}
      <button type="button" class="btn primary" data-action="end-attack">End attack</button>
    </div>
  `;
}

function renderHumanFreemove(state: GameState, map: MapDefinition, ui: UiState): string {
  if (!ui.freeMoveFrom) {
    return `
      ${renderInstruction('Move armies once between two neighbours, or end your turn. Choose where they leave from.')}
      <p class="note">One army always stays behind. A move ends your turn.</p>
      <div class="button-row"><button type="button" class="btn primary" data-action="skip-freemove">End turn</button></div>
    `;
  }
  const from = `<strong>${escapeHtml(territoryName(map, ui.freeMoveFrom))}</strong>`;
  const cancel = '<button type="button" class="btn" data-action="free-move-cancel">Cancel</button>';
  if (!ui.freeMoveTo) {
    return `
      ${renderInstruction(`Choose the neighbour that receives armies from ${from}.`)}
      <div class="button-row">${cancel}</div>
    `;
  }
  const max = Math.max(1, state.territories[ui.freeMoveFrom].armies - 1);
  const count = clamp(ui.moveCount, 1, max);
  return `
    ${renderInstruction(`From ${from} to <strong>${escapeHtml(territoryName(map, ui.freeMoveTo))}</strong>. Move how many?`)}
    ${renderCount('move', count, max, 'Armies to reposition')}
    <div class="button-row">
      <button type="button" class="btn primary" data-action="free-move-confirm">Move ${count}</button>
      ${cancel}
    </div>
  `;
}

function renderAiTurn(state: GameState, player: Player): string {
  const action = {
    placement: 'Deploying reinforcements',
    attack: state.pendingOccupation ? 'Occupying conquered territory' : 'Planning an attack',
    freemove: 'Moving reserves',
    gameover: 'Campaign over',
  }[state.phase];
  return `
    ${renderInstruction(action)}
    <div class="progress" aria-hidden="true"></div>
    <p class="note">${playerKindLabel(player)}</p>
  `;
}

function renderTurnWindow(state: GameState, map: MapDefinition, ui: UiState): string {
  const player = currentPlayer(state);
  let body: string;
  if (state.phase === 'gameover') body = renderInstruction('The campaign is over.');
  else if (player.type === 'ai') body = renderAiTurn(state, player);
  else if (state.phase === 'placement') body = renderHumanPlacement(state, map, ui, player);
  else if (state.phase === 'attack') body = renderHumanAttack(state, map, ui, player);
  else body = renderHumanFreemove(state, map, ui);

  return renderWindow(
    'turn-window',
    `<span class="swatch" style="background:${player.color}"></span>${escapeHtml(player.name)}: ${PHASE_LABELS[state.phase].toLowerCase()}`,
    `${body}<p class="objective">Objective: ${escapeHtml(describeObjectiveState(state, map))}</p>`,
  );
}

function renderForcesWindow(state: GameState, map: MapDefinition): string {
  const rows = state.players
    .map((player) => {
      const active = player.id === state.currentPlayerIndex && state.phase !== 'gameover';
      const regions = getOwnedContinents(state, map, player.id).map((continent) => escapeHtml(continent.name));
      const detail = player.alive ? (regions.length > 0 ? `Holds ${regions.join(', ')}` : '') : 'Eliminated';
      return `
        <tr class="${active ? 'current' : ''}${player.alive ? '' : ' eliminated'}"${active ? ' aria-current="true"' : ''}>
          <th scope="row"><span class="swatch" style="background:${player.color}"></span>${escapeHtml(player.name)}${detail ? `<small>${detail}</small>` : ''}</th>
          <td>${countTerritories(state, map, player.id)}</td>
          <td>${countArmies(state, map, player.id)}</td>
          <td>+${computeReinforcements(state, map, player.id)}</td>
        </tr>`;
    })
    .join('');
  return renderWindow(
    'forces-window',
    'Forces',
    `
      <table class="data-table">
        <thead><tr><th scope="col">Commander</th><th scope="col">Territories</th><th scope="col">Armies</th><th scope="col">Income</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    `,
  );
}

function renderDispatchesWindow(state: GameState): string {
  const rows = state.log
    .slice(-80)
    .map((entry) => {
      const color = entry.playerId !== undefined ? state.players[entry.playerId]?.color : undefined;
      return `<li class="log-${entry.kind}">${color ? `<span class="swatch" style="background:${color}"></span>` : ''}${escapeHtml(entry.text)}</li>`;
    })
    .join('');
  return renderWindow('dispatches-window', 'Dispatches', `<ul class="log-list" id="game-log" tabindex="0" aria-label="Dispatches">${rows}</ul>`);
}

function renderLegend(map: MapDefinition): string {
  const regions = map.continents.map(
    (continent) => `<li><span class="swatch" style="background:${continent.color}"></span>${escapeHtml(continent.name)} <b>+${continent.bonus}</b></li>`,
  );
  if (map.territories.some((territory) => territory.capital)) {
    regions.push(`<li>${renderCrown()}Capital <b>+${CAPITAL_BONUS}</b></li>`);
  }
  return `<ul class="map-legend" aria-label="Region bonuses">${regions.join('')}</ul>`;
}

function renderTaskbar(state: GameState): string {
  const phases = PHASES.map(
    (phase) => `<li${phase === state.phase ? ' aria-current="step"' : ''}>${PHASE_LABELS[phase]}</li>`,
  ).join('');
  return `
    <footer class="taskbar">
      <button type="button" class="btn primary start" data-action="open-menu">${renderCrown()}Menu</button>
      <ol class="phases" aria-label="Phases of a turn">${phases}</ol>
      <button type="button" class="btn" data-action="open-stats">Standings</button>
      <button type="button" class="btn" data-action="open-help">Rules</button>
      <span class="tray">Round ${state.round}</span>
    </footer>
  `;
}

export function renderGameView(state: GameState, map: MapDefinition, ui: UiState): string {
  return `
    <div class="desk game-shell ${climateClass(map)}">
      <main class="desk-main">
        <div class="map-area">
          ${renderBoardSvg(state, map, ui)}
          ${renderLegend(map)}
        </div>
        <div class="desk-column">
          ${renderTurnWindow(state, map, ui)}
          ${renderForcesWindow(state, map)}
          ${renderDispatchesWindow(state)}
        </div>
      </main>
      ${renderTaskbar(state)}
    </div>
  `;
}
