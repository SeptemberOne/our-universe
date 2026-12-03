import { Platform } from 'react-native';

import { cloudflareApiRequest, getStoredCloudflareSession } from '@/lib/cloudflare/client';
import { isCloudflareBackendEnabled } from '@/lib/cloudflare/config';
import { getSupabaseClient } from '@/lib/supabase';
import {
  createTranslationRequestDeduplicator,
  executeTranslationFetchWithRetry,
  extractTranslationFromApiPayload,
  isTranslationFresh,
  isValidTranslationUuid,
  mapRowToLoveLetterTranslation,
  mapTranslationErrorToKey,
} from './letterTranslationLogic';
import type {
  LetterLanguage,
  LoveLetterRecord,
  LoveLetterTranslationErrorKey,
  LoveLetterTranslationRecord,
} from './types';

const TRANSLATION_COLUMNS =
  'id, letter_id, couple_id, target_language, translated_title, translated_body, translated_custom_occasion, source_hash, source_updated_at, provider, model, created_at, updated_at';

export type TranslationResult<T> =
  | { readonly ok: true; readonly data: T; readonly cached: boolean }
  | { readonly ok: false; readonly errorKey: LoveLetterTranslationErrorKey };

const inFlightDeduplicator =
  createTranslationRequestDeduplicator<TranslationResult<LoveLetterTranslationRecord>>();

function readConfiguredTranslationEndpoint(): string | null {
  let rawBase: string | undefined;
  try {
    // Static dot-notation access lets babel-preset-expo inline EXPO_PUBLIC_* at build time.
    rawBase = process.env.EXPO_PUBLIC_TRANSLATION_API_URL;
  } catch {
    rawBase = undefined;
  }

  const trimmed = rawBase?.trim() ?? '';
  if (trimmed) {
    try {
      const parsed = new URL(trimmed);
      const isAllowed =
        parsed.protocol === 'https:' ||
        (parsed.protocol === 'http:' &&
          (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1'));
      if (isAllowed) {
        const clean = parsed.toString().replace(/\/+$/, '');
        return clean.endsWith('/api/translate-letter')
          ? clean
          : `${clean}/api/translate-letter`;
      }
    } catch {
      return null;
    }
  }

  if (Platform.OS === 'web') {
    return '/api/translate-letter';
  }

  return null;
}

export async function getCachedLetterTranslation(input: {
  readonly letterId: string;
  readonly coupleId: string;
  readonly targetLanguage: LetterLanguage;
  readonly letterUpdatedAt: string;
}): Promise<
  | { readonly ok: true; readonly translation: LoveLetterTranslationRecord | null }
  | { readonly ok: false; readonly errorKey: LoveLetterTranslationErrorKey }
> {
  const cleanLetterId = input.letterId.trim().toLowerCase();
  const cleanCoupleId = input.coupleId.trim().toLowerCase();
  if (!isValidTranslationUuid(cleanLetterId) || !isValidTranslationUuid(cleanCoupleId)) {
    return { ok: false, errorKey: 'invalidInput' };
  }

  if (isCloudflareBackendEnabled()) {
    const res = await cloudflareApiRequest<{ translation: Record<string, unknown> | null }>(
      `/api/letters/${encodeURIComponent(cleanLetterId)}/translations?targetLanguage=${encodeURIComponent(input.targetLanguage)}`,
    );
    if (!res.ok) {
      return {
        ok: false,
        errorKey: mapTranslationErrorToKey({ message: res.errorMessage ?? undefined }),
      };
    }
    if (!res.data?.translation) {
      return { ok: true, translation: null };
    }
    const mapped = mapRowToLoveLetterTranslation(
      res.data.translation as unknown as Parameters<typeof mapRowToLoveLetterTranslation>[0],
    );
    if (!isTranslationFresh(mapped, { updatedAt: input.letterUpdatedAt })) {
      return { ok: true, translation: null };
    }
    return { ok: true, translation: mapped };
  }

  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, errorKey: 'notConfigured' };
  }

  try {
    const { data, error } = await client
      .from('love_letter_translations')
      .select(TRANSLATION_COLUMNS)
      .eq('letter_id', cleanLetterId)
      .eq('couple_id', cleanCoupleId)
      .eq('target_language', input.targetLanguage)
      .maybeSingle();

    if (error) {
      return {
        ok: false,
        errorKey: mapTranslationErrorToKey({ message: error.message, code: error.code }),
      };
    }

    if (!data) {
      return { ok: true, translation: null };
    }

    const mapped = mapRowToLoveLetterTranslation(data);
    if (!isTranslationFresh(mapped, { updatedAt: input.letterUpdatedAt })) {
      return { ok: true, translation: null };
    }

    return { ok: true, translation: mapped };
  } catch (error) {
    const message = error instanceof Error ? error.message : undefined;
    return {
      ok: false,
      errorKey: mapTranslationErrorToKey({ message }),
    };
  }
}

