import { cloudflareApiRequest } from '@/lib/cloudflare/client';
import { isCloudflareBackendEnabled } from '@/lib/cloudflare/config';
import { getSupabaseClient } from '@/lib/supabase';

import {
  createGameCompletionRewardClaimer,
  isValidClaimRecordGameType,
  isValidDecorationId,
  isValidGridCell,
  mapDreamGardenErrorToKey,
  parsePurchaseResponse,
  parseStarRewardClaimResponse,
} from './dreamGardenLogic';
import type {
  DreamGardenErrorKey,
  DreamGardenSnapshot,
  GardenDecorationId,
  GardenPlacement,
  PurchaseDecorationOutcome,
  RewardGameType,
  StarRewardClaimOutcome,
  StarRewardClaimRecord,
} from './types';

export type DreamGardenResult<T> =
  | { readonly ok: true; readonly data: T }
  | { readonly ok: false; readonly errorKey: DreamGardenErrorKey };

export async function fetchDreamGardenSnapshot(
  coupleId: string,
): Promise<DreamGardenResult<DreamGardenSnapshot>> {
  if (isCloudflareBackendEnabled()) {
    const res = await cloudflareApiRequest<{
      starBalance: number;
      lifetimeStars: number;
      ownedIds: string[];
      placements: Array<{ decorationId: string; gridCol: number; gridRow: number }>;
      recentClaims: Array<{
        id: string;
        couple_id: string;
        user_id: string;
        game_type: string;
        reward_date: string;
        stars_awarded: number;
        created_at: string;
      }>;
    }>('/api/garden');

    if (!res.ok || !res.data) {
      return {
        ok: false,
        errorKey: mapDreamGardenErrorToKey({ message: res.errorMessage ?? undefined }),
      };
    }

    const ownedIds: GardenDecorationId[] = [];
    for (const id of res.data.ownedIds) {
      if (isValidDecorationId(id)) ownedIds.push(id);
    }

    const placements: GardenPlacement[] = [];
    for (const p of res.data.placements) {
      if (isValidDecorationId(p.decorationId) && isValidGridCell(p.gridCol, p.gridRow)) {
        placements.push({
          decorationId: p.decorationId,
          gridCol: p.gridCol,
          gridRow: p.gridRow,
        });
      }
    }

    const recentClaims: StarRewardClaimRecord[] = [];
    for (const row of res.data.recentClaims) {
      if (isValidClaimRecordGameType(row.game_type)) {
        recentClaims.push({
          id: row.id,
          coupleId: row.couple_id,
          userId: row.user_id,
          gameType: row.game_type,
          rewardDate: row.reward_date,
          starsAwarded: row.stars_awarded,
          createdAt: row.created_at,
        });
      }
    }

    return {
      ok: true,
      data: {
        starBalance: res.data.starBalance,
        lifetimeStars: res.data.lifetimeStars,
        ownedIds,
        placements,
        recentClaims,
      },
    };
  }

  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, errorKey: 'notConfigured' };
  }

  try {
    const [walletRes, inventoryRes, placementsRes, claimsRes] = await Promise.all([
      client
        .from('couple_star_wallets')
        .select('star_balance, lifetime_stars')
        .eq('couple_id', coupleId)
        .maybeSingle(),
      client
        .from('garden_inventory')
        .select('decoration_id')
        .eq('couple_id', coupleId)
        .order('purchased_at', { ascending: true }),
      client
        .from('garden_placements')
        .select('decoration_id, grid_col, grid_row')
        .eq('couple_id', coupleId),
      client
        .from('star_reward_claims')
        .select('id, couple_id, user_id, game_type, reward_date, stars_awarded, created_at')
        .eq('couple_id', coupleId)
        .order('created_at', { ascending: false })
        .limit(20),
    ]);

    const firstError =
      walletRes.error ?? inventoryRes.error ?? placementsRes.error ?? claimsRes.error;
    if (firstError) {
      return {
        ok: false,
        errorKey: mapDreamGardenErrorToKey({
          code: firstError.code,
          message: firstError.message,
        }),
      };
    }

    const starBalance =
      typeof walletRes.data?.star_balance === 'number' ? walletRes.data.star_balance : 0;
    const lifetimeStars =
      typeof walletRes.data?.lifetime_stars === 'number' ? walletRes.data.lifetime_stars : 0;

    const ownedIds: GardenDecorationId[] = [];
    for (const row of inventoryRes.data ?? []) {
      if (isValidDecorationId(row.decoration_id)) {
        ownedIds.push(row.decoration_id);
      }
    }

    const placements: GardenPlacement[] = [];
    for (const row of placementsRes.data ?? []) {
      if (
        isValidDecorationId(row.decoration_id) &&
        typeof row.grid_col === 'number' &&
        typeof row.grid_row === 'number' &&
        isValidGridCell(row.grid_col, row.grid_row)
      ) {
        placements.push({
          decorationId: row.decoration_id,
          gridCol: row.grid_col,
          gridRow: row.grid_row,
        });
      }
    }

    const recentClaims: StarRewardClaimRecord[] = [];
    for (const row of claimsRes.data ?? []) {
      if (
        typeof row.id === 'string' &&
        typeof row.couple_id === 'string' &&
        typeof row.user_id === 'string' &&
        isValidClaimRecordGameType(row.game_type) &&
        typeof row.reward_date === 'string' &&
        typeof row.stars_awarded === 'number' &&
        typeof row.created_at === 'string'
      ) {
        recentClaims.push({
          id: row.id,
          coupleId: row.couple_id,
          userId: row.user_id,
          gameType: row.game_type,
          rewardDate: row.reward_date,
          starsAwarded: row.stars_awarded,
          createdAt: row.created_at,
        });
      }
    }

    return {
      ok: true,
      data: {
        starBalance,
        lifetimeStars,
        ownedIds,
        placements,
        recentClaims,
      },
    };
  } catch (error) {
    return {
      ok: false,
      errorKey: mapDreamGardenErrorToKey({
        message: error instanceof Error ? error.message : undefined,
      }),
    };
  }
}

