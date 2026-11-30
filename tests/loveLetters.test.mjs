import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  decodeOpenWhenCategory,
  encodeOpenWhenCategory,
  executeCreateLoveLetter,
  executeDeleteLoveLetter,
  executeListLoveLetters,
  executeUpdateLoveLetter,
  filterLoveLetters,
  groupOpenWhenLetters,
  mapLoveLetterErrorToKey,
  resolveAuthorName,
  validateLoveLetterInput,
} from '../src/features/loveLetters/loveLetterLogic.ts';
import { OPEN_WHEN_PRESETS } from '../src/features/loveLetters/types.ts';
import { en } from '../src/i18n/locales/en.ts';
import { zhCN } from '../src/i18n/locales/zh-CN.ts';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const COUPLE_A = '11111111-1111-4111-8111-111111111111';
const COUPLE_B = '22222222-2222-4222-8222-222222222222';
const USER_A = '33333333-3333-4333-8333-333333333333';
const USER_B = '44444444-4444-4444-8444-444444444444';

test('validateLoveLetterInput validates titles, bodies, types, and Open When occasions', () => {
  const letterRes = validateLoveLetterInput({
    title: '  Under the Milky Way  ',
    body: '  Remember tonight forever.  ',
    letterType: 'love_letter',
    openWhenSelection: 'miss_me',
    customOccasion: 'ignored',
  });
  assert.deepEqual(letterRes, {
    ok: true,
    value: {
      title: 'Under the Milky Way',
      body: 'Remember tonight forever.',
      letterType: 'love_letter',
      openWhenCategory: null,
    },
  });

  for (const preset of OPEN_WHEN_PRESETS) {
    const res = validateLoveLetterInput({
      title: 'Hold this close',
      body: 'I am right here with you.',
      letterType: 'open_when',
      openWhenSelection: preset,
    });
    assert.deepEqual(res, {
      ok: true,
      value: {
        title: 'Hold this close',
        body: 'I am right here with you.',
        letterType: 'open_when',
        openWhenCategory: preset,
      },
    });
    assert.deepEqual(decodeOpenWhenCategory(preset), { kind: 'preset', preset });
  }

  const customRes = validateLoveLetterInput({
    title: 'Rainy Sunday',
    body: 'Make hot tea and listen to the rain.',
    letterType: 'open_when',
    openWhenSelection: 'custom',
    customOccasion: '  Open when it rains all afternoon  ',
  });
  assert.deepEqual(customRes, {
    ok: true,
    value: {
      title: 'Rainy Sunday',
      body: 'Make hot tea and listen to the rain.',
      letterType: 'open_when',
      openWhenCategory: 'custom:Open when it rains all afternoon',
    },
  });
  assert.deepEqual(decodeOpenWhenCategory('custom:Open when it rains all afternoon'), {
    kind: 'custom',
    label: 'Open when it rains all afternoon',
  });

  // Invalid inputs
  assert.deepEqual(
    validateLoveLetterInput({ title: '  ', body: 'Hello', letterType: 'love_note' }),
    { ok: false, errorKey: 'titleRequired' },
  );
  assert.deepEqual(
    validateLoveLetterInput({ title: 't'.repeat(121), body: 'Hello', letterType: 'love_note' }),
    { ok: false, errorKey: 'titleTooLong' },
  );
  assert.deepEqual(
    validateLoveLetterInput({ title: 'Hi', body: '   ', letterType: 'love_letter' }),
    { ok: false, errorKey: 'bodyRequired' },
  );
  assert.deepEqual(
    validateLoveLetterInput({ title: 'Hi', body: 'b'.repeat(5001), letterType: 'love_letter' }),
    { ok: false, errorKey: 'bodyTooLong' },
  );
  assert.deepEqual(
    validateLoveLetterInput({ title: 'Hi', body: 'Body', letterType: 'secret_type' }),
    { ok: false, errorKey: 'invalidType' },
  );
  assert.deepEqual(
    validateLoveLetterInput({ title: 'Hi', body: 'Body', letterType: 'open_when' }),
    { ok: false, errorKey: 'occasionRequired' },
  );
  assert.deepEqual(
    validateLoveLetterInput({
      title: 'Hi',
      body: 'Body',
      letterType: 'open_when',
      openWhenSelection: 'custom',
      customOccasion: '   ',
    }),
    { ok: false, errorKey: 'customOccasionRequired' },
  );
  assert.deepEqual(
    encodeOpenWhenCategory({ presetOrCustom: 'custom', customOccasion: 'x'.repeat(121) }),
    { ok: false, errorKey: 'customOccasionTooLong' },
  );
});

