import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import {
  createTranslationRequestDeduplicator,
  detectLetterLanguage,
  extractTranslationFromApiPayload,
  getOppositeLanguage,
  isTranslationFresh,
  mapTranslationErrorToKey,
  normalizeTimestampMs,
  resolveDefaultReaderViewMode,
  resolveDisplayedLetterContent,
} from '../src/features/loveLetters/letterTranslationLogic.ts';
import { en } from '../src/i18n/locales/en.ts';
import { zhCN } from '../src/i18n/locales/zh-CN.ts';

const REPO_ROOT = path.resolve(import.meta.dirname, '..');

function makeSampleLetter(overrides = {}) {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    coupleId: '22222222-2222-4222-8222-222222222222',
    authorId: '33333333-3333-4333-8333-333333333333',
    title: 'Under the quiet evening stars',
    body: 'Dear Luna,\n\nI still remember our walk in Hainan on 2025-10-03.',
    letterType: 'love_letter',
    openWhenCategory: null,
    createdAt: '2026-11-30T10:00:00Z',
    updatedAt: '2026-11-30T10:00:00Z',
    ...overrides,
  };
}

function makeSampleTranslation(overrides = {}) {
  return {
    id: '44444444-4444-4444-8444-444444444444',
    letterId: '11111111-1111-4111-8111-111111111111',
    coupleId: '22222222-2222-4222-8222-222222222222',
    targetLanguage: 'zh-CN',
    translatedTitle: '在宁静的夜星之下',
    translatedBody: '亲爱的Luna：\n\n我依然记得2025-10-03我们在海南的那次漫步。',
    translatedCustomOccasion: null,
    sourceHash: '0'.repeat(64),
    sourceUpdatedAt: '2026-11-30T10:00:00+00:00',
    provider: 'cloudflare-workers-ai',
    model: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
    createdAt: '2026-11-30T10:05:00Z',
    updatedAt: '2026-11-30T10:05:00Z',
    ...overrides,
  };
}

test('detectLetterLanguage distinguishes English and Simplified Chinese letters', () => {
  assert.equal(
    detectLetterLanguage({
      title: 'When you miss me',
      body: 'Look up at the stars tonight.',
    }),
    'en',
  );

  assert.equal(
    detectLetterLanguage({
      title: '写给今晚的你',
      body: '亲爱的 Alice，今晚的月光好温柔，我们 2026 年一起去看海吧。',
    }),
    'zh-CN',
  );

  // English letter containing an occasional affectionate Chinese nickname stays English.
  assert.equal(
    detectLetterLanguage({
      title: 'Goodnight letter for you',
      body: 'No matter how busy today felt, remember I love you so much, 宝贝.',
    }),
    'en',
  );

  // Short Chinese note with an English name stays Simplified Chinese.
  assert.equal(
    detectLetterLanguage({
      title: '晚安',
      body: '今天也很想你，Alice。',
    }),
    'zh-CN',
  );
});

test('getOppositeLanguage and resolveDefaultReaderViewMode auto-select matching reading language', () => {
  assert.equal(getOppositeLanguage('en'), 'zh-CN');
  assert.equal(getOppositeLanguage('zh-CN'), 'en');

  // English letter opened in Simplified Chinese app defaults to translated (中文).
  assert.equal(resolveDefaultReaderViewMode('en', 'zh-CN'), 'translated');
  // Simplified Chinese letter opened in English app defaults to translated (English).
  assert.equal(resolveDefaultReaderViewMode('zh-CN', 'en'), 'translated');
  // Letter already matching app language defaults to original without extra translation.
  assert.equal(resolveDefaultReaderViewMode('en', 'en'), 'original');
  assert.equal(resolveDefaultReaderViewMode('zh-CN', 'zh-CN'), 'original');
});

test('isTranslationFresh validates timestamps across ISO formats and invalidates after edits', () => {
  const letter = makeSampleLetter({ updatedAt: '2026-11-30T10:00:00Z' });
  const freshTranslation = makeSampleTranslation({
    sourceUpdatedAt: '2026-11-30T10:00:00+00:00',
  });

  assert.equal(
    normalizeTimestampMs('2026-11-30T10:00:00Z'),
    normalizeTimestampMs('2026-11-30T10:00:00+00:00'),
  );
  assert.equal(isTranslationFresh(freshTranslation, letter), true);

  // After letter is edited, updatedAt advances and cached translation becomes stale.
  const editedLetter = makeSampleLetter({ updatedAt: '2026-11-30T10:12:00Z' });
  assert.equal(isTranslationFresh(freshTranslation, editedLetter), false);
});

