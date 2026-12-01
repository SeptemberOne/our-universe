import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  createLetterStarRewardClaimer,
  decodeOpenWhenCategory,
  encodeOpenWhenCategory,
  executeCreateLoveLetter,
  executeDeleteLoveLetter,
  executeListLoveLetters,
  executeUpdateLoveLetter,
  filterLoveLetters,
  groupOpenWhenLetters,
  LOVE_LETTER_STAR_REWARD,
  mapLoveLetterErrorToKey,
  parseLetterStarRewardResponse,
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

test('parseLetterStarRewardResponse validates +2 star awards, duplicates, and rejects tampered payloads', () => {
  const LETTER_ID = '55555555-5555-4555-8555-555555555501';
  assert.equal(LOVE_LETTER_STAR_REWARD, 2);

  assert.deepEqual(
    parseLetterStarRewardResponse({
      awarded: true,
      alreadyClaimed: false,
      eligible: true,
      starsAwarded: 2,
      starBalance: 12,
      lifetimeStars: 22,
      letterId: LETTER_ID,
      rewardType: 'legacy_open',
    }),
    {
      awarded: true,
      alreadyClaimed: false,
      eligible: true,
      starsAwarded: 2,
      starBalance: 12,
      lifetimeStars: 22,
      letterId: LETTER_ID,
      rewardType: 'legacy_open',
    },
  );

  assert.deepEqual(
    parseLetterStarRewardResponse({
      awarded: false,
      alreadyClaimed: true,
      eligible: false,
      starsAwarded: 0,
      starBalance: 12,
      lifetimeStars: 22,
      letterId: LETTER_ID,
      rewardType: 'create',
    }),
    {
      awarded: false,
      alreadyClaimed: true,
      eligible: false,
      starsAwarded: 0,
      starBalance: 12,
      lifetimeStars: 22,
      letterId: LETTER_ID,
      rewardType: 'create',
    },
  );

  // Tampered star amounts or invalid rewardType must be rejected
  assert.equal(
    parseLetterStarRewardResponse({
      awarded: true,
      alreadyClaimed: false,
      eligible: true,
      starsAwarded: 5,
      starBalance: 15,
      lifetimeStars: 25,
      letterId: LETTER_ID,
      rewardType: 'create',
    }),
    null,
  );
  assert.equal(
    parseLetterStarRewardResponse({
      awarded: false,
      alreadyClaimed: true,
      eligible: false,
      starsAwarded: 2,
      starBalance: 12,
      lifetimeStars: 22,
      letterId: LETTER_ID,
      rewardType: 'legacy_open',
    }),
    null,
  );
  assert.equal(parseLetterStarRewardResponse(null), null);
});

