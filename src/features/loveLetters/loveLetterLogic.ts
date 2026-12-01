import type { CoupleMemberWithProfile } from '../couple/types';
import type {
  LetterFilter,
  LetterStarRewardClaimOutcome,
  LoveLetterErrorKey,
  LoveLetterRecord,
  LoveLetterRewardTrigger,
  LoveLetterRewardType,
  LoveLetterRow,
  LoveLetterType,
  LoveLetterValidationErrorKey,
  OpenWhenPresetKey,
} from './types';

const TITLE_MAX_LENGTH = 120;
const BODY_MAX_LENGTH = 5000;
const CUSTOM_OCCASION_MAX_LENGTH = 120;
const CUSTOM_PREFIX = 'custom:';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LETTER_TYPES_SET = new Set<string>(['love_letter', 'open_when', 'love_note']);
const PRESETS_SET = new Set<string>([
  'miss_me',
  'sad',
  'encouragement',
  'cannot_sleep',
  'lonely',
  'remember_love',
]);

export function isValidLetterUuid(value: string): boolean {
  return UUID_PATTERN.test(value.trim());
}

export function isValidLetterType(value: string): value is LoveLetterType {
  return LETTER_TYPES_SET.has(value);
}

export function isOpenWhenPreset(value: string): value is OpenWhenPresetKey {
  return PRESETS_SET.has(value);
}

export function encodeOpenWhenCategory(input: {
  readonly presetOrCustom: OpenWhenPresetKey | 'custom';
  readonly customOccasion?: string;
}):
  | { readonly ok: true; readonly category: string }
  | { readonly ok: false; readonly errorKey: LoveLetterValidationErrorKey } {
  if (input.presetOrCustom === 'custom') {
    const trimmed = (input.customOccasion ?? '').trim();
    if (!trimmed) {
      return { ok: false, errorKey: 'customOccasionRequired' };
    }
    if (trimmed.length > CUSTOM_OCCASION_MAX_LENGTH) {
      return { ok: false, errorKey: 'customOccasionTooLong' };
    }
    return { ok: true, category: `${CUSTOM_PREFIX}${trimmed}` };
  }

  if (!isOpenWhenPreset(input.presetOrCustom)) {
    return { ok: false, errorKey: 'occasionRequired' };
  }

  return { ok: true, category: input.presetOrCustom };
}

export type DecodedOpenWhenCategory =
  | { readonly kind: 'preset'; readonly preset: OpenWhenPresetKey }
  | { readonly kind: 'custom'; readonly label: string }
  | { readonly kind: 'none' };

export function decodeOpenWhenCategory(raw: string | null | undefined): DecodedOpenWhenCategory {
  if (!raw) {
    return { kind: 'none' };
  }

  if (isOpenWhenPreset(raw)) {
    return { kind: 'preset', preset: raw };
  }

  if (raw.startsWith(CUSTOM_PREFIX)) {
    const label = raw.slice(CUSTOM_PREFIX.length).trim();
    if (label.length > 0 && label.length <= CUSTOM_OCCASION_MAX_LENGTH) {
      return { kind: 'custom', label };
    }
  }

  return { kind: 'none' };
}

export function validateLoveLetterInput(input: {
  readonly title: string;
  readonly body: string;
  readonly letterType: string;
  readonly openWhenSelection?: OpenWhenPresetKey | 'custom' | null;
  readonly customOccasion?: string;
}):
  | {
      readonly ok: true;
      readonly value: {
        readonly title: string;
        readonly body: string;
        readonly letterType: LoveLetterType;
        readonly openWhenCategory: string | null;
      };
    }
  | { readonly ok: false; readonly errorKey: LoveLetterValidationErrorKey } {
  if (!isValidLetterType(input.letterType)) {
    return { ok: false, errorKey: 'invalidType' };
  }

  const trimmedTitle = input.title.trim();
  if (!trimmedTitle) {
    return { ok: false, errorKey: 'titleRequired' };
  }
  if (trimmedTitle.length > TITLE_MAX_LENGTH) {
    return { ok: false, errorKey: 'titleTooLong' };
  }

  const trimmedBody = input.body.trim();
  if (!trimmedBody) {
    return { ok: false, errorKey: 'bodyRequired' };
  }
  if (trimmedBody.length > BODY_MAX_LENGTH) {
    return { ok: false, errorKey: 'bodyTooLong' };
  }

  if (input.letterType !== 'open_when') {
    return {
      ok: true,
      value: {
        title: trimmedTitle,
        body: trimmedBody,
        letterType: input.letterType,
        openWhenCategory: null,
      },
    };
  }

  if (!input.openWhenSelection) {
    return { ok: false, errorKey: 'occasionRequired' };
  }

  const encoded = encodeOpenWhenCategory({
    presetOrCustom: input.openWhenSelection,
    customOccasion: input.customOccasion,
  });
  if (!encoded.ok) {
    return encoded;
  }

  return {
    ok: true,
    value: {
      title: trimmedTitle,
      body: trimmedBody,
      letterType: 'open_when',
      openWhenCategory: encoded.category,
    },
  };
}

