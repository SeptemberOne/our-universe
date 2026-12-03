import AsyncStorage from '@react-native-async-storage/async-storage';

import { cloudflareApiRequest } from '@/lib/cloudflare/client';
import { isCloudflareBackendEnabled } from '@/lib/cloudflare/config';
import { getSupabaseClient } from '@/lib/supabase';

import {
  MAHJONG_LEADERBOARD_LIMIT,
  type MahjongLeaderboardEntry,
  type MahjongLeaderboardSubmitOutcome,
  evaluateTop10Submission,
  sanitizeLeaderboardPlayerName,
  sortLeaderboardEntries,
} from './mahjongLeaderboardLogic';
import type { MahjongDifficulty } from './types';

const LOCAL_LEADERBOARD_KEY = 'our_universe_mahjong_leaderboard_v1';

export type LeaderboardServiceResult<T> =
  | { readonly ok: true; readonly data: T }
  | { readonly ok: false; readonly errorKey: 'invalidName' | 'notConfigured' | 'migrationMissing' | 'unknown' };

function normalizeEntry(raw: unknown): MahjongLeaderboardEntry | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === 'string' ? obj.id : null;
  const playerName =
    typeof obj.playerName === 'string'
      ? obj.playerName
      : typeof obj.player_name === 'string'
        ? obj.player_name
        : null;
  const score = typeof obj.score === 'number' ? obj.score : null;
  const difficulty =
    obj.difficulty === 'gentle' || obj.difficulty === 'clever' || obj.difficulty === 'master'
      ? obj.difficulty
      : 'clever';
  const timeSeconds =
    typeof obj.timeSeconds === 'number'
      ? obj.timeSeconds
      : typeof obj.time_seconds === 'number'
        ? obj.time_seconds
        : 0;
  const createdAt =
    typeof obj.createdAt === 'string'
      ? obj.createdAt
      : typeof obj.created_at === 'string'
        ? obj.created_at
        : new Date().toISOString();

  if (!id || !playerName || score === null) {
    return null;
  }

  return {
    id,
    roundCompletionId:
      typeof obj.roundCompletionId === 'string'
        ? obj.roundCompletionId
        : typeof obj.round_completion_id === 'string'
          ? obj.round_completion_id
          : undefined,
    playerName,
    score,
    difficulty,
    timeSeconds,
    createdAt,
  };
}

function isMissingLeaderboardMigrationError(err: { code?: string; message?: string }): boolean {
  const code = err.code ?? '';
  const msg = (err.message ?? '').toLowerCase();
  return (
    code === '42P01' ||
    code === '42883' ||
    code === 'PGRST202' ||
    code === 'PGRST205' ||
    msg.includes('mahjong_leaderboard') ||
    msg.includes('submit_mahjong_leaderboard_score')
  );
}

async function readLocalLeaderboard(): Promise<MahjongLeaderboardEntry[]> {
  try {
    const raw = await AsyncStorage.getItem(LOCAL_LEADERBOARD_KEY);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      return [];
    }
    const entries: MahjongLeaderboardEntry[] = [];
    for (const item of parsed) {
      const normalized = normalizeEntry(item);
      if (normalized) {
        entries.push(normalized);
      }
    }
    return sortLeaderboardEntries(entries);
  } catch {
    return [];
  }
}

export async function fetchMahjongLeaderboard(
  userId: string | null,
): Promise<LeaderboardServiceResult<readonly MahjongLeaderboardEntry[]>> {
  if (isCloudflareBackendEnabled() && userId) {
    const res = await cloudflareApiRequest<{ entries: unknown[] }>('/api/mahjong/leaderboard');
    if (!res.ok || !res.data) {
      return { ok: false, errorKey: 'unknown' };
    }
    const entries: MahjongLeaderboardEntry[] = [];
    for (const row of res.data.entries) {
      const normalized = normalizeEntry(row);
      if (normalized) entries.push(normalized);
    }
    return { ok: true, data: sortLeaderboardEntries(entries) };
  }

  const client = getSupabaseClient();
  if (client && userId) {
    const { data, error } = await client
      .from('mahjong_leaderboard')
      .select('id, player_name, score, difficulty, time_seconds, created_at')
      .order('score', { ascending: false })
      .order('created_at', { ascending: true })
      .limit(MAHJONG_LEADERBOARD_LIMIT);

    if (error) {
      if (isMissingLeaderboardMigrationError(error)) {
        return { ok: false, errorKey: 'migrationMissing' };
      }
      return { ok: false, errorKey: 'unknown' };
    }

    const entries: MahjongLeaderboardEntry[] = [];
    for (const row of data ?? []) {
      const normalized = normalizeEntry(row);
      if (normalized) {
        entries.push(normalized);
      }
    }
    return { ok: true, data: sortLeaderboardEntries(entries) };
  }

  if (client && !userId) {
    return { ok: false, errorKey: 'notConfigured' };
  }

  const local = await readLocalLeaderboard();
  return { ok: true, data: local };
}