test('2-star letter reward lifecycle enforces legacy open, new creation, edit exclusion, concurrency, and couple scoping', async () => {
  const LEGACY_LETTER_ID = '66666666-6666-4666-8666-666666666601';
  const NEW_LETTER_ID = '66666666-6666-4666-8666-666666666602';
  const OTHER_COUPLE_USER = '77777777-7777-4777-8777-777777777777';

  // In-memory model matching the Postgres claim_letter_star_reward RPC contract
  const wallets = new Map([
    [COUPLE_A, { starBalance: 10, lifetimeStars: 10 }],
    [COUPLE_B, { starBalance: 0, lifetimeStars: 0 }],
  ]);
  const letters = new Map([
    [
      LEGACY_LETTER_ID,
      { id: LEGACY_LETTER_ID, coupleId: COUPLE_A, authorId: USER_A, rewardMode: 'legacy_open' },
    ],
    [
      NEW_LETTER_ID,
      { id: NEW_LETTER_ID, coupleId: COUPLE_A, authorId: USER_A, rewardMode: 'create' },
    ],
  ]);
  const claims = new Set();
  let rpcInvocations = 0;

  async function simulateRpc(actorUserId, actorCoupleId, letterId, trigger) {
    rpcInvocations += 1;
    // Simulate async network latency so concurrent calls overlap
    await new Promise((resolve) => setTimeout(resolve, 10));

    const letter = letters.get(letterId);
    if (!letter || letter.coupleId !== actorCoupleId) {
      return { ok: false, errorKey: 'notAuthorized' };
    }

    const wallet = wallets.get(actorCoupleId);
    if (trigger === 'open' && letter.rewardMode !== 'legacy_open') {
      return {
        ok: true,
        data: {
          awarded: false,
          alreadyClaimed: false,
          eligible: false,
          starsAwarded: 0,
          starBalance: wallet.starBalance,
          lifetimeStars: wallet.lifetimeStars,
          letterId,
          rewardType: null,
        },
      };
    }

    if (trigger === 'create' && (letter.rewardMode !== 'create' || letter.authorId !== actorUserId)) {
      return {
        ok: true,
        data: {
          awarded: false,
          alreadyClaimed: false,
          eligible: false,
          starsAwarded: 0,
          starBalance: wallet.starBalance,
          lifetimeStars: wallet.lifetimeStars,
          letterId,
          rewardType: null,
        },
      };
    }

    const claimKey = `${letterId}:${actorUserId}`;
    const rewardType = trigger === 'open' ? 'legacy_open' : 'create';
    if (claims.has(claimKey)) {
      return {
        ok: true,
        data: {
          awarded: false,
          alreadyClaimed: true,
          eligible: false,
          starsAwarded: 0,
          starBalance: wallet.starBalance,
          lifetimeStars: wallet.lifetimeStars,
          letterId,
          rewardType,
        },
      };
    }

    claims.add(claimKey);
    wallet.starBalance += 2;
    wallet.lifetimeStars += 2;

    return {
      ok: true,
      data: {
        awarded: true,
        alreadyClaimed: false,
        eligible: true,
        starsAwarded: 2,
        starBalance: wallet.starBalance,
        lifetimeStars: wallet.lifetimeStars,
        letterId,
        rewardType,
      },
    };
  }

  const claimAsUserA = createLetterStarRewardClaimer((id, trigger) =>
    simulateRpc(USER_A, COUPLE_A, id, trigger),
  );
  const claimAsUserB = createLetterStarRewardClaimer((id, trigger) =>
    simulateRpc(USER_B, COUPLE_A, id, trigger),
  );
  const claimAsOtherCouple = createLetterStarRewardClaimer((id, trigger) =>
    simulateRpc(OTHER_COUPLE_USER, COUPLE_B, id, trigger),
  );

  // 1. Concurrent first opens of an existing legacy letter coalesce & grant +2 stars exactly once
  const [concurrent1, concurrent2] = await Promise.all([
    claimAsUserA(LEGACY_LETTER_ID, 'open'),
    claimAsUserA(LEGACY_LETTER_ID, 'open'),
  ]);
  assert.equal(rpcInvocations, 1);
  assert.equal(concurrent1.ok, true);
  assert.equal(concurrent2.ok, true);
  if (!concurrent1.ok) return;
  assert.equal(concurrent1.data.awarded, true);
  assert.equal(concurrent1.data.starsAwarded, 2);
  assert.equal(wallets.get(COUPLE_A).starBalance, 12);

  // 2. Reopening the same existing letter grants 0 additional stars
  const reopenA = await claimAsUserA(LEGACY_LETTER_ID, 'open');
  assert.equal(reopenA.ok, true);
  if (!reopenA.ok) return;
  assert.equal(reopenA.data.awarded, false);
  assert.equal(reopenA.data.alreadyClaimed, true);
  assert.equal(reopenA.data.starsAwarded, 0);
  assert.equal(wallets.get(COUPLE_A).starBalance, 12);

  // 3. Partner opening the same legacy letter for the first time grants +2 once; reopen grants 0
  const partnerOpen = await claimAsUserB(LEGACY_LETTER_ID, 'open');
  assert.equal(partnerOpen.ok, true);
  if (!partnerOpen.ok) return;
  assert.equal(partnerOpen.data.awarded, true);
  assert.equal(partnerOpen.data.starsAwarded, 2);
  assert.equal(wallets.get(COUPLE_A).starBalance, 14);

  const partnerReopen = await claimAsUserB(LEGACY_LETTER_ID, 'open');
  assert.equal(partnerReopen.ok, true);
  if (!partnerReopen.ok) return;
  assert.equal(partnerReopen.data.awarded, false);
  assert.equal(wallets.get(COUPLE_A).starBalance, 14);

  // 4. Creating a new letter grants +2 stars once to the author
  const createReward = await claimAsUserA(NEW_LETTER_ID, 'create');
  assert.equal(createReward.ok, true);
  if (!createReward.ok) return;
  assert.equal(createReward.data.awarded, true);
  assert.equal(createReward.data.starsAwarded, 2);
  assert.equal(createReward.data.rewardType, 'create');
  assert.equal(wallets.get(COUPLE_A).starBalance, 16);

  // 5. Duplicate create claim or opening that newly created letter grants 0 stars
  const duplicateCreate = await claimAsUserA(NEW_LETTER_ID, 'create');
  assert.equal(duplicateCreate.ok, true);
  if (!duplicateCreate.ok) return;
  assert.equal(duplicateCreate.data.awarded, false);
  assert.equal(duplicateCreate.data.alreadyClaimed, true);

  const openNewByAuthor = await claimAsUserA(NEW_LETTER_ID, 'open');
  assert.equal(openNewByAuthor.ok, true);
  if (!openNewByAuthor.ok) return;
  assert.equal(openNewByAuthor.data.awarded, false);
  assert.equal(openNewByAuthor.data.eligible, false);
  assert.equal(openNewByAuthor.data.starsAwarded, 0);

  const openNewByPartner = await claimAsUserB(NEW_LETTER_ID, 'open');
  assert.equal(openNewByPartner.ok, true);
  if (!openNewByPartner.ok) return;
  assert.equal(openNewByPartner.data.awarded, false);
  assert.equal(openNewByPartner.data.starsAwarded, 0);
  assert.equal(wallets.get(COUPLE_A).starBalance, 16);

  // 6. Cross-couple claim is rejected and Couple B wallet stays 0
  const crossCouple = await claimAsOtherCouple(LEGACY_LETTER_ID, 'open');
  assert.deepEqual(crossCouple, { ok: false, errorKey: 'notAuthorized' });
  assert.equal(wallets.get(COUPLE_B).starBalance, 0);

  // 7. Invalid UUID is rejected before hitting RPC
  const invalidId = await claimAsUserA('not-a-uuid', 'open');
  assert.deepEqual(invalidId, { ok: false, errorKey: 'notFound' });
});

