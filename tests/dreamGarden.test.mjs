import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import {
  GAME_STAR_REWARDS,
  GARDEN_DECORATION_CATALOGUE,
  GARDEN_GRID_COLS,
  GARDEN_GRID_ROWS,
  arePlacementsEqual,
  canPurchaseDecoration,
  createGameCompletionRewardClaimer,
  getDecorationById,
  getRewardForGame,
  isValidClaimRecordGameType,
  isValidGridCell,
  isValidRewardGameType,
  mapDreamGardenErrorToKey,
  normalizePlacementsToGrid,
  parsePurchaseResponse,
  parseStarRewardClaimResponse,
  placeOrMoveDecoration,
  removeDecorationFromGarden,
} from '../src/features/dreamGarden/dreamGardenLogic.ts';
import {
  createGardenParticles,
  evaluateGardenParticle,
  GARDEN_PARTICLE_COLORS,
} from '../src/features/dreamGarden/gardenParticleField.ts';
import { LOVE_LETTER_STAR_REWARD } from '../src/features/loveLetters/loveLetterLogic.ts';
import { en } from '../src/i18n/locales/en.ts';
import { zhCN } from '../src/i18n/locales/zh-CN.ts';

test('repeatable game rewards award +5 stars per completion, retire guess_the_memory, and prevent duplicate claims', async () => {
  assert.equal(getRewardForGame('memory_match'), 5);
  assert.equal(getRewardForGame('photo_jigsaw'), 5);
  assert.equal(getRewardForGame('mahjong'), 5);
  assert.deepEqual(GAME_STAR_REWARDS, {
    memory_match: 5,
    photo_jigsaw: 5,
    mahjong: 5,
  });
  assert.equal(isValidRewardGameType('memory_match'), true);
  assert.equal(isValidRewardGameType('photo_jigsaw'), true);
  assert.equal(isValidRewardGameType('guess_the_memory'), false);
  assert.equal(isValidClaimRecordGameType('guess_the_memory'), true);

  let balance = 10;
  let rpcCalls = 0;
  const seenCompletions = new Set();

  const claimer = createGameCompletionRewardClaimer(async (gameType, completionId) => {
    rpcCalls += 1;
    if (seenCompletions.has(completionId)) {
      return {
        ok: true,
        data: {
          awarded: false,
          alreadyClaimed: true,
          starsAwarded: 0,
          starBalance: balance,
          lifetimeStars: balance,
          gameType,
          rewardDate: '2026-12-01',
        },
      };
    }
    seenCompletions.add(completionId);
    const stars = getRewardForGame(gameType);
    balance += stars;
    return {
      ok: true,
      data: {
        awarded: true,
        alreadyClaimed: false,
        starsAwarded: stars,
        starBalance: balance,
        lifetimeStars: balance,
        gameType,
        rewardDate: '2026-12-01',
      },
    };
  });

  // Same completionId invoked concurrently / repeatedly -> awarded once, RPC called once
  const [first, duplicate] = await Promise.all([
    claimer('memory_match', 'round-1'),
    claimer('memory_match', 'round-1'),
  ]);
  const lateDuplicate = await claimer('memory_match', 'round-1');
  assert.equal(first.ok && first.data.starsAwarded, 5);
  assert.equal(duplicate.ok && duplicate.data.starBalance, 15);
  assert.equal(lateDuplicate.ok && lateDuplicate.data.starBalance, 15);
  assert.equal(rpcCalls, 1);

  // Replaying and completing the same game again (new completionId) grants +5 again
  const secondRound = await claimer('memory_match', 'round-2');
  const thirdRound = await claimer('photo_jigsaw', 'round-3');
  assert.equal(secondRound.ok && secondRound.data.awarded, true);
  assert.equal(secondRound.ok && secondRound.data.starBalance, 20);
  assert.equal(thirdRound.ok && thirdRound.data.awarded, true);
  assert.equal(thirdRound.ok && thirdRound.data.starBalance, 25);
  assert.equal(rpcCalls, 3);

  // Love Letters menu indicator matches LOVE_LETTER_STAR_REWARD (+2 ★)
  assert.equal(LOVE_LETTER_STAR_REWARD, 2);
  const homeSrc = fs.readFileSync(path.resolve('src/app/index.tsx'), 'utf8');
  assert.match(homeSrc, /\+\{LOVE_LETTER_STAR_REWARD\} ★/);
  assert.equal(homeSrc.includes('+3 ★'), false);

  // Repeatable migration drops daily uniqueness and enforces completion_id idempotency
  const migrationSql = fs.readFileSync(
    path.resolve('supabase/migrations/20261201000300_repeatable_game_rewards.sql'),
    'utf8',
  );
  assert.match(migrationSql, /DROP CONSTRAINT IF EXISTS star_reward_claims_unique_daily/i);
  assert.match(migrationSql, /star_reward_claims_unique_user_completion_idx/i);
  assert.match(migrationSql, /ON CONFLICT \(user_id, completion_id\)/i);
});