export function mapLoveLetterErrorToKey(
  message?: string,
  code?: string,
): LoveLetterErrorKey {
  const normalizedCode = (code ?? '').trim().toUpperCase();
  const normalizedMsg = (message ?? '').trim().toLowerCase();

  if (
    normalizedCode === '42P01' ||
    normalizedCode === 'PGRST205' ||
    normalizedMsg.includes('does not exist') ||
    normalizedMsg.includes('schema cache')
  ) {
    return 'schemaNotReady';
  }

  if (
    normalizedCode === '42501' ||
    normalizedMsg.includes('row-level security') ||
    normalizedMsg.includes('permission denied') ||
    normalizedMsg.includes('not authorized')
  ) {
    return 'notAuthorized';
  }

  if (
    normalizedCode === '23514' ||
    normalizedMsg.includes('love_letters_') ||
    normalizedMsg.includes('check constraint')
  ) {
    return 'invalidInput';
  }

  if (
    normalizedCode === 'PGRST116' ||
    normalizedMsg.includes('not found') ||
    normalizedMsg.includes('0 rows')
  ) {
    return 'notFound';
  }

  if (
    normalizedMsg.includes('jwt') ||
    normalizedMsg.includes('not authenticated') ||
    normalizedMsg.includes('auth session')
  ) {
    return 'notAuthenticated';
  }

  if (
    normalizedMsg.includes('fetch') ||
    normalizedMsg.includes('network') ||
    normalizedMsg.includes('timeout') ||
    normalizedMsg.includes('offline')
  ) {
    return 'networkError';
  }

  return 'unknown';
}

export function mapRowToLoveLetter(row: LoveLetterRow): LoveLetterRecord {
  return {
    id: row.id,
    coupleId: row.couple_id,
    authorId: row.author_id,
    title: row.title,
    body: row.body,
    letterType: row.letter_type,
    openWhenCategory: row.open_when_category,
    ...(row.reward_mode ? { rewardMode: row.reward_mode } : {}),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export const LOVE_LETTER_STAR_REWARD = 2;

export function parseLetterStarRewardResponse(
  raw: unknown,
): LetterStarRewardClaimOutcome | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }

  const record = raw as Record<string, unknown>;
  if (
    typeof record.awarded !== 'boolean' ||
    typeof record.alreadyClaimed !== 'boolean' ||
    typeof record.eligible !== 'boolean' ||
    typeof record.starsAwarded !== 'number' ||
    typeof record.starBalance !== 'number' ||
    typeof record.lifetimeStars !== 'number' ||
    typeof record.letterId !== 'string'
  ) {
    return null;
  }

  const rawRewardType = record.rewardType;
  let rewardType: LoveLetterRewardType | null = null;
  if (rawRewardType === 'legacy_open' || rawRewardType === 'create') {
    rewardType = rawRewardType;
  } else if (rawRewardType !== null && rawRewardType !== undefined) {
    return null;
  }

  const expectedStars = record.awarded ? LOVE_LETTER_STAR_REWARD : 0;
  if (record.starsAwarded !== expectedStars) {
    return null;
  }

  return {
    awarded: record.awarded,
    alreadyClaimed: record.alreadyClaimed,
    eligible: record.eligible,
    starsAwarded: record.starsAwarded,
    starBalance: record.starBalance,
    lifetimeStars: record.lifetimeStars,
    letterId: record.letterId,
    rewardType,
  };
}

