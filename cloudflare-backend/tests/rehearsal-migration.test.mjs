import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BACKEND_DIR = path.resolve(__dirname, '..');
const WRANGLER_CLI = path.join(
  process.env.APPDATA || '',
  'npm',
  'node_modules',
  'wrangler',
  'wrangler-dist',
  'cli.js',
);

function runWrangler(args) {
  return execFileSync(process.execPath, [WRANGLER_CLI, ...args], {
    cwd: BACKEND_DIR,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

test('Migration rehearsal: synthetic production-shaped dataset exports and imports cleanly into staging D1', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ou-rehearsal-'));
  const exportJsonPath = path.join(tmpDir, 'synthetic-export.json');
  const outDir = path.join(tmpDir, 'out');

  const u1 = crypto.randomUUID();
  const u2 = crypto.randomUUID();
  const c1 = crypto.randomUUID();
  const now = new Date().toISOString();

  const letters = Array.from({ length: 10 }, (_, idx) => ({
    id: crypto.randomUUID(),
    couple_id: c1,
    author_id: idx % 2 === 0 ? u1 : u2,
    title: `Rehearsal Letter ${idx + 1}`,
    body: `Body ${idx + 1}`,
    letter_type: idx < 5 ? 'open_when' : 'love_letter',
    open_when_category: idx < 5 ? 'miss_me' : null,
    reward_mode: 'none',
    created_at: now,
    updated_at: now,
  }));

  const translations = letters.map((l) => ({
    id: crypto.randomUUID(),
    letter_id: l.id,
    couple_id: c1,
    source_language: 'en',
    target_language: 'zh-CN',
    translated_title: `信 ${l.title}`,
    translated_body: `内容 ${l.body}`,
    source_updated_at: now,
    model_name: '@cf/meta/llama-3.1-8b-instruct',
    created_at: now,
    updated_at: now,
  }));

  const storageObjects = Array.from({ length: 53 }, (_, idx) => ({
    id: crypto.randomUUID(),
    name: `${c1}/${crypto.randomUUID()}.jpg`,
    owner: u1,
    metadata: { mimetype: 'image/jpeg', size: 350000 + idx },
    created_at: now,
  }));

  const synthetic = {
    users: [
      { id: u1, email: `rehearsal1_${Date.now()}@example.com`, created_at: now, updated_at: now },
      { id: u2, email: `rehearsal2_${Date.now()}@example.com`, created_at: now, updated_at: now },
    ],
    profiles: [
      { id: u1, display_name: 'Rehearsal Luna', preferred_language: 'en', created_at: now, updated_at: now },
      { id: u2, display_name: 'Rehearsal Sol', preferred_language: 'zh-CN', created_at: now, updated_at: now },
    ],
    couples: [{ id: c1, title: 'Rehearsal Universe', created_by: u1, created_at: now }],
    couple_members: [{ couple_id: c1, user_id: u1, member_slot: 1, role: 'owner', joined_at: now }],
    couple_invitations: [
      {
        id: crypto.randomUUID(),
        couple_id: c1,
        invited_by: u1,
        token_hash: crypto.randomBytes(32).toString('hex'),
        status: 'pending',
        expires_at: new Date(Date.now() + 86400_000).toISOString(),
        accepted_by: null,
        accepted_at: null,
        revoked_at: null,
        created_at: now,
      },
    ],
    love_letters: letters,
    love_letter_translations: translations,
    letter_star_reward_claims: letters.slice(0, 5).map((l) => ({
      id: crypto.randomUUID(),
      couple_id: c1,
      user_id: u1,
      letter_id: l.id,
      reward_trigger: 'send',
      stars_awarded: 3,
      created_at: now,
    })),
    couple_star_wallets: [{ couple_id: c1, star_balance: 20, lifetime_stars: 26, updated_at: now }],
    garden_inventory: [
      { couple_id: c1, decoration_id: 'small_flower', purchased_by: u1, purchased_at: now },
      { couple_id: c1, decoration_id: 'glowing_flower', purchased_by: u1, purchased_at: now },
      { couple_id: c1, decoration_id: 'star_lantern', purchased_by: u1, purchased_at: now },
    ],
    garden_placements: [
      { id: crypto.randomUUID(), couple_id: c1, decoration_id: 'small_flower', grid_col: 0, grid_row: 0, updated_at: now },
      { id: crypto.randomUUID(), couple_id: c1, decoration_id: 'glowing_flower', grid_col: 1, grid_row: 1, updated_at: now },
      { id: crypto.randomUUID(), couple_id: c1, decoration_id: 'star_lantern', grid_col: 2, grid_row: 2, updated_at: now },
    ],
    star_reward_claims: Array.from({ length: 6 }, (_, idx) => ({
      id: crypto.randomUUID(),
      couple_id: c1,
      user_id: u1,
      game_type: 'mahjong',
      reward_date: now.slice(0, 10),
      completion_id: `rehearsal_comp_${idx}`,
      stars_awarded: 5,
      created_at: now,
    })),
    memory_prompts: [
      { id: crypto.randomUUID(), couple_id: c1, author_id: u1, prompt_text: 'P1', answer_text: 'A1', photo_path: storageObjects[0].name, created_at: now, updated_at: now },
      { id: crypto.randomUUID(), couple_id: c1, author_id: u1, prompt_text: 'P2', answer_text: 'A2', photo_path: storageObjects[1].name, created_at: now, updated_at: now },
    ],
    storage_objects: storageObjects,
  };

  fs.writeFileSync(exportJsonPath, JSON.stringify(synthetic), 'utf8');

  execFileSync(
    process.execPath,
    [
      path.join(BACKEND_DIR, 'scripts', 'export-supabase-to-d1.mjs'),
      '--input',
      exportJsonPath,
      '--out-dir',
      outDir,
    ],
    { stdio: 'pipe' },
  );

  const importSqlPath = path.join(outDir, 'd1-import.sql');
  const manifestPath = path.join(outDir, 'photos-manifest.json');
  assert.ok(fs.existsSync(importSqlPath));
  assert.ok(fs.existsSync(manifestPath));

  const sqlText = fs.readFileSync(importSqlPath, 'utf8');
  assert.ok(sqlText.includes('INSERT OR IGNORE INTO users'));
  assert.ok(sqlText.includes('must_reset_password'));
  assert.ok(sqlText.includes('INSERT OR IGNORE INTO love_letters'));
  assert.ok(sqlText.includes('INSERT OR IGNORE INTO photo_objects'));

  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  assert.equal(manifest.length, 53);
  assert.ok(manifest.every((m) => m.r2Key.startsWith(`${c1}/`) && m.mimeType === 'image/jpeg'));

  if (process.env.RUN_REMOTE_D1_REHEARSAL === '1') {
    runWrangler(['d1', 'execute', 'our-universe-staging-db', '--remote', '--yes', '--file', importSqlPath]);
    const verifyRaw = runWrangler([
      'd1',
      'execute',
      'our-universe-staging-db',
      '--remote',
      '--json',
      '--command',
      `SELECT (SELECT COUNT(*) FROM users WHERE id IN ('${u1}','${u2}')) AS users_cnt, (SELECT COUNT(*) FROM love_letters WHERE couple_id='${c1}') AS letters_cnt, (SELECT COUNT(*) FROM love_letter_translations WHERE couple_id='${c1}') AS trans_cnt, (SELECT COUNT(*) FROM photo_objects WHERE couple_id='${c1}') AS photos_cnt, (SELECT COUNT(*) FROM garden_inventory WHERE couple_id='${c1}') AS inv_cnt, (SELECT COUNT(*) FROM garden_placements WHERE couple_id='${c1}') AS place_cnt, (SELECT COUNT(*) FROM memory_prompts WHERE couple_id='${c1}') AS prompts_cnt;`,
    ]);
    const parsed = JSON.parse(verifyRaw);
    const row = parsed[0].results[0];
    assert.equal(row.users_cnt, 2);
    assert.equal(row.letters_cnt, 10);
    assert.equal(row.trans_cnt, 10);
    assert.equal(row.photos_cnt, 53);
    assert.equal(row.inv_cnt, 3);
    assert.equal(row.place_cnt, 3);
    assert.equal(row.prompts_cnt, 2);
    runWrangler([
      'd1',
      'execute',
      'our-universe-staging-db',
      '--remote',
      '--yes',
      '--command',
      `DELETE FROM couples WHERE id='${c1}'; DELETE FROM users WHERE id IN ('${u1}','${u2}');`,
    ]);
  }

  fs.rmSync(tmpDir, { recursive: true, force: true });
});
