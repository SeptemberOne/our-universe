export const MAX_LETTER_TITLE_LENGTH = 120;
export const MAX_LETTER_BODY_LENGTH = 5000;
export const MAX_OPEN_WHEN_CUSTOM_LENGTH = 120;

export const LOVE_LETTER_TYPES = ['love_letter', 'open_when', 'love_note'] as const;
export type LoveLetterType = (typeof LOVE_LETTER_TYPES)[number];

export const OPEN_WHEN_PRESETS = [
  'miss_me',
  'sad',
  'encouragement',
  'cannot_sleep',
  'lonely',
  'remember_love',
] as const;
export type OpenWhenPresetKey = (typeof OPEN_WHEN_PRESETS)[number];

export type LetterFilter = 'all' | 'open_when' | 'love_letter' | 'love_note';

export type LoveLetterRewardMode = 'legacy_open' | 'create';
export type LoveLetterRewardTrigger = 'open' | 'create';
export type LoveLetterRewardType = 'legacy_open' | 'create';

export interface LetterStarRewardClaimOutcome {
  readonly awarded: boolean;
  readonly alreadyClaimed: boolean;
  readonly eligible: boolean;
  readonly starsAwarded: number;
  readonly starBalance: number;
  readonly lifetimeStars: number;
  readonly letterId: string;
  readonly rewardType: LoveLetterRewardType | null;
}

export interface LoveLetterRecord {
  readonly id: string;
  readonly coupleId: string;
  readonly authorId: string;
  readonly title: string;
  readonly body: string;
  readonly letterType: LoveLetterType;
  readonly openWhenCategory: string | null;
  readonly rewardMode?: LoveLetterRewardMode;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface LoveLetterRow {
  readonly id: string;
  readonly couple_id: string;
  readonly author_id: string;
  readonly title: string;
  readonly body: string;
  readonly letter_type: LoveLetterType;
  readonly open_when_category: string | null;
  readonly reward_mode?: LoveLetterRewardMode;
  readonly created_at: string;
  readonly updated_at: string;
}

export type LoveLetterValidationErrorKey =
  | 'titleRequired'
  | 'titleTooLong'
  | 'bodyRequired'
  | 'bodyTooLong'
  | 'invalidType'
  | 'occasionRequired'
  | 'customOccasionRequired'
  | 'customOccasionTooLong';

export type LoveLetterErrorKey =
  | 'notConfigured'
  | 'notAuthenticated'
  | 'coupleRequired'
  | 'invalidInput'
  | 'notAuthorized'
  | 'notFound'
  | 'networkError'
  | 'schemaNotReady'
  | 'unknown';

export type LetterLanguage = 'en' | 'zh-CN';
export type LetterViewMode = 'original' | 'translated';

export interface LoveLetterTranslationRecord {
  readonly id: string;
  readonly letterId: string;
  readonly coupleId: string;
  readonly targetLanguage: LetterLanguage;
  readonly translatedTitle: string;
  readonly translatedBody: string;
  readonly translatedCustomOccasion: string | null;
  readonly sourceHash: string;
  readonly sourceUpdatedAt: string;
  readonly provider: string;
  readonly model: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface LoveLetterTranslationRow {
  readonly id: string;
  readonly letter_id: string;
  readonly couple_id: string;
  readonly target_language: LetterLanguage;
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

export type LoveLetterTranslationErrorKey =
  | 'notConfigured'
  | 'notAuthenticated'
  | 'notAuthorized'
  | 'notFound'
  | 'invalidInput'
  | 'rateLimited'
  | 'serviceUnavailable'
  | 'emptyResponse'
  | 'networkError'
  | 'staleLetter'
  | 'schemaNotReady'
  | 'unknown';