const claimCompletionRewardOnce = createGameCompletionRewardClaimer<
  DreamGardenResult<StarRewardClaimOutcome>
>(async (gameType, completionId) => {
  if (isCloudflareBackendEnabled()) {
    const res = await cloudflareApiRequest<StarRewardClaimOutcome>('/api/garden/rewards/claim', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ gameType, completionId }),
    });
    if (!res.ok || !res.data) {
      return {
        ok: false,
        errorKey: mapDreamGardenErrorToKey({ message: res.errorMessage ?? undefined }),
      };
    }
    return { ok: true, data: res.data };
  }

  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, errorKey: 'notConfigured' };
  }

  try {
    const { data, error } = await client.rpc('claim_game_star_reward', {
      p_game_type: gameType,
      p_completion_id: completionId,
    });

    if (error) {
      return {
        ok: false,
        errorKey: mapDreamGardenErrorToKey({
          code: error.code,
          message: error.message,
        }),
      };
    }

    const parsed = parseStarRewardClaimResponse(data);
    if (!parsed) {
      return { ok: false, errorKey: 'unknown' };
    }

    return { ok: true, data: parsed };
  } catch (error) {
    return {
      ok: false,
      errorKey: mapDreamGardenErrorToKey({
        message: error instanceof Error ? error.message : undefined,
      }),
    };
  }
});

/**
 * Claim the repeatable per-completion star reward for finishing a game.
 * Prevents duplicate awards for the same completionId across retries or repeated callbacks.
 */
export function claimGameStarReward(
  gameType: RewardGameType,
  completionId: string,
): Promise<DreamGardenResult<StarRewardClaimOutcome>> {
  return claimCompletionRewardOnce(gameType, completionId);
}

export async function purchaseGardenDecoration(
  decorationId: GardenDecorationId,
): Promise<DreamGardenResult<PurchaseDecorationOutcome>> {
  if (isCloudflareBackendEnabled()) {
    const res = await cloudflareApiRequest<PurchaseDecorationOutcome>('/api/garden/purchase', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ decorationId }),
    });
    if (!res.ok || !res.data) {
      return {
        ok: false,
        errorKey: mapDreamGardenErrorToKey({ message: res.errorMessage ?? undefined }),
      };
    }
    return { ok: true, data: res.data };
  }

  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, errorKey: 'notConfigured' };
  }

  try {
    const { data, error } = await client.rpc('purchase_garden_decoration', {
      p_decoration_id: decorationId,
    });

    if (error) {
      return {
        ok: false,
        errorKey: mapDreamGardenErrorToKey({
          code: error.code,
          message: error.message,
        }),
      };
    }

    const parsed = parsePurchaseResponse(data);
    if (!parsed) {
      return { ok: false, errorKey: 'unknown' };
    }

    return { ok: true, data: parsed };
  } catch (error) {
    return {
      ok: false,
      errorKey: mapDreamGardenErrorToKey({
        message: error instanceof Error ? error.message : undefined,
      }),
    };
  }
}

export async function saveGardenPlacements(
  placements: readonly GardenPlacement[],
): Promise<DreamGardenResult<{ readonly count: number }>> {
  if (isCloudflareBackendEnabled()) {
    const res = await cloudflareApiRequest<{ count: number }>('/api/garden/placements', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ placements }),
    });
    if (!res.ok || !res.data) {
      return {
        ok: false,
        errorKey: mapDreamGardenErrorToKey({ message: res.errorMessage ?? undefined }),
      };
    }
    return { ok: true, data: { count: res.data.count } };
  }

  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, errorKey: 'notConfigured' };
  }

  try {
    const { data, error } = await client.rpc('save_garden_placements', {
      p_placements: placements,
    });

    if (error) {
      return {
        ok: false,
        errorKey: mapDreamGardenErrorToKey({
          code: error.code,
          message: error.message,
        }),
      };
    }

    const count =
      typeof data === 'object' && data !== null && typeof (data as { count?: unknown }).count === 'number'
        ? (data as { count: number }).count
        : placements.length;

    return { ok: true, data: { count } };
  } catch (error) {
    return {
      ok: false,
      errorKey: mapDreamGardenErrorToKey({
        message: error instanceof Error ? error.message : undefined,
      }),
    };
  }
}
