import { chooseAttack, chooseFreeMove, chooseOccupyCount, planAiPlacement } from '../game/ai';
import { AI_STYLE_LABELS, OBJECTIVE_PRESETS, PLACEMENT_LABELS, PLAYER_COLORS, presetIdToObjective } from '../game/config';
import {
  attack,
  createGame,
  currentPlayer,
  endAttackPhase,
  endTurn,
  freeMove,
  getAttackBlockReason,
  getAttackTargets,
  getFreeMoveTargets,
  occupy,
  placeArmies,
  skipFreeMove,
} from '../game/engine';
import { getMap, MAPS } from '../game/maps';
import {
  parseRandomMapId,
  randomMapId,
  type Edges,
  type Landform,
  type SeaRoutes,
  type TerritorySize,
} from '../game/maps/random';
import {
  clearSavedGame,
  loadGame,
  loadSetup,
  saveGame,
  saveSetup,
  type SetupConfig,
} from '../game/persistence';
import type { AiStyle, AttackScoring, Climate, FreeMoveMode, GameOptions, GameState, NewGameConfig, PlacementMode } from '../game/types';
import { climateClass, renderMapPreviewSvg, renderMapThumb } from './board';
import { clamp, escapeHtml } from './dom';
import { renderGameView } from './gameView';
import { renderOverlay } from './modals';
import {
  defaultPlayer,
  normalizeSetup,
  RANDOM_SLIDERS,
  randomSeed,
  randomSliderText,
  renderMapFacts,
  renderMoreSummary,
  renderSetupScreen,
  surpriseMapId,
} from './setupView';
import { createUiState, type ModalKind, type UiState } from './types';
import { sliderFill } from './windows';

function cloneOptions(options: GameOptions): GameOptions {
  return { ...options, objective: { ...options.objective } };
}

export class ConquestApp {
  private root: HTMLElement;
  private screenEl: HTMLElement;
  private overlayEl: HTMLElement;
  private toastEl: HTMLElement;
  private setup: SetupConfig;
  private state: GameState | null = null;
  private ui: UiState = createUiState();
  private hasSavedGame = false;
  private aiTimer: number | null = null;
  private aiGeneration = 0;
  private attackAnimKey = 0;
  private toastTimer: number | null = null;
  /** Which windows and sections are unfolded, by id. A render rebuilds them, so it has to be remembered. */
  private unfolded = new Map<string, boolean>();

  constructor(root: HTMLElement) {
    this.root = root;
    this.root.innerHTML = '<div id="screen"></div><div id="overlay-root"></div><div id="toast-root" aria-live="polite"></div>';
    this.screenEl = this.root.querySelector<HTMLElement>('#screen')!;
    this.overlayEl = this.root.querySelector<HTMLElement>('#overlay-root')!;
    this.toastEl = this.root.querySelector<HTMLElement>('#toast-root')!;
    this.setup = normalizeSetup(loadSetup());
    this.hasSavedGame = loadGame() !== null;
    // Small screens start with the extras folded away and the map in sight.
    const roomy = window.matchMedia('(min-width: 901px)').matches;
    for (const id of ['more-options', 'forces-window', 'dispatches-window']) this.unfolded.set(id, roomy);

    this.root.addEventListener('click', (event) => this.handleClick(event));
    this.root.addEventListener('input', (event) => this.handleInput(event));
    this.root.addEventListener('change', (event) => this.handleChange(event));

    this.render();
  }

  private render(): void {
    this.renderScreen();
    this.renderOverlay();
  }

  private renderScreen(): void {
    for (const section of this.screenEl.querySelectorAll('details')) this.unfolded.set(section.id, section.open);
    this.screenEl.innerHTML = this.state
      ? renderGameView(this.state, getMap(this.state.mapId), this.ui)
      : renderSetupScreen(this.setup, this.hasSavedGame);
    for (const section of this.screenEl.querySelectorAll('details')) {
      section.open = this.unfolded.get(section.id) ?? section.open;
    }
    requestAnimationFrame(() => {
      const log = this.root.querySelector<HTMLElement>('#game-log');
      if (log) log.scrollTop = log.scrollHeight;
    });
  }

