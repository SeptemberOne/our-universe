import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  advanceToNextMemory,
  createGuessGameState,
  executeCreateMemoryPrompt,
  executeDeleteMemoryPrompt,
  executeListMemoryPrompts,
  executeUpdateMemoryPrompt,
  getCurrentMemoryId,
  goToPreviousMemory,
  isValidMemoryPhotoPath,
  mapMemoryPromptErrorToKey,
  reconcileGuessGameState,
  revealMemoryAnswer,
  shuffleGuessGame,
  validateMemoryPromptInput,
} from '../src/features/guessTheMemory/memoryPromptLogic.ts';
import { en } from '../src/i18n/locales/en.ts';
import { zhCN } from '../src/i18n/locales/zh-CN.ts';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const COUPLE_A = '11111111-1111-4111-8111-111111111111';
const COUPLE_B = '22222222-2222-4222-8222-222222222222';
const USER_A = '33333333-3333-4333-8333-333333333333';
const PHOTO_PATH_1 = `${COUPLE_A}/aaaa1111-1111-4111-8111-111111111111.jpg`;
const PHOTO_PATH_2 = `${COUPLE_A}/bbbb2222-2222-4222-8222-222222222222.webp`;

test('isValidMemoryPhotoPath enforces strict lowercase UUID storage paths and rejects URLs or traversal', () => {
  assert.equal(isValidMemoryPhotoPath(PHOTO_PATH_1, COUPLE_A), true);
  assert.equal(
    isValidMemoryPhotoPath(
      `${COUPLE_A}/cccc3333-3333-4333-8333-333333333333.heic`,
      COUPLE_A,
    ),
    true,
  );
  assert.equal(
    isValidMemoryPhotoPath(
      `${COUPLE_A}/dddd4444-4444-4444-8444-444444444444.heif`,
      COUPLE_A,
    ),
    true,
  );

  // Rejects uppercase UUIDs/extensions, non-UUID filenames, cross-couple folders, URLs, and traversal
  const hexCoupleId = 'abcdef12-3456-4789-abcd-ef1234567890';
  assert.equal(
    isValidMemoryPhotoPath(
      `${hexCoupleId.toUpperCase()}/cccc3333-3333-4333-8333-333333333333.heic`,
      hexCoupleId,
    ),
    false,
  );
  assert.equal(
    isValidMemoryPhotoPath(
      `${COUPLE_A}/CCCC3333-3333-4333-8333-333333333333.jpg`,
      COUPLE_A,
    ),
    false,
  );
  assert.equal(
    isValidMemoryPhotoPath(
      `${COUPLE_A}/cccc3333-3333-4333-8333-333333333333.JPG`,
      COUPLE_A,
    ),
    false,
  );
  assert.equal(isValidMemoryPhotoPath(`${COUPLE_A}/---.jpg`, COUPLE_A), false);
  assert.equal(isValidMemoryPhotoPath(`${COUPLE_A}/abcd.jpg`, COUPLE_A), false);
  assert.equal(
    isValidMemoryPhotoPath(`${COUPLE_B}/aaaa1111-1111-4111-8111-111111111111.jpg`, COUPLE_A),
    false,
  );
  assert.equal(isValidMemoryPhotoPath(`${COUPLE_A}/photo-1.jpg`, COUPLE_A), false);
  assert.equal(isValidMemoryPhotoPath(`https://example.com/${PHOTO_PATH_1}`, COUPLE_A), false);
  assert.equal(isValidMemoryPhotoPath(`${PHOTO_PATH_1}?token=abc`, COUPLE_A), false);
  assert.equal(isValidMemoryPhotoPath(`${COUPLE_A}/../${COUPLE_B}/a.jpg`, COUPLE_A), false);
  assert.equal(isValidMemoryPhotoPath(`${COUPLE_A}/script.svg`, COUPLE_A), false);
  assert.equal(isValidMemoryPhotoPath('', COUPLE_A), false);
});