test('filterLoveLetters, groupOpenWhenLetters, and resolveAuthorName work accurately', () => {
  const letters = [
    {
      id: '1',
      coupleId: COUPLE_A,
      authorId: USER_A,
      title: 'Custom note',
      body: 'Body 1',
      letterType: 'open_when',
      openWhenCategory: 'custom:After a long flight',
      createdAt: '2026-11-30T10:00:00Z',
      updatedAt: '2026-11-30T10:00:00Z',
    },
    {
      id: '2',
      coupleId: COUPLE_A,
      authorId: USER_B,
      title: 'Miss me',
      body: 'Body 2',
      letterType: 'open_when',
      openWhenCategory: 'miss_me',
      createdAt: '2026-11-30T09:00:00Z',
      updatedAt: '2026-11-30T09:00:00Z',
    },
    {
      id: '3',
      coupleId: COUPLE_A,
      authorId: USER_A,
      title: 'Coffee note',
      body: 'Body 3',
      letterType: 'love_note',
      openWhenCategory: null,
      createdAt: '2026-11-30T08:00:00Z',
      updatedAt: '2026-11-30T08:00:00Z',
    },
  ];

  assert.equal(filterLoveLetters(letters, 'all').length, 3);
  assert.deepEqual(
    filterLoveLetters(letters, 'open_when').map((l) => l.id),
    ['1', '2'],
  );
  assert.deepEqual(
    filterLoveLetters(letters, 'love_note').map((l) => l.id),
    ['3'],
  );
  assert.equal(filterLoveLetters(letters, 'love_letter').length, 0);

  // Presets ordered first, custom after
  const grouped = groupOpenWhenLetters(letters);
  assert.deepEqual(
    grouped.map((g) => g.categoryKey),
    ['miss_me', 'custom:After a long flight'],
  );

  const members = [
    {
      coupleId: COUPLE_A,
      userId: USER_A,
      memberSlot: 1,
      role: 'creator',
      joinedAt: '2026-11-30T00:00:00Z',
      profile: { id: USER_A, displayName: 'Luna', preferredLanguage: 'en' },
    },
    {
      coupleId: COUPLE_A,
      userId: USER_B,
      memberSlot: 2,
      role: 'partner',
      joinedAt: '2026-11-30T00:00:00Z',
      profile: { id: USER_B, displayName: null, preferredLanguage: 'zh-CN' },
    },
  ];

  assert.equal(
    resolveAuthorName(USER_A, members, USER_A, { youLabel: 'You', partnerFallback: 'Partner' }),
    'Luna',
  );
  assert.equal(
    resolveAuthorName(USER_B, members, USER_A, { youLabel: 'You', partnerFallback: 'Partner' }),
    'Partner',
  );
  assert.equal(
    resolveAuthorName(USER_B, members, USER_B, { youLabel: 'You', partnerFallback: 'Partner' }),
    'You',
  );
});

test('CRUD flow helpers enforce couple isolation, validation, update, and deletion', async () => {
  const rows = [];
  let seq = 1;
  const repo = {
    async listByCouple(coupleId) {
      return {
        ok: true,
        rows: rows.filter((row) => row.couple_id === coupleId),
      };
    },
    async insertLetter(input) {
      const row = {
        id: `55555555-5555-4555-8555-55555555550${seq}`,
        couple_id: input.coupleId,
        author_id: input.authorId,
        title: input.title,
        body: input.body,
        letter_type: input.letterType,
        open_when_category: input.openWhenCategory,
        created_at: '2026-11-30T12:00:00.000Z',
        updated_at: '2026-11-30T12:00:00.000Z',
      };
      seq += 1;
      rows.unshift(row);
      return { ok: true, row };
    },
    async updateLetter(input) {
      const index = rows.findIndex(
        (row) => row.id === input.id && row.couple_id === input.coupleId,
      );
      if (index === -1) {
        return { ok: false, errorKey: 'notFound' };
      }
      const next = {
        ...rows[index],
        title: input.title,
        body: input.body,
        letter_type: input.letterType,
        open_when_category: input.openWhenCategory,
        updated_at: '2026-11-30T12:10:00.000Z',
      };
      rows[index] = next;
      return { ok: true, row: next };
    },
    async deleteLetter(input) {
      const index = rows.findIndex(
        (row) => row.id === input.id && row.couple_id === input.coupleId,
      );
      if (index === -1) {
        return { ok: false, errorKey: 'notFound' };
      }
      rows.splice(index, 1);
      return { ok: true };
    },
  };

  assert.deepEqual(await executeListLoveLetters(repo, 'invalid-id'), {
    ok: false,
    errorKey: 'coupleRequired',
  });

  const created = await executeCreateLoveLetter(repo, {
    coupleId: COUPLE_A,
    authorId: USER_A,
    title: '  For a quiet night  ',
    body: '  Always yours under every star.  ',
    letterType: 'open_when',
    openWhenSelection: 'cannot_sleep',
  });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  assert.equal(created.data.coupleId, COUPLE_A);
  assert.equal(created.data.authorId, USER_A);
  assert.equal(created.data.openWhenCategory, 'cannot_sleep');

  // Couple B cannot list, update, or delete Couple A's letter
  const listB = await executeListLoveLetters(repo, COUPLE_B);
  assert.deepEqual(listB, { ok: true, data: [] });

  assert.deepEqual(
    await executeUpdateLoveLetter(repo, {
      id: created.data.id,
      coupleId: COUPLE_B,
      title: 'Hijacked',
      body: 'Nope',
      letterType: 'love_note',
    }),
    { ok: false, errorKey: 'notFound' },
  );

  // Couple A updates letter
  const updated = await executeUpdateLoveLetter(repo, {
    id: created.data.id,
    coupleId: COUPLE_A,
    title: 'Morning note',
    body: 'Good morning, sunshine.',
    letterType: 'love_note',
  });
  assert.equal(updated.ok, true);
  if (!updated.ok) return;
  assert.equal(updated.data.letterType, 'love_note');
  assert.equal(updated.data.openWhenCategory, null);

  // Couple B delete denied; Couple A delete succeeds
  assert.deepEqual(
    await executeDeleteLoveLetter(repo, { id: created.data.id, coupleId: COUPLE_B }),
    { ok: false, errorKey: 'notFound' },
  );
  assert.deepEqual(
    await executeDeleteLoveLetter(repo, { id: created.data.id, coupleId: COUPLE_A }),
    { ok: true, data: null },
  );
  assert.equal(rows.length, 0);
});

