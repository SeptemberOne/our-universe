import type { PhotoLibraryItem } from '@/features/photos/types';

import type {
  BoardRect,
  CreateJigsawResult,
  JigsawDifficulty,
  JigsawGameState,
  JigsawPiece,
  PlacementResult,
  Point,
} from './types';

export const DIFFICULTY_GRID_SIZE: Readonly<Record<JigsawDifficulty, number>> = {
  easy: 4,
  medium: 5,
};

const VALID_DIFFICULTIES = new Set<string>(['easy', 'medium']);
const DEFAULT_SNAP_TOLERANCE_RATIO = 0.72;
const BOARD_EDGE_GRACE_RATIO = 0.2;

export function isValidDifficulty(value: unknown): value is JigsawDifficulty {
  return typeof value === 'string' && VALID_DIFFICULTIES.has(value);
}

export function getGridSizeForDifficulty(difficulty: JigsawDifficulty): number {
  return DIFFICULTY_GRID_SIZE[difficulty];
}

/**
 * Filter and deduplicate shared photos that have a valid storage path and signed URL.
 */
export function extractPlayableJigsawPhotos(
  photos: readonly Pick<PhotoLibraryItem, 'path' | 'signedUrl'>[],
): readonly Pick<PhotoLibraryItem, 'path' | 'signedUrl'>[] {
  const seen = new Set<string>();
  const playable: Pick<PhotoLibraryItem, 'path' | 'signedUrl'>[] = [];

  for (const photo of photos) {
    const path = photo.path.trim();
    const signedUrl = photo.signedUrl.trim();
    if (!path || !signedUrl || seen.has(path)) {
      continue;
    }
    seen.add(path);
    playable.push(photo);
  }

  return playable;
}

/**
 * Produce a Fisher-Yates permutation of [0 .. count-1] guaranteed not to match
 * the identity order when count >= 2.
 */
export function shuffleTrayOrder(
  count: number,
  random: () => number = Math.random,
): readonly number[] {
  if (!Number.isInteger(count) || count <= 0) {
    return [];
  }

  const order = Array.from({ length: count }, (_, index) => index);
  if (count === 1) {
    return order;
  }

  for (let i = count - 1; i > 0; i -= 1) {
    const raw = random();
    const clamped = Number.isFinite(raw) ? Math.min(0.999999, Math.max(0, raw)) : 0;
    const swapIndex = Math.floor(clamped * (i + 1));
    const current = order[i] ?? i;
    const target = order[swapIndex] ?? swapIndex;
    order[i] = target;
    order[swapIndex] = current;
  }

  const isIdentity = order.every((value, index) => value === index);
  if (isIdentity) {
    // Rotate by one so the tray is never in solved order.
    const first = order[0];
    for (let i = 0; i < count - 1; i += 1) {
      order[i] = order[i + 1] ?? i + 1;
    }
    order[count - 1] = first ?? 0;
  }

  return order;
}

export function createJigsawState(input: {
  readonly photoPath: string;
  readonly difficulty: JigsawDifficulty;
  readonly random?: () => number;
}): CreateJigsawResult {
  const photoPath = typeof input.photoPath === 'string' ? input.photoPath.trim() : '';
  if (!photoPath) {
    return { ok: false, error: 'invalidPhoto' };
  }

  if (!isValidDifficulty(input.difficulty)) {
    return { ok: false, error: 'invalidDifficulty' };
  }

  const gridSize = getGridSizeForDifficulty(input.difficulty);
  const totalPieces = gridSize * gridSize;
  const trayOrder = shuffleTrayOrder(totalPieces, input.random);

  const pieces: JigsawPiece[] = [];
  for (let index = 0; index < totalPieces; index += 1) {
    pieces.push({
      id: `piece-${index}`,
      correctIndex: index,
      correctRow: Math.floor(index / gridSize),
      correctCol: index % gridSize,
      trayOrder: trayOrder[index] ?? index,
      placed: false,
    });
  }

  return {
    ok: true,
    state: {
      photoPath,
      difficulty: input.difficulty,
      gridSize,
      totalPieces,
      pieces,
      placedCount: 0,
      attempts: 0,
      status: 'playing',
    },
  };
}

