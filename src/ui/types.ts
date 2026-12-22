export type ModalKind = 'stats' | 'help' | 'menu' | null;

export interface UiState {
  selectedId: string | null;
  freeMoveFrom: string | null;
  freeMoveTo: string | null;
  deployCount: number;
  occupyCount: number;
  moveCount: number;
  modal: ModalKind;
  lastAttack: { from: string; to: string; key: number } | null;
}

export function createUiState(): UiState {
  return {
    selectedId: null,
    freeMoveFrom: null,
    freeMoveTo: null,
    deployCount: 1,
    occupyCount: 1,
    moveCount: 1,
    modal: null,
    lastAttack: null,
  };
}
