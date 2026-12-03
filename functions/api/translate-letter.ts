type TargetLanguage = 'en' | 'zh-CN';

interface AiChatMessage {
  readonly role: 'system' | 'user';
  readonly content: string;
}

interface AiBinding {
  readonly run: (
    model: string,
    inputs: {
      readonly messages: readonly AiChatMessage[];
      readonly max_tokens?: number;
      readonly temperature?: number;
    },
  ) => Promise<unknown>;
}

interface TranslateFunctionEnv {
  readonly SUPABASE_URL?: string;
  readonly SUPABASE_ANON_KEY?: string;
  readonly CLOUDFLARE_API_URL?: string;
  readonly AI?: AiBinding;
}

interface PagesFunctionContext {
  readonly request: Request;
  readonly env: TranslateFunctionEnv;
}

interface LetterDbRow {
  readonly id: string;
  readonly couple_id: string;
  readonly title: string;
  readonly body: string;
  readonly letter_type: 'love_letter' | 'open_when' | 'love_note';
  readonly open_when_category: string | null;
  readonly updated_at: string;
}

interface TranslationDbRow {
  readonly id: string;
  readonly letter_id: string;
  readonly couple_id: string;
  readonly target_language: TargetLanguage;
  readonly translated_title: string;
  readonly translated_body: string;
  readonly translated_custom_occasion: string | null;
  readonly source_hash: string;
  readonly source_updated_at: string;
  readonly provider: string;
  readonly model: string;
  readonly created_at: string;
  readonly updated_at: string;
}

interface ParsedTranslationOutput {
  readonly title: string;
  readonly body: string;
  readonly customOccasion: string | null;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CUSTOM_PREFIX = 'custom:';
const WORKER_AI_MODELS: readonly string[] = [
  '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
  '@cf/meta/llama-3.1-8b-instruct',
];
const MAX_TRANSLATED_TITLE_LENGTH = 240;
const MAX_TRANSLATED_BODY_LENGTH = 10000;
const MAX_TRANSLATED_OCCASION_LENGTH = 240;

const LETTER_SELECT_COLUMNS =
  'id,couple_id,title,body,letter_type,open_when_category,updated_at';
const TRANSLATION_SELECT_COLUMNS =
  'id,letter_id,couple_id,target_language,translated_title,translated_body,translated_custom_occasion,source_hash,source_updated_at,provider,model,created_at,updated_at';

function buildResponseHeaders(extraHeaders?: Readonly<Record<string, string>>): Headers {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Expose-Headers': 'Retry-After',
  });
  if (extraHeaders) {
    for (const [key, value] of Object.entries(extraHeaders)) {
      headers.set(key, value);
    }
  }
  return headers;
}

function jsonResponse(
  payload: unknown,
  status = 200,
  extraHeaders?: Readonly<Record<string, string>>,
): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: buildResponseHeaders(extraHeaders),
  });
}

function extractBearerToken(request: Request): string | null {
  const header = request.headers.get('Authorization');
  if (!header) {
    return null;
  }
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  const token = match?.[1]?.trim();
  return token && token.length > 0 ? token : null;
}