test('validateMemoryPromptInput validates photo path, question, and answer lengths with trimming', () => {
  const valid = validateMemoryPromptInput({
    coupleId: COUPLE_A,
    photoPath: `  ${PHOTO_PATH_1} `,
    question: '  Where did we spend this beautiful afternoon?  ',
    answer: '  By the sea in Hainan.  ',
  });
  assert.deepEqual(valid, {
    ok: true,
    value: {
      photoPath: PHOTO_PATH_1,
      question: 'Where did we spend this beautiful afternoon?',
      answer: 'By the sea in Hainan.',
    },
  });

  assert.deepEqual(
    validateMemoryPromptInput({
      coupleId: COUPLE_A,
      photoPath: PHOTO_PATH_1.toUpperCase(),
      question: 'Question?',
      answer: 'Answer.',
    }),
    { ok: false, errorKey: 'invalidPhotoPath' },
  );

  assert.deepEqual(
    validateMemoryPromptInput({
      coupleId: COUPLE_A,
      photoPath: '   ',
      question: 'Question?',
      answer: 'Answer.',
    }),
    { ok: false, errorKey: 'photoRequired' },
  );

  assert.deepEqual(
    validateMemoryPromptInput({
      coupleId: COUPLE_A,
      photoPath: `${COUPLE_B}/other.jpg`,
      question: 'Question?',
      answer: 'Answer.',
    }),
    { ok: false, errorKey: 'invalidPhotoPath' },
  );

  assert.deepEqual(
    validateMemoryPromptInput({
      coupleId: COUPLE_A,
      photoPath: PHOTO_PATH_1,
      question: '   ',
      answer: 'Answer.',
    }),
    { ok: false, errorKey: 'questionRequired' },
  );

  assert.deepEqual(
    validateMemoryPromptInput({
      coupleId: COUPLE_A,
      photoPath: PHOTO_PATH_1,
      question: 'q'.repeat(281),
      answer: 'Answer.',
    }),
    { ok: false, errorKey: 'questionTooLong' },
  );

  assert.deepEqual(
    validateMemoryPromptInput({
      coupleId: COUPLE_A,
      photoPath: PHOTO_PATH_1,
      question: 'Question?',
      answer: '   ',
    }),
    { ok: false, errorKey: 'answerRequired' },
  );

  assert.deepEqual(
    validateMemoryPromptInput({
      coupleId: COUPLE_A,
      photoPath: PHOTO_PATH_1,
      question: 'Question?',
      answer: 'a'.repeat(401),
    }),
    { ok: false, errorKey: 'answerTooLong' },
  );
});

test('mapMemoryPromptErrorToKey maps PostgreSQL/PostgREST error codes accurately', () => {
  assert.equal(mapMemoryPromptErrorToKey('relation "public.memory_prompts" does not exist', '42P01'), 'schemaNotReady');
  assert.equal(mapMemoryPromptErrorToKey('Could not find table in schema cache', 'PGRST205'), 'schemaNotReady');
  assert.equal(mapMemoryPromptErrorToKey('new row violates row-level security policy', '42501'), 'notAuthorized');
  assert.equal(mapMemoryPromptErrorToKey('violates check constraint "memory_prompts_photo_path_format"', '23514'), 'invalidPhotoPath');
  assert.equal(mapMemoryPromptErrorToKey('JSON object requested, multiple (or no) rows returned', 'PGRST116'), 'notFound');
  assert.equal(mapMemoryPromptErrorToKey('Failed to fetch'), 'networkError');
  assert.equal(mapMemoryPromptErrorToKey('JWT expired'), 'notAuthenticated');
  assert.equal(mapMemoryPromptErrorToKey('unrecognized failure'), 'unknown');
});