test('decoration catalogue contains all 13 items with exact categories and rebalanced prices (<= 20 stars)', () => {
  assert.equal(GARDEN_DECORATION_CATALOGUE.length, 13);
  const expected = {
    small_flower: 2,
    glowing_flower: 4,
    rose_bush: 7,
    cherry_blossom_tree: 15,
    moonflower_tree: 18,
    star_lantern: 4,
    crescent_moon_ornament: 8,
    floating_constellation: 12,
    shooting_star_fountain: 18,
    small_pond: 12,
    moonlit_fountain: 20,
    stone_pathway: 8,
    magical_archway: 16,
  };
  for (const [id, price] of Object.entries(expected)) {
    const item = getDecorationById(id);
    assert.ok(item, `Missing decoration ${id}`);
    assert.equal(item.price, price, `Unexpected price for ${id}`);
    assert.ok(item.price <= 20, `Decoration ${id} exceeds 20-star maximum`);
  }
});

test('purchase validation enforces star balance, prevents duplicate purchases and rejects unknown items', () => {
  assert.deepEqual(
    canPurchaseDecoration({ decorationId: 'unknown_item', starBalance: 100, ownedIds: [] }),
    { ok: false, reason: 'invalidDecoration' },
  );

  assert.deepEqual(
    canPurchaseDecoration({ decorationId: 'small_flower', starBalance: 1, ownedIds: [] }),
    { ok: false, reason: 'insufficientStars' },
  );

  assert.deepEqual(
    canPurchaseDecoration({
      decorationId: 'small_flower',
      starBalance: 50,
      ownedIds: ['small_flower'],
    }),
    { ok: false, reason: 'alreadyOwned' },
  );

  const allowed = canPurchaseDecoration({
    decorationId: 'small_flower',
    starBalance: 2,
    ownedIds: [],
  });
  assert.equal(allowed.ok, true);
  if (allowed.ok) {
    assert.equal(allowed.item.price, 2);
  }
});