export function isValidJigsawState(state: JigsawGameState | null | undefined): boolean {
  if (!state) {
    return false;
  }
  if (!state.photoPath || !isValidDifficulty(state.difficulty)) {
    return false;
  }
  const expectedGrid = getGridSizeForDifficulty(state.difficulty);
  const expectedTotal = expectedGrid * expectedGrid;
  if (
    state.gridSize !== expectedGrid ||
    state.totalPieces !== expectedTotal ||
    state.pieces.length !== expectedTotal
  ) {
    return false;
  }

  let actualPlaced = 0;
  const seenIndices = new Set<number>();
  for (const piece of state.pieces) {
    if (
      piece.correctIndex < 0 ||
      piece.correctIndex >= expectedTotal ||
      seenIndices.has(piece.correctIndex)
    ) {
      return false;
    }
    seenIndices.add(piece.correctIndex);
    if (piece.placed) {
      actualPlaced += 1;
    }
  }

  if (actualPlaced !== state.placedCount) {
    return false;
  }

  if (state.status === 'completed' && actualPlaced !== expectedTotal) {
    return false;
  }

  return true;
}

export function getSlotCenter(
  boardRect: BoardRect,
  gridSize: number,
  slotIndex: number,
): Point | null {
  if (
    gridSize <= 0 ||
    boardRect.width <= 0 ||
    boardRect.height <= 0 ||
    !Number.isInteger(slotIndex) ||
    slotIndex < 0 ||
    slotIndex >= gridSize * gridSize
  ) {
    return null;
  }

  const cellWidth = boardRect.width / gridSize;
  const cellHeight = boardRect.height / gridSize;
  const row = Math.floor(slotIndex / gridSize);
  const col = slotIndex % gridSize;

  return {
    x: boardRect.x + (col + 0.5) * cellWidth,
    y: boardRect.y + (row + 0.5) * cellHeight,
  };
}

/**
 * Resolve which board slot a drop point targets, returning null if outside the board
 * or outside the magnetic snap radius of the nearest cell center.
 */
export function resolveDropSlotIndex(input: {
  readonly dropPoint: Point;
  readonly boardRect: BoardRect;
  readonly gridSize: number;
  readonly snapToleranceRatio?: number;
}): number | null {
  const { dropPoint, boardRect, gridSize } = input;
  if (
    !Number.isInteger(gridSize) ||
    gridSize <= 0 ||
    !Number.isFinite(boardRect.x) ||
    !Number.isFinite(boardRect.y) ||
    !Number.isFinite(boardRect.width) ||
    !Number.isFinite(boardRect.height) ||
    boardRect.width <= 0 ||
    boardRect.height <= 0 ||
    !Number.isFinite(dropPoint.x) ||
    !Number.isFinite(dropPoint.y)
  ) {
    return null;
  }

  const cellWidth = boardRect.width / gridSize;
  const cellHeight = boardRect.height / gridSize;
  const edgeGraceX = cellWidth * BOARD_EDGE_GRACE_RATIO;
  const edgeGraceY = cellHeight * BOARD_EDGE_GRACE_RATIO;

  const relX = dropPoint.x - boardRect.x;
  const relY = dropPoint.y - boardRect.y;

  if (
    relX < -edgeGraceX ||
    relX > boardRect.width + edgeGraceX ||
    relY < -edgeGraceY ||
    relY > boardRect.height + edgeGraceY
  ) {
    return null;
  }

  const col = Math.min(gridSize - 1, Math.max(0, Math.floor(relX / cellWidth)));
  const row = Math.min(gridSize - 1, Math.max(0, Math.floor(relY / cellHeight)));
  const slotIndex = row * gridSize + col;

  const center = getSlotCenter(boardRect, gridSize, slotIndex);
  if (!center) {
    return null;
  }

  const toleranceRatio = input.snapToleranceRatio ?? DEFAULT_SNAP_TOLERANCE_RATIO;
  const maxDistX = cellWidth * toleranceRatio;
  const maxDistY = cellHeight * toleranceRatio;
  if (
    Math.abs(dropPoint.x - center.x) > maxDistX ||
    Math.abs(dropPoint.y - center.y) > maxDistY
  ) {
    return null;
  }

  return slotIndex;
}

/**
 * Attempt to place a jigsaw piece into a target board slot.
 * Correctly positioned pieces snap and lock in place; incorrect slots leave the piece
 * in the tray while recording the attempt.
 */