test('CRUD flow helpers enforce couple scoping, validation, update, and deletion', async () => {
  const rows = [];
  let seq = 1;
  const repo = {
    async listByCouple(coupleId) {
      return {
        ok: true,
        rows: rows.filter((row) => row.couple_id === coupleId),
      };
    },
    async insertPrompt(input) {
      const row = {
        id: `44444444-4444-4444-8444-44444444440${seq}`,
        couple_id: input.coupleId,
        created_by: input.userId,
        photo_path: input.photoPath,
        question: input.question,
        answer: input.answer,
        created_at: '2026-11-30T12:00:00.000Z',
        updated_at: '2026-11-30T12:00:00.000Z',
      };
      seq += 1;
      rows.unshift(row);
      return { ok: true, row };
    },
    async updatePrompt(input) {
      const index = rows.findIndex(
        (row) => row.id === input.id && row.couple_id === input.coupleId,
      );
      if (index === -1) {
        return { ok: false, errorKey: 'notFound' };
      }
      const next = {
        ...rows[index],
        photo_path: input.photoPath,
        question: input.question,
        answer: input.answer,
        updated_at: '2026-11-30T12:05:00.000Z',
      };
      rows[index] = next;
      return { ok: true, row: next };
    },
    async deletePrompt(input) {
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

  // Rejects invalid couple ID, user ID, or cross-couple photo path before calling repo
  assert.deepEqual(await executeListMemoryPrompts(repo, 'not-a-uuid'), {
    ok: false,
    errorKey: 'coupleRequired',
  });
  assert.deepEqual(
    await executeCreateMemoryPrompt(repo, {
      coupleId: COUPLE_A,
      userId: USER_A,
      photoPath: `${COUPLE_B}/sneaky.jpg`,
      question: 'Where?',
      answer: 'There.',
    }),
    { ok: false, errorKey: 'invalidPhotoPath' },
  );
  assert.equal(rows.length, 0);

  // Create
  const created = await executeCreateMemoryPrompt(repo, {
    coupleId: COUPLE_A,
    userId: USER_A,
    photoPath: PHOTO_PATH_1,
    question: '  Where did we spend this beautiful afternoon? ',
    answer: ' By the sea in Hainan. ',
  });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  assert.equal(created.data.coupleId, COUPLE_A);
  assert.equal(created.data.photoPath, PHOTO_PATH_1);
  assert.equal(created.data.question, 'Where did we spend this beautiful afternoon?');
  assert.equal(created.data.answer, 'By the sea in Hainan.');

  // List returns memories for Couple A and nothing for Couple B
  const listA = await executeListMemoryPrompts(repo, COUPLE_A);
  const listB = await executeListMemoryPrompts(repo, COUPLE_B);
  assert.equal(listA.ok, true);
  assert.equal(listB.ok, true);
  if (!listA.ok || !listB.ok) return;
  assert.equal(listA.data.length, 1);
  assert.equal(listB.data.length, 0);

  // Update scoped to Couple B fails with notFound; Couple A succeeds
  const crossCoupleUpdate = await executeUpdateMemoryPrompt(repo, {
    id: created.data.id,
    coupleId: COUPLE_B,
    photoPath: `${COUPLE_B}/dddd4444-4444-4444-8444-444444444444.jpg`,
    question: 'Hacked?',
    answer: 'No.',
  });
  assert.deepEqual(crossCoupleUpdate, { ok: false, errorKey: 'notFound' });

  const updated = await executeUpdateMemoryPrompt(repo, {
    id: created.data.id,
    coupleId: COUPLE_A,
    photoPath: PHOTO_PATH_2,
    question: 'Which sunset beach did we walk along?',
    answer: 'Sanya Bay at golden hour.',
  });
  assert.equal(updated.ok, true);
  if (!updated.ok) return;
  assert.equal(updated.data.photoPath, PHOTO_PATH_2);
  assert.equal(updated.data.answer, 'Sanya Bay at golden hour.');

  // Delete scoped to Couple B fails; Couple A deletes cleanly
  const crossCoupleDelete = await executeDeleteMemoryPrompt(repo, {
    id: created.data.id,
    coupleId: COUPLE_B,
  });
  assert.deepEqual(crossCoupleDelete, { ok: false, errorKey: 'notFound' });

  const deleted = await executeDeleteMemoryPrompt(repo, {
    id: created.data.id,
    coupleId: COUPLE_A,
  });
  assert.deepEqual(deleted, { ok: true, data: null });
  assert.equal(rows.length, 0);
});

test('Guess the Memory gameplay handles reveal, stepping, shuffling, and reconciliation', () => {
  const empty = createGuessGameState([]);
  assert.equal(getCurrentMemoryId(empty), null);
  assert.strictEqual(revealMemoryAnswer(empty), empty);
  assert.strictEqual(advanceToNextMemory(empty), empty);

  let state = createGuessGameState(['mem-1', 'mem-2', 'mem-3', 'mem-1']);
  assert.deepEqual(state.orderIds, ['mem-1', 'mem-2', 'mem-3']);
  assert.equal(getCurrentMemoryId(state), 'mem-1');
  assert.equal(state.isAnswerRevealed, false);

  state = revealMemoryAnswer(state);
  assert.equal(state.isAnswerRevealed, true);
  assert.deepEqual(state.seenIds, ['mem-1']);

  // Idempotent reveal
  assert.strictEqual(revealMemoryAnswer(state), state);

  // Advancing hides the answer again and moves to the next memory (wrapping cleanly)
  state = advanceToNextMemory(state);
  assert.equal(getCurrentMemoryId(state), 'mem-2');
  assert.equal(state.isAnswerRevealed, false);

  state = goToPreviousMemory(state);
  assert.equal(getCurrentMemoryId(state), 'mem-1');
  state = goToPreviousMemory(state);
  assert.equal(getCurrentMemoryId(state), 'mem-3');

  // Reconciling preserves active item on updates/additions and resets safely when deleted
  const reconciledAdd = reconcileGuessGameState(revealMemoryAnswer(state), [
    'mem-4',
    'mem-1',
    'mem-2',
    'mem-3',
  ]);
  assert.equal(getCurrentMemoryId(reconciledAdd), 'mem-3');
  assert.equal(reconciledAdd.isAnswerRevealed, true);
  assert.deepEqual(reconciledAdd.orderIds, ['mem-1', 'mem-2', 'mem-3', 'mem-4']);

  const reconciledDelete = reconcileGuessGameState(reconciledAdd, ['mem-1', 'mem-2']);
  assert.equal(getCurrentMemoryId(reconciledDelete), 'mem-1');
  assert.equal(reconciledDelete.isAnswerRevealed, false);

  const shuffled = shuffleGuessGame(['mem-1', 'mem-2', 'mem-3'], () => 0);
  assert.equal(shuffled.orderIds.length, 3);
  assert.equal(shuffled.currentIndex, 0);
  assert.equal(shuffled.isAnswerRevealed, false);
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

test('English and Simplified Chinese translations cover all Guess the Memory keys', () => {
  const enKeys = collectLeafKeys(en.guessTheMemory, 'guessTheMemory').sort();
  const zhKeys = collectLeafKeys(zhCN.guessTheMemory, 'guessTheMemory').sort();
  assert.deepEqual(enKeys, zhKeys);

  assert.ok(en.home.destinations.guessMemory.title.length > 0);
  assert.ok(zhCN.home.destinations.guessMemory.title.length > 0);
  assert.ok(en.home.openGuessMemoryHint.length > 0);
  assert.ok(zhCN.home.openGuessMemoryHint.length > 0);
});

test('Guess the Memory SQL migration defines RLS, couple ownership checks, and private photo path constraints', () => {
  const migrationSql = fs.readFileSync(
    path.join(REPO_ROOT, 'supabase/migrations/20261130000100_guess_the_memory.sql'),
    'utf8',
  );

  assert.match(migrationSql, /CREATE TABLE IF NOT EXISTS public\.memory_prompts/);
  assert.match(migrationSql, /ENABLE ROW LEVEL SECURITY/);
  assert.match(migrationSql, /REVOKE ALL ON TABLE public\.memory_prompts FROM PUBLIC, anon, authenticated/);
  assert.match(migrationSql, /private\.current_user_couple_id\(\)/);
  assert.match(migrationSql, /created_by = \(SELECT auth\.uid\(\)\)/);
  assert.match(migrationSql, /prevent_memory_prompt_immutable_changes/);
  assert.match(migrationSql, /memory_prompts_immutable_columns/);
  assert.match(migrationSql, /immutable_memory_prompt_columns/);
  assert.match(migrationSql, /photo_path ~ '\^\[0-9a-f\]\{8\}-/);
  assert.match(migrationSql, /memory_prompts_photo_path_no_url/);
  assert.match(migrationSql, /memory_prompts_photo_path_couple_prefix/);
  assert.match(migrationSql, /memory_prompts_select_member/);
  assert.match(migrationSql, /memory_prompts_insert_member/);
  assert.match(migrationSql, /memory_prompts_update_member/);
  assert.match(migrationSql, /memory_prompts_delete_member/);
});