function extractCustomOccasion(
  letterType: string,
  openWhenCategory: string | null,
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

async function computeSourceHash(input: {
  readonly title: string;
  readonly body: string;
  readonly customOccasion: string | null;
}): Promise<string> {
  const canonical = JSON.stringify({
    title: input.title,
    body: input.body,
    customOccasion: input.customOccasion,
  });
  const encoded = new TextEncoder().encode(canonical);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  const bytes = new Uint8Array(digest);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function supabaseHeaders(anonKey: string, userJwt: string, prefer?: string): Headers {
  const headers = new Headers({
    apikey: anonKey,
    Authorization: `Bearer ${userJwt}`,
    'Content-Type': 'application/json',
  });
  if (prefer) {
    headers.set('Prefer', prefer);
  }
  return headers;
}

function normalizeSupabaseBaseUrl(rawUrl: string): string {
  return rawUrl.trim().replace(/\/+$/, '');
}

async function fetchOriginalLetterFromCloudflare(input: {
  readonly cloudflareApiUrl: string;
  readonly userJwt: string;
  readonly letterId: string;
}): Promise<
  | { readonly ok: true; readonly letter: LetterDbRow }
  | { readonly ok: false; readonly status: number; readonly errorKey: string }
> {
  const response = await fetch(
    `${input.cloudflareApiUrl}/api/letters/${encodeURIComponent(input.letterId)}`,
    {
      method: 'GET',
      headers: { Authorization: `Bearer ${input.userJwt}` },
    },
  );
  if (response.status === 401) return { ok: false, status: 401, errorKey: 'notAuthenticated' };
  if (response.status === 403) return { ok: false, status: 403, errorKey: 'notAuthorized' };
  if (response.status === 404) return { ok: false, status: 404, errorKey: 'notFound' };
  if (!response.ok) return { ok: false, status: 502, errorKey: 'serviceUnavailable' };
  const body = (await response.json()) as { letter?: LetterDbRow };
  if (!body?.letter) return { ok: false, status: 404, errorKey: 'notFound' };
  return { ok: true, letter: body.letter };
}

async function fetchCachedTranslationFromCloudflare(input: {
  readonly cloudflareApiUrl: string;
  readonly userJwt: string;
  readonly letterId: string;
  readonly targetLanguage: TargetLanguage;
}): Promise<TranslationDbRow | null> {
  const response = await fetch(
    `${input.cloudflareApiUrl}/api/letters/${encodeURIComponent(input.letterId)}/translations?targetLanguage=${encodeURIComponent(input.targetLanguage)}`,
    {
      method: 'GET',
      headers: { Authorization: `Bearer ${input.userJwt}` },
    },
  );
  if (!response.ok) return null;
  const body = (await response.json()) as { translation?: TranslationDbRow | null };
  return body?.translation ?? null;
}

async function fetchOriginalLetter(input: {
  readonly supabaseUrl: string;
  readonly anonKey: string;
  readonly userJwt: string;
  readonly letterId: string;
}): Promise<
  | { readonly ok: true; readonly letter: LetterDbRow }
  | { readonly ok: false; readonly status: number; readonly errorKey: string }
> {
  const endpoint = `${input.supabaseUrl}/rest/v1/love_letters?id=eq.${encodeURIComponent(
    input.letterId,
  )}&select=${LETTER_SELECT_COLUMNS}`;

  const response = await fetch(endpoint, {
    method: 'GET',
    headers: supabaseHeaders(input.anonKey, input.userJwt),
  });

  if (response.status === 401) {
    return { ok: false, status: 401, errorKey: 'notAuthenticated' };
  }
  if (response.status === 403) {
    return { ok: false, status: 403, errorKey: 'notAuthorized' };
  }
  if (!response.ok) {
    return { ok: false, status: 502, errorKey: 'serviceUnavailable' };
  }

  const rows: unknown = await response.json();
  if (!Array.isArray(rows) || rows.length === 0) {
    return { ok: false, status: 404, errorKey: 'notFound' };
  }

  const first = rows[0] as LetterDbRow;
  return { ok: true, letter: first };
}

async function fetchCachedTranslation(input: {
  readonly supabaseUrl: string;
  readonly anonKey: string;
  readonly userJwt: string;
  readonly letterId: string;
  readonly targetLanguage: TargetLanguage;
}): Promise<TranslationDbRow | null> {
  const endpoint = `${input.supabaseUrl}/rest/v1/love_letter_translations?letter_id=eq.${encodeURIComponent(
    input.letterId,
  )}&target_language=eq.${encodeURIComponent(
    input.targetLanguage,
  )}&select=${TRANSLATION_SELECT_COLUMNS}`;

  const response = await fetch(endpoint, {
    method: 'GET',
    headers: supabaseHeaders(input.anonKey, input.userJwt),
  });

  if (!response.ok) {
    return null;
  }

  const rows: unknown = await response.json();
  if (!Array.isArray(rows) || rows.length === 0) {
    return null;
  }

  return rows[0] as TranslationDbRow;
}

async function patchTranslationRow(input: {
  readonly supabaseUrl: string;
  readonly anonKey: string;
  readonly userJwt: string;
  readonly filterQuery: string;
  readonly mutableFields: {
    readonly translated_title?: string;
    readonly translated_body?: string;
    readonly translated_custom_occasion?: string | null;
    readonly source_hash?: string;
    readonly source_updated_at: string;
    readonly provider?: string;
    readonly model?: string;
  };
}): Promise<{ readonly ok: true; readonly row: TranslationDbRow } | { readonly ok: false; readonly status: number }> {
  const endpoint = `${input.supabaseUrl}/rest/v1/love_letter_translations?${input.filterQuery}&select=${TRANSLATION_SELECT_COLUMNS}`;
  const response = await fetch(endpoint, {
    method: 'PATCH',
    headers: supabaseHeaders(input.anonKey, input.userJwt, 'return=representation'),
    body: JSON.stringify(input.mutableFields),
  });

  if (!response.ok) {
    return { ok: false, status: response.status };
  }

  const rows: unknown = await response.json();
  if (!Array.isArray(rows) || rows.length === 0) {
    return { ok: false, status: 404 };
  }

  return { ok: true, row: rows[0] as TranslationDbRow };
}

interface GlossaryEntry {
  /** Matches the term in the original letter text. */
  readonly sourcePattern: RegExp;
  /** Required rendering in Simplified Chinese output. */
  readonly zh: string;
  /** Preferred rendering in English output. */
  readonly en: string;
}

/**
 * Domain glossary for Hainan / couple-specific terms that machine translation
 * commonly gets wrong. Enforced on zh-CN output; advisory for English output.
 */
export const TRANSLATION_GLOSSARY: readonly GlossaryEntry[] = [
  { sourcePattern: /qing\s*bu\s*liang|清补凉/i, zh: '清补凉', en: 'qingbuliang' },
];

/**
 * Characters that must never appear in Simplified Chinese output: Latin letters with
 * diacritics (Vietnamese, tone-marked pinyin), Japanese kana and Korean Hangul.
 * Plain ASCII is still allowed for personal names written in Latin letters.
 */
const FORBIDDEN_IN_ZH_REGEX =
  /[\u00C0-\u024F\u1E00-\u1EFF\u3040-\u30FF\u31F0-\u31FF\u1100-\u11FF\u3130-\u318F\uAC00-\uD7AF]/u;
const CJK_IDEOGRAPH_REGEX = /[\u4e00-\u9fff]/gu;
const ASCII_LETTER_REGEX = /[A-Za-z]/g;
/** Maximum share of ASCII letters allowed in Chinese output (names only). */
const MAX_LATIN_SHARE_IN_ZH = 0.3;
/** Output-validation attempts (JSON/quality) per model before falling back to the next model. */
export const ATTEMPTS_PER_MODEL = 2;
/** Transient upstream / timeout retries allowed on the same model before falling back. */
export const MAX_TRANSIENT_RETRIES_PER_MODEL = 1;
/** Short jittered backoff parameters for transient upstream retries (350–600 ms). */
export const TRANSIENT_BACKOFF_BASE_MS = 350;
export const TRANSIENT_BACKOFF_JITTER_MS = 250;
/** Strict per-call timeout and total execution budget across all models and retries. */
export const PER_CALL_TIMEOUT_MS = 18_000;
export const TOTAL_TRANSLATION_BUDGET_MS = 25_000;

export type TranslationQualityIssue = 'foreignScript' | 'tooMuchLatin' | 'glossaryMismatch';
export type AiFailureKind =
  | 'rateLimit'
  | 'timeout'
  | 'transientUpstream'
  | 'invalidOutput'
  | 'qualityRejected'
  | 'nonRetryable';

export interface TranslationDiagnosticEvent {
  readonly event: 'translation_attempt_failed' | 'translation_fallback_exhausted';
  readonly model?: string;
  readonly attempt?: number;
  readonly transientRetry?: number;
  readonly failureKind: AiFailureKind;
  readonly qualityIssue?: TranslationQualityIssue;
  readonly targetLanguage: TargetLanguage;
  readonly backoffMs?: number;
}

/**
 * Validate a candidate translation before it is cached. Returns null when acceptable.
 * Never rewrites the candidate text: rejected output is regenerated instead.
 */
export function findTranslationQualityIssue(input: {
  readonly targetLanguage: TargetLanguage;
  readonly sourceText: string;
  readonly translatedText: string;
}): TranslationQualityIssue | null {
  if (input.targetLanguage !== 'zh-CN') {
    return null;
  }

  if (FORBIDDEN_IN_ZH_REGEX.test(input.translatedText)) {
    return 'foreignScript';
  }

  const cjkCount = input.translatedText.match(CJK_IDEOGRAPH_REGEX)?.length ?? 0;
  const latinCount = input.translatedText.match(ASCII_LETTER_REGEX)?.length ?? 0;
  const total = cjkCount + latinCount;
  if (total > 0 && latinCount / total > MAX_LATIN_SHARE_IN_ZH) {
    return 'tooMuchLatin';
  }

  for (const entry of TRANSLATION_GLOSSARY) {
    if (entry.sourcePattern.test(input.sourceText) && !input.translatedText.includes(entry.zh)) {
      return 'glossaryMismatch';
    }
  }

  return null;
}

export function describeQualityIssue(issue: TranslationQualityIssue): string {
  switch (issue) {
    case 'foreignScript':
      return 'Your previous answer contained Vietnamese, Japanese, Korean, tone-marked pinyin or another non-Chinese script. Output fluent Simplified Chinese only.';
    case 'tooMuchLatin':
      return 'Your previous answer contained too much romanized or English text. Translate everything into Simplified Chinese; keep only personal names in Latin letters.';
    case 'glossaryMismatch':
      return `Your previous answer did not follow the glossary. Required: ${TRANSLATION_GLOSSARY.map(
        (entry) => `${entry.en} -> ${entry.zh}`,
      ).join(', ')}.`;
  }
}

export function buildSystemPrompt(targetLanguage: TargetLanguage): string {
  const glossaryLines = TRANSLATION_GLOSSARY.map((entry) =>
    targetLanguage === 'zh-CN'
      ? `"${entry.en}" must be translated as "${entry.zh}"`
      : `"${entry.zh}" should be rendered as "${entry.en}"`,
  ).join('; ');

  const languageRules =
    targetLanguage === 'zh-CN'
      ? [
          'Translate into natural, fluent, warm and affectionate Simplified Chinese (简体中文), written the way a native Mainland Chinese speaker would write a love letter. Avoid stiff word-for-word phrasing.',
          'The output must contain ONLY Simplified Chinese text and Chinese punctuation. Never include Vietnamese, Japanese, Korean, Traditional Chinese, pinyin romanization (with or without tone marks), or any unrelated foreign-language fragment.',
          'If the original shows pinyin next to Chinese characters, keep only the Chinese characters. If it shows pinyin alone, write the corresponding Chinese characters.',
          'Personal names written in Latin letters may stay exactly as written.',
        ]
      : [
          'Translate into natural, warm, romantic English, written the way a native speaker would write a love letter.',
          'Keep personal names exactly as written.',
        ];

  return [
    'You translate private romantic love letters between two partners.',
    ...languageRules,
    'Preserve every detail faithfully: meaning, emotional warmth, affectionate expressions, names, places, dates, personal references and paragraph breaks (\\n\\n). Do not add, remove, summarise or embellish content.',
    `Glossary: ${glossaryLines}.`,
    'If customOccasion is null in the input, return null for customOccasion. Never translate IDs or timestamps, and never add notes, commentary or explanations.',
    'Return ONLY a valid JSON object with exactly three keys: {"title":"...","body":"...","customOccasion":null|"..." }.',
  ].join(' ');
}

function extractRawTextFromAiOutput(rawOutput: unknown): unknown {
  if (typeof rawOutput === 'string') {
    return rawOutput;
  }
  if (typeof rawOutput !== 'object' || rawOutput === null) {
    return null;
  }

  if ('response' in rawOutput) {
    return (rawOutput as { readonly response?: unknown }).response ?? null;
  }

  if ('choices' in rawOutput) {
    const choices = (rawOutput as { readonly choices?: unknown }).choices;
    if (Array.isArray(choices) && choices.length > 0) {
      const firstChoice = choices[0] as {
        readonly message?: { readonly content?: unknown };
      };
      return firstChoice?.message?.content ?? null;
    }
  }

  return rawOutput;
}

function parseAiTranslationJson(
  rawCandidate: unknown,
  expectCustomOccasion: boolean,
): ParsedTranslationOutput | null {
  let candidateObject: Record<string, unknown> | null = null;

  if (typeof rawCandidate === 'object' && rawCandidate !== null && 'title' in rawCandidate) {
    candidateObject = rawCandidate as Record<string, unknown>;
  } else if (typeof rawCandidate === 'string') {
    const stripped = rawCandidate
      .trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();

    const startIdx = stripped.indexOf('{');
    const endIdx = stripped.lastIndexOf('}');
    if (startIdx < 0 || endIdx <= startIdx) {
      return null;
    }

    const jsonSlice = stripped.slice(startIdx, endIdx + 1);
    try {
      const parsed: unknown = JSON.parse(jsonSlice);
      if (typeof parsed === 'object' && parsed !== null) {
        candidateObject = parsed as Record<string, unknown>;
      }
    } catch {
      return null;
    }
  }

  if (!candidateObject) {
    return null;
  }

  const rawTitle = candidateObject['title'];
  const rawBody = candidateObject['body'];
  const rawOccasion = candidateObject['customOccasion'];

  if (typeof rawTitle !== 'string' || typeof rawBody !== 'string') {
    return null;
  }

  const title = rawTitle.trim();
  const body = rawBody.trim();
  if (
    title.length === 0 ||
    title.length > MAX_TRANSLATED_TITLE_LENGTH ||
    body.length === 0 ||
    body.length > MAX_TRANSLATED_BODY_LENGTH
  ) {
    return null;
  }

  let customOccasion: string | null = null;
  if (expectCustomOccasion) {
    if (typeof rawOccasion !== 'string') {
      return null;
    }
    const trimmedOccasion = rawOccasion.trim();
    if (
      trimmedOccasion.length === 0 ||
      trimmedOccasion.length > MAX_TRANSLATED_OCCASION_LENGTH
    ) {
      return null;
    }
    customOccasion = trimmedOccasion;
  }

  return { title, body, customOccasion };
}

function extractErrorMetadata(error: unknown): {
  readonly status: number | null;
  readonly name: string;
  readonly message: string;
} {
  if (error instanceof Error) {
    const withStatus = error as Error & { readonly status?: unknown; readonly statusCode?: unknown };
    const status =
      typeof withStatus.status === 'number'
        ? withStatus.status
        : typeof withStatus.statusCode === 'number'
          ? withStatus.statusCode
          : null;
    return {
      status,
      name: error.name.toLowerCase(),
      message: error.message.toLowerCase(),
    };
  }

  if (typeof error === 'string') {
    return { status: null, name: '', message: error.toLowerCase() };
  }

  if (typeof error === 'object' && error !== null) {
    const obj = error as {
      readonly status?: unknown;
      readonly statusCode?: unknown;
      readonly name?: unknown;
      readonly message?: unknown;
      readonly error?: unknown;
      readonly description?: unknown;
      readonly code?: unknown;
    };
    const status =
      typeof obj.status === 'number'
        ? obj.status
        : typeof obj.statusCode === 'number'
          ? obj.statusCode
          : null;
    const parts = [obj.message, obj.error, obj.description, obj.code]
      .filter((v): v is string | number => typeof v === 'string' || typeof v === 'number')
      .map((v) => String(v));
    return {
      status,
      name: typeof obj.name === 'string' ? obj.name.toLowerCase() : '',
      message: parts.join(' ').toLowerCase(),
    };
  }

  return { status: null, name: '', message: '' };
}

export function classifyAiError(error: unknown): Exclude<AiFailureKind, 'invalidOutput' | 'qualityRejected'> {
  const { status, name, message } = extractErrorMetadata(error);

  if (
    status === 429 ||
    message.includes('429') ||
    message.includes('rate limit') ||
    message.includes('too many requests') ||
    message.includes('quota')
  ) {
    return 'rateLimit';
  }

  if (
    status === 408 ||
    status === 504 ||
    name === 'aborterror' ||
    name === 'timeouterror' ||
    message.includes('timeout') ||
    message.includes('timed out') ||
    message.includes('deadline') ||
    message.includes('aborted')
  ) {
    return 'timeout';
  }

  if (
    (status !== null && ((status >= 500 && status <= 503) || (status >= 520 && status <= 529))) ||
    /\b(500|502|503|3040|3043|3046|5006)\b/.test(message) ||
    message.includes('service unavailable') ||
    message.includes('temporarily unavailable') ||
    message.includes('overloaded') ||
    message.includes('capacity') ||
    message.includes('try again') ||
    message.includes('internal error') ||
    message.includes('upstream') ||
    message.includes('network') ||
    message.includes('connection reset') ||
    message.includes('econnreset') ||
    message.includes('fetch failed')
  ) {
    return 'transientUpstream';
  }

  return 'nonRetryable';
}

export function computeTransientBackoffMs(
  retryIndex: number,
  random: () => number = Math.random,
): number {
  const safeRandom = Math.min(0.999999, Math.max(0, random()));
  const base = TRANSIENT_BACKOFF_BASE_MS * Math.max(1, retryIndex + 1);
  return Math.round(base + safeRandom * TRANSIENT_BACKOFF_JITTER_MS);
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function runWithTimeout<T>(work: () => Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    return await Promise.race([
      work(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          const timeoutError = new Error('Workers AI request timed out');
          timeoutError.name = 'TimeoutError';
          reject(timeoutError);
        }, Math.max(1, timeoutMs));
      }),
    ]);
  } finally {
    if (timer !== null) {
      clearTimeout(timer);
    }
  }
}

