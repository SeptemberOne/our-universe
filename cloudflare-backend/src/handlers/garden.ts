import {
  errorResponse,
  getMemberCoupleId,
  jsonResponse,
  readJsonBody,
} from '../http.js';
import type { AuthContext, Env } from '../types.js';

const GAME_STAR_REWARDS: Record<string, number> = {
  memory_match: 5,
  photo_jigsaw: 5,
  mahjong: 5,
};

export async function handleGardenRoutes(
  request: Request,
  env: Env,
  path: string,
  auth: AuthContext,
): Promise<Response | null> {
  if (!path.startsWith('/api/garden')) {
    return null;
  }

  const coupleId = await getMemberCoupleId(env, auth.userId);
  if (!coupleId) {
    return errorResponse(request, env, 'COUPLE_REQUIRED', 'Couple membership required.', 400);
  }

  const method = request.method.toUpperCase();

  if (method === 'GET' && path === '/api/garden') {
    const [wallet, inventoryRes, placementsRes, claimsRes] = await Promise.all([
      env.DB.prepare(
        'SELECT star_balance, lifetime_stars FROM couple_star_wallets WHERE couple_id = ? LIMIT 1',
      )
        .bind(coupleId)
        .first<{ star_balance: number; lifetime_stars: number }>(),
      env.DB.prepare(
        'SELECT decoration_id FROM garden_inventory WHERE couple_id = ? ORDER BY purchased_at ASC',
      )
        .bind(coupleId)
        .all<{ decoration_id: string }>(),
      env.DB.prepare(
        'SELECT decoration_id, grid_col, grid_row FROM garden_placements WHERE couple_id = ?',
      )
        .bind(coupleId)
        .all<{ decoration_id: string; grid_col: number; grid_row: number }>(),
      env.DB.prepare(
        `SELECT id, couple_id, user_id, game_type, reward_date, stars_awarded, created_at
         FROM star_reward_claims
         WHERE couple_id = ?
         ORDER BY created_at DESC
         LIMIT 20`,
      )
        .bind(coupleId)
        .all(),
    ]);

    return jsonResponse(request, env, {
      starBalance: wallet?.star_balance ?? 0,
      lifetimeStars: wallet?.lifetime_stars ?? 0,
      ownedIds: inventoryRes.results.map((r) => r.decoration_id),
      placements: placementsRes.results.map((p) => ({
        decorationId: p.decoration_id,
        gridCol: p.grid_col,
        gridRow: p.grid_row,
      })),
      recentClaims: claimsRes.results,
    });
  }

  if (method === 'POST' && path === '/api/garden/rewards/claim') {
    const body = await readJsonBody<{ gameType?: string; completionId?: string }>(request);
    const gameType = body?.gameType?.trim() ?? '';
    const completionId = body?.completionId?.trim() ?? '';
    const starsAwarded = GAME_STAR_REWARDS[gameType];

    if (!starsAwarded || !completionId || completionId.length > 120) {
      return errorResponse(request, env, 'INVALID_INPUT', 'Invalid gameType or completionId.', 400);
    }

    const nowIso = new Date().toISOString();
    const rewardDate = nowIso.slice(0, 10);
    const claimId = crypto.randomUUID();

    try {
      await env.DB.batch([
        env.DB.prepare(
          `INSERT INTO star_reward_claims (id, couple_id, user_id, game_type, reward_date, completion_id, stars_awarded, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        ).bind(claimId, coupleId, auth.userId, gameType, rewardDate, completionId, starsAwarded, nowIso),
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
        alreadyClaimedToday: false,
        starsAwarded,
        starBalance: wallet?.star_balance ?? starsAwarded,
        lifetimeStars: wallet?.lifetime_stars ?? starsAwarded,
        rewardDate,
      });
    } catch {
      const wallet = await env.DB.prepare(
        'SELECT star_balance, lifetime_stars FROM couple_star_wallets WHERE couple_id = ? LIMIT 1',
      )
        .bind(coupleId)
        .first<{ star_balance: number; lifetime_stars: number }>();

      return jsonResponse(request, env, {
        awarded: false,
        alreadyClaimedToday: true,
        starsAwarded: 0,
        starBalance: wallet?.star_balance ?? 0,
        lifetimeStars: wallet?.lifetime_stars ?? 0,
        rewardDate,
      });
    }
  }

  if (method === 'POST' && path === '/api/garden/purchase') {
    const body = await readJsonBody<{ decorationId?: string }>(request);
    const decorationId = body?.decorationId?.trim() ?? '';
    if (!decorationId) {
      return errorResponse(request, env, 'INVALID_INPUT', 'decorationId is required.', 400);
    }

    const decoration = await env.DB.prepare(
      'SELECT id, price FROM garden_decorations WHERE id = ? LIMIT 1',
    )
      .bind(decorationId)
      .first<{ id: string; price: number }>();

    if (!decoration) {
      return errorResponse(request, env, 'INVALID_DECORATION', 'Unknown decoration.', 404);
    }

    const existingOwned = await env.DB.prepare(
      'SELECT decoration_id FROM garden_inventory WHERE couple_id = ? AND decoration_id = ? LIMIT 1',
    )
      .bind(coupleId, decorationId)
      .first();
    if (existingOwned) {
      return errorResponse(request, env, 'ALREADY_OWNED', 'Decoration already owned.', 409);
    }

    const nowIso = new Date().toISOString();
    // Atomic debit + inventory insert: if star_balance < price, UPDATE affects 0 rows
    const debitRes = await env.DB.prepare(
      `UPDATE couple_star_wallets
       SET star_balance = star_balance - ?, updated_at = ?
       WHERE couple_id = ? AND star_balance >= ?`,
    )
      .bind(decoration.price, nowIso, coupleId, decoration.price)
      .run();

    if ((debitRes.meta.changes ?? 0) !== 1) {
      return errorResponse(request, env, 'INSUFFICIENT_STARS', 'Not enough stars.', 409);
    }

    try {
      await env.DB.prepare(
        `INSERT INTO garden_inventory (couple_id, decoration_id, purchased_by, purchased_at)
         VALUES (?, ?, ?, ?)`,
      )
        .bind(coupleId, decorationId, auth.userId, nowIso)
        .run();
    } catch {
      // Refund if concurrent insert won
      await env.DB.prepare(
        'UPDATE couple_star_wallets SET star_balance = star_balance + ? WHERE couple_id = ?',
      )
        .bind(decoration.price, coupleId)
        .run();
      return errorResponse(request, env, 'ALREADY_OWNED', 'Decoration already owned.', 409);
    }

    const wallet = await env.DB.prepare(
      'SELECT star_balance, lifetime_stars FROM couple_star_wallets WHERE couple_id = ? LIMIT 1',
    )
      .bind(coupleId)
      .first<{ star_balance: number; lifetime_stars: number }>();

    return jsonResponse(request, env, {
      decorationId,
      pricePaid: decoration.price,
      starBalance: wallet?.star_balance ?? 0,
      lifetimeStars: wallet?.lifetime_stars ?? 0,
    });
  }

  if (method === 'PUT' && path === '/api/garden/placements') {
    const body = await readJsonBody<{
      placements?: Array<{ decorationId: string; gridCol: number; gridRow: number }>;
    }>(request);

    if (!Array.isArray(body?.placements)) {
      return errorResponse(request, env, 'INVALID_INPUT', 'placements array is required.', 400);
    }

    const ownedRes = await env.DB.prepare(
      'SELECT decoration_id FROM garden_inventory WHERE couple_id = ?',
    )
      .bind(coupleId)
      .all<{ decoration_id: string }>();
    const ownedSet = new Set(ownedRes.results.map((r) => r.decoration_id));

    const seenCells = new Set<string>();
    const seenDecorations = new Set<string>();
    for (const p of body.placements) {
      if (
        !ownedSet.has(p.decorationId) ||
        !Number.isInteger(p.gridCol) ||
        !Number.isInteger(p.gridRow) ||
        p.gridCol < 0 ||
        p.gridCol >= 6 ||
        p.gridRow < 0 ||
        p.gridRow >= 5
      ) {
        return errorResponse(request, env, 'INVALID_PLACEMENT', 'Invalid or unowned placement.', 400);
      }
      const cellKey = `${p.gridCol}:${p.gridRow}`;
      if (seenCells.has(cellKey) || seenDecorations.has(p.decorationId)) {
        return errorResponse(request, env, 'DUPLICATE_PLACEMENT', 'Duplicate cell or decoration.', 400);
      }
      seenCells.add(cellKey);
      seenDecorations.add(p.decorationId);
    }

    const nowIso = new Date().toISOString();
    const statements = [
      env.DB.prepare('DELETE FROM garden_placements WHERE couple_id = ?').bind(coupleId),
      ...body.placements.map((p) =>
        env.DB.prepare(
          `INSERT INTO garden_placements (id, couple_id, decoration_id, grid_col, grid_row, updated_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
        ).bind(crypto.randomUUID(), coupleId, p.decorationId, p.gridCol, p.gridRow, nowIso),
      ),
    ];

    await env.DB.batch(statements);
    return jsonResponse(request, env, { count: body.placements.length });
  }

  return null;
}