test('garden placement, movement, collision detection, removal and dirty-state comparison work accurately', () => {
  assert.equal(GARDEN_GRID_COLS, 4);
  assert.equal(GARDEN_GRID_ROWS, 3);
  assert.equal(isValidGridCell(0, 0), true);
  assert.equal(isValidGridCell(3, 2), true);
  assert.equal(isValidGridCell(4, 0), false);
  assert.equal(isValidGridCell(0, 3), false);
  assert.equal(isValidGridCell(-1, 2), false);

  const owned = ['small_flower', 'star_lantern'];

  // Unowned decoration is rejected.
  assert.deepEqual(
    placeOrMoveDecoration([], owned, {
      decorationId: 'moonlit_fountain',
      gridCol: 1,
      gridRow: 1,
    }),
    { ok: false, reason: 'decorationNotOwned' },
  );

  // Out-of-bounds cell is rejected.
  assert.deepEqual(
    placeOrMoveDecoration([], owned, {
      decorationId: 'small_flower',
      gridCol: 4,
      gridRow: 1,
    }),
    { ok: false, reason: 'invalidCoordinates' },
  );

  // Valid placement succeeds.
  const step1 = placeOrMoveDecoration([], owned, {
    decorationId: 'small_flower',
    gridCol: 1,
    gridRow: 2,
  });
  assert.equal(step1.ok, true);
  if (!step1.ok) return;

  // Placing another decoration on the same cell is rejected.
  assert.deepEqual(
    placeOrMoveDecoration(step1.placements, owned, {
      decorationId: 'star_lantern',
      gridCol: 1,
      gridRow: 2,
    }),
    { ok: false, reason: 'cellOccupied' },
  );

  // Moving small_flower to a new cell updates its position cleanly without duplicating it.
  const moved = placeOrMoveDecoration(step1.placements, owned, {
    decorationId: 'small_flower',
    gridCol: 3,
    gridRow: 2,
  });
  assert.equal(moved.ok, true);
  if (!moved.ok) return;
  assert.equal(moved.placements.length, 1);
  assert.deepEqual(moved.placements[0], {
    decorationId: 'small_flower',
    gridCol: 3,
    gridRow: 2,
  });

  // Dirty-state comparison detects changes and ignores ordering.
  assert.equal(arePlacementsEqual(step1.placements, moved.placements), false);
  assert.equal(
    arePlacementsEqual(
      [
        { decorationId: 'small_flower', gridCol: 3, gridRow: 2 },
        { decorationId: 'star_lantern', gridCol: 0, gridRow: 0 },
      ],
      [
        { decorationId: 'star_lantern', gridCol: 0, gridRow: 0 },
        { decorationId: 'small_flower', gridCol: 3, gridRow: 2 },
      ],
    ),
    true,
  );

  // Removal returns decoration to inventory.
  const removed = removeDecorationFromGarden(moved.placements, 'small_flower');
  assert.equal(removed.length, 0);

  // Legacy 6x5 placements are relocated cleanly into free 4x3 courtyard slots without losing items.
  const normalized = normalizePlacementsToGrid([
    { decorationId: 'small_flower', gridCol: 1, gridRow: 1 },
    { decorationId: 'star_lantern', gridCol: 5, gridRow: 4 },
    { decorationId: 'small_pond', gridCol: 4, gridRow: 2 },
  ]);
  assert.equal(normalized.length, 3);
  assert.deepEqual(normalized[0], { decorationId: 'small_flower', gridCol: 1, gridRow: 1 });
  for (const item of normalized) {
    assert.equal(isValidGridCell(item.gridCol, item.gridRow), true);
  }
});

test('RPC response parsers and error mapping handle reward, purchase and security error codes', () => {
  const claimed = parseStarRewardClaimResponse({
    awarded: true,
    alreadyClaimed: false,
    starsAwarded: 5,
    starBalance: 15,
    lifetimeStars: 25,
    gameType: 'memory_match',
    rewardDate: '2026-11-30',
  });
  assert.ok(claimed);
  assert.equal(claimed.starsAwarded, 5);

  const duplicateClaim = parseStarRewardClaimResponse({
    awarded: false,
    alreadyClaimed: true,
    starsAwarded: 0,
    starBalance: 15,
    lifetimeStars: 25,
    gameType: 'memory_match',
    rewardDate: '2026-11-30',
  });
  assert.ok(duplicateClaim);
  assert.equal(duplicateClaim.alreadyClaimed, true);

  assert.equal(parseStarRewardClaimResponse({ awarded: true }), null);

  const purchased = parsePurchaseResponse({
    purchased: true,
    decorationId: 'star_lantern',
    pricePaid: 10,
    starBalance: 5,
    lifetimeStars: 25,
  });
  assert.ok(purchased);
  assert.equal(purchased.starBalance, 5);

  assert.equal(mapDreamGardenErrorToKey({ message: 'insufficient_stars' }), 'insufficientStars');
  assert.equal(mapDreamGardenErrorToKey({ message: 'already_owned' }), 'alreadyOwned');
  assert.equal(mapDreamGardenErrorToKey({ message: 'decoration_not_owned' }), 'decorationNotOwned');
  assert.equal(mapDreamGardenErrorToKey({ code: '42501' }), 'notAuthorized');
  assert.equal(mapDreamGardenErrorToKey({ code: '42P01' }), 'schemaNotReady');
});