export async function submitMahjongLeaderboardScore(input: {
  readonly userId: string | null;
  readonly roundCompletionId: string;
  readonly playerName: string;
  readonly score: number;
  readonly difficulty: MahjongDifficulty;
  readonly timeSeconds: number;
}): Promise<LeaderboardServiceResult<MahjongLeaderboardSubmitOutcome>> {
  const cleanName = sanitizeLeaderboardPlayerName(input.playerName);
  if (cleanName.length === 0) {
    return { ok: false, errorKey: 'invalidName' };
  }

  if (isCloudflareBackendEnabled() && input.userId) {
    const res = await cloudflareApiRequest<{
      qualified: boolean;
      duplicate: boolean;
      rank: number | null;
      entries: unknown[];
    }>('/api/mahjong/leaderboard', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        roundCompletionId: input.roundCompletionId,
        playerName: cleanName,
        score: Math.max(0, Math.floor(input.score)),
        difficulty: input.difficulty,
        timeSeconds: Math.max(0, Math.floor(input.timeSeconds)),
      }),
    });
    if (!res.ok || !res.data) {
      return { ok: false, errorKey: 'unknown' };
    }
    const entries: MahjongLeaderboardEntry[] = [];
    for (const row of res.data.entries) {
      const normalized = normalizeEntry(row);
      if (normalized) entries.push(normalized);
    }
    return {
      ok: true,
      data: {
        qualified: Boolean(res.data.qualified),
        duplicate: Boolean(res.data.duplicate),
        rank: typeof res.data.rank === 'number' ? res.data.rank : null,
        entries: sortLeaderboardEntries(entries),
      },
    };
  }

  const client = getSupabaseClient();
  if (client && input.userId) {
    const { data, error } = await client.rpc('submit_mahjong_leaderboard_score', {
      p_round_completion_id: input.roundCompletionId,
      p_player_name: cleanName,
      p_score: Math.max(0, Math.floor(input.score)),
      p_difficulty: input.difficulty,
      p_time_seconds: Math.max(0, Math.floor(input.timeSeconds)),
    });

    if (error) {
      if (isMissingLeaderboardMigrationError(error)) {
        return { ok: false, errorKey: 'migrationMissing' };
      }
      return { ok: false, errorKey: 'unknown' };
    }

    const payload = (data ?? {}) as Record<string, unknown>;
    const rawEntries = Array.isArray(payload.entries) ? payload.entries : [];
    const entries: MahjongLeaderboardEntry[] = [];
    for (const row of rawEntries) {
      const normalized = normalizeEntry(row);
      if (normalized) {
        entries.push(normalized);
      }
    }

    return {
      ok: true,
      data: {
        qualified: Boolean(payload.qualified),
        duplicate: Boolean(payload.duplicate),
        rank: typeof payload.rank === 'number' ? payload.rank : null,
        entries: sortLeaderboardEntries(entries),
      },
    };
  }

  // Local unconfigured mode fallback
  const current = await readLocalLeaderboard();
  const outcome = evaluateTop10Submission(current, {
    id: `${input.roundCompletionId}-${Date.now()}`,
    roundCompletionId: input.roundCompletionId,
    playerName: cleanName,
    score: input.score,
    difficulty: input.difficulty,
    timeSeconds: input.timeSeconds,
    createdAt: new Date().toISOString(),
  });

  if (outcome.qualified && !outcome.duplicate) {
    try {
      await AsyncStorage.setItem(LOCAL_LEADERBOARD_KEY, JSON.stringify(outcome.entries));
    } catch {
      // Ignore local storage errors.
    }
  }

  return { ok: true, data: outcome };
}
