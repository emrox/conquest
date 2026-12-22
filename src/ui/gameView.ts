import { AI_STYLE_LABELS } from '../game/config';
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
import type { GameState, MapDefinition, Player } from '../game/types';
import { renderBoardSvg } from './board';
import { clamp, escapeHtml } from './dom';
import type { UiState } from './types';

const PHASE_LABELS = {
  placement: 'Placement',
  attack: 'Attack',
  freemove: 'Freemove',
  gameover: 'Campaign Over',
} as const;

const PHASES = ['placement', 'attack', 'freemove'] as const;

function territoryName(map: MapDefinition, id: string): string {
  return map.territories.find((territory) => territory.id === id)?.name ?? id;
}

function renderTopbar(state: GameState, map: MapDefinition): string {
  const player = currentPlayer(state);
  const typeLabel = player.type === 'ai' ? `${AI_STYLE_LABELS[player.style]} AI` : 'Human';
  return `
    <header class="topbar">
      <div class="brand">
        <span class="brand-mark" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round">
            <path d="M3 8l4 3 5-6 5 6 4-3-2 11H5L3 8z" />
            <path d="M5 19h14" />
          </svg>
        </span>
        <span class="brand-text">CONQUEST</span>
        <span class="brand-sub">${escapeHtml(map.name)}</span>
      </div>
      <div class="turn-strip">
        <span class="round-badge">Round ${state.round}</span>
        <span class="player-chip" style="--player-color:${player.color}">
          <span class="chip-dot"></span>
          <span class="chip-name">${escapeHtml(player.name)}</span>
          <span class="chip-type">${typeLabel}</span>
        </span>
        <span class="phase-badge phase-${state.phase}">${PHASE_LABELS[state.phase]}${state.phase === 'gameover' ? '' : ' Phase'}</span>
      </div>
      <div class="top-actions">
        <button type="button" class="btn subtle" data-action="open-stats">Standings</button>
        <button type="button" class="btn subtle" data-action="open-help">Rules</button>
        <button type="button" class="btn subtle" data-action="open-menu">Menu</button>
      </div>
    </header>
  `;
}

function renderPhaseStepper(state: GameState): string {
  const activeIndex = state.phase === 'gameover' ? -1 : PHASES.indexOf(state.phase as (typeof PHASES)[number]);
  const steps = PHASES.map((phase, index) => {
    const status = activeIndex === -1 ? '' : index < activeIndex ? 'done' : index === activeIndex ? 'active' : '';
    const number = index + 1;
    return `
      <div class="step ${status}">
        <span class="step-number">${index < activeIndex ? '✓' : number}</span>
        <span class="step-label">${PHASE_LABELS[phase]}</span>
      </div>
    `;
  }).join('<span class="step-connector"></span>');
  return `<div class="phase-stepper">${steps}</div>`;
}

function renderIncome(breakdown: ReturnType<typeof getReinforcementBreakdown>): string {
  const bonusChips = breakdown.continents
    .map(
      (continent) =>
        `<span class="bonus-chip" style="--chip-color:${continent.color}">${escapeHtml(continent.name)} +${continent.bonus}</span>`,
    )
    .join('');
  return `
    <div class="income-line">
      <span>Base +${breakdown.base}</span>
      ${bonusChips}
      ${breakdown.capitals > 0 ? `<span class="bonus-chip" style="--chip-color:var(--gold)">★ Capitals +${breakdown.capitals * CAPITAL_BONUS}</span>` : ''}
      ${breakdown.capped ? `<span class="capped-chip">Capped at ${breakdown.total}</span>` : ''}
    </div>
  `;
}

