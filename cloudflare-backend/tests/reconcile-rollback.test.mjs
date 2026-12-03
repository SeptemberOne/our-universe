import assert from 'node:assert/strict';
import test from 'node:test';

import { reconcileSnapshots } from '../scripts/reconcile-d1-to-supabase.mjs';

test('Rollback reconciliation detects inserts, updates, R2 restores, and conflicts without silent overwrites', () => {
  const t0 = '2026-12-03T10:00:00.000Z';
  const t1 = '2026-12-03T11:00:00.000Z';
  const t2 = '2026-12-03T12:00:00.000Z';

  const d1 = {
    profiles: [
      { id: 'u1', display_name: 'Luna Updated', updated_at: t1 },
      { id: 'u2', display_name: 'Sol Older', updated_at: t0 },
    ],
    couples: [{ id: 'c1', title: 'Our Universe', created_at: t0 }],
    couple_members: [{ couple_id: 'c1', user_id: 'u1', member_slot: 1, joined_at: t0 }],
    love_letters: [
      { id: 'l1', couple_id: 'c1', title: 'Existing', updated_at: t0 },
      { id: 'l2', couple_id: 'c1', title: 'New During Cutover', updated_at: t1 },
    ],
    love_letter_translations: [
      { letter_id: 'l2', target_language: 'zh-CN', translated_title: '新信', updated_at: t1 },
    ],
    letter_star_reward_claims: [],
    couple_star_wallets: [{ couple_id: 'c1', star_balance: 25, lifetime_stars: 35, updated_at: t1 }],
    star_reward_claims: [
      { id: 'sc1', couple_id: 'c1', game_type: 'mahjong', completion_id: 'm1', created_at: t1 },
    ],
    garden_inventory: [{ couple_id: 'c1', decoration_id: 'small_flower', purchased_at: t1 }],
    garden_placements: [{ couple_id: 'c1', decoration_id: 'small_flower', grid_col: 1, grid_row: 2, updated_at: t1 }],
    mahjong_stats: [{ user_id: 'u1', games_played: 5, updated_at: t1 }],
    mahjong_leaderboard: [{ couple_id: 'c1', round_completion_id: 'm1', score: 2500, created_at: t1 }],
    photo_objects: [
      { id: 'p1', couple_id: 'c1', r2_key: 'c1/p1.jpg', mime_type: 'image/jpeg', size_bytes: 1000, created_at: t0 },
      { id: 'p2', couple_id: 'c1', r2_key: 'c1/p2.jpg', mime_type: 'image/jpeg', size_bytes: 2048, created_at: t1 },
    ],
  };

  const supabase = {
    profiles: [
      { id: 'u1', display_name: 'Luna Old', updated_at: t0 },
      // u2 has a newer timestamp in Supabase -> must be flagged as conflict, never overwritten silently
      { id: 'u2', display_name: 'Sol Newer in SB', updated_at: t2 },
    ],
    couples: [{ id: 'c1', title: 'Our Universe', created_at: t0 }],
    couple_members: [{ couple_id: 'c1', user_id: 'u1', member_slot: 1, joined_at: t0 }],
    love_letters: [{ id: 'l1', couple_id: 'c1', title: 'Existing', updated_at: t0 }],
    love_letter_translations: [],
    letter_star_reward_claims: [],
    couple_star_wallets: [{ couple_id: 'c1', star_balance: 20, lifetime_stars: 30, updated_at: t0 }],
    star_reward_claims: [],
    garden_inventory: [],
    garden_placements: [],
    mahjong_stats: [{ user_id: 'u1', games_played: 4, updated_at: t0 }],
    mahjong_leaderboard: [],
    storage_objects: [{ id: 'p1', name: 'c1/p1.jpg', created_at: t0 }],
  };

  const plan = reconcileSnapshots(d1, supabase);

  assert.equal(plan.updates.profiles.length, 1);
  assert.equal(plan.updates.profiles[0].id, 'u1');
  assert.equal(plan.conflicts.length, 1);
  assert.equal(plan.conflicts[0].table, 'profiles');
  assert.equal(plan.conflicts[0].key, 'u2');

  assert.equal(plan.inserts.love_letters.length, 1);
  assert.equal(plan.inserts.love_letters[0].id, 'l2');
  assert.equal(plan.inserts.love_letter_translations.length, 1);
  assert.equal(plan.updates.couple_star_wallets.length, 1);
  assert.equal(plan.inserts.star_reward_claims.length, 1);
  assert.equal(plan.inserts.garden_inventory.length, 1);
  assert.equal(plan.inserts.garden_placements.length, 1);
  assert.equal(plan.updates.mahjong_stats.length, 1);
  assert.equal(plan.inserts.mahjong_leaderboard.length, 1);
  assert.equal(plan.r2KeysToRestore.length, 1);
  assert.equal(plan.r2KeysToRestore[0].r2Key, 'c1/p2.jpg');
});
