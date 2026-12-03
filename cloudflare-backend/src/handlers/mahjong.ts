import {
  errorResponse,
  getMemberCoupleId,
  jsonResponse,
  readJsonBody,
} from '../http.js';
import type { AuthContext, Env } from '../types.js';

export async function handleMahjongRoutes(
  request: Request,
  env: Env,
  path: string,
  auth: AuthContext,
): Promise<Response | null> {
  if (!path.startsWith('/api/mahjong')) {
    return null;
  }

  const method = request.method.toUpperCase();

  if (method === 'GET' && path === '/api/mahjong/stats') {
    const row = await env.DB.prepare(
      `SELECT games_played, games_completed, wins_vs_spirit, best_time_seconds, highest_score,
              last_difficulty, last_bot_score, last_bot_completed, tutorial_completed
       FROM mahjong_stats
       WHERE user_id = ?
       LIMIT 1`,
    )
      .bind(auth.userId)
      .first<{
        games_played: number;
        games_completed: number;
        wins_vs_spirit: number;
        best_time_seconds: number | null;
        highest_score: number;
        last_difficulty: string;
        last_bot_score: number;
        last_bot_completed: number;
        tutorial_completed: number;
      }>();

    return jsonResponse(request, env, {
      stats: row
        ? {
            gamesPlayed: row.games_played,
            gamesCompleted: row.games_completed,
            winsVsSpirit: row.wins_vs_spirit,
            bestTimeSeconds: row.best_time_seconds,
            highestScore: row.highest_score,
            lastDifficulty: row.last_difficulty,
            lastBotScore: row.last_bot_score,
            lastBotCompleted: row.last_bot_completed === 1,
            tutorialCompleted: row.tutorial_completed === 1,
          }
        : {
            gamesPlayed: 0,
            gamesCompleted: 0,
            winsVsSpirit: 0,
            bestTimeSeconds: null,
            highestScore: 0,
            lastDifficulty: 'clever',
            lastBotScore: 0,
            lastBotCompleted: false,
            tutorialCompleted: false,
          },
    });
  }

  if (method === 'POST' && path === '/api/mahjong/stats') {
    const body = await readJsonBody<{
      completed?: boolean;
      beatSpirit?: boolean;
      timeSeconds?: number;
      score?: number;
      difficulty?: string;
      botScore?: number;
      botCompleted?: boolean;
    }>(request);

    const completed = Boolean(body?.completed);
    const beatSpirit = Boolean(body?.beatSpirit);
    const timeSeconds = Math.max(0, Math.floor(body?.timeSeconds ?? 0));
    const score = Math.max(0, Math.floor(body?.score ?? 0));
    const difficulty =
      body?.difficulty === 'gentle' || body?.difficulty === 'master' ? body.difficulty : 'clever';
    const botScore = Math.max(0, Math.floor(body?.botScore ?? 0));
    const botCompleted = body?.botCompleted ? 1 : 0;

    const coupleId = await getMemberCoupleId(env, auth.userId);
    const nowIso = new Date().toISOString();

    await env.DB.prepare(
      `INSERT INTO mahjong_stats (
         user_id, couple_id, games_played, games_completed, wins_vs_spirit, best_time_seconds,
         highest_score, last_difficulty, last_bot_score, last_bot_completed, tutorial_completed, updated_at
       )
       VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?, 0, ?)
       ON CONFLICT (user_id) DO UPDATE SET
         couple_id = excluded.couple_id,
         games_played = games_played + 1,
         games_completed = games_completed + excluded.games_completed,
         wins_vs_spirit = wins_vs_spirit + excluded.wins_vs_spirit,
         best_time_seconds = CASE
           WHEN excluded.games_completed = 0 THEN best_time_seconds
           WHEN best_time_seconds IS NULL THEN excluded.best_time_seconds
           ELSE MIN(best_time_seconds, excluded.best_time_seconds)
         END,
         highest_score = MAX(highest_score, excluded.highest_score),
         last_difficulty = excluded.last_difficulty,
         last_bot_score = excluded.last_bot_score,
         last_bot_completed = excluded.last_bot_completed,
         updated_at = excluded.updated_at`,
    )
      .bind(
        auth.userId,
        coupleId,
        completed ? 1 : 0,
        completed && beatSpirit ? 1 : 0,
        completed ? timeSeconds : null,
        score,
        difficulty,
        botScore,
        botCompleted,
        nowIso,
      )
      .run();

    const updated = await env.DB.prepare(
      `SELECT games_played, games_completed, wins_vs_spirit, best_time_seconds, highest_score,
              last_difficulty, last_bot_score, last_bot_completed
       FROM mahjong_stats WHERE user_id = ? LIMIT 1`,
    )
      .bind(auth.userId)
      .first<{
        games_played: number;
        games_completed: number;
        wins_vs_spirit: number;
        best_time_seconds: number | null;
        highest_score: number;
        last_difficulty: string;
        last_bot_score: number;
        last_bot_completed: number;
      }>();

    return jsonResponse(request, env, {
      gamesPlayed: updated?.games_played ?? 1,
      gamesCompleted: updated?.games_completed ?? (completed ? 1 : 0),
      winsVsSpirit: updated?.wins_vs_spirit ?? 0,
      bestTimeSeconds: updated?.best_time_seconds ?? null,
      highestScore: updated?.highest_score ?? score,
      lastDifficulty: updated?.last_difficulty ?? difficulty,
      lastBotScore: updated?.last_bot_score ?? botScore,
      lastBotCompleted: (updated?.last_bot_completed ?? 0) === 1,
    });
  }

  if (method === 'POST' && path === '/api/mahjong/tutorial') {
    const body = await readJsonBody<{ completed?: boolean }>(request);
    const completed = body?.completed !== false ? 1 : 0;
    const coupleId = await getMemberCoupleId(env, auth.userId);
    const nowIso = new Date().toISOString();

    await env.DB.prepare(
      `INSERT INTO mahjong_stats (user_id, couple_id, tutorial_completed, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT (user_id) DO UPDATE SET
         couple_id = excluded.couple_id,
         tutorial_completed = excluded.tutorial_completed,
         updated_at = excluded.updated_at`,
    )
      .bind(auth.userId, coupleId, completed, nowIso)
      .run();

    return jsonResponse(request, env, { ok: true, tutorialCompleted: completed === 1 });
  }

  if (path === '/api/mahjong/leaderboard') {
    const coupleId = await getMemberCoupleId(env, auth.userId);
    if (!coupleId) {
      return errorResponse(request, env, 'COUPLE_REQUIRED', 'Couple membership required.', 400);
    }

    if (method === 'GET') {
      const rows = await env.DB.prepare(
        `SELECT id, player_name, score, difficulty, time_seconds, created_at
         FROM mahjong_leaderboard
         WHERE couple_id = ?
         ORDER BY score DESC, created_at ASC
         LIMIT 10`,
      )
        .bind(coupleId)
        .all();
      return jsonResponse(request, env, { entries: rows.results });
    }

    if (method === 'POST') {
      const body = await readJsonBody<{
        roundCompletionId?: string;
        playerName?: string;
        score?: number;
        difficulty?: string;
        timeSeconds?: number;
      }>(request);

      const roundCompletionId = body?.roundCompletionId?.trim() ?? '';
      const playerName = body?.playerName?.trim().slice(0, 32) ?? '';
      const score = Math.max(0, Math.floor(body?.score ?? 0));
      const difficulty =
        body?.difficulty === 'gentle' || body?.difficulty === 'master' ? body.difficulty : 'clever';
      const timeSeconds = Math.max(0, Math.floor(body?.timeSeconds ?? 0));

      if (!roundCompletionId || !playerName) {
        return errorResponse(request, env, 'INVALID_INPUT', 'roundCompletionId and playerName required.', 400);
      }

      const id = crypto.randomUUID();
      const nowIso = new Date().toISOString();
      let duplicate = false;

      try {
        await env.DB.prepare(
          `INSERT INTO mahjong_leaderboard (id, couple_id, user_id, round_completion_id, player_name, score, difficulty, time_seconds, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
          .bind(id, coupleId, auth.userId, roundCompletionId, playerName, score, difficulty, timeSeconds, nowIso)
          .run();
      } catch {
        duplicate = true;
      }

      const topRows = await env.DB.prepare(
        `SELECT id, round_completion_id, player_name, score, difficulty, time_seconds, created_at
         FROM mahjong_leaderboard
         WHERE couple_id = ?
         ORDER BY score DESC, created_at ASC
         LIMIT 10`,
      )
        .bind(coupleId)
        .all<{
          id: string;
          round_completion_id: string;
          player_name: string;
          score: number;
          difficulty: string;
          time_seconds: number;
          created_at: string;
        }>();

      const rankIdx = topRows.results.findIndex(
        (r) => r.round_completion_id === roundCompletionId,
      );

      return jsonResponse(request, env, {
        qualified: rankIdx !== -1,
        duplicate,
        rank: rankIdx !== -1 ? rankIdx + 1 : null,
        entries: topRows.results,
      });
    }
  }

  return null;
}