export interface TranslationFailureResponse {
  readonly status: number;
  readonly errorKey: 'rateLimited' | 'serviceUnavailable' | 'networkError' | 'emptyResponse';
  readonly failureKind: AiFailureKind;
  readonly retryAfterSeconds?: number;
}

export function resolveTranslationFailureResponse(
  failureKinds: ReadonlySet<AiFailureKind>,
): TranslationFailureResponse {
  if (failureKinds.has('rateLimit')) {
    return {
      status: 429,
      errorKey: 'rateLimited',
      failureKind: 'rateLimit',
      retryAfterSeconds: 5,
    };
  }
  if (failureKinds.has('transientUpstream')) {
    return {
      status: 503,
      errorKey: 'serviceUnavailable',
      failureKind: 'transientUpstream',
      retryAfterSeconds: 2,
    };
  }
  if (failureKinds.has('timeout')) {
    return {
      status: 504,
      errorKey: 'networkError',
      failureKind: 'timeout',
      retryAfterSeconds: 2,
    };
  }
  if (failureKinds.has('qualityRejected')) {
    return {
      status: 422,
      errorKey: 'emptyResponse',
      failureKind: 'qualityRejected',
    };
  }
  if (failureKinds.has('invalidOutput')) {
    return {
      status: 502,
      errorKey: 'emptyResponse',
      failureKind: 'invalidOutput',
    };
  }
  return {
    status: 502,
    errorKey: 'serviceUnavailable',
    failureKind: 'nonRetryable',
  };
}