function renderHumanPlacement(state: GameState, map: MapDefinition, ui: UiState, player: Player): string {
  const breakdown = getReinforcementBreakdown(state, map, player.id);
  const selected = ui.selectedId ? state.territories[ui.selectedId] : null;
  const selectedOwnerIsCurrent = selected !== null && selected.owner === player.id && ui.selectedId !== null;
  let body = '';

  if (selectedOwnerIsCurrent && ui.selectedId) {
    const def = map.territories.find((territory) => territory.id === ui.selectedId)!;
    const cap = state.options.maxArmiesPerTerritory;
    const maxAdd = Math.min(
      state.reinforcements,
      cap !== null ? Math.max(0, cap - selected.armies) : state.reinforcements,
    );
    if (maxAdd < 1) {
      body = `
        <div class="instruction">${escapeHtml(def.name)} is already at its garrison limit. Select another territory.</div>
        <button type="button" class="btn subtle" data-action="deselect">Change territory</button>
      `;
    } else {
      const count = clamp(ui.deployCount, 1, maxAdd);
      body = `
        <div class="selection-card">
          <div class="selection-head">
            <span class="selection-name">${escapeHtml(def.name)}</span>
            <span class="selection-meta">${selected.armies} armies stationed</span>
          </div>
          <div class="slider-row">
            <input type="range" min="1" max="${maxAdd}" value="${count}" data-input="deploy-count" aria-label="Armies to deploy" />
            <output class="slider-value" id="deploy-count-value">${count}</output>
          </div>
          <div class="button-row">
            <button type="button" class="btn primary" data-action="deploy">Deploy ${count}</button>
            <button type="button" class="btn subtle" data-action="deploy-max">Deploy all ${maxAdd}</button>
          </div>
        </div>
      `;
    }
  } else {
    body = `<div class="instruction">Select one of your highlighted territories to deploy <strong>${state.reinforcements}</strong> ${state.reinforcements === 1 ? 'army' : 'armies'}.</div>`;
  }

  return `
    <div class="phase-body">
      <div class="phase-title-row">
        <div>
          <div class="phase-kicker">Reinforcements</div>
          <div class="big-number">${state.reinforcements} <span>to deploy</span></div>
        </div>
      </div>
      ${renderIncome(breakdown)}
      ${body}
    </div>
  `;
}

function renderHumanAttack(state: GameState, map: MapDefinition, ui: UiState, player: Player): string {
  if (state.pendingOccupation) {
    const pending = state.pendingOccupation;
    const targetName = territoryName(map, pending.to);
    const fromName = territoryName(map, pending.from);
    const count = clamp(ui.occupyCount, 1, pending.max);
    return `
      <div class="phase-body">
        <div class="phase-kicker">Occupation</div>
        <div class="instruction">Move armies from <strong>${escapeHtml(fromName)}</strong> into conquered <strong>${escapeHtml(targetName)}</strong>.</div>
        <div class="selection-card">
          <div class="slider-row">
            <input type="range" min="1" max="${pending.max}" value="${count}" data-input="occupy-count" aria-label="Armies to move into conquered territory" />
            <output class="slider-value" id="occupy-count-value">${count}</output>
          </div>
          <div class="button-row">
            <button type="button" class="btn primary" data-action="occupy-confirm">Occupy with ${count}</button>
          </div>
        </div>
      </div>
    `;
  }

  const scoringNote =
    state.options.attackScoring === 'even'
      ? 'Even Chances: your attacking territory must have at least as many armies as the defender.'
      : state.options.attackScoring === 'logic'
        ? 'Pure Logic: your attacking territory needs two more armies than the defender.'
        : state.options.attackScoring === 'dice'
          ? 'Simulated Dice: up to 3 attacking dice against up to 2 defending dice; ties favour the defender.'
          : '';

  if (ui.selectedId && state.territories[ui.selectedId]?.owner === player.id) {
    const def = map.territories.find((territory) => territory.id === ui.selectedId)!;
    const targets = getAttackTargets(state, map, ui.selectedId);
    return `
      <div class="phase-body">
        <div class="phase-kicker">Attack</div>
        <div class="selection-card">
          <div class="selection-head">
            <span class="selection-name">${escapeHtml(def.name)}</span>
            <span class="selection-meta">${state.territories[def.id].armies} armies ready</span>
          </div>
          <div class="instruction">${
            targets.length > 0
              ? `Choose a highlighted enemy territory to attack. <span class="target-count">${targets.length} ${targets.length === 1 ? 'target' : 'targets'}</span>`
              : 'No valid targets remain from this territory.'
          }</div>
          <button type="button" class="btn subtle" data-action="deselect">Deselect</button>
        </div>
        ${scoringNote ? `<p class="rule-note">${scoringNote}</p>` : ''}
        <button type="button" class="btn primary wide" data-action="end-attack">End Attack Phase</button>
      </div>
    `;
  }

  return `
    <div class="phase-body">
      <div class="phase-kicker">Attack</div>
      <div class="instruction">Select one of your territories with <strong>2+ armies</strong>, then choose a bordering enemy territory to attack.</div>
      ${scoringNote ? `<p class="rule-note">${scoringNote}</p>` : ''}
      <button type="button" class="btn primary wide" data-action="end-attack">End Attack Phase</button>
    </div>
  `;
}