test('resolveDisplayedLetterContent preserves original letter text and supports instant switching', () => {
  const originalLetter = makeSampleLetter({
    letterType: 'open_when',
    openWhenCategory: 'custom:When we miss the sea',
  });
  const translation = makeSampleTranslation({
    translatedCustomOccasion: '当我们想念大海的时候',
  });

  // Viewing translated shows translated title, body (with paragraphs), and custom occasion.
  const translatedView = resolveDisplayedLetterContent({
    letter: originalLetter,
    viewMode: 'translated',
    translation,
  });
  assert.deepEqual(translatedView, {
    title: '在宁静的夜星之下',
    body: '亲爱的Luna：\n\n我依然记得2025-10-03我们在海南的那次漫步。',
    customOccasion: '当我们想念大海的时候',
    isShowingTranslation: true,
  });

  // Switching to Original immediately displays the untouched original wording.
  const originalView = resolveDisplayedLetterContent({
    letter: originalLetter,
    viewMode: 'original',
    translation,
  });
  assert.deepEqual(originalView, {
    title: originalLetter.title,
    body: originalLetter.body,
    customOccasion: 'When we miss the sea',
    isShowingTranslation: false,
  });

  // Failure / missing / stale translation always falls back safely to the original letter.
  const fallbackOnNull = resolveDisplayedLetterContent({
    letter: originalLetter,
    viewMode: 'translated',
    translation: null,
  });
  assert.equal(fallbackOnNull.isShowingTranslation, false);
  assert.equal(fallbackOnNull.title, originalLetter.title);
  assert.equal(fallbackOnNull.body, originalLetter.body);
  assert.equal(fallbackOnNull.customOccasion, 'When we miss the sea');
});

test('extractTranslationFromApiPayload handles both directions and rejects empty or mismatched payloads', () => {
  const enToZh = extractTranslationFromApiPayload(
    {
      cached: false,
      translation: {
        id: '44444444-4444-4444-8444-444444444444',
        letter_id: '11111111-1111-4111-8111-111111111111',
        couple_id: '22222222-2222-4222-8222-222222222222',
        target_language: 'zh-CN',
        translated_title: '星海来信',
        translated_body: '第一段。\n\n第二段。',
        translated_custom_occasion: null,
        source_hash: 'a'.repeat(64),
        source_updated_at: '2026-11-30T10:00:00Z',
        provider: 'cloudflare-workers-ai',
        model: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
        created_at: '2026-11-30T10:05:00Z',
        updated_at: '2026-11-30T10:05:00Z',
      },
    },
    {
      letterId: '11111111-1111-4111-8111-111111111111',
      targetLanguage: 'zh-CN',
    },
  );
  assert.equal(enToZh.ok, true);
  if (enToZh.ok) {
    assert.equal(enToZh.cached, false);
    assert.equal(enToZh.translation.translatedBody, '第一段。\n\n第二段。');
  }

  const zhToEn = extractTranslationFromApiPayload(
    {
      cached: true,
      translation: {
        id: '55555555-5555-4555-8555-555555555555',
        letter_id: '11111111-1111-4111-8111-111111111111',
        couple_id: '22222222-2222-4222-8222-222222222222',
        target_language: 'en',
        translated_title: 'A letter from the stars',
        translated_body: 'Paragraph one.\n\nParagraph two.',
        translated_custom_occasion: 'Open when rain falls outside',
        source_hash: 'b'.repeat(64),
        source_updated_at: '2026-11-30T10:00:00Z',
        provider: 'cloudflare-workers-ai',
        model: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
        created_at: '2026-11-30T10:05:00Z',
        updated_at: '2026-11-30T10:05:00Z',
      },
    },
    {
      letterId: '11111111-1111-4111-8111-111111111111',
      targetLanguage: 'en',
    },
  );
  assert.equal(zhToEn.ok, true);
  if (zhToEn.ok) {
    assert.equal(zhToEn.cached, true);
    assert.equal(zhToEn.translation.translatedCustomOccasion, 'Open when rain falls outside');
  }

  const emptyPayload = extractTranslationFromApiPayload({
    translation: {
      id: '44444444-4444-4444-8444-444444444444',
      letter_id: '11111111-1111-4111-8111-111111111111',
      couple_id: '22222222-2222-4222-8222-222222222222',
      target_language: 'zh-CN',
      translated_title: '   ',
      translated_body: 'Body',
      source_hash: 'a'.repeat(64),
      source_updated_at: '2026-11-30T10:00:00Z',
    },
  });
  assert.deepEqual(emptyPayload, { ok: false, errorKey: 'emptyResponse' });
});