export function createLetterStarRewardClaimer(
  executeClaim: (
    letterId: string,
    trigger: LoveLetterRewardTrigger,
  ) => Promise<LoveLetterResult<LetterStarRewardClaimOutcome>>,
) {
  const inFlight = new Map<string, Promise<LoveLetterResult<LetterStarRewardClaimOutcome>>>();

  return function claim(
    letterId: string,
    trigger: LoveLetterRewardTrigger,
  ): Promise<LoveLetterResult<LetterStarRewardClaimOutcome>> {
    const cleanId = letterId.trim().toLowerCase();
    if (!isValidLetterUuid(cleanId)) {
      return Promise.resolve({ ok: false, errorKey: 'notFound' });
    }

    const key = `${cleanId}:${trigger}`;
    const existing = inFlight.get(key);
    if (existing) {
      return existing;
    }

    const work = executeClaim(cleanId, trigger).finally(() => {
      if (inFlight.get(key) === work) {
        inFlight.delete(key);
      }
    });

    inFlight.set(key, work);
    return work;
  };
}

export function filterLoveLetters(
  letters: readonly LoveLetterRecord[],
  filter: LetterFilter,
): LoveLetterRecord[] {
  if (filter === 'all') {
    return [...letters];
  }
  return letters.filter((letter) => letter.letterType === filter);
}

export interface OpenWhenCategoryGroup {
  readonly categoryKey: string;
  readonly letters: readonly LoveLetterRecord[];
}

/**
 * Group Open When... letters by category, preserving preset order first and custom occasions after.
 */
export function groupOpenWhenLetters(
  letters: readonly LoveLetterRecord[],
): OpenWhenCategoryGroup[] {
  const map = new Map<string, LoveLetterRecord[]>();

  for (const letter of letters) {
    if (letter.letterType !== 'open_when' || !letter.openWhenCategory) {
      continue;
    }
    const existing = map.get(letter.openWhenCategory);
    if (existing) {
      existing.push(letter);
    } else {
      map.set(letter.openWhenCategory, [letter]);
    }
  }

  const ordered: OpenWhenCategoryGroup[] = [];
  for (const preset of PRESETS_SET) {
    const list = map.get(preset);
    if (list && list.length > 0) {
      ordered.push({ categoryKey: preset, letters: list });
      map.delete(preset);
    }
  }

  for (const [categoryKey, list] of map.entries()) {
    ordered.push({ categoryKey, letters: list });
  }

  return ordered;
}

export function formatLetterDate(isoTimestamp: string, language: string): string {
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) {
    return '';
  }

  try {
    return new Intl.DateTimeFormat(language === 'zh-CN' ? 'zh-CN' : 'en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(parsed);
  } catch {
    return isoTimestamp.slice(0, 10);
  }
}

export function resolveAuthorName(
  authorId: string,
  members: readonly CoupleMemberWithProfile[],
  currentUserId: string | null | undefined,
  labels: {
    readonly youLabel: string;
    readonly partnerFallback: string;
  },
): string {
  const match = members.find((member) => member.userId === authorId);
  const displayName = match?.profile?.displayName?.trim();
  if (displayName) {
    return displayName;
  }
  if (currentUserId && authorId === currentUserId) {
    return labels.youLabel;
  }
  return labels.partnerFallback;
}

export interface LoveLetterRepository {
  readonly listByCouple: (
    coupleId: string,
  ) => Promise<
    | { readonly ok: true; readonly rows: readonly LoveLetterRow[] }
    | { readonly ok: false; readonly errorKey: LoveLetterErrorKey }
  >;
  readonly insertLetter: (input: {
    readonly coupleId: string;
    readonly authorId: string;
    readonly title: string;
    readonly body: string;
    readonly letterType: LoveLetterType;
    readonly openWhenCategory: string | null;
  }) => Promise<
    | { readonly ok: true; readonly row: LoveLetterRow }
    | { readonly ok: false; readonly errorKey: LoveLetterErrorKey }
  >;
  readonly updateLetter: (input: {
    readonly id: string;
    readonly coupleId: string;
    readonly title: string;
    readonly body: string;
    readonly letterType: LoveLetterType;
    readonly openWhenCategory: string | null;
  }) => Promise<
    | { readonly ok: true; readonly row: LoveLetterRow }
    | { readonly ok: false; readonly errorKey: LoveLetterErrorKey }
  >;
  readonly deleteLetter: (input: {
    readonly id: string;
    readonly coupleId: string;
  }) => Promise<
    | { readonly ok: true }
    | { readonly ok: false; readonly errorKey: LoveLetterErrorKey }
  >;
}

