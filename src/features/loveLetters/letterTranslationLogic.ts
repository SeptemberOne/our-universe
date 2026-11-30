import type {
  LetterLanguage,
  LetterViewMode,
  LoveLetterRecord,
  LoveLetterTranslationErrorKey,
  LoveLetterTranslationRecord,
  LoveLetterTranslationRow,
} from './types';

const CUSTOM_PREFIX = 'custom:';
const CJK_CHAR_REGEX = /[\u4e00-\u9fff]/g;
const LATIN_CHAR_REGEX = /[A-Za-z]/g;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const KNOWN_ERROR_KEYS = new Set<LoveLetterTranslationErrorKey>([
  'notConfigured',
  'notAuthenticated',
  'notAuthorized',
  'notFound',
  'invalidInput',
  'rateLimited',
  'serviceUnavailable',
  'emptyResponse',
  'networkError',
  'staleLetter',
  'schemaNotReady',
  'unknown',
]);

function extractCustomOccasionLabel(
  letterType: string,
  openWhenCategory: string | null | undefined,
): string | null {
  if (letterType !== 'open_when' || !openWhenCategory) {
    return null;
  }
  if (!openWhenCategory.startsWith(CUSTOM_PREFIX)) {
    return null;
  }
  const trimmed = openWhenCategory.slice(CUSTOM_PREFIX.length).trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Detect whether a saved letter was written primarily in English or Simplified Chinese.
 */
export function detectLetterLanguage(letter: {
  readonly title: string;
  readonly body: string;
  readonly letterType?: string;
  readonly openWhenCategory?: string | null;
}): LetterLanguage {
  const customOccasion = extractCustomOccasionLabel(
    letter.letterType ?? '',
    letter.openWhenCategory,
  );
  const combined = [letter.title, letter.body, customOccasion ?? ''].join('\n');
  const cjkCount = combined.match(CJK_CHAR_REGEX)?.length ?? 0;
  const latinCount = combined.match(LATIN_CHAR_REGEX)?.length ?? 0;

  if (cjkCount === 0) {
    return 'en';
  }
  if (latinCount === 0) {
    return 'zh-CN';
  }
  return cjkCount >= 2 && cjkCount >= latinCount * 0.35 ? 'zh-CN' : 'en';
}

export function getOppositeLanguage(language: LetterLanguage): LetterLanguage {
  return language === 'en' ? 'zh-CN' : 'en';
}

/**
 * Automatically default the reader view to Translated when the active app language
 * differs from the letter's original language; otherwise open in Original.
 */
export function resolveDefaultReaderViewMode(
  originalLanguage: LetterLanguage,
  appLanguage: LetterLanguage,
): LetterViewMode {
  return originalLanguage === appLanguage ? 'original' : 'translated';
}

export function normalizeTimestampMs(isoTimestamp: string): number | null {
  const parsed = Date.parse(isoTimestamp);
  return Number.isFinite(parsed) ? parsed : null;
}

export function isTranslationFresh(
  translation: LoveLetterTranslationRecord | null | undefined,
  letter: { readonly updatedAt: string },
): boolean {
  if (!translation) {
    return false;
  }
  if (
    translation.translatedTitle.trim().length === 0 ||
    translation.translatedBody.trim().length === 0
  ) {
    return false;
  }

  const translationMs = normalizeTimestampMs(translation.sourceUpdatedAt);
  const letterMs = normalizeTimestampMs(letter.updatedAt);
  if (translationMs !== null && letterMs !== null) {
    return translationMs === letterMs;
  }

  return translation.sourceUpdatedAt === letter.updatedAt;
}

export function mapRowToLoveLetterTranslation(
  row: LoveLetterTranslationRow,
): LoveLetterTranslationRecord {
  return {
    id: row.id,
    letterId: row.letter_id,
    coupleId: row.couple_id,
    targetLanguage: row.target_language,
    translatedTitle: row.translated_title,
    translatedBody: row.translated_body,
    translatedCustomOccasion: row.translated_custom_occasion,
    sourceHash: row.source_hash,
    sourceUpdatedAt: row.source_updated_at,
    provider: row.provider,
    model: row.model,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function isValidTranslationUuid(value: string): boolean {
  return UUID_REGEX.test(value.trim());
}

export function mapTranslationErrorToKey(input: {
  readonly status?: number;
  readonly payloadErrorKey?: unknown;
  readonly message?: string;
  readonly code?: string;
}): LoveLetterTranslationErrorKey {
  if (
    typeof input.payloadErrorKey === 'string' &&
    KNOWN_ERROR_KEYS.has(input.payloadErrorKey as LoveLetterTranslationErrorKey)
  ) {
    return input.payloadErrorKey as LoveLetterTranslationErrorKey;
  }

  const code = (input.code ?? '').trim().toUpperCase();
  const message = (input.message ?? '').trim().toLowerCase();

  if (
    code === '42P01' ||
    code === 'PGRST205' ||
    message.includes('does not exist') ||
    message.includes('schema cache')
  ) {
    return 'schemaNotReady';
  }

  if (input.status === 401 || message.includes('jwt') || message.includes('not authenticated')) {
    return 'notAuthenticated';
  }

  if (
    input.status === 403 ||
    code === '42501' ||
    message.includes('row-level security') ||
    message.includes('permission denied')
  ) {
    return 'notAuthorized';
  }

  if (input.status === 404 || message.includes('not found')) {
    return 'notFound';
  }

  if (input.status === 409 || message.includes('stale')) {
    return 'staleLetter';
  }

  if (input.status === 429 || message.includes('rate limit')) {
    return 'rateLimited';
  }

  if (input.status === 400 || code === '23514') {
    return 'invalidInput';
  }

  if (input.status === 502 || input.status === 422 || message.includes('empty')) {
    return 'emptyResponse';
  }

  if (input.status === 504) {
    return 'networkError';
  }

  if (input.status === 503 || input.status === 500 || message.includes('unavailable')) {
    return 'serviceUnavailable';
  }

  if (
    message.includes('fetch') ||
    message.includes('network') ||
    message.includes('timeout') ||
    message.includes('offline')
  ) {
    return 'networkError';
  }

  return 'unknown';
}

function isTranslationRowLike(value: unknown): value is LoveLetterTranslationRow {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const row = value as Partial<LoveLetterTranslationRow>;
  return (
    typeof row.id === 'string' &&
    typeof row.letter_id === 'string' &&
    typeof row.couple_id === 'string' &&
    (row.target_language === 'en' || row.target_language === 'zh-CN') &&
    typeof row.translated_title === 'string' &&
    row.translated_title.trim().length > 0 &&
    typeof row.translated_body === 'string' &&
    row.translated_body.trim().length > 0 &&
    typeof row.source_hash === 'string' &&
    typeof row.source_updated_at === 'string'
  );
}

export function extractTranslationFromApiPayload(
  payload: unknown,
  expected?: {
    readonly letterId: string;
    readonly targetLanguage: LetterLanguage;
  },
):
  | {
      readonly ok: true;
      readonly translation: LoveLetterTranslationRecord;
      readonly cached: boolean;
    }
  | { readonly ok: false; readonly errorKey: LoveLetterTranslationErrorKey } {
  if (typeof payload !== 'object' || payload === null) {
    return { ok: false, errorKey: 'emptyResponse' };
  }

  const candidate = payload as {
    readonly errorKey?: unknown;
    readonly translation?: unknown;
    readonly cached?: unknown;
  };

  if (typeof candidate.errorKey === 'string') {
    return {
      ok: false,
      errorKey: mapTranslationErrorToKey({ payloadErrorKey: candidate.errorKey }),
    };
  }

  if (!isTranslationRowLike(candidate.translation)) {
    return { ok: false, errorKey: 'emptyResponse' };
  }

  const mapped = mapRowToLoveLetterTranslation(candidate.translation);
  if (expected) {
    if (
      mapped.letterId !== expected.letterId ||
      mapped.targetLanguage !== expected.targetLanguage
    ) {
      return { ok: false, errorKey: 'emptyResponse' };
    }
  }

  return {
    ok: true,
    translation: mapped,
    cached: candidate.cached === true,
  };
}

/**
 * Coalesces simultaneous duplicate translation requests for the exact same letter revision
 * and target language so parallel opens/toggles trigger only one backend request.
 */
export function createTranslationRequestDeduplicator<T>() {
  const inFlight = new Map<string, Promise<T>>();

  return {
    run(key: string, work: () => Promise<T>): Promise<T> {
      const existing = inFlight.get(key);
      if (existing) {
        return existing;
      }

      const promise = work().finally(() => {
        if (inFlight.get(key) === promise) {
          inFlight.delete(key);
        }
      });
      inFlight.set(key, promise);
      return promise;
    },
    pendingCount(): number {
      return inFlight.size;
    },
  };
}

export const MAX_CLIENT_TRANSLATION_RETRIES = 1;
export const DEFAULT_CLIENT_RETRY_DELAY_MS = 600;
export const MAX_CLIENT_RETRY_AFTER_MS = 2000;

/**
 * Only allow forced cache bypass when a cached translation already exists in memory.
 * When retrying after an error with no cached translation, keep cache lookup enabled.
 */
export function resolveRetryForceRegenerate(
  existingTranslation: LoveLetterTranslationRecord | null | undefined,
): boolean {
  return existingTranslation !== null && existingTranslation !== undefined;
}

/**
 * Allow at most one automatic client retry, strictly for transient 502/503 responses.
 */
export function shouldRetryTranslationResponse(status: number, attemptIndex: number): boolean {
  return attemptIndex < MAX_CLIENT_TRANSLATION_RETRIES && (status === 502 || status === 503);
}

/**
 * Parse a Retry-After header (seconds or HTTP-date) clamped to a reasonable ceiling.
 */
export function parseRetryAfterMs(
  headerValue: string | null | undefined,
  options?: {
    readonly maxDelayMs?: number;
    readonly defaultDelayMs?: number;
    readonly nowMs?: number;
  },
): number {
  const maxDelayMs = options?.maxDelayMs ?? MAX_CLIENT_RETRY_AFTER_MS;
  const defaultDelayMs = Math.min(maxDelayMs, options?.defaultDelayMs ?? DEFAULT_CLIENT_RETRY_DELAY_MS);
  const trimmed = headerValue?.trim() ?? '';
  if (!trimmed) {
    return defaultDelayMs;
  }

  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    const seconds = Number(trimmed);
    if (Number.isFinite(seconds) && seconds >= 0) {
      return Math.min(maxDelayMs, Math.max(0, Math.round(seconds * 1000)));
    }
  }

  const parsedDateMs = Date.parse(trimmed);
  if (Number.isFinite(parsedDateMs)) {
    const deltaMs = parsedDateMs - (options?.nowMs ?? Date.now());
    return Math.min(maxDelayMs, Math.max(0, Math.round(deltaMs)));
  }

  return defaultDelayMs;
}

export interface RetryableFetchResponse {
  readonly status: number;
  readonly headers: {
    readonly get: (name: string) => string | null;
  };
}

function defaultClientSleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/**
 * Execute a translation HTTP request with at most one automatic retry on 502/503,
 * respecting a bounded Retry-After delay to prevent retry loops.
 */
export async function executeTranslationFetchWithRetry<T extends RetryableFetchResponse>(input: {
  readonly performFetch: () => Promise<T>;
  readonly sleep?: (ms: number) => Promise<void>;
  readonly maxRetryAfterMs?: number;
  readonly defaultRetryDelayMs?: number;
  readonly nowMs?: () => number;
}): Promise<T> {
  const sleep = input.sleep ?? defaultClientSleep;
  const maxRetryAfterMs = input.maxRetryAfterMs ?? MAX_CLIENT_RETRY_AFTER_MS;
  const defaultRetryDelayMs = input.defaultRetryDelayMs ?? DEFAULT_CLIENT_RETRY_DELAY_MS;

  let attempt = 0;
  while (true) {
    const response = await input.performFetch();
    if (!shouldRetryTranslationResponse(response.status, attempt)) {
      return response;
    }

    const delayMs = parseRetryAfterMs(response.headers.get('Retry-After'), {
      maxDelayMs: maxRetryAfterMs,
      defaultDelayMs: defaultRetryDelayMs,
      nowMs: input.nowMs ? input.nowMs() : Date.now(),
    });
    attempt += 1;
    if (delayMs > 0) {
      await sleep(delayMs);
    }
  }
}

/**
 * Language of the content currently shown in the reader. Used so that chrome tied to
 * the letter (e.g. the Open When occasion badge) matches the selected Original / translated view.
 */
export function resolveReaderContentLanguage(input: {
  readonly isShowingTranslation: boolean;
  readonly originalLanguage: LetterLanguage;
  readonly targetLanguage: LetterLanguage;
}): LetterLanguage {
  return input.isShowingTranslation ? input.targetLanguage : input.originalLanguage;
}

export interface DisplayedLetterContent {
  readonly title: string;
  readonly body: string;
  readonly customOccasion: string | null;
  readonly isShowingTranslation: boolean;
}

/**
 * Resolve text displayed in the letter reader. Always falls back to the untouched
 * original letter whenever the user selects Original or translation is missing/stale.
 */
export function resolveDisplayedLetterContent(input: {
  readonly letter: LoveLetterRecord;
  readonly viewMode: LetterViewMode;
  readonly translation: LoveLetterTranslationRecord | null | undefined;
}): DisplayedLetterContent {
  const originalCustomOccasion = extractCustomOccasionLabel(
    input.letter.letterType,
    input.letter.openWhenCategory,
  );

  if (
    input.viewMode === 'translated' &&
    input.translation &&
    isTranslationFresh(input.translation, input.letter)
  ) {
    return {
      title: input.translation.translatedTitle,
      body: input.translation.translatedBody,
      customOccasion:
        originalCustomOccasion !== null
          ? (input.translation.translatedCustomOccasion ?? originalCustomOccasion)
          : null,
      isShowingTranslation: true,
    };
  }

  return {
    title: input.letter.title,
    body: input.letter.body,
    customOccasion: originalCustomOccasion,
    isShowingTranslation: false,
  };
}