test('Dream Garden SQL migration enforces RLS, atomic RPCs, unique constraints and zero direct balance writes', () => {
  const migrationPath = path.resolve(
    process.cwd(),
    'supabase/migrations/20261130000400_dream_garden.sql',
  );
  const sql = fs.readFileSync(migrationPath, 'utf8');

  // All 5 tables must enable RLS and revoke direct mutations from authenticated/anon/PUBLIC.
  for (const table of [
    'garden_decorations',
    'couple_star_wallets',
    'star_reward_claims',
    'garden_inventory',
    'garden_placements',
  ]) {
    assert.match(sql, new RegExp(`ALTER TABLE public\\.${table} ENABLE ROW LEVEL SECURITY`));
    assert.match(
      sql,
      new RegExp(`REVOKE ALL ON TABLE public\\.${table} FROM PUBLIC, anon, authenticated`),
    );
    assert.match(sql, new RegExp(`GRANT SELECT ON TABLE public\\.${table} TO authenticated`));
    // Must never grant INSERT/UPDATE/DELETE directly on these tables.
    assert.doesNotMatch(
      sql,
      new RegExp(`GRANT (?:INSERT|UPDATE|DELETE)[^;]*ON TABLE public\\.${table}`),
    );
  }

  // Unique constraints for daily rewards, duplicate purchases, and non-overlapping placements.
  assert.match(sql, /UNIQUE \(user_id, game_type, reward_date\)/);
  assert.match(sql, /UNIQUE \(couple_id, decoration_id\)/);
  assert.match(sql, /UNIQUE \(couple_id, grid_col, grid_row\)/);
  assert.match(sql, /CHECK \(star_balance >= 0\)/);

  // Atomic row locking and hardened SECURITY DEFINER RPCs.
  for (const fn of [
    'claim_game_star_reward',
    'purchase_garden_decoration',
    'save_garden_placements',
  ]) {
    assert.match(sql, new RegExp(`CREATE OR REPLACE FUNCTION public\\.${fn}`));
    assert.match(sql, new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${fn}`));
  }
  assert.match(sql, /FOR UPDATE/);
  assert.match(sql, /SECURITY DEFINER/);
  assert.match(sql, /SET search_path = ''/);
  assert.match(sql, /private\.current_user_couple_id\(\)/);

  // Every decoration in client catalogue must match the authoritative price rebalance migration.
  const rebalancePath = path.resolve(
    process.cwd(),
    'supabase/migrations/20261201000100_rebalance_garden_decoration_prices.sql',
  );
  const rebalanceSql = fs.readFileSync(rebalancePath, 'utf8');
  for (const item of GARDEN_DECORATION_CATALOGUE) {
    assert.match(
      rebalanceSql,
      new RegExp(`\\('${item.id}',\\s*'${item.category}',\\s*${item.price},`),
      `Missing or mismatched rebalanced SQL seed for ${item.id}`,
    );
  }
});

test('Dream Garden English and Simplified Chinese translations have complete key parity for all 13 decorations', () => {
  function flattenKeys(obj, prefix = '') {
    return Object.entries(obj).flatMap(([key, value]) => {
      const next = prefix ? `${prefix}.${key}` : key;
      return typeof value === 'object' && value !== null ? flattenKeys(value, next) : [next];
    });
  }

  assert.deepEqual(
    flattenKeys(zhCN.dreamGarden).sort(),
    flattenKeys(en.dreamGarden).sort(),
  );

  for (const item of GARDEN_DECORATION_CATALOGUE) {
    assert.equal(typeof en.dreamGarden.decorations[item.id], 'string');
    assert.equal(typeof zhCN.dreamGarden.decorations[item.id], 'string');
    assert.equal(typeof en.dreamGarden.decorationDescriptions[item.id], 'string');
    assert.equal(typeof zhCN.dreamGarden.decorationDescriptions[item.id], 'string');
  }
});

test('Dream Garden particle field creates abundant layered multicolored fireflies with clean bounds', () => {
  const particles = createGardenParticles();
  assert.ok(particles.length >= 100);

  const depths = new Set(particles.map((p) => p.depth));
  assert.deepEqual([...depths].sort(), ['far', 'mid', 'near']);

  const modes = new Set(particles.map((p) => p.motionMode));
  assert.deepEqual([...modes].sort(), ['rise', 'wander']);

  const palette = new Set(particles.map((p) => p.color));
  for (const expectedColor of GARDEN_PARTICLE_COLORS) {
    assert.ok(palette.has(expectedColor), `Missing color ${expectedColor}`);
  }

  for (const p of particles) {
    assert.ok(p.radius > 0 && p.radius <= 4, `Unexpected radius ${p.radius}`);
    const evaled = evaluateGardenParticle(p, 12.5, 390, 844);
    assert.ok(Number.isFinite(evaled.x) && Number.isFinite(evaled.y));
    assert.ok(evaled.alpha >= 0.08 && evaled.alpha <= 1);
  }
});