export type LoveLetterResult<T> =
  | { readonly ok: true; readonly data: T }
  | { readonly ok: false; readonly errorKey: LoveLetterErrorKey };

export async function executeListLoveLetters(
  repo: LoveLetterRepository,
  coupleId: string,
): Promise<LoveLetterResult<LoveLetterRecord[]>> {
  const cleanCoupleId = coupleId.trim().toLowerCase();
  if (!isValidLetterUuid(cleanCoupleId)) {
    return { ok: false, errorKey: 'coupleRequired' };
  }

  const res = await repo.listByCouple(cleanCoupleId);
  if (!res.ok) {
    return res;
  }

  return {
    ok: true,
    data: res.rows.map(mapRowToLoveLetter),
  };
}

export async function executeCreateLoveLetter(
  repo: LoveLetterRepository,
  input: {
    readonly coupleId: string;
    readonly authorId: string;
    readonly title: string;
    readonly body: string;
    readonly letterType: string;
    readonly openWhenSelection?: OpenWhenPresetKey | 'custom' | null;
    readonly customOccasion?: string;
  },
): Promise<LoveLetterResult<LoveLetterRecord>> {
  const cleanCoupleId = input.coupleId.trim().toLowerCase();
  const cleanAuthorId = input.authorId.trim().toLowerCase();
  if (!isValidLetterUuid(cleanCoupleId)) {
    return { ok: false, errorKey: 'coupleRequired' };
  }
  if (!isValidLetterUuid(cleanAuthorId)) {
    return { ok: false, errorKey: 'notAuthenticated' };
  }

  const validation = validateLoveLetterInput(input);
  if (!validation.ok) {
    return { ok: false, errorKey: 'invalidInput' };
  }

  const res = await repo.insertLetter({
    coupleId: cleanCoupleId,
    authorId: cleanAuthorId,
    title: validation.value.title,
    body: validation.value.body,
    letterType: validation.value.letterType,
    openWhenCategory: validation.value.openWhenCategory,
  });

  if (!res.ok) {
    return res;
  }

  return { ok: true, data: mapRowToLoveLetter(res.row) };
}

export async function executeUpdateLoveLetter(
  repo: LoveLetterRepository,
  input: {
    readonly id: string;
    readonly coupleId: string;
    readonly title: string;
    readonly body: string;
    readonly letterType: string;
    readonly openWhenSelection?: OpenWhenPresetKey | 'custom' | null;
    readonly customOccasion?: string;
  },
): Promise<LoveLetterResult<LoveLetterRecord>> {
  const cleanCoupleId = input.coupleId.trim().toLowerCase();
  const cleanId = input.id.trim().toLowerCase();
  if (!isValidLetterUuid(cleanCoupleId)) {
    return { ok: false, errorKey: 'coupleRequired' };
  }
  if (!isValidLetterUuid(cleanId)) {
    return { ok: false, errorKey: 'notFound' };
  }

  const validation = validateLoveLetterInput(input);
  if (!validation.ok) {
    return { ok: false, errorKey: 'invalidInput' };
  }

  const res = await repo.updateLetter({
    id: cleanId,
    coupleId: cleanCoupleId,
    title: validation.value.title,
    body: validation.value.body,
    letterType: validation.value.letterType,
    openWhenCategory: validation.value.openWhenCategory,
  });

  if (!res.ok) {
    return res;
  }

  return { ok: true, data: mapRowToLoveLetter(res.row) };
}

export async function executeDeleteLoveLetter(
  repo: LoveLetterRepository,
  input: {
    readonly id: string;
    readonly coupleId: string;
  },
): Promise<LoveLetterResult<null>> {
  const cleanCoupleId = input.coupleId.trim().toLowerCase();
  const cleanId = input.id.trim().toLowerCase();
  if (!isValidLetterUuid(cleanCoupleId)) {
    return { ok: false, errorKey: 'coupleRequired' };
  }
  if (!isValidLetterUuid(cleanId)) {
    return { ok: false, errorKey: 'notFound' };
  }

  const res = await repo.deleteLetter({
    id: cleanId,
    coupleId: cleanCoupleId,
  });
  if (!res.ok) {
    return res;
  }

  return { ok: true, data: null };
}
