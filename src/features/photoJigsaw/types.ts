export type JigsawDifficulty = 'easy' | 'medium';

export type JigsawStatus = 'playing' | 'completed';

export interface JigsawPiece {
  readonly id: string;
  readonly correctIndex: number;
  readonly correctRow: number;
  readonly correctCol: number;
  readonly trayOrder: number;
  readonly placed: boolean;
}

export interface JigsawGameState {
  readonly photoPath: string;
  readonly difficulty: JigsawDifficulty;
  readonly gridSize: number;
  readonly totalPieces: number;
  readonly pieces: readonly JigsawPiece[];
  readonly placedCount: number;
  readonly attempts: number;
  readonly status: JigsawStatus;
}

export interface BoardRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface Point {
  readonly x: number;
  readonly y: number;
}

export type PlacementOutcomeKind = 'snapped' | 'completed' | 'incorrect' | 'ignored';

export interface PlacementResult {
  readonly state: JigsawGameState;
  readonly outcome: PlacementOutcomeKind;
  readonly targetIndex: number | null;
}

export type CreateJigsawError = 'invalidPhoto' | 'invalidDifficulty';

export type CreateJigsawResult =
  | { readonly ok: true; readonly state: JigsawGameState }
  | { readonly ok: false; readonly error: CreateJigsawError };