test('mapLoveLetterErrorToKey maps Postgres/PostgREST errors cleanly', () => {
  assert.equal(mapLoveLetterErrorToKey('relation "public.love_letters" does not exist', '42P01'), 'schemaNotReady');
  assert.equal(mapLoveLetterErrorToKey('Could not find table in schema cache', 'PGRST205'), 'schemaNotReady');
  assert.equal(mapLoveLetterErrorToKey('new row violates row-level security policy', '42501'), 'notAuthorized');
  assert.equal(mapLoveLetterErrorToKey('violates check constraint "love_letters_open_when_consistency"', '23514'), 'invalidInput');
  assert.equal(mapLoveLetterErrorToKey('0 rows returned', 'PGRST116'), 'notFound');
  assert.equal(mapLoveLetterErrorToKey('Failed to fetch'), 'networkError');
  assert.equal(mapLoveLetterErrorToKey('JWT expired'), 'notAuthenticated');
});

function collectLeafKeys(obj, prefix = '') {
  const keys = [];
  for (const [key, value] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') {
      assert.ok(value.trim().length > 0, `Empty translation string at ${fullKey}`);
      keys.push(fullKey);
    } else if (value && typeof value === 'object') {
      keys.push(...collectLeafKeys(value, fullKey));
    }
  }
  return keys;
}

test('English and Simplified Chinese translations cover all Love Letters keys', () => {
  const enKeys = collectLeafKeys(en.loveLetters, 'loveLetters').sort();
  const zhKeys = collectLeafKeys(zhCN.loveLetters, 'loveLetters').sort();
  assert.deepEqual(enKeys, zhKeys);

  assert.ok(en.home.openLettersHint.length > 0);
  assert.ok(zhCN.home.openLettersHint.length > 0);
});

test('Love Letters SQL migration enforces RLS, couple isolation, Open When rules, and immutable ownership', () => {
  const sql = fs.readFileSync(
    path.join(REPO_ROOT, 'supabase/migrations/20261130000200_love_letters.sql'),
    'utf8',
  );

  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.love_letters/);
  assert.match(sql, /ENABLE ROW LEVEL SECURITY/);
  assert.match(sql, /REVOKE ALL ON TABLE public\.love_letters FROM PUBLIC, anon, authenticated/);
  assert.match(sql, /GRANT INSERT \(couple_id, author_id, title, body, letter_type, open_when_category\)/);
  assert.match(sql, /GRANT UPDATE \(title, body, letter_type, open_when_category\)/);
  assert.match(sql, /love_letters_open_when_consistency/);
  assert.match(sql, /prevent_love_letter_immutable_changes/);
  assert.match(sql, /love_letters_immutable_columns/);
  assert.match(sql, /immutable_love_letter_columns/);
  assert.match(sql, /author_id = \(SELECT auth\.uid\(\)\)/);
  assert.match(sql, /love_letters_select_member/);
  assert.match(sql, /love_letters_insert_member/);
  assert.match(sql, /love_letters_update_member/);
  assert.match(sql, /love_letters_delete_member/);
});
