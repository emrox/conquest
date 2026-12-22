import { describe, expect, it } from 'vitest';
import { PLAYER_COLORS } from '../src/game/config';
import { createGame, endTurn } from '../src/game/engine';
import { getMap } from '../src/game/maps';
import { parseRandomMapId } from '../src/game/maps/random';
import { renderBoardSvg, renderMapPreviewSvg } from '../src/ui/board';
import { renderGameView } from '../src/ui/gameView';
import { renderOverlay } from '../src/ui/modals';
import { renderSetupScreen } from '../src/ui/setupView';
import { normalizeSetup, defaultSetup } from '../src/ui/setupView';
import { createUiState } from '../src/ui/types';

function makeState() {
  return createGame({
    mapId: 'europe',
    players: [
      { name: 'Red <script>', color: '#e5484d', type: 'human', style: 'balanced' },
      { name: 'Blue', color: '#3b82f6', type: 'ai', style: 'balanced' },
    ],
    options: {
      objective: { type: 'conquer-all' },
      attackScoring: 'weighted',
      placement: 'random',
      freeMove: 'always',
      maxArmiesPerTerritory: null,
      maxNewArmiesPerTurn: null,
    },
    seed: 42,
  });
}

describe('UI rendering', () => {
  it('escapes player names in the setup screen', () => {
    const setup = defaultSetup();
    setup.players[0].name = '<img src=x onerror=alert(1)>';
    const html = renderSetupScreen(setup, true);
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('&lt;img src=x');
    expect(html).toContain('data-action="resume-game"');
  });

  it('starts fair by default and counts the random map extras in use', () => {
    const setup = defaultSetup();
    expect(renderSetupScreen(setup, false)).not.toContain('More options');
    setup.mapId = setup.randomMapId;
    const plain = renderSetupScreen(setup, false);
    expect(plain).toContain('<option value="fair" selected>');
    expect(plain).toContain('More options</summary>');
    setup.mapId = setup.randomMapId = 'random1-5-36-55-6-continents-normal-waste10-wrap-ice';
    expect(renderSetupScreen(setup, false)).toContain('3 active');
  });

  it('keeps a stored placement choice', () => {
    const setup = defaultSetup();
    setup.options.placement = 'random';
    expect(normalizeSetup(setup).options.placement).toBe('random');
  });

  it('replaces commander colours that are no longer offered', () => {
    const setup = defaultSetup();
    setup.players[0].color = '#e5484d';
    setup.players[1].color = PLAYER_COLORS[5];
    const [first, second] = normalizeSetup(setup).players;
    expect(first.color).toBe(PLAYER_COLORS[0]);
    expect(second.color).toBe(PLAYER_COLORS[5]);
  });

  it('normalizes malformed stored setup data', () => {
    const normalized = normalizeSetup({
      mapId: 'missing',
      randomMapId: 'random1-<b>',
      players: [{ name: 'Only', color: 'bad', type: 'human', style: 'defensive' }],
      options: { ...defaultSetup().options, attackScoring: 'nonsense' as never },
    });
    expect(normalized.mapId).toBe('world');
    expect(parseRandomMapId(normalized.randomMapId)).not.toBeNull();
    expect(normalized.players.length).toBe(2);
    expect(normalized.options.attackScoring).toBe('weighted');
  });

  it('renders map previews, the board, and the game shell', () => {
    const map = getMap('europe');
    const state = makeState();
    expect(renderMapPreviewSvg(map)).toContain('map-preview');
    const board = renderBoardSvg(state, map, createUiState());
    expect(board).toContain('territory-layer');
    expect(board).toContain('data-id="france"');
    const shell = renderGameView(state, map, createUiState());
    expect(shell).toContain('game-shell');
    expect(shell).toContain('Placement');
    expect(shell).toContain('Red &lt;script&gt;');
  });

  it('keeps the owner colour of a selected territory, only lighter', () => {
    const map = getMap('europe');
    const state = makeState();
    const [id] = Object.keys(state.territories).filter((key) => state.territories[key].owner === 0);
    const board = renderBoardSvg(state, map, { ...createUiState(), selectedId: id });
    expect(board).toContain('class="selected-ring"');
    expect(board).toContain(`data-id="${id}" style="--territory-color:rgb(238,133,136)"`);
    expect(renderBoardSvg(state, map, createUiState())).not.toContain('selected-ring');
  });

  it('renders each overlay type', () => {
    const map = getMap('europe');
    const state = makeState();
    const ui = createUiState();
    expect(renderOverlay(null, null, { ...ui, modal: 'help' })).toContain('How to play');
    expect(renderOverlay(state, map, { ...ui, modal: 'stats' })).toContain('Standings');
    expect(renderOverlay(state, map, { ...ui, modal: 'menu' })).toContain('Campaign menu');
    expect(renderOverlay(state, map, ui)).toBe('');

    state.phase = 'attack';
    endTurn(state, map);
    state.phase = 'attack';
    endTurn(state, map);
    const gameoverHtml = renderOverlay(
      { ...state, phase: 'gameover', winnerId: 0, winReason: 'Test victory.' },
      map,
      ui,
    );
    expect(gameoverHtml).toContain('Campaign complete');
    expect(gameoverHtml).toContain('Test victory.');
    expect(gameoverHtml).toContain('Rematch');
  });
});
