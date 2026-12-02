export type MahjongSuit = 'circle' | 'bamboo' | 'character' | 'wind' | 'dragon' | 'flower' | 'season';

export type MahjongWind = 'east' | 'south' | 'west' | 'north';
export type MahjongDragon = 'red' | 'green' | 'white';
export type MahjongFlower = 'plum' | 'orchid' | 'chrysanthemum' | 'bamboo_flower';
export type MahjongSeason = 'spring' | 'summer' | 'autumn' | 'winter';

export type MahjongDifficulty = 'gentle' | 'clever' | 'master';

export interface MahjongTileKind {
  readonly kindId: string;
  readonly suit: MahjongSuit;
  readonly rank?: number;
  readonly wind?: MahjongWind;
  readonly dragon?: MahjongDragon;
  readonly flower?: MahjongFlower;
  readonly season?: MahjongSeason;
  /** Matching group key: identical for standard tiles, 'flower' for all flowers, 'season' for all seasons. */
  readonly matchGroup: string;
}

export interface MahjongBoardTile {
  readonly id: string;
  readonly kind: MahjongTileKind;
  /** Half-grid X coordinate (tile width = 2 units). */
  readonly col2: number;
  /** Half-grid Y coordinate (tile height = 2 units). */
  readonly row2: number;
  /** Vertical stack layer (0..4). */
  readonly layer: number;
  readonly removed: boolean;
}

export type MahjongBaseMatchReason = 'pair' | 'flower_pair' | 'season_pair';

export interface MahjongMoveScoreBreakdown {
  readonly total: number;
  readonly basePoints: number;
  readonly baseReason: MahjongBaseMatchReason;
  readonly revealBonus: number;
  readonly revealedCount: number;
  readonly unlockBonus: number;
  readonly unlockedPairsCount: number;
  readonly finalPairBonus: number;
}

export interface MahjongScoreBreakdownTotals {
  readonly basePoints: number;
  readonly revealBonuses: number;
  readonly unlockBonuses: number;
  readonly finalPairBonus: number;
}

export interface MahjongMoveRecord {
  readonly tileAId: string;
  readonly tileBId: string;
  readonly pointsEarned: number;
  readonly breakdown: MahjongMoveScoreBreakdown;
}

export interface MahjongPair {
  readonly tileA: MahjongBoardTile;
  readonly tileB: MahjongBoardTile;
}

export type MahjongGameStatus = 'playing' | 'paused' | 'won' | 'stuck';

export interface MahjongGameState {
  readonly seed: number;
  readonly difficulty: MahjongDifficulty;
  readonly tiles: readonly MahjongBoardTile[];
  readonly selectedTileId: string | null;
  readonly score: number;
  readonly scoreBreakdown: MahjongScoreBreakdownTotals;
  readonly lastMoveBreakdown: MahjongMoveScoreBreakdown | null;
  readonly discoveredTileIds: readonly string[];
  readonly moves: number;
  readonly comboStreak: number;
  readonly status: MahjongGameStatus;
  readonly undoStack: readonly MahjongMoveRecord[];
  readonly hintPairIds: readonly [string, string] | null;
  readonly hintsUsed: number;
  readonly shufflesUsed: number;
}

export interface GardenSpiritState {
  readonly difficulty: MahjongDifficulty;
  readonly tiles: readonly MahjongBoardTile[];
  readonly score: number;
  readonly scoreBreakdown: MahjongScoreBreakdownTotals;
  readonly lastMoveBreakdown: MahjongMoveScoreBreakdown | null;
  readonly discoveredTileIds: readonly string[];
  readonly moves: number;
  readonly completed: boolean;
  readonly completionTimeSec: number | null;
  readonly stuck: boolean;
  readonly lastMatchedKindIds: readonly [string, string] | null;
  readonly lastMatchedTileIds: readonly [string, string] | null;
}

export type MahjongWinner = 'player' | 'spirit' | 'draw';
export type MahjongWinReason = 'cleared_first' | 'more_tiles' | 'higher_score' | 'draw';

export interface MahjongWinnerResult {
  readonly winner: MahjongWinner;
  readonly reason: MahjongWinReason;
  readonly playerTilesRemoved: number;
  readonly spiritTilesRemoved: number;
}

export interface MahjongStatsRecord {
  readonly gamesPlayed: number;
  readonly gamesCompleted: number;
  readonly winsVsSpirit: number;
  readonly bestTimeSeconds: number | null;
  readonly highestScore: number;
  readonly lastDifficulty: MahjongDifficulty;
  readonly lastBotScore: number;
  readonly lastBotCompleted: boolean;
}
