import { getSupabaseClient } from '@/lib/supabase';

import {
  isValidDecorationId,
  isValidGridCell,
  isValidRewardGameType,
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

const inFlightClaims = new Map<string, Promise<DreamGardenResult<StarRewardClaimOutcome>>>();

export async function fetchDreamGardenSnapshot(
  coupleId: string,
): Promise<DreamGardenResult<DreamGardenSnapshot>> {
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
        isValidRewardGameType(row.game_type) &&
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

/**
 * Claim the daily per-member star reward for completing a game.
 * Coalesces simultaneous duplicate calls for the same game type.
 */
export function claimGameStarReward(
  gameType: RewardGameType,
): Promise<DreamGardenResult<StarRewardClaimOutcome>> {
  const existing = inFlightClaims.get(gameType);
  if (existing) {
    return existing;
  }

  const work = (async (): Promise<DreamGardenResult<StarRewardClaimOutcome>> => {
    const client = getSupabaseClient();
    if (!client) {
      return { ok: false, errorKey: 'notConfigured' };
    }

    try {
      const { data, error } = await client.rpc('claim_game_star_reward', {
        p_game_type: gameType,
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
  })().finally(() => {
    if (inFlightClaims.get(gameType) === work) {
      inFlightClaims.delete(gameType);
    }
  });

  inFlightClaims.set(gameType, work);
  return work;
}

export async function purchaseGardenDecoration(
  decorationId: GardenDecorationId,
): Promise<DreamGardenResult<PurchaseDecorationOutcome>> {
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