async function performLetterTranslationRequest(input: {
  readonly letter: LoveLetterRecord;
  readonly targetLanguage: LetterLanguage;
  readonly forceRegenerate: boolean;
}): Promise<TranslationResult<LoveLetterTranslationRecord>> {
  const useCloudflare = isCloudflareBackendEnabled();
  const client = useCloudflare ? null : getSupabaseClient();
  if (!useCloudflare && !client) {
    return { ok: false, errorKey: 'notConfigured' };
  }

  if (!isValidTranslationUuid(input.letter.id) || !isValidTranslationUuid(input.letter.coupleId)) {
    return { ok: false, errorKey: 'invalidInput' };
  }

  if (!input.forceRegenerate) {
    const cachedResult = await getCachedLetterTranslation({
      letterId: input.letter.id,
      coupleId: input.letter.coupleId,
      targetLanguage: input.targetLanguage,
      letterUpdatedAt: input.letter.updatedAt,
    });

    if (!cachedResult.ok) {
      return cachedResult;
    }

    if (cachedResult.translation) {
      return { ok: true, data: cachedResult.translation, cached: true };
    }
  }

  const endpoint = readConfiguredTranslationEndpoint();
  if (!endpoint) {
    return { ok: false, errorKey: 'serviceUnavailable' };
  }

  try {
    let accessToken: string | undefined;
    if (useCloudflare) {
      const cfSession = await getStoredCloudflareSession();
      accessToken = cfSession?.accessToken;
    } else if (client) {
      const { data: sessionData, error: sessionError } = await client.auth.getSession();
      if (!sessionError) {
        accessToken = sessionData.session?.access_token;
      }
    }
    if (!accessToken) {
      return { ok: false, errorKey: 'notAuthenticated' };
    }

    const response = await executeTranslationFetchWithRetry({
      performFetch: () =>
        fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({
            letterId: input.letter.id,
            targetLanguage: input.targetLanguage,
            forceRegenerate: input.forceRegenerate,
            ...(useCloudflare ? { backendProvider: 'cloudflare' } : {}),
          }),
        }),
    });

    let payload: unknown = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }

    if (!response.ok) {
      const payloadErrorKey =
        typeof payload === 'object' && payload !== null && 'errorKey' in payload
          ? (payload as { readonly errorKey?: unknown }).errorKey
          : undefined;
      return {
        ok: false,
        errorKey: mapTranslationErrorToKey({
          status: response.status,
          payloadErrorKey,
        }),
      };
    }

    const extracted = extractTranslationFromApiPayload(payload, {
      letterId: input.letter.id,
      targetLanguage: input.targetLanguage,
    });
    if (!extracted.ok) {
      return extracted;
    }

    if (!isTranslationFresh(extracted.translation, { updatedAt: input.letter.updatedAt })) {
      return { ok: false, errorKey: 'staleLetter' };
    }

    return {
      ok: true,
      data: extracted.translation,
      cached: extracted.cached,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : undefined;
    return {
      ok: false,
      errorKey: mapTranslationErrorToKey({ message }),
    };
  }
}

export async function requestLetterTranslation(input: {
  readonly letter: LoveLetterRecord;
  readonly targetLanguage: LetterLanguage;
  readonly forceRegenerate?: boolean;
}): Promise<TranslationResult<LoveLetterTranslationRecord>> {
  const forceRegenerate = input.forceRegenerate === true;
  const dedupeKey = `${input.letter.id}:${input.targetLanguage}:${input.letter.updatedAt}`;
  return inFlightDeduplicator.run(dedupeKey, () =>
    performLetterTranslationRequest({
      letter: input.letter,
      targetLanguage: input.targetLanguage,
      forceRegenerate,
    }),
  );
}