  private renderOverlay(): void {
    const map = this.state ? getMap(this.state.mapId) : null;
    this.overlayEl.innerHTML = renderOverlay(this.state, map, this.ui);
  }

  private showToast(message: string, kind: 'info' | 'error' = 'info'): void {
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
    }
    this.toastEl.innerHTML = `<div class="toast ${kind}">${escapeHtml(message)}</div>`;
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.innerHTML = '';
      this.toastTimer = null;
    }, 2800);
  }

  private cancelAi(): void {
    this.aiGeneration += 1;
    if (this.aiTimer !== null) {
      window.clearTimeout(this.aiTimer);
      this.aiTimer = null;
    }
  }

  private scheduleAi(): void {
    this.cancelAi();
    if (!this.state || this.state.phase === 'gameover') return;
    const player = currentPlayer(this.state);
    if (player.type !== 'ai') return;
    const generation = this.aiGeneration;
    this.aiTimer = window.setTimeout(() => {
      this.aiTimer = null;
      if (generation !== this.aiGeneration) return;
      this.runAiStep();
    }, 620);
  }

  private runAiStep(): void {
    if (!this.state || this.state.phase === 'gameover') return;
    const map = getMap(this.state.mapId);
    const player = currentPlayer(this.state);
    if (player.type !== 'ai') return;

    try {
      if (this.state.pendingOccupation) {
        const count = chooseOccupyCount(this.state, map);
        occupy(this.state, map, count);
        this.ui.lastAttack = null;
      } else if (this.state.phase === 'placement') {
        const plan = planAiPlacement(this.state, map);
        if (plan.length === 0) {
          throw new Error('No placement plan available.');
        }
        for (const move of plan) {
          if (this.state.phase !== 'placement') break;
          placeArmies(this.state, map, move.territoryId, move.count);
        }
      } else if (this.state.phase === 'attack') {
        const move = chooseAttack(this.state, map);
        if (move) {
          attack(this.state, map, move.fromId, move.toId);
          this.attackAnimKey += 1;
          this.ui.lastAttack = { from: move.fromId, to: move.toId, key: this.attackAnimKey };
        } else {
          endAttackPhase(this.state, map);
          this.ui.lastAttack = null;
        }
      } else if (this.state.phase === 'freemove') {
        const move = chooseFreeMove(this.state, map);
        if (move) freeMove(this.state, map, move.fromId, move.toId, move.count);
        else skipFreeMove(this.state, map);
        this.ui.lastAttack = null;
      }
    } catch (error) {
      console.error('AI action failed', error);
      this.showToast('A computer commander stalled; ending its action.', 'error');
      try {
        if (this.state.pendingOccupation) occupy(this.state, map, 1);
        else if (this.state.phase === 'attack') endAttackPhase(this.state, map);
        else if (this.state.phase === 'freemove') skipFreeMove(this.state, map);
        else if (this.state.phase === 'placement') endTurn(this.state, map);
      } catch (recoveryError) {
        console.error('AI recovery failed', recoveryError);
      }
    }
    this.afterStateChange();
  }

  private afterStateChange(): void {
    if (!this.state) return;
    if (this.state.phase === 'gameover') {
      clearSavedGame();
      this.hasSavedGame = false;
    } else {
      saveGame(this.state);
      this.hasSavedGame = true;
    }
    this.render();
    this.scheduleAi();
  }

  private resetUi(): void {
    this.ui = createUiState();
  }

  private startGame(): void {
    const config: NewGameConfig = {
      mapId: this.setup.mapId,
      players: this.setup.players.map((player) => ({ ...player })),
      options: cloneOptions(this.setup.options),
    };
    try {
      this.cancelAi();
      this.state = createGame(config);
      this.resetUi();
      saveSetup(this.setup);
      this.afterStateChange();
    } catch (error) {
      this.showToast(error instanceof Error ? error.message : 'Unable to start the campaign.', 'error');
    }
  }

  private resumeGame(): void {
    const saved = loadGame();
    if (!saved) {
      this.hasSavedGame = false;
      this.showToast('No saved campaign could be loaded.', 'error');
      this.renderScreen();
      return;
    }
    this.cancelAi();
    this.state = saved;
    this.resetUi();
    this.afterStateChange();
  }

  private returnToSetup(): void {
    this.cancelAi();
    if (this.state && this.state.phase !== 'gameover') {
      saveGame(this.state);
      this.hasSavedGame = true;
    }
    this.state = null;
    this.resetUi();
    this.render();
  }

  private rematch(): void {
    if (!this.state) return;
    const previous = this.state;
    const config: NewGameConfig = {
      mapId: previous.mapId,
      players: previous.players.map((player) => ({
        name: player.name,
        color: player.color,
        type: player.type,
        style: player.style,
      })),
      options: cloneOptions(previous.options),
    };
    try {
      this.cancelAi();
      this.state = createGame(config);
      this.resetUi();
      this.afterStateChange();
    } catch (error) {
      this.showToast(error instanceof Error ? error.message : 'Unable to start a rematch.', 'error');
    }
  }

  private openModal(modal: ModalKind): void {
    this.ui.modal = modal;
    this.renderOverlay();
  }

  private closeModal(): void {
    this.ui.modal = null;
    this.renderOverlay();
  }

  private handleClick(event: MouseEvent): void {
    const target = event.target as Element | null;
    if (!target) return;
    const actionEl = target.closest<HTMLElement>('[data-action]');
    if (!actionEl) return;
    const action = actionEl.dataset.action;
    if (!action) return;

    if (action === 'modal-backdrop') {
      if (event.target === actionEl) this.closeModal();
      return;
    }

    switch (action) {
      case 'select-map': {
        const mapId = actionEl.dataset.mapId;
        if (mapId && (mapId === this.setup.randomMapId || MAPS.some((map) => map.id === mapId))) {
          this.setup.mapId = mapId;
          this.renderScreen();
        }
        return;
      }
      case 'shuffle-map':
        this.randomField('seed').value = String(randomSeed());
        this.applyRandomMap();
        return;
      case 'surprise-map':
        this.setup.randomMapId = surpriseMapId();
        this.setup.mapId = this.setup.randomMapId;
        this.renderScreen();
        this.root.querySelector<HTMLElement>('[data-action="surprise-map"]')?.focus();
        return;
      case 'cycle-color': {
        const index = Number(actionEl.dataset.playerIndex);
        const player = this.setup.players[index];
        if (!player) return;
        const currentIndex = PLAYER_COLORS.indexOf(player.color);
        let nextIndex = (currentIndex + 1) % PLAYER_COLORS.length;
        let attempts = 0;
        while (
          attempts < PLAYER_COLORS.length &&
          this.setup.players.some((other, otherIndex) => otherIndex !== index && other.color === PLAYER_COLORS[nextIndex])
        ) {
          nextIndex = (nextIndex + 1) % PLAYER_COLORS.length;
          attempts += 1;
        }
        player.color = PLAYER_COLORS[nextIndex];
        this.renderScreen();
        return;
      }
      case 'add-player': {
        if (this.setup.players.length >= 8) return;
        const index = this.setup.players.length;
        const usedColors = new Set(this.setup.players.map((player) => player.color));
        const color = PLAYER_COLORS.find((candidate) => !usedColors.has(candidate)) ?? PLAYER_COLORS[index % PLAYER_COLORS.length];
        const base = defaultPlayer(index, 'ai');
        this.setup.players.push({ ...base, color });
        this.renderScreen();
        return;
      }
      case 'remove-player': {
        if (this.setup.players.length <= 2) return;
        const index = Number(actionEl.dataset.playerIndex);
        if (Number.isInteger(index) && index >= 0 && index < this.setup.players.length) {
          this.setup.players.splice(index, 1);
          this.renderScreen();
        }
        return;
      }
      case 'start-game':
        this.startGame();
        return;
      case 'resume-game':
        this.resumeGame();
        return;
      case 'open-help':
        this.openModal('help');
        return;
      case 'open-stats':
        this.openModal('stats');
        return;
      case 'open-menu':
        this.openModal('menu');
        return;
      case 'close-modal':
        this.closeModal();
        return;
      case 'return-setup':
        this.returnToSetup();
        return;
      case 'rematch':
        this.rematch();
        return;
      case 'new-setup':
        this.cancelAi();
        this.state = null;
        this.hasSavedGame = false;
        this.resetUi();
        this.render();
        return;
      case 'territory': {
        const id = actionEl.dataset.id;
        if (id) this.onTerritoryClick(id);
        return;
      }
      case 'deploy':
        this.deploySelected(false);
        return;
      case 'deploy-max':
        this.deploySelected(true);
        return;
      case 'deselect':
        this.ui.selectedId = null;
        this.renderScreen();
        return;
      case 'end-attack':
        this.handleEndAttack();
        return;
      case 'occupy-confirm':
        this.handleOccupyConfirm();
        return;
      case 'free-move-confirm':
        this.handleFreeMoveConfirm();
        return;
      case 'free-move-cancel':
        this.ui.freeMoveFrom = null;
        this.ui.freeMoveTo = null;
        this.renderScreen();
        return;
      case 'skip-freemove':
        this.handleSkipFreeMove();
        return;
    }
  }

  private handleInput(event: Event): void {
    const el = event.target as HTMLInputElement | null;
    if (!el || !el.dataset) return;

    if (el.type === 'range') el.style.setProperty('--fill', sliderFill(Number(el.value), Number(el.min), Number(el.max)));

    if (el.dataset.field === 'player-name') {
      const index = Number(el.dataset.playerIndex);
      const player = this.setup.players[index];
      if (player) player.name = el.value;
      return;
    }

    if (el.dataset.field?.startsWith('random-')) {
      this.applyRandomMap();
      return;
    }

    switch (el.dataset.input) {
      case 'deploy-count': {
        const max = Number(el.max || 1);
        const value = clamp(Number(el.value), 1, max);
        this.ui.deployCount = value;
        this.updateSliderOutput('#deploy-count-value', String(value));
        this.updateButtonLabel('[data-action="deploy"]', `Deploy ${value}`);
        return;
      }
      case 'occupy-count': {
        const max = Number(el.max || 1);
        const value = clamp(Number(el.value), 1, max);
        this.ui.occupyCount = value;
        this.updateSliderOutput('#occupy-count-value', String(value));
        this.updateButtonLabel('[data-action="occupy-confirm"]', `Occupy with ${value}`);
        return;
      }
      case 'move-count': {
        const max = Number(el.max || 1);
        const value = clamp(Number(el.value), 1, max);
        this.ui.moveCount = value;
        this.updateSliderOutput('#move-count-value', String(value));
        this.updateButtonLabel('[data-action="free-move-confirm"]', `Move ${value}`);
        return;
      }
    }
  }

  private randomField(name: string): HTMLInputElement {
    return this.root.querySelector<HTMLInputElement>(`[data-field="random-${name}"]`)!;
  }

  /**
   * Rebuilds the random map from its form. Only the parts around the
   * controls are replaced: a full render would drop the slider being dragged.
   */
  private applyRandomMap(): void {
    this.setup.randomMapId = randomMapId({
      seed: Number(this.randomField('seed').value),
      territories: Number(this.randomField('territories').value),
      water: Number(this.randomField('water').value),
      regions: Number(this.randomField('regions').value),
      landform: this.randomField('landform').value as Landform,
      seaRoutes: this.randomField('seaRoutes').value as SeaRoutes,
      wasteland: Number(this.randomField('wasteland').value),
      territorySize: this.randomField('territorySize').value as TerritorySize,
      capitals: Number(this.randomField('capitals').value),
      edges: this.randomField('edges').value as Edges,
      climate: this.randomField('climate').value as Climate,
    });
    this.setup.mapId = this.setup.randomMapId;

    const map = getMap(this.setup.mapId);
    this.root.querySelector('.desk')!.className = `desk setup ${climateClass(map)}`;
    this.root.querySelector('#map-preview')!.innerHTML = renderMapPreviewSvg(map);
    this.root.querySelector('#random-map-thumb')!.innerHTML = renderMapThumb(map);
    this.root.querySelector<HTMLElement>('#random-map-thumb')!.parentElement!.dataset.mapId = map.id;
    this.root.querySelector('#map-facts')!.innerHTML = renderMapFacts(map);
    // Small maps limit regions and capitals. Labels show the real number; sliders keep the wish.
    const config = parseRandomMapId(this.setup.randomMapId)!;
    this.root.querySelector('#random-more-summary')!.innerHTML = renderMoreSummary(config);
    for (const field of RANDOM_SLIDERS) {
      this.updateSliderOutput(`#random-${field}-value`, randomSliderText(config, field));
    }
  }

  private updateSliderOutput(selector: string, value: string): void {
    const output = this.root.querySelector<HTMLElement>(selector);
    if (output) output.textContent = value;
  }

  private updateButtonLabel(selector: string, label: string): void {
    const button = this.root.querySelector<HTMLElement>(selector);
    if (button) button.textContent = label;
  }

  private handleChange(event: Event): void {
    const el = event.target as HTMLSelectElement | HTMLInputElement | null;
    if (!el || !el.dataset) return;
    const field = el.dataset.field;
    if (!field) return;
    const value = el.value;

    switch (field) {
      case 'random-seed':
        // Out-of-range input was clamped for the map; show the seed that is really used.
        el.value = String(parseRandomMapId(this.setup.randomMapId)!.seed);
        return;
      case 'player-kind': {
        const player = this.setup.players[Number(el.dataset.playerIndex)];
        if (!player) return;
        player.type = value === 'human' ? 'human' : 'ai';
        if (Object.hasOwn(AI_STYLE_LABELS, value)) player.style = value as AiStyle;
        return;
      }
      case 'objective': {
        if (OBJECTIVE_PRESETS.some((preset) => preset.id === value)) {
          this.setup.options.objective = presetIdToObjective(value);
        }
        return;
      }
      case 'attack-scoring': {
        const options: AttackScoring[] = ['even', 'weighted', 'random', 'dice', 'logic'];
        if (options.includes(value as AttackScoring)) {
          this.setup.options.attackScoring = value as AttackScoring;
        }
        return;
      }
      case 'placement': {
        if (Object.hasOwn(PLACEMENT_LABELS, value)) {
          this.setup.options.placement = value as PlacementMode;
        }
        return;
      }
      case 'free-move': {
        const options: FreeMoveMode[] = ['always', 'after-conquest', 'none'];
        if (options.includes(value as FreeMoveMode)) {
          this.setup.options.freeMove = value as FreeMoveMode;
        }
        return;
      }
      case 'max-armies':
        this.setup.options.maxArmiesPerTerritory = value === '' ? null : Number(value);
        return;
      case 'max-new-armies':
        this.setup.options.maxNewArmiesPerTurn = value === '' ? null : Number(value);
        return;
    }
  }

  private onTerritoryClick(id: string): void {
    if (!this.state || this.state.phase === 'gameover') return;
    const player = currentPlayer(this.state);
    if (player.type !== 'human') return;
    const map = getMap(this.state.mapId);
    const territory = this.state.territories[id];
    if (!territory) return;
    this.ui.lastAttack = null;

    if (this.state.phase === 'placement') {
      if (territory.owner !== player.id) {
        this.showToast('Deploy armies on your own territories.', 'error');
        return;
      }
      const cap = this.state.options.maxArmiesPerTerritory;
      const maxAdd = Math.min(
        this.state.reinforcements,
        cap !== null ? Math.max(0, cap - territory.armies) : this.state.reinforcements,
      );
      if (maxAdd < 1) {
        this.showToast('That territory is already at its army limit.', 'error');
        return;
      }
      this.ui.selectedId = id;
      this.ui.deployCount = 1;
      this.renderScreen();
      return;
    }

    if (this.state.phase === 'attack') {
      if (this.state.pendingOccupation) {
        this.showToast('Choose how many armies to move into the conquered territory.', 'error');
        return;
      }
      if (!this.ui.selectedId) {
        if (territory.owner !== player.id) {
          this.showToast('Select one of your territories first.', 'error');
          return;
        }
        if (territory.armies < 2) {
          this.showToast('A territory needs at least 2 armies to attack.', 'error');
          return;
        }
        if (getAttackTargets(this.state, map, id).length === 0) {
          this.showToast('No valid enemy targets border that territory.', 'error');
          return;
        }
        this.ui.selectedId = id;
        this.renderScreen();
        return;
      }

      if (this.ui.selectedId === id) {
        this.ui.selectedId = null;
        this.renderScreen();
        return;
      }

      if (territory.owner === player.id) {
        if (territory.armies < 2) {
          this.showToast('A territory needs at least 2 armies to attack.', 'error');
          return;
        }
        if (getAttackTargets(this.state, map, id).length === 0) {
          this.showToast('No valid enemy targets border that territory.', 'error');
          return;
        }
        this.ui.selectedId = id;
        this.renderScreen();
        return;
      }

      const reason = getAttackBlockReason(this.state, map, this.ui.selectedId, id);
      if (reason) {
        this.showToast(reason, 'error');
        return;
      }

      try {
        const from = this.ui.selectedId;
        const result = attack(this.state, map, from, id);
        this.attackAnimKey += 1;
        this.ui.lastAttack = { from, to: id, key: this.attackAnimKey };
        if (result.conquered) {
          const pending = this.state.pendingOccupation as { max: number } | null;
          this.ui.occupyCount = pending?.max ?? 1;
        } else if (
          this.state.territories[from].armies < 2 ||
          getAttackTargets(this.state, map, from).length === 0
        ) {
          this.ui.selectedId = null;
        }
        this.afterStateChange();
      } catch (error) {
        this.showToast(error instanceof Error ? error.message : 'The attack failed.', 'error');
      }
      return;
    }

    if (this.state.phase === 'freemove') {
      if (this.ui.freeMoveTo) {
        this.ui.freeMoveFrom = null;
        this.ui.freeMoveTo = null;
      }
      if (!this.ui.freeMoveFrom) {
        if (territory.owner !== player.id) {
          this.showToast('Select one of your own territories.', 'error');
          return;
        }
        if (territory.armies < 2) {
          this.showToast('You need at least 2 armies to move any away.', 'error');
          return;
        }
        if (getFreeMoveTargets(this.state, map, id).length === 0) {
          this.showToast('No owned neighbor can receive armies from there.', 'error');
          return;
        }
        this.ui.freeMoveFrom = id;
        this.renderScreen();
        return;
      }

      if (id === this.ui.freeMoveFrom) {
        this.ui.freeMoveFrom = null;
        this.renderScreen();
        return;
      }

      const targets = getFreeMoveTargets(this.state, map, this.ui.freeMoveFrom);
      if (!targets.includes(id)) {
        if (territory.owner === player.id) {
          this.showToast('That territory does not border your selected territory.', 'error');
        } else {
          this.showToast('Select one of your own bordering territories.', 'error');
        }
        return;
      }

      this.ui.freeMoveTo = id;
      this.ui.moveCount = Math.max(1, this.state.territories[this.ui.freeMoveFrom].armies - 1);
      this.renderScreen();
    }
  }

  private deploySelected(useMax: boolean): void {
    if (!this.state || !this.ui.selectedId || this.state.phase !== 'placement') return;
    const map = getMap(this.state.mapId);
    const territoryState = this.state.territories[this.ui.selectedId];
    if (!territoryState) return;
    const cap = this.state.options.maxArmiesPerTerritory;
    const maxAdd = Math.min(
      this.state.reinforcements,
      cap !== null ? Math.max(0, cap - territoryState.armies) : this.state.reinforcements,
    );
    if (maxAdd < 1) {
      this.showToast('That territory is already at its army limit.', 'error');
      return;
    }
    const count = useMax ? maxAdd : clamp(this.ui.deployCount, 1, maxAdd);
    try {
      placeArmies(this.state, map, this.ui.selectedId, count);
      this.ui.lastAttack = null;
      if (this.state.phase === 'placement') {
        this.ui.deployCount = 1;
        const remainingCapacity =
          cap !== null ? cap - this.state.territories[this.ui.selectedId].armies : this.state.reinforcements;
        if (remainingCapacity < 1) this.ui.selectedId = null;
      } else {
        this.ui.selectedId = null;
      }
      this.afterStateChange();
    } catch (error) {
      this.showToast(error instanceof Error ? error.message : 'Unable to deploy armies.', 'error');
    }
  }

  private handleEndAttack(): void {
    if (!this.state || this.state.phase !== 'attack') return;
    const map = getMap(this.state.mapId);
    try {
      endAttackPhase(this.state, map);
      this.ui.selectedId = null;
      this.ui.freeMoveFrom = null;
      this.ui.freeMoveTo = null;
      this.ui.lastAttack = null;
      this.afterStateChange();
    } catch (error) {
      this.showToast(error instanceof Error ? error.message : 'Unable to end the attack phase.', 'error');
    }
  }

  private handleOccupyConfirm(): void {
    if (!this.state || !this.state.pendingOccupation) return;
    const map = getMap(this.state.mapId);
    const pending = this.state.pendingOccupation;
    const count = clamp(this.ui.occupyCount, 1, pending.max);
    try {
      occupy(this.state, map, count);
      this.ui.lastAttack = null;
      if (this.state.phase === 'gameover') {
        this.ui.selectedId = null;
      } else {
        const fromState = this.state.territories[pending.from];
        const player = currentPlayer(this.state);
        if (
          !fromState ||
          fromState.owner !== player.id ||
          fromState.armies < 2 ||
          getAttackTargets(this.state, map, pending.from).length === 0
        ) {
          this.ui.selectedId = null;
        } else {
          this.ui.selectedId = pending.from;
        }
      }
      this.afterStateChange();
    } catch (error) {
      this.showToast(error instanceof Error ? error.message : 'Unable to occupy the territory.', 'error');
    }
  }

  private handleFreeMoveConfirm(): void {
    if (!this.state || !this.ui.freeMoveFrom || !this.ui.freeMoveTo) return;
    const map = getMap(this.state.mapId);
    const fromState = this.state.territories[this.ui.freeMoveFrom];
    if (!fromState) return;
    const maxMove = Math.max(1, fromState.armies - 1);
    const count = clamp(this.ui.moveCount, 1, maxMove);
    try {
      freeMove(this.state, map, this.ui.freeMoveFrom, this.ui.freeMoveTo, count);
      this.resetUi();
      this.ui.lastAttack = null;
      this.afterStateChange();
    } catch (error) {
      this.showToast(error instanceof Error ? error.message : 'Unable to reposition armies.', 'error');
    }
  }

  private handleSkipFreeMove(): void {
    if (!this.state || this.state.phase !== 'freemove') return;
    const map = getMap(this.state.mapId);
    try {
      skipFreeMove(this.state, map);
      this.resetUi();
      this.ui.lastAttack = null;
      this.afterStateChange();
    } catch (error) {
      this.showToast(error instanceof Error ? error.message : 'Unable to end the turn.', 'error');
    }
  }
}