test('Love Letters 2-star reward SQL migration enforces atomicity, uniqueness, RLS, and immutable reward_mode', () => {
  const sql = fs.readFileSync(
    path.join(REPO_ROOT, 'supabase/migrations/20261201000200_love_letter_star_rewards.sql'),
    'utf8',
  );

  // Legacy classification + new default + immutability
  assert.match(sql, /ADD COLUMN IF NOT EXISTS reward_mode text NOT NULL DEFAULT 'legacy_open'/);
  assert.match(sql, /ALTER COLUMN reward_mode SET DEFAULT 'create'/);
  assert.match(sql, /NEW\.reward_mode IS DISTINCT FROM OLD\.reward_mode/);

  // Ledger table with UNIQUE (letter_id, user_id), exact 2-star check, and SELECT-only RLS
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.letter_star_reward_claims/);
  assert.match(sql, /stars_awarded integer NOT NULL CHECK \(stars_awarded = 2\)/);
  assert.match(sql, /UNIQUE \(letter_id, user_id\)/);
  assert.match(sql, /ALTER TABLE public\.letter_star_reward_claims ENABLE ROW LEVEL SECURITY/);
  assert.match(
    sql,
    /REVOKE ALL ON TABLE public\.letter_star_reward_claims FROM PUBLIC, anon, authenticated/,
  );
  assert.match(sql, /GRANT SELECT ON TABLE public\.letter_star_reward_claims TO authenticated/);
  assert.match(sql, /letter_star_reward_claims_select_member/);

  // Atomic SECURITY DEFINER RPC with FOR UPDATE wallet lock & ON CONFLICT idempotency
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.claim_letter_star_reward/);
  assert.match(sql, /SECURITY DEFINER/);
  assert.match(sql, /SET search_path = ''/);
  assert.match(sql, /private\.current_user_couple_id\(\)/);
  assert.match(sql, /FROM public\.couple_star_wallets[\s\S]*?FOR UPDATE/);
  assert.match(sql, /ON CONFLICT \(letter_id, user_id\) DO NOTHING/);
  assert.match(sql, /star_balance = star_balance \+ v_stars/);
  assert.match(
    sql,
    /GRANT EXECUTE ON FUNCTION public\.claim_letter_star_reward\(uuid, text\) TO authenticated/,
  );
});

test('Love Letters screen removes intro header and category filters, and editor omits type selector', () => {
  const lettersScreen = fs.readFileSync(path.join(REPO_ROOT, 'src/app/letters.tsx'), 'utf8');
  const editorModal = fs.readFileSync(
    path.join(REPO_ROOT, 'src/features/loveLetters/LetterEditorModal.tsx'),
    'utf8',
  );

  assert.doesNotMatch(lettersScreen, /loveLetters\.badge/);
  assert.doesNotMatch(lettersScreen, /loveLetters\.title/);
  assert.doesNotMatch(lettersScreen, /loveLetters\.tagline/);
  assert.doesNotMatch(lettersScreen, /loveLetters\.filters/);
  assert.doesNotMatch(lettersScreen, /FILTER_OPTIONS/);
  assert.doesNotMatch(editorModal, /LOVE_LETTER_TYPES/);
  assert.doesNotMatch(editorModal, /OPEN_WHEN_PRESETS/);

  const readerModal = fs.readFileSync(
    path.join(REPO_ROOT, 'src/features/loveLetters/LetterReaderModal.tsx'),
    'utf8',
  );
  assert.doesNotMatch(readerModal, /backdropScrim/);
  assert.doesNotMatch(readerModal, /backdropFilter/);
  assert.doesNotMatch(readerModal, /modalRoot:\s*\{[^}]*backgroundColor/);
  assert.doesNotMatch(editorModal, /backdropFilter/);
  assert.doesNotMatch(editorModal, /modalRoot:\s*\{[^}]*backgroundColor/);
});