function renderHumanFreemove(state: GameState, map: MapDefinition, ui: UiState, player: Player): string {
  if (ui.freeMoveFrom && ui.freeMoveTo) {
    const fromState = state.territories[ui.freeMoveFrom];
    const fromName = territoryName(map, ui.freeMoveFrom);
    const toName = territoryName(map, ui.freeMoveTo);
    const maxMove = Math.max(1, fromState.armies - 1);
    const count = clamp(ui.moveCount, 1, maxMove);
    return `
      <div class="phase-body">
        <div class="phase-kicker">Free Move</div>
        <div class="instruction">Move armies from <strong>${escapeHtml(fromName)}</strong> to <strong>${escapeHtml(toName)}</strong>.</div>
        <div class="selection-card">
          <div class="slider-row">
            <input type="range" min="1" max="${maxMove}" value="${count}" data-input="move-count" aria-label="Armies to reposition" />
            <output class="slider-value" id="move-count-value">${count}</output>
          </div>
          <div class="button-row">
            <button type="button" class="btn primary" data-action="free-move-confirm">Move ${count}</button>
            <button type="button" class="btn subtle" data-action="free-move-cancel">Cancel</button>
          </div>
        </div>
      </div>
    `;
  }

  if (ui.freeMoveFrom) {
    const fromName = territoryName(map, ui.freeMoveFrom);
    return `
      <div class="phase-body">
        <div class="phase-kicker">Free Move</div>
        <div class="instruction">Select an owned territory bordering <strong>${escapeHtml(fromName)}</strong> to receive the armies.</div>
        <button type="button" class="btn subtle" data-action="free-move-cancel">Cancel</button>
      </div>
    `;
  }

  return `
    <div class="phase-body">
      <div class="phase-kicker">Free Move</div>
      <div class="instruction">${player.name}, reposition armies once before ending your turn. Select a territory with <strong>2+ armies</strong> to move from.</div>
      <p class="rule-note">One army must always remain behind. Repositioning ends your turn.</p>
      <button type="button" class="btn primary wide" data-action="skip-freemove">Skip &amp; End Turn</button>
    </div>
  `;
}

function renderAiTurn(state: GameState): string {
  const player = currentPlayer(state);
  const descriptions = {
    placement: 'Deploying reinforcements',
    attack: state.pendingOccupation ? 'Occupying conquered territory' : 'Massing an assault',
    freemove: 'Repositioning reserves',
    gameover: 'Campaign over',
  } as const;
  return `
    <div class="phase-body ai-thinking">
      <div class="spinner" aria-hidden="true"></div>
      <div class="phase-kicker">${escapeHtml(player.name)} · ${AI_STYLE_LABELS[player.style]} computer</div>
      <div class="instruction">${descriptions[state.phase]}…</div>
      <p class="rule-note">Computer commanders act automatically.</p>
    </div>
  `;
}

