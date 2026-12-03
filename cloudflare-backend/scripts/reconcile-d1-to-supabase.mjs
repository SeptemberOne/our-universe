/**
 * Rollback & Data Reconciliation Planner: Cloudflare D1/R2 -> Supabase Postgres/Storage.
 *
 * Compares a D1 snapshot against a Supabase snapshot using stable IDs and
 * `updated_at` / `created_at` timestamps, detecting conflicts without silently
 * overwriting newer data.
 *
 * Usage:
 *   node scripts/reconcile-d1-to-supabase.mjs --d1 d1-snapshot.json --supabase sb-snapshot.json --out-dir ./reconcile-out
 */
import fs from 'node:fs';
import path from 'node:path';

function parseIsoMs(iso) {
  if (!iso || typeof iso !== 'string') return 0;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

export function reconcileSnapshots(d1, supabase) {
  const plan = {
    inserts: {},
    updates: {},
    conflicts: [],
    r2KeysToRestore: [],
  };

  function reconcileByKey(tableName, d1Rows, sbRows, getKey, getTimestamp) {
    const sbMap = new Map();
    for (const row of sbRows ?? []) {
      sbMap.set(getKey(row), row);
    }
    const inserts = [];
    const updates = [];

    for (const d1Row of d1Rows ?? []) {
      const key = getKey(d1Row);
      const sbRow = sbMap.get(key);
      if (!sbRow) {
        inserts.push(d1Row);
        continue;
      }
      const d1Ts = parseIsoMs(getTimestamp(d1Row));
      const sbTs = parseIsoMs(getTimestamp(sbRow));
      if (d1Ts > sbTs) {
        updates.push(d1Row);
      } else if (sbTs > d1Ts) {
        plan.conflicts.push({
          table: tableName,
          key,
          reason: 'supabase_newer_than_d1',
          d1Timestamp: getTimestamp(d1Row),
          supabaseTimestamp: getTimestamp(sbRow),
        });
      }
    }

    plan.inserts[tableName] = inserts;
    plan.updates[tableName] = updates;
  }

  reconcileByKey('profiles', d1.profiles, supabase.profiles, (r) => r.id, (r) => r.updated_at ?? r.created_at);
  reconcileByKey('couples', d1.couples, supabase.couples, (r) => r.id, (r) => r.created_at);
  reconcileByKey(
    'couple_members',
    d1.couple_members,
    supabase.couple_members,
    (r) => `${r.couple_id}:${r.user_id}`,
    (r) => r.joined_at,
  );
  reconcileByKey(
    'love_letters',
    d1.love_letters,
    supabase.love_letters,
    (r) => r.id,
    (r) => r.updated_at ?? r.created_at,
  );
  reconcileByKey(
    'love_letter_translations',
    d1.love_letter_translations,
    supabase.love_letter_translations,
    (r) => `${r.letter_id}:${r.target_language}`,
    (r) => r.updated_at ?? r.created_at,
  );
  reconcileByKey(
    'letter_star_reward_claims',
    d1.letter_star_reward_claims,
    supabase.letter_star_reward_claims,
    (r) => `${r.couple_id}:${r.user_id}:${r.letter_id}:${r.reward_trigger}`,
    (r) => r.created_at,
  );
  reconcileByKey(
    'couple_star_wallets',
    d1.couple_star_wallets,
    supabase.couple_star_wallets,
    (r) => r.couple_id,
    (r) => r.updated_at,
  );
  reconcileByKey(
    'star_reward_claims',
    d1.star_reward_claims,
    supabase.star_reward_claims,
    (r) => `${r.couple_id}:${r.game_type}:${r.completion_id ?? r.id}`,
    (r) => r.created_at,
  );
  reconcileByKey(
    'garden_inventory',
    d1.garden_inventory,
    supabase.garden_inventory,
    (r) => `${r.couple_id}:${r.decoration_id}`,
    (r) => r.purchased_at,
  );
  reconcileByKey(
    'garden_placements',
    d1.garden_placements,
    supabase.garden_placements,
    (r) => `${r.couple_id}:${r.decoration_id}`,
    (r) => r.updated_at,
  );
  reconcileByKey(
    'mahjong_stats',
    d1.mahjong_stats,
    supabase.mahjong_stats,
    (r) => r.user_id,
    (r) => r.updated_at,
  );
  reconcileByKey(
    'mahjong_leaderboard',
    d1.mahjong_leaderboard,
    supabase.mahjong_leaderboard,
    (r) => `${r.couple_id}:${r.round_completion_id}`,
    (r) => r.created_at,
  );
  reconcileByKey(
    'photo_objects',
    d1.photo_objects,
    supabase.storage_objects,
    (r) => r.r2_key ?? r.name,
    (r) => r.created_at,
  );

  for (const newPhoto of plan.inserts.photo_objects ?? []) {
    plan.r2KeysToRestore.push({
      id: newPhoto.id,
      coupleId: newPhoto.couple_id,
      r2Key: newPhoto.r2_key,
      mimeType: newPhoto.mime_type,
      sizeBytes: newPhoto.size_bytes,
    });
  }

  return plan;
}

if (process.argv[1] && process.argv[1].endsWith('reconcile-d1-to-supabase.mjs')) {
  const args = {};
  for (let i = 2; i < process.argv.length; i += 1) {
    if (process.argv[i] === '--d1' && process.argv[i + 1]) args.d1 = process.argv[++i];
    else if (process.argv[i] === '--supabase' && process.argv[i + 1]) args.supabase = process.argv[++i];
    else if (process.argv[i] === '--out-dir' && process.argv[i + 1]) args.outDir = process.argv[++i];
  }
  if (args.d1 && args.supabase && args.outDir) {
    const d1Data = JSON.parse(fs.readFileSync(path.resolve(args.d1), 'utf8'));
    const sbData = JSON.parse(fs.readFileSync(path.resolve(args.supabase), 'utf8'));
    const plan = reconcileSnapshots(d1Data, sbData);
    fs.mkdirSync(path.resolve(args.outDir), { recursive: true });
    fs.writeFileSync(
      path.resolve(args.outDir, 'reconciliation-plan.json'),
      JSON.stringify(plan, null, 2),
      'utf8',
    );
    console.log(`Reconciliation plan written to ${args.outDir}`);
  }
}