test('createTranslationRequestDeduplicator coalesces concurrent duplicate requests', async () => {
  const dedupe = createTranslationRequestDeduplicator();
  let executionCount = 0;

  const work = async () => {
    executionCount += 1;
    await new Promise((resolve) => setTimeout(resolve, 15));
    return `result-${executionCount}`;
  };

  const [first, second, third] = await Promise.all([
    dedupe.run('letter-1:zh-CN:v1', work),
    dedupe.run('letter-1:zh-CN:v1', work),
    dedupe.run('letter-1:zh-CN:v1', work),
  ]);

  assert.equal(executionCount, 1);
  assert.equal(first, 'result-1');
  assert.equal(second, 'result-1');
  assert.equal(third, 'result-1');
  assert.equal(dedupe.pendingCount(), 0);

  // Subsequent key (e.g., after editing letter) executes cleanly.
  const next = await dedupe.run('letter-1:zh-CN:v2', work);
  assert.equal(executionCount, 2);
  assert.equal(next, 'result-2');
});

test('mapTranslationErrorToKey maps failure modes to localized fallback error keys', () => {
  assert.equal(mapTranslationErrorToKey({ status: 429 }), 'rateLimited');
  assert.equal(mapTranslationErrorToKey({ status: 503 }), 'serviceUnavailable');
  assert.equal(mapTranslationErrorToKey({ status: 409, payloadErrorKey: 'staleLetter' }), 'staleLetter');
  assert.equal(mapTranslationErrorToKey({ status: 502 }), 'emptyResponse');
  assert.equal(mapTranslationErrorToKey({ status: 401 }), 'notAuthenticated');
  assert.equal(mapTranslationErrorToKey({ status: 403 }), 'notAuthorized');
  assert.equal(mapTranslationErrorToKey({ message: 'Failed to fetch' }), 'networkError');
  assert.equal(mapTranslationErrorToKey({ code: '42P01' }), 'schemaNotReady');
});

test('migration, Cloudflare Function, and EN/zh-CN i18n uphold security & translation invariants', () => {
  const migrationSql = fs.readFileSync(
    path.join(REPO_ROOT, 'supabase/migrations/20261130000300_love_letter_translations.sql'),
    'utf8',
  );
  assert.match(migrationSql, /ALTER TABLE public\.love_letter_translations ENABLE ROW LEVEL SECURITY;/);
  assert.match(
    migrationSql,
    /REVOKE ALL ON TABLE public\.love_letter_translations FROM PUBLIC, anon, authenticated;/,
  );
  assert.match(migrationSql, /immutable_love_letter_translation_columns/);
  assert.match(migrationSql, /love_letter_couple_mismatch/);
  assert.match(migrationSql, /CONSTRAINT love_letter_translations_unique_letter_lang UNIQUE \(letter_id, target_language\)/);
  assert.equal(/\bDROP\b/i.test(migrationSql), false);

  const fnSource = fs.readFileSync(
    path.join(REPO_ROOT, 'functions/api/translate-letter.ts'),
    'utf8',
  );
  // Function must forward user JWT via Authorization and never write to public.love_letters.
  assert.match(fnSource, /Authorization:\s*`Bearer \$\{userJwt\}`/);
  assert.equal(/rest\/v1\/love_letters[\s\S]{0,120}(PATCH|POST|DELETE)/i.test(fnSource), false);
  assert.equal(/service_role|sb_secret_/i.test(fnSource), false);
  assert.equal(/merge-duplicates/i.test(fnSource), false);

  // Full EN / zh-CN key parity check under loveLetters.translation.
  const enTranslationKeys = Object.keys(en.loveLetters.translation).sort();
  const zhTranslationKeys = Object.keys(zhCN.loveLetters.translation).sort();
  assert.deepEqual(enTranslationKeys, zhTranslationKeys);

  const enErrorKeys = Object.keys(en.loveLetters.translation.errors).sort();
  const zhErrorKeys = Object.keys(zhCN.loveLetters.translation.errors).sort();
  assert.deepEqual(enErrorKeys, zhErrorKeys);
});