function renderPhasePanel(state: GameState, map: MapDefinition, ui: UiState): string {
  const player = currentPlayer(state);
  let body = '';
  if (state.phase === 'gameover') {
    body = `<div class="phase-body"><div class="instruction">The campaign is over.</div></div>`;
  } else if (player.type === 'ai') {
    body = renderAiTurn(state);
  } else if (state.phase === 'placement') {
    body = renderHumanPlacement(state, map, ui, player);
  } else if (state.phase === 'attack') {
    body = renderHumanAttack(state, map, ui, player);
  } else {
    body = renderHumanFreemove(state, map, ui, player);
  }

  return `
    <section class="panel phase-panel">
      <div class="objective-line">
        <span class="objective-label">Objective</span>
        <span class="objective-text">${escapeHtml(describeObjectiveState(state, map))}</span>
      </div>
      ${renderPhaseStepper(state)}
      ${body}
    </section>
  `;
}

function renderPlayersPanel(state: GameState, map: MapDefinition): string {
  const rows = state.players
    .map((player) => {
      const territories = countTerritories(state, map, player.id);
      const armies = countArmies(state, map, player.id);
      const income = computeReinforcements(state, map, player.id);
      const continents = getOwnedContinents(state, map, player.id);
      const active = player.id === state.currentPlayerIndex && state.phase !== 'gameover';
      const continentChips = continents
        .map(
          (continent) =>
            `<span class="mini-continent" style="--mini-color:${continent.color}">${escapeHtml(continent.name)}</span>`,
        )
        .join('');
      return `
        <div class="player-summary${active ? ' active' : ''}${player.alive ? '' : ' eliminated'}" style="--player-color:${player.color}">
          <div class="summary-main">
            <span class="summary-dot"></span>
            <span class="summary-name">${escapeHtml(player.name)}</span>
            <span class="summary-type">${player.type === 'ai' ? `${AI_STYLE_LABELS[player.style]} AI` : 'Human'}</span>
          </div>
          <div class="summary-stats">
            <span>${territories} <small>terr</small></span>
            <span>${armies} <small>army</small></span>
            <span class="income">+${income}</span>
          </div>
          ${continents.length > 0 ? `<div class="summary-continents">${continentChips}</div>` : ''}
          ${player.alive ? '' : '<span class="eliminated-tag">Eliminated</span>'}
        </div>
      `;
    })
    .join('');

  return `
    <section class="panel players-panel">
      <div class="panel-heading compact">
        <h2>Forces</h2>
        <span class="panel-subtitle">Round ${state.round}</span>
      </div>
      <div class="player-summaries">${rows}</div>
    </section>
  `;
}

function renderLogPanel(state: GameState): string {
  const entries = state.log.slice(-80);
  const rows = entries
    .map((entry) => {
      const color = entry.playerId !== undefined ? state.players[entry.playerId]?.color : undefined;
      return `
        <div class="log-entry log-${entry.kind}"${color ? ` style="--log-color:${color}"` : ''}>
          <span class="log-dot"></span>
          <span class="log-text">${escapeHtml(entry.text)}</span>
        </div>
      `;
    })
    .join('');
  return `
    <section class="panel log-panel">
      <div class="panel-heading compact">
        <h2>Dispatches</h2>
        <span class="panel-subtitle">${state.log.length} reports</span>
      </div>
      <div class="log-list" id="game-log">${rows}</div>
    </section>
  `;
}

export function renderGameView(state: GameState, map: MapDefinition, ui: UiState): string {
  const continentLegend = map.continents
    .map(
      (continent) =>
        `<span class="legend-chip"><span class="legend-dot" style="background:${continent.color}"></span>${escapeHtml(continent.name)} <b>+${continent.bonus}</b></span>`,
    )
    .join('');

  const capitalLegend = map.territories.some((territory) => territory.capital)
    ? `<span class="legend-chip">★ Capital <b>+${CAPITAL_BONUS}</b></span>`
    : '';

  return `
    <div class="game-shell">
      ${renderTopbar(state, map)}
      <main class="game-main">
        <section class="board-wrap">
          <div class="board-canvas">${renderBoardSvg(state, map, ui)}</div>
          <div class="map-legend">${continentLegend}${capitalLegend}</div>
        </section>
        <aside class="sidebar">
          ${renderPhasePanel(state, map, ui)}
          ${renderPlayersPanel(state, map)}
          ${renderLogPanel(state)}
        </aside>
      </main>
    </div>
  `;
}
