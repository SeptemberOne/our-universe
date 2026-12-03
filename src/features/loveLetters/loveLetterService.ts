import { cloudflareApiRequest } from '@/lib/cloudflare/client';
import { isCloudflareBackendEnabled } from '@/lib/cloudflare/config';
import { getSupabaseClient } from '@/lib/supabase';
import {
  createLetterStarRewardClaimer,
  executeCreateLoveLetter,
  executeDeleteLoveLetter,
  executeListLoveLetters,
  executeUpdateLoveLetter,
  mapLoveLetterErrorToKey,
  parseLetterStarRewardResponse,
  type LoveLetterRepository,
  type LoveLetterResult,
} from './loveLetterLogic';
import type {
  LetterStarRewardClaimOutcome,
  LoveLetterRecord,
  LoveLetterRewardTrigger,
  OpenWhenPresetKey,
} from './types';

const LOVE_LETTER_COLUMNS =
  'id, couple_id, author_id, title, body, letter_type, open_when_category, reward_mode, created_at, updated_at';

type CloudflareLoveLetterRow = Parameters<LoveLetterRepository['insertLetter']>[0] extends never
  ? never
  : Awaited<ReturnType<LoveLetterRepository['listByCouple']>> extends infer R
    ? R extends { readonly ok: true; readonly rows: readonly (infer Row)[] }
      ? Row
      : never
    : never;

