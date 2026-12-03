import AsyncStorage from '@react-native-async-storage/async-storage';

import { cloudflareApiRequest } from '@/lib/cloudflare/client';
import { isCloudflareBackendEnabled } from '@/lib/cloudflare/config';
import { getSupabaseClient } from '@/lib/supabase';

import type { MahjongDifficulty, MahjongStatsRecord } from './types';

const LOCAL_STATS_KEY = 'our_universe_mahjong_local_stats_v1';
const LOCAL_TUTORIAL_KEY_PREFIX = 'our_universe_mahjong_tutorial_completed_v1';

let mahjongStatsSchemaUnavailable = false;

function isMissingStatsSchemaError(err: { code?: string; message?: string; status?: number }): boolean {
  const code = err.code ?? '';
  const msg = (err.message ?? '').toLowerCase();
  return (
    err.status === 404 ||
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('mahjong_stats') ||
    msg.includes('not found')
  );
}

function getLocalTutorialKey(userId: string | null): string {
  return userId ? `${LOCAL_TUTORIAL_KEY_PREFIX}:${userId}` : LOCAL_TUTORIAL_KEY_PREFIX;
}

export const DEFAULT_MAHJONG_STATS: MahjongStatsRecord = {
  gamesPlayed: 0,
  gamesCompleted: 0,
  winsVsSpirit: 0,
  bestTimeSeconds: null,
  highestScore: 0,
  lastDifficulty: 'clever',
  lastBotScore: 0,
  lastBotCompleted: false,
};

function normalizeStatsRecord(raw: unknown): MahjongStatsRecord | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  const difficulty =
    obj.lastDifficulty === 'gentle' ||
    obj.lastDifficulty === 'clever' ||
    obj.lastDifficulty === 'master'
      ? obj.lastDifficulty
      : 'clever';

  if (
    typeof obj.gamesPlayed !== 'number' ||
    typeof obj.gamesCompleted !== 'number' ||
    typeof obj.winsVsSpirit !== 'number' ||
    typeof obj.highestScore !== 'number'
  ) {
    return null;
  }

  return {
    gamesPlayed: obj.gamesPlayed,
    gamesCompleted: obj.gamesCompleted,
    winsVsSpirit: obj.winsVsSpirit,
    bestTimeSeconds: typeof obj.bestTimeSeconds === 'number' ? obj.bestTimeSeconds : null,
    highestScore: obj.highestScore,
    lastDifficulty: difficulty,
    lastBotScore: typeof obj.lastBotScore === 'number' ? obj.lastBotScore : 0,
    lastBotCompleted: Boolean(obj.lastBotCompleted),
  };
}

export async function fetchMahjongStats(userId: string | null): Promise<MahjongStatsRecord> {
  if (isCloudflareBackendEnabled()) {
    if (userId) {
      const res = await cloudflareApiRequest<{ stats: MahjongStatsRecord }>('/api/mahjong/stats');
      if (res.ok && res.data?.stats) {
        return res.data.stats;
      }
    }
  } else {
    const client = getSupabaseClient();
    if (client && userId && !mahjongStatsSchemaUnavailable) {
      try {
        const { data, error, status } = await client
          .from('mahjong_stats')
          .select(
            'games_played, games_completed, wins_vs_spirit, best_time_seconds, highest_score, last_difficulty, last_bot_score, last_bot_completed',
          )
          .eq('user_id', userId)
          .maybeSingle();

        if (error && isMissingStatsSchemaError({ code: error.code, message: error.message, status })) {
          mahjongStatsSchemaUnavailable = true;
        }

        if (!error && data) {
          const diff =
            data.last_difficulty === 'gentle' ||
            data.last_difficulty === 'clever' ||
            data.last_difficulty === 'master'
              ? data.last_difficulty
              : 'clever';
          return {
            gamesPlayed: data.games_played ?? 0,
            gamesCompleted: data.games_completed ?? 0,
            winsVsSpirit: data.wins_vs_spirit ?? 0,
            bestTimeSeconds:
              typeof data.best_time_seconds === 'number' ? data.best_time_seconds : null,
            highestScore: data.highest_score ?? 0,
            lastDifficulty: diff,
            lastBotScore: data.last_bot_score ?? 0,
            lastBotCompleted: Boolean(data.last_bot_completed),
          };
        }
      } catch {
        // Fall through to local stats fallback if schema is not ready yet.
      }
    }
  }

  try {
    const raw = await AsyncStorage.getItem(LOCAL_STATS_KEY);
    if (raw) {
      const parsed = normalizeStatsRecord(JSON.parse(raw));
      if (parsed) {
        return parsed;
      }
    }
  } catch {
    // Ignore storage read errors.
  }

  return DEFAULT_MAHJONG_STATS;
}

