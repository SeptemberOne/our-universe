import type { MahjongDifficulty } from './types';

export const MAHJONG_LEADERBOARD_LIMIT = 10;
export const MAHJONG_PLAYER_NAME_MAX_LENGTH = 40;

export interface MahjongLeaderboardEntry {
  readonly id: string;
  readonly roundCompletionId?: string;
  readonly playerName: string;
  readonly score: number;
  readonly difficulty: MahjongDifficulty;
  readonly timeSeconds: number;
  readonly createdAt: string;
}

export interface MahjongLeaderboardSubmitOutcome {
  readonly qualified: boolean;
  readonly duplicate: boolean;
  readonly rank: number | null;
  readonly entries: readonly MahjongLeaderboardEntry[];
}

export function sanitizeLeaderboardPlayerName(rawName: string): string {
  return rawName.trim().slice(0, MAHJONG_PLAYER_NAME_MAX_LENGTH);
}

export function sortLeaderboardEntries(
  entries: readonly MahjongLeaderboardEntry[],
): MahjongLeaderboardEntry[] {
  return [...entries]
    .sort((a, b) => {
      if (b.score !== a.score) {
        return b.score - a.score;
      }
      return a.createdAt.localeCompare(b.createdAt);
    })
    .slice(0, MAHJONG_LEADERBOARD_LIMIT);
}

/**
 * Pure Top-10 leaderboard evaluation & insertion used by tests and local-mode fallback.
 * Enforces highest-score-first ranking, Top 10 cutoff, and duplicate round idempotency.
 */
export function evaluateTop10Submission(
  currentEntries: readonly MahjongLeaderboardEntry[],
  candidate: {
    readonly id: string;
    readonly roundCompletionId: string;
    readonly playerName: string;
    readonly score: number;
    readonly difficulty: MahjongDifficulty;
    readonly timeSeconds: number;
    readonly createdAt: string;
  },
): MahjongLeaderboardSubmitOutcome {
  const sorted = sortLeaderboardEntries(currentEntries);
  const existingIdx = sorted.findIndex(
    (entry) => entry.roundCompletionId && entry.roundCompletionId === candidate.roundCompletionId,
  );
  if (existingIdx >= 0) {
    return {
      qualified: true,
      duplicate: true,
      rank: existingIdx + 1,
      entries: sorted,
    };
  }

  const tenth = sorted[MAHJONG_LEADERBOARD_LIMIT - 1];
  if (sorted.length >= MAHJONG_LEADERBOARD_LIMIT && tenth && candidate.score <= tenth.score) {
    return {
      qualified: false,
      duplicate: false,
      rank: null,
      entries: sorted,
    };
  }

  const nextEntry: MahjongLeaderboardEntry = {
    id: candidate.id,
    roundCompletionId: candidate.roundCompletionId,
    playerName: sanitizeLeaderboardPlayerName(candidate.playerName),
    score: Math.max(0, Math.floor(candidate.score)),
    difficulty: candidate.difficulty,
    timeSeconds: Math.max(0, Math.floor(candidate.timeSeconds)),
    createdAt: candidate.createdAt,
  };

  const nextSorted = sortLeaderboardEntries([...sorted, nextEntry]);
  const rankIdx = nextSorted.findIndex((entry) => entry.id === nextEntry.id);

  return {
    qualified: rankIdx >= 0,
    duplicate: false,
    rank: rankIdx >= 0 ? rankIdx + 1 : null,
    entries: nextSorted,
  };
}