export async function runTranslationWithFallback(input: {
  readonly ai: AiBinding;
  readonly models?: readonly string[];
  readonly targetLanguage: TargetLanguage;
  readonly systemPrompt: string;
  readonly userPrompt: string;
  readonly sourceText: string;
  readonly expectCustomOccasion: boolean;
  readonly sleep?: (ms: number) => Promise<void>;
  readonly random?: () => number;
  readonly now?: () => number;
  readonly perCallTimeoutMs?: number;
  readonly totalBudgetMs?: number;
  readonly onDiagnostic?: (event: TranslationDiagnosticEvent) => void;
}): Promise<
  | { readonly ok: true; readonly translated: ParsedTranslationOutput; readonly model: string }
  | { readonly ok: false; readonly failure: TranslationFailureResponse }
> {
  const models = input.models ?? WORKER_AI_MODELS;
  const sleep = input.sleep ?? defaultSleep;
  const random = input.random ?? Math.random;
  const now = input.now ?? Date.now;
  const perCallTimeoutMs = input.perCallTimeoutMs ?? PER_CALL_TIMEOUT_MS;
  const totalBudgetMs = input.totalBudgetMs ?? TOTAL_TRANSLATION_BUDGET_MS;
  const emitDiagnostic =
    input.onDiagnostic ??
    ((event: TranslationDiagnosticEvent) => {
      console.warn(JSON.stringify(event));
    });

  const startedAt = now();
  const failureKinds = new Set<AiFailureKind>();

  for (const model of models) {
    let correction: string | null = null;
    let outputAttempts = 0;
    let transientRetries = 0;

    while (outputAttempts < ATTEMPTS_PER_MODEL) {
      const remainingBudgetMs = totalBudgetMs - (now() - startedAt);
      if (remainingBudgetMs <= 0) {
        failureKinds.add('timeout');
        emitDiagnostic({
          event: 'translation_attempt_failed',
          model,
          attempt: outputAttempts + 1,
          transientRetry: transientRetries,
          failureKind: 'timeout',
          targetLanguage: input.targetLanguage,
        });
        break;
      }

      try {
        const messages: AiChatMessage[] = [
          { role: 'system', content: input.systemPrompt },
          { role: 'user', content: input.userPrompt },
        ];
        if (correction) {
          messages.push({ role: 'user', content: correction });
        }

        const callTimeoutMs = Math.min(perCallTimeoutMs, remainingBudgetMs);
        const rawOutput = await runWithTimeout(
          () =>
            input.ai.run(model, {
              messages,
              max_tokens: 2048,
              temperature: outputAttempts === 0 ? 0.25 : 0.1,
            }),
          callTimeoutMs,
        );

        outputAttempts += 1;

        const candidate = extractRawTextFromAiOutput(rawOutput);
        const parsed = parseAiTranslationJson(candidate, input.expectCustomOccasion);
        if (!parsed) {
          failureKinds.add('invalidOutput');
          emitDiagnostic({
            event: 'translation_attempt_failed',
            model,
            attempt: outputAttempts,
            transientRetry: transientRetries,
            failureKind: 'invalidOutput',
            targetLanguage: input.targetLanguage,
          });
          correction =
            'Your previous answer was not a valid JSON object with keys "title", "body", and "customOccasion". Return ONLY the JSON object.';
          continue;
        }

        const issue = findTranslationQualityIssue({
          targetLanguage: input.targetLanguage,
          sourceText: input.sourceText,
          translatedText: [parsed.title, parsed.body, parsed.customOccasion ?? ''].join('\n'),
        });
        if (issue) {
          failureKinds.add('qualityRejected');
          emitDiagnostic({
            event: 'translation_attempt_failed',
            model,
            attempt: outputAttempts,
            transientRetry: transientRetries,
            failureKind: 'qualityRejected',
            qualityIssue: issue,
            targetLanguage: input.targetLanguage,
          });
          correction = describeQualityIssue(issue);
          continue;
        }

        return { ok: true, translated: parsed, model };
      } catch (error) {
        const failureKind = classifyAiError(error);
        failureKinds.add(failureKind);

        const isRetryableOnSameModel =
          (failureKind === 'transientUpstream' || failureKind === 'timeout') &&
          transientRetries < MAX_TRANSIENT_RETRIES_PER_MODEL;

        if (isRetryableOnSameModel) {
          const backoffMs = computeTransientBackoffMs(transientRetries, random);
          const remainingAfterBackoff = totalBudgetMs - (now() - startedAt) - backoffMs;
          if (remainingAfterBackoff > 0) {
            emitDiagnostic({
              event: 'translation_attempt_failed',
              model,
              attempt: outputAttempts + 1,
              transientRetry: transientRetries,
              failureKind,
              targetLanguage: input.targetLanguage,
              backoffMs,
            });
            transientRetries += 1;
            await sleep(backoffMs);
            continue;
          }
        }

        emitDiagnostic({
          event: 'translation_attempt_failed',
          model,
          attempt: outputAttempts + 1,
          transientRetry: transientRetries,
          failureKind,
          targetLanguage: input.targetLanguage,
        });
        break;
      }
    }

    if (now() - startedAt >= totalBudgetMs) {
      break;
    }
  }

  const failure = resolveTranslationFailureResponse(failureKinds);
  emitDiagnostic({
    event: 'translation_fallback_exhausted',
    failureKind: failure.failureKind,
    targetLanguage: input.targetLanguage,
  });
  return { ok: false, failure };
}

