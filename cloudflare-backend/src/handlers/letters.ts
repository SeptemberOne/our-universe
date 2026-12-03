import {
  errorResponse,
  getMemberCoupleId,
  jsonResponse,
  readJsonBody,
} from '../http.js';
import type { AuthContext, Env } from '../types.js';

export async function handleLetterRoutes(
  request: Request,
  env: Env,
  path: string,
  auth: AuthContext,
): Promise<Response | null> {
  if (!path.startsWith('/api/letters')) {
    return null;
  }

  const coupleId = await getMemberCoupleId(env, auth.userId);
  if (!coupleId) {
    return errorResponse(request, env, 'COUPLE_REQUIRED', 'Couple membership required.', 400);
  }

  const method = request.method.toUpperCase();

  if (method === 'GET' && path === '/api/letters') {
    const rows = await env.DB.prepare(
      `SELECT id, couple_id, author_id, title, body, letter_type, open_when_category, reward_mode, created_at, updated_at
       FROM love_letters
       WHERE couple_id = ?
       ORDER BY created_at DESC`,
    )
      .bind(coupleId)
      .all();

    return jsonResponse(request, env, { letters: rows.results });
  }

  if (method === 'POST' && path === '/api/letters') {
    const body = await readJsonBody<{
      title?: string;
      body?: string;
      letterType?: string;
      openWhenCategory?: string | null;
      rewardMode?: string;
    }>(request);

    const title = body?.title?.trim() ?? '';
    const letterBody = body?.body?.trim() ?? '';
    const letterType = body?.letterType?.trim() || 'love_letter';
    const openWhenCategory = body?.openWhenCategory?.trim() || null;
    const rewardMode = body?.rewardMode?.trim() || 'none';

    if (title.length < 1 || title.length > 120 || letterBody.length < 1 || letterBody.length > 8000) {
      return errorResponse(request, env, 'INVALID_INPUT', 'Invalid letter title or body.', 400);
    }

    const id = crypto.randomUUID();
    const nowIso = new Date().toISOString();

    await env.DB.prepare(
      `INSERT INTO love_letters (id, couple_id, author_id, title, body, letter_type, open_when_category, reward_mode, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(
        id,
        coupleId,
        auth.userId,
        title,
        letterBody,
        letterType,
        openWhenCategory,
        rewardMode,
        nowIso,
        nowIso,
      )
      .run();

    const created = await env.DB.prepare(
      `SELECT id, couple_id, author_id, title, body, letter_type, open_when_category, reward_mode, created_at, updated_at
       FROM love_letters WHERE id = ? LIMIT 1`,
    )
      .bind(id)
      .first();

    return jsonResponse(request, env, { letter: created }, 201);
  }

  const rewardMatch = path.match(/^\/api\/letters\/([0-9a-f-]+)\/claim-reward$/i);
  if (method === 'POST' && rewardMatch) {
    const letterId = rewardMatch[1];
    const body = await readJsonBody<{ trigger?: string }>(request);
    const trigger = body?.trigger === 'read_open_when' ? 'read_open_when' : body?.trigger === 'send' ? 'send' : null;
    if (!trigger) {
      return errorResponse(request, env, 'INVALID_INPUT', 'Invalid reward trigger.', 400);
    }

    const letter = await env.DB.prepare(
      'SELECT id, couple_id, author_id FROM love_letters WHERE id = ? AND couple_id = ? LIMIT 1',
    )
      .bind(letterId, coupleId)
      .first<{ id: string; couple_id: string; author_id: string }>();

    if (!letter) {
      return errorResponse(request, env, 'NOT_FOUND', 'Letter not found.', 404);
    }

    const starsAwarded = trigger === 'send' ? 3 : 2;
    const nowIso = new Date().toISOString();
    const claimId = crypto.randomUUID();

    try {
      await env.DB.batch([
        env.DB.prepare(
          `INSERT INTO letter_star_reward_claims (id, couple_id, user_id, letter_id, reward_trigger, stars_awarded, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        ).bind(claimId, coupleId, auth.userId, letterId, trigger, starsAwarded, nowIso),
        env.DB.prepare(
          `INSERT INTO couple_star_wallets (couple_id, star_balance, lifetime_stars, updated_at)
           VALUES (?, ?, ?, ?)
           ON CONFLICT (couple_id) DO UPDATE SET
             star_balance = star_balance + excluded.star_balance,
             lifetime_stars = lifetime_stars + excluded.lifetime_stars,
             updated_at = excluded.updated_at`,
        ).bind(coupleId, starsAwarded, starsAwarded, nowIso),
      ]);

      const wallet = await env.DB.prepare(
        'SELECT star_balance, lifetime_stars FROM couple_star_wallets WHERE couple_id = ? LIMIT 1',
      )
        .bind(coupleId)
        .first<{ star_balance: number; lifetime_stars: number }>();

      return jsonResponse(request, env, {
        awarded: true,
        alreadyClaimed: false,
        starsAwarded,
        starBalance: wallet?.star_balance ?? starsAwarded,
        lifetimeStars: wallet?.lifetime_stars ?? starsAwarded,
      });
    } catch {
      const wallet = await env.DB.prepare(
        'SELECT star_balance, lifetime_stars FROM couple_star_wallets WHERE couple_id = ? LIMIT 1',
      )
        .bind(coupleId)
        .first<{ star_balance: number; lifetime_stars: number }>();

      return jsonResponse(request, env, {
        awarded: false,
        alreadyClaimed: true,
        starsAwarded: 0,
        starBalance: wallet?.star_balance ?? 0,
        lifetimeStars: wallet?.lifetime_stars ?? 0,
      });
    }
  }

  const transMatch = path.match(/^\/api\/letters\/([0-9a-f-]+)\/translations$/i);
  if (transMatch) {
    const letterId = transMatch[1];
    const url = new URL(request.url);

    if (method === 'GET') {
      const targetLanguage = url.searchParams.get('targetLanguage') === 'zh-CN' ? 'zh-CN' : 'en';
      const row = await env.DB.prepare(
        `SELECT id, letter_id, couple_id, source_language, target_language, translated_title, translated_body,
                translated_custom_occasion, source_hash, source_updated_at, provider, model, model_name, created_at, updated_at
         FROM love_letter_translations
         WHERE letter_id = ? AND couple_id = ? AND target_language = ?
         LIMIT 1`,
      )
        .bind(letterId, coupleId, targetLanguage)
        .first();
      return jsonResponse(request, env, { translation: row ?? null });
    }

    if (method === 'PUT') {
      const body = await readJsonBody<{
        sourceLanguage?: string;
        targetLanguage?: string;
        translatedTitle?: string;
        translatedBody?: string;
        translatedCustomOccasion?: string | null;
        sourceHash?: string | null;
        sourceUpdatedAt?: string;
        provider?: string | null;
        model?: string | null;
        modelName?: string | null;
      }>(request);

      const sourceLanguage = body?.sourceLanguage === 'zh-CN' ? 'zh-CN' : 'en';
      const targetLanguage = body?.targetLanguage === 'zh-CN' ? 'zh-CN' : 'en';
      const translatedTitle = body?.translatedTitle?.trim() ?? '';
      const translatedBody = body?.translatedBody?.trim() ?? '';
      const translatedCustomOccasion =
        typeof body?.translatedCustomOccasion === 'string'
          ? body.translatedCustomOccasion.trim() || null
          : null;
      const sourceHash = typeof body?.sourceHash === 'string' ? body.sourceHash.trim() || null : null;
      const sourceUpdatedAt = body?.sourceUpdatedAt?.trim() ?? '';
      const provider = typeof body?.provider === 'string' ? body.provider.trim() || null : null;
      const model =
        typeof body?.model === 'string'
          ? body.model.trim() || null
          : typeof body?.modelName === 'string'
            ? body.modelName.trim() || null
            : null;

      if (!translatedTitle || !translatedBody || !sourceUpdatedAt) {
        return errorResponse(request, env, 'INVALID_INPUT', 'Missing translation fields.', 400);
      }

      const letter = await env.DB.prepare(
        'SELECT id FROM love_letters WHERE id = ? AND couple_id = ? LIMIT 1',
      )
        .bind(letterId, coupleId)
        .first();
      if (!letter) {
        return errorResponse(request, env, 'NOT_FOUND', 'Letter not found.', 404);
      }

      const nowIso = new Date().toISOString();
      const id = crypto.randomUUID();
      await env.DB.prepare(
        `INSERT INTO love_letter_translations (
           id, letter_id, couple_id, source_language, target_language,
           translated_title, translated_body, translated_custom_occasion,
           source_hash, source_updated_at, provider, model, model_name, created_at, updated_at
         )
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (letter_id, target_language) DO UPDATE SET
           source_language = excluded.source_language,
           translated_title = excluded.translated_title,
           translated_body = excluded.translated_body,
           translated_custom_occasion = excluded.translated_custom_occasion,
           source_hash = excluded.source_hash,
           source_updated_at = excluded.source_updated_at,
           provider = excluded.provider,
           model = excluded.model,
           model_name = excluded.model_name,
           updated_at = excluded.updated_at`,
      )
        .bind(
          id,
          letterId,
          coupleId,
          sourceLanguage,
          targetLanguage,
          translatedTitle,
          translatedBody,
          translatedCustomOccasion,
          sourceHash,
          sourceUpdatedAt,
          provider,
          model,
          model,
          nowIso,
          nowIso,
        )
        .run();

      const saved = await env.DB.prepare(
        `SELECT id, letter_id, couple_id, source_language, target_language, translated_title, translated_body,
                translated_custom_occasion, source_hash, source_updated_at, provider, model, model_name, created_at, updated_at
         FROM love_letter_translations
         WHERE letter_id = ? AND couple_id = ? AND target_language = ?
         LIMIT 1`,
      )
        .bind(letterId, coupleId, targetLanguage)
        .first();

      return jsonResponse(request, env, { translation: saved });
    }
  }

  const singleMatch = path.match(/^\/api\/letters\/([0-9a-f-]+)$/i);
  if (singleMatch) {
    const letterId = singleMatch[1];

    if (method === 'GET') {
      const letter = await env.DB.prepare(
        `SELECT id, couple_id, author_id, title, body, letter_type, open_when_category, reward_mode, created_at, updated_at
         FROM love_letters WHERE id = ? AND couple_id = ? LIMIT 1`,
      )
        .bind(letterId, coupleId)
        .first();
      if (!letter) {
        return errorResponse(request, env, 'NOT_FOUND', 'Letter not found.', 404);
      }
      return jsonResponse(request, env, { letter });
    }

    if (method === 'PATCH') {
      const body = await readJsonBody<{
        title?: string;
        body?: string;
        letterType?: string;
        openWhenCategory?: string | null;
      }>(request);

      const title = body?.title?.trim() ?? '';
      const letterBody = body?.body?.trim() ?? '';
      const letterType = body?.letterType?.trim() || 'love_letter';
      const openWhenCategory = body?.openWhenCategory?.trim() || null;

      if (title.length < 1 || title.length > 120 || letterBody.length < 1 || letterBody.length > 8000) {
        return errorResponse(request, env, 'INVALID_INPUT', 'Invalid letter fields.', 400);
      }

      const nowIso = new Date().toISOString();
      const res = await env.DB.prepare(
        `UPDATE love_letters
         SET title = ?, body = ?, letter_type = ?, open_when_category = ?, updated_at = ?
         WHERE id = ? AND couple_id = ? AND author_id = ?`,
      )
        .bind(title, letterBody, letterType, openWhenCategory, nowIso, letterId, coupleId, auth.userId)
        .run();

      if ((res.meta.changes ?? 0) === 0) {
        return errorResponse(request, env, 'FORBIDDEN_OR_NOT_FOUND', 'Cannot update letter.', 403);
      }

      const updated = await env.DB.prepare(
        `SELECT id, couple_id, author_id, title, body, letter_type, open_when_category, reward_mode, created_at, updated_at
         FROM love_letters WHERE id = ? LIMIT 1`,
      )
        .bind(letterId)
        .first();
      return jsonResponse(request, env, { letter: updated });
    }

    if (method === 'DELETE') {
      const res = await env.DB.prepare(
        'DELETE FROM love_letters WHERE id = ? AND couple_id = ? AND author_id = ?',
      )
        .bind(letterId, coupleId, auth.userId)
        .run();

      if ((res.meta.changes ?? 0) === 0) {
        return errorResponse(request, env, 'FORBIDDEN_OR_NOT_FOUND', 'Cannot delete letter.', 403);
      }
      return jsonResponse(request, env, { ok: true });
    }
  }

  return null;
}