export async function recordMahjongStatsResult(input: {
  readonly userId: string | null;
  readonly completed: boolean;
  readonly beatSpirit: boolean;
  readonly timeSeconds: number;
  readonly score: number;
  readonly difficulty: MahjongDifficulty;
  readonly botScore: number;
  readonly botCompleted: boolean;
}): Promise<MahjongStatsRecord> {
  if (isCloudflareBackendEnabled()) {
    if (input.userId) {
      const res = await cloudflareApiRequest<MahjongStatsRecord>('/api/mahjong/stats', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          completed: input.completed,
          beatSpirit: input.beatSpirit,
          timeSeconds: input.timeSeconds,
          score: input.score,
          difficulty: input.difficulty,
          botScore: input.botScore,
          botCompleted: input.botCompleted,
        }),
      });
      if (res.ok && res.data) {
        return res.data;
      }
    }
  } else {
    const client = getSupabaseClient();
    if (client && input.userId) {
      try {
        const { data, error } = await client.rpc('record_mahjong_result', {
          p_completed: input.completed,
          p_beat_spirit: input.beatSpirit,
          p_time_seconds: Math.max(0, Math.floor(input.timeSeconds)),
          p_score: Math.max(0, Math.floor(input.score)),
          p_difficulty: input.difficulty,
          p_bot_score: Math.max(0, Math.floor(input.botScore)),
          p_bot_completed: input.botCompleted,
        });

        const normalized = normalizeStatsRecord(data);
        if (!error && normalized) {
          return normalized;
        }
      } catch {
        // Fall back cleanly to local persistence if RPC is unavailable.
      }
    }
  }

  const prev = await fetchMahjongStats(null);
  const next: MahjongStatsRecord = {
    gamesPlayed: prev.gamesPlayed + 1,
    gamesCompleted: prev.gamesCompleted + (input.completed ? 1 : 0),
    winsVsSpirit: prev.winsVsSpirit + (input.completed && input.beatSpirit ? 1 : 0),
    bestTimeSeconds: !input.completed
      ? prev.bestTimeSeconds
      : prev.bestTimeSeconds === null
        ? input.timeSeconds
        : Math.min(prev.bestTimeSeconds, input.timeSeconds),
    highestScore: Math.max(prev.highestScore, input.score),
    lastDifficulty: input.difficulty,
    lastBotScore: input.botScore,
    lastBotCompleted: input.botCompleted,
  };

  try {
    await AsyncStorage.setItem(LOCAL_STATS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage write errors.
  }

  return next;
}

export async function fetchMahjongTutorialCompleted(userId: string | null): Promise<boolean> {
  if (isCloudflareBackendEnabled()) {
    if (userId) {
      const res = await cloudflareApiRequest<{
        stats: MahjongStatsRecord & { tutorialCompleted?: boolean };
      }>('/api/mahjong/stats');
      if (res.ok && typeof res.data?.stats?.tutorialCompleted === 'boolean') {
        return res.data.stats.tutorialCompleted;
      }
    }
  } else {
    const client = getSupabaseClient();
    if (client && userId) {
      try {
        const { data, error } = await client
          .from('mahjong_stats')
          .select('tutorial_completed')
          .eq('user_id', userId)
          .maybeSingle();

        if (!error && data && typeof data.tutorial_completed === 'boolean') {
          return data.tutorial_completed;
        }
      } catch {
        // Fall back cleanly to AsyncStorage if migration is not yet applied.
      }
    }
  }

  try {
    const raw = await AsyncStorage.getItem(getLocalTutorialKey(userId));
    return raw === 'true';
  } catch {
    return false;
  }
}

export async function saveMahjongTutorialCompleted(
  userId: string | null,
  completed = true,
): Promise<void> {
  try {
    await AsyncStorage.setItem(getLocalTutorialKey(userId), completed ? 'true' : 'false');
  } catch {
    // Ignore local storage errors.
  }

  if (isCloudflareBackendEnabled() && userId) {
    await cloudflareApiRequest('/api/mahjong/tutorial', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ completed }),
    });
    return;
  }

  const client = getSupabaseClient();
  if (client && userId) {
    try {
      await client.rpc('set_mahjong_tutorial_completed', {
        p_completed: completed,
      });
    } catch {
      // Keep local persistence if RPC is not yet deployed.
    }
  }
}