function createCloudflareLoveLetterRepository(): LoveLetterRepository {
  return {
    async listByCouple() {
      const res = await cloudflareApiRequest<{ letters: CloudflareLoveLetterRow[] }>('/api/letters');
      if (!res.ok || !res.data) {
        return { ok: false, errorKey: mapLoveLetterErrorToKey(res.errorMessage ?? undefined) };
      }
      return { ok: true, rows: res.data.letters };
    },
    async insertLetter(input) {
      const res = await cloudflareApiRequest<{ letter: CloudflareLoveLetterRow }>('/api/letters', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          title: input.title,
          body: input.body,
          letterType: input.letterType,
          openWhenCategory: input.openWhenCategory,
        }),
      });
      if (!res.ok || !res.data?.letter) {
        return { ok: false, errorKey: mapLoveLetterErrorToKey(res.errorMessage ?? undefined) };
      }
      return { ok: true, row: res.data.letter };
    },
    async updateLetter(input) {
      const res = await cloudflareApiRequest<{ letter: CloudflareLoveLetterRow }>(
        `/api/letters/${encodeURIComponent(input.id)}`,
        {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            title: input.title,
            body: input.body,
            letterType: input.letterType,
            openWhenCategory: input.openWhenCategory,
          }),
        },
      );
      if (!res.ok || !res.data?.letter) {
        return { ok: false, errorKey: mapLoveLetterErrorToKey(res.errorMessage ?? undefined) };
      }
      return { ok: true, row: res.data.letter };
    },
    async deleteLetter(input) {
      const res = await cloudflareApiRequest(`/api/letters/${encodeURIComponent(input.id)}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        return { ok: false, errorKey: mapLoveLetterErrorToKey(res.errorMessage ?? undefined) };
      }
      return { ok: true };
    },
  };
}

function createSupabaseLoveLetterRepository(): LoveLetterRepository | null {
  if (isCloudflareBackendEnabled()) {
    return createCloudflareLoveLetterRepository();
  }
  const client = getSupabaseClient();
  if (!client) {
    return null;
  }

  return {
    async listByCouple(coupleId) {
      try {
        const { data, error } = await client
          .from('love_letters')
          .select(LOVE_LETTER_COLUMNS)
          .eq('couple_id', coupleId)
          .order('created_at', { ascending: false });

        if (error) {
          return { ok: false, errorKey: mapLoveLetterErrorToKey(error.message, error.code) };
        }

        return { ok: true, rows: data ?? [] };
      } catch (error) {
        const message = error instanceof Error ? error.message : undefined;
        return { ok: false, errorKey: mapLoveLetterErrorToKey(message) };
      }
    },

    async insertLetter(input) {
      try {
        const { data, error } = await client
          .from('love_letters')
          .insert({
            couple_id: input.coupleId,
            author_id: input.authorId,
            title: input.title,
            body: input.body,
            letter_type: input.letterType,
            open_when_category: input.openWhenCategory,
          })
          .select(LOVE_LETTER_COLUMNS)
          .single();

        if (error || !data) {
          return {
            ok: false,
            errorKey: mapLoveLetterErrorToKey(error?.message, error?.code),
          };
        }

        return { ok: true, row: data };
      } catch (error) {
        const message = error instanceof Error ? error.message : undefined;
        return { ok: false, errorKey: mapLoveLetterErrorToKey(message) };
      }
    },

    async updateLetter(input) {
      try {
        const { data, error } = await client
          .from('love_letters')
          .update({
            title: input.title,
            body: input.body,
            letter_type: input.letterType,
            open_when_category: input.openWhenCategory,
          })
          .eq('id', input.id)
          .eq('couple_id', input.coupleId)
          .select(LOVE_LETTER_COLUMNS)
          .single();

        if (error || !data) {
          return {
            ok: false,
            errorKey: mapLoveLetterErrorToKey(error?.message, error?.code),
          };
        }

        return { ok: true, row: data };
      } catch (error) {
        const message = error instanceof Error ? error.message : undefined;
        return { ok: false, errorKey: mapLoveLetterErrorToKey(message) };
      }
    },

    async deleteLetter(input) {
      try {
        const { data, error } = await client
          .from('love_letters')
          .delete()
          .eq('id', input.id)
          .eq('couple_id', input.coupleId)
          .select('id');

        if (error) {
          return { ok: false, errorKey: mapLoveLetterErrorToKey(error.message, error.code) };
        }

        if (!data || data.length === 0) {
          return { ok: false, errorKey: 'notFound' };
        }

        return { ok: true };
      } catch (error) {
        const message = error instanceof Error ? error.message : undefined;
        return { ok: false, errorKey: mapLoveLetterErrorToKey(message) };
      }
    },
  };
}

export async function listLoveLetters(
  coupleId: string,
): Promise<LoveLetterResult<LoveLetterRecord[]>> {
  const repo = createSupabaseLoveLetterRepository();
  if (!repo) {
    return { ok: false, errorKey: 'notConfigured' };
  }
  return executeListLoveLetters(repo, coupleId);
}

export async function createLoveLetter(input: {
  readonly coupleId: string;
  readonly authorId: string;
  readonly title: string;
  readonly body: string;
  readonly letterType: string;
  readonly openWhenSelection?: OpenWhenPresetKey | 'custom' | null;
  readonly customOccasion?: string;
}): Promise<LoveLetterResult<LoveLetterRecord>> {
  const repo = createSupabaseLoveLetterRepository();
  if (!repo) {
    return { ok: false, errorKey: 'notConfigured' };
  }
  return executeCreateLoveLetter(repo, input);
}

export async function updateLoveLetter(input: {
  readonly id: string;
  readonly coupleId: string;
  readonly title: string;
  readonly body: string;
  readonly letterType: string;
  readonly openWhenSelection?: OpenWhenPresetKey | 'custom' | null;
  readonly customOccasion?: string;
}): Promise<LoveLetterResult<LoveLetterRecord>> {
  const repo = createSupabaseLoveLetterRepository();
  if (!repo) {
    return { ok: false, errorKey: 'notConfigured' };
  }
  return executeUpdateLoveLetter(repo, input);
}

export async function deleteLoveLetter(input: {
  readonly id: string;
  readonly coupleId: string;
}): Promise<LoveLetterResult<null>> {
  const repo = createSupabaseLoveLetterRepository();
  if (!repo) {
    return { ok: false, errorKey: 'notConfigured' };
  }
  return executeDeleteLoveLetter(repo, input);
}

/**
 * Claim the 2-star Love Letter reward via atomic Supabase RPC.
 * Coalesces simultaneous duplicate requests for the same (letterId, trigger).
 */
export const claimLetterStarReward = createLetterStarRewardClaimer(
  async (
    letterId: string,
    trigger: LoveLetterRewardTrigger,
  ): Promise<LoveLetterResult<LetterStarRewardClaimOutcome>> => {
    if (isCloudflareBackendEnabled()) {
      const res = await cloudflareApiRequest<LetterStarRewardClaimOutcome>(
        `/api/letters/${encodeURIComponent(letterId)}/claim-reward`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ trigger }),
        },
      );
      if (!res.ok || !res.data) {
        return { ok: false, errorKey: mapLoveLetterErrorToKey(res.errorMessage ?? undefined) };
      }
      return { ok: true, data: res.data };
    }

    const client = getSupabaseClient();
    if (!client) {
      return { ok: false, errorKey: 'notConfigured' };
    }

    try {
      const { data, error } = await client.rpc('claim_letter_star_reward', {
        p_letter_id: letterId,
        p_trigger: trigger,
      });

      if (error) {
        return {
          ok: false,
          errorKey: mapLoveLetterErrorToKey(error.message, error.code),
        };
      }

      const parsed = parseLetterStarRewardResponse(data);
      if (!parsed) {
        return { ok: false, errorKey: 'unknown' };
      }

      return { ok: true, data: parsed };
    } catch (error) {
      const message = error instanceof Error ? error.message : undefined;
      return { ok: false, errorKey: mapLoveLetterErrorToKey(message) };
    }
  },
);