export function attemptPlacePiece(
  state: JigsawGameState,
  input: {
    readonly pieceId: string;
    readonly targetSlotIndex: number | null;
  },
): PlacementResult {
  if (!isValidJigsawState(state) || state.status === 'completed') {
    return { state, outcome: 'ignored', targetIndex: null };
  }

  const targetIndex = input.targetSlotIndex;
  if (
    targetIndex === null ||
    !Number.isInteger(targetIndex) ||
    targetIndex < 0 ||
    targetIndex >= state.totalPieces
  ) {
    return { state, outcome: 'ignored', targetIndex: null };
  }

  const pieceIndex = state.pieces.findIndex((item) => item.id === input.pieceId);
  if (pieceIndex < 0) {
    return { state, outcome: 'ignored', targetIndex: null };
  }

  const piece = state.pieces[pieceIndex];
  if (!piece || piece.placed) {
    return { state, outcome: 'ignored', targetIndex: null };
  }

  const targetAlreadyFilled = state.pieces.some(
    (item) => item.placed && item.correctIndex === targetIndex,
  );
  if (targetAlreadyFilled) {
    return { state, outcome: 'ignored', targetIndex: null };
  }

  const nextAttempts = state.attempts + 1;

  if (piece.correctIndex !== targetIndex) {
    return {
      state: {
        ...state,
        attempts: nextAttempts,
      },
      outcome: 'incorrect',
      targetIndex,
    };
  }

  const nextPieces = state.pieces.map((item, idx) =>
    idx === pieceIndex ? { ...item, placed: true } : item,
  );
  const nextPlacedCount = state.placedCount + 1;
  const isCompleted = nextPlacedCount === state.totalPieces;

  return {
    state: {
      ...state,
      pieces: nextPieces,
      placedCount: nextPlacedCount,
      attempts: nextAttempts,
      status: isCompleted ? 'completed' : 'playing',
    },
    outcome: isCompleted ? 'completed' : 'snapped',
    targetIndex,
  };
}

export function getUnplacedPieces(state: JigsawGameState): readonly JigsawPiece[] {
  return state.pieces
    .filter((piece) => !piece.placed)
    .sort((a, b) => a.trayOrder - b.trayOrder);
}

export function getProgressPercent(state: JigsawGameState): number {
  if (state.totalPieces <= 0) {
    return 0;
  }
  return Math.min(100, Math.max(0, Math.round((state.placedCount / state.totalPieces) * 100)));
}

export function getPieceCropTransform(input: {
  readonly row: number;
  readonly col: number;
  readonly gridSize: number;
  readonly tileSize: number;
}): {
  readonly imageWidth: number;
  readonly imageHeight: number;
  readonly offsetX: number;
  readonly offsetY: number;
} {
  const safeGrid = Math.max(1, input.gridSize);
  const safeTile = Math.max(1, input.tileSize);
  return {
    imageWidth: safeTile * safeGrid,
    imageHeight: safeTile * safeGrid,
    offsetX: -input.col * safeTile,
    offsetY: -input.row * safeTile,
  };
}

/**
 * Convert a touch/pointer event's coordinates into window/viewport coordinates
 * that match `measureInWindow` / `getBoundingClientRect()` on both native and web.
 */
export function normalizeTouchPointToWindow(input: {
  readonly pageX?: number;
  readonly pageY?: number;
  readonly clientX?: number;
  readonly clientY?: number;
  readonly isWeb: boolean;
  readonly scrollX?: number;
  readonly scrollY?: number;
}): Point | null {
  if (input.isWeb) {
    if (
      typeof input.clientX === 'number' &&
      Number.isFinite(input.clientX) &&
      typeof input.clientY === 'number' &&
      Number.isFinite(input.clientY)
    ) {
      return { x: input.clientX, y: input.clientY };
    }
    if (
      typeof input.pageX === 'number' &&
      Number.isFinite(input.pageX) &&
      typeof input.pageY === 'number' &&
      Number.isFinite(input.pageY)
    ) {
      const scrollX = typeof input.scrollX === 'number' && Number.isFinite(input.scrollX) ? input.scrollX : 0;
      const scrollY = typeof input.scrollY === 'number' && Number.isFinite(input.scrollY) ? input.scrollY : 0;
      return {
        x: input.pageX - scrollX,
        y: input.pageY - scrollY,
      };
    }
    return null;
  }

  if (
    typeof input.pageX === 'number' &&
    Number.isFinite(input.pageX) &&
    typeof input.pageY === 'number' &&
    Number.isFinite(input.pageY)
  ) {
    return { x: input.pageX, y: input.pageY };
  }

  return null;
}

/**
 * Compute the top-left position of the floating dragged piece overlay inside the
 * board's root container so the piece stays centered under the finger.
 */
export function computeDragOverlayTopLeft(input: {
  readonly windowPoint: Point;
  readonly rootOffset: Point;
  readonly pieceSize: number;
}): Point {
  const half = input.pieceSize / 2;
  return {
    x: input.windowPoint.x - input.rootOffset.x - half,
    y: input.windowPoint.y - input.rootOffset.y - half,
  };
}