export async function onRequestOptions(): Promise<Response> {
  return new Response(null, {
    status: 204,
    headers: buildResponseHeaders(),
  });
}

export async function onRequestPost(context: PagesFunctionContext): Promise<Response> {
  const { request, env } = context;

  const supabaseUrl = env.SUPABASE_URL ? normalizeSupabaseBaseUrl(env.SUPABASE_URL) : '';
  const anonKey = env.SUPABASE_ANON_KEY?.trim() ?? '';
  const cloudflareApiUrl = (
    env.CLOUDFLARE_API_URL?.trim() || 'https://our-universe-api-staging.valve-database.workers.dev'
  ).replace(/\/+$/, '');
  const ai = env.AI;

  if (!ai) {
    return jsonResponse({ errorKey: 'serviceUnavailable' }, 503);
  }

  const userJwt = extractBearerToken(request);
  if (!userJwt) {
    return jsonResponse({ errorKey: 'notAuthenticated' }, 401);
  }

  let parsedBody: unknown;
  try {
    parsedBody = await request.json();
  } catch {
    return jsonResponse({ errorKey: 'invalidInput' }, 400);
  }

  if (typeof parsedBody !== 'object' || parsedBody === null) {
    return jsonResponse({ errorKey: 'invalidInput' }, 400);
  }

  const payload = parsedBody as {
    readonly letterId?: unknown;
    readonly targetLanguage?: unknown;
    readonly forceRegenerate?: unknown;
    readonly backendProvider?: unknown;
  };

  const useCloudflare = payload.backendProvider === 'cloudflare' || (!supabaseUrl && Boolean(cloudflareApiUrl));
  if (!useCloudflare && (!supabaseUrl || !anonKey)) {
    return jsonResponse({ errorKey: 'serviceUnavailable' }, 503);
  }

  const letterId = typeof payload.letterId === 'string' ? payload.letterId.trim().toLowerCase() : '';
  const targetLanguage = payload.targetLanguage;
  const forceRegenerate = payload.forceRegenerate === true;

  if (!UUID_REGEX.test(letterId) || (targetLanguage !== 'en' && targetLanguage !== 'zh-CN')) {
    return jsonResponse({ errorKey: 'invalidInput' }, 400);
  }

  const letterResult = useCloudflare
    ? await fetchOriginalLetterFromCloudflare({ cloudflareApiUrl, userJwt, letterId })
    : await fetchOriginalLetter({ supabaseUrl, anonKey, userJwt, letterId });

  if (!letterResult.ok) {
    return jsonResponse({ errorKey: letterResult.errorKey }, letterResult.status);
  }

  const letter = letterResult.letter;
  const customOccasion = extractCustomOccasion(letter.letter_type, letter.open_when_category);
  const sourceHash = await computeSourceHash({
    title: letter.title,
    body: letter.body,
    customOccasion,
  });

  const existing = useCloudflare
    ? await fetchCachedTranslationFromCloudflare({
        cloudflareApiUrl,
        userJwt,
        letterId: letter.id,
        targetLanguage,
      })
    : await fetchCachedTranslation({
        supabaseUrl,
        anonKey,
        userJwt,
        letterId: letter.id,
        targetLanguage,
      });

  if (existing && existing.source_hash === sourceHash && !forceRegenerate) {
    if (existing.source_updated_at !== letter.updated_at) {
      const synced = await patchTranslationRow({
        supabaseUrl,
        anonKey,
        userJwt,
        filterQuery: `id=eq.${encodeURIComponent(existing.id)}&couple_id=eq.${encodeURIComponent(letter.couple_id)}`,
        mutableFields: {
          source_updated_at: letter.updated_at,
        },
      });
      if (synced.ok) {
        return jsonResponse({ translation: synced.row, cached: true }, 200);
      }
    }

    return jsonResponse({ translation: existing, cached: true }, 200);
  }

  const systemPrompt = buildSystemPrompt(targetLanguage);
  const userPrompt = JSON.stringify({
    targetLanguage,
    title: letter.title,
    body: letter.body,
    customOccasion,
  });

  const sourceText = [letter.title, letter.body, customOccasion ?? ''].join('\n');

  const generationResult = await runTranslationWithFallback({
    ai,
    targetLanguage,
    systemPrompt,
    userPrompt,
    sourceText,
    expectCustomOccasion: customOccasion !== null,
  });

  if (!generationResult.ok) {
    const { failure } = generationResult;
    const extraHeaders =
      typeof failure.retryAfterSeconds === 'number'
        ? { 'Retry-After': String(failure.retryAfterSeconds) }
        : undefined;
    return jsonResponse(
      { errorKey: failure.errorKey, failureKind: failure.failureKind },
      failure.status,
      extraHeaders,
    );
  }

  const translated = generationResult.translated;
  const usedModel = generationResult.model;

  // Re-verify the original letter was not edited or deleted while Workers AI was running.
  const latestLetterResult = useCloudflare
    ? await fetchOriginalLetterFromCloudflare({ cloudflareApiUrl, userJwt, letterId: letter.id })
    : await fetchOriginalLetter({
        supabaseUrl,
        anonKey,
        userJwt,
        letterId: letter.id,
      });

  if (!latestLetterResult.ok) {
    return jsonResponse({ errorKey: latestLetterResult.errorKey }, latestLetterResult.status);
  }

  const latestCustomOccasion = extractCustomOccasion(
    latestLetterResult.letter.letter_type,
    latestLetterResult.letter.open_when_category,
  );
  const latestHash = await computeSourceHash({
    title: latestLetterResult.letter.title,
    body: latestLetterResult.letter.body,
    customOccasion: latestCustomOccasion,
  });

  if (latestHash !== sourceHash) {
    return jsonResponse({ errorKey: 'staleLetter' }, 409);
  }

  const mutableFields = {
    translated_title: translated.title,
    translated_body: translated.body,
    translated_custom_occasion: translated.customOccasion,
    source_hash: sourceHash,
    source_updated_at: latestLetterResult.letter.updated_at,
    provider: 'cloudflare-workers-ai',
    model: usedModel,
  };

  if (useCloudflare) {
    const upsertRes = await fetch(
      `${cloudflareApiUrl}/api/letters/${encodeURIComponent(letter.id)}/translations`,
      {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${userJwt}`,
        },
        body: JSON.stringify({
          sourceLanguage: targetLanguage === 'zh-CN' ? 'en' : 'zh-CN',
          targetLanguage,
          translatedTitle: translated.title,
          translatedBody: translated.body,
          translatedCustomOccasion: translated.customOccasion ?? null,
          sourceHash,
          sourceUpdatedAt: latestLetterResult.letter.updated_at,
          provider: 'cloudflare-workers-ai',
          model: usedModel,
        }),
      },
    );
    if (upsertRes.ok) {
      const saved = (await upsertRes.json()) as { translation?: TranslationDbRow };
      if (saved?.translation) {
        return jsonResponse({ translation: saved.translation, cached: false }, 200);
      }
    }
    return jsonResponse({ errorKey: 'serviceUnavailable' }, 502);
  }

  if (existing) {
    const updated = await patchTranslationRow({
      supabaseUrl,
      anonKey,
      userJwt,
      filterQuery: `id=eq.${encodeURIComponent(existing.id)}&couple_id=eq.${encodeURIComponent(letter.couple_id)}`,
      mutableFields,
    });
    if (updated.ok) {
      return jsonResponse({ translation: updated.row, cached: false }, 200);
    }
  }

  const insertResponse = await fetch(
    `${supabaseUrl}/rest/v1/love_letter_translations?select=${TRANSLATION_SELECT_COLUMNS}`,
    {
      method: 'POST',
      headers: supabaseHeaders(anonKey, userJwt, 'return=representation'),
      body: JSON.stringify({
        letter_id: letter.id,
        couple_id: letter.couple_id,
        target_language: targetLanguage,
        ...mutableFields,
      }),
    },
  );

  if (insertResponse.ok) {
    const insertedRows: unknown = await insertResponse.json();
    if (Array.isArray(insertedRows) && insertedRows.length > 0) {
      return jsonResponse({ translation: insertedRows[0], cached: false }, 200);
    }
  }

  // Concurrent first-time translation race: update the row created by the parallel request.
  if (insertResponse.status === 409) {
    const racedPatch = await patchTranslationRow({
      supabaseUrl,
      anonKey,
      userJwt,
      filterQuery: `letter_id=eq.${encodeURIComponent(letter.id)}&target_language=eq.${encodeURIComponent(
        targetLanguage,
      )}`,
      mutableFields,
    });
    if (racedPatch.ok) {
      return jsonResponse({ translation: racedPatch.row, cached: false }, 200);
    }
  }

  return jsonResponse({ errorKey: 'serviceUnavailable' }, 502);
}
