/**
 * Uploads exported local photo binaries into a private Cloudflare R2 bucket
 * using `photos-manifest.json` produced by `export-supabase-to-d1.mjs`.
 *
 * Usage:
 *   node scripts/migrate-photos-to-r2.mjs --manifest ./migration-out/photos-manifest.json --photos-dir ./downloaded-photos --bucket our-universe-staging-photos
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--manifest' && argv[i + 1]) {
      args.manifest = argv[++i];
    } else if (argv[i] === '--photos-dir' && argv[i + 1]) {
      args.photosDir = argv[++i];
    } else if (argv[i] === '--bucket' && argv[i + 1]) {
      args.bucket = argv[++i];
    }
  }
  return args;
}

const { manifest, photosDir, bucket } = parseArgs(process.argv.slice(2));
if (!manifest || !photosDir || !bucket) {
  console.error('Usage: node migrate-photos-to-r2.mjs --manifest <json> --photos-dir <dir> --bucket <r2-bucket>');
  process.exit(1);
}

const entries = JSON.parse(fs.readFileSync(path.resolve(manifest), 'utf8'));
let uploaded = 0;
let missing = 0;

for (const item of entries) {
  const localPath = path.resolve(photosDir, item.r2Key);
  if (!fs.existsSync(localPath)) {
    console.warn(`Missing local file for ${item.r2Key}`);
    missing += 1;
    continue;
  }
  const res = spawnSync(
    'wrangler',
    [
      'r2',
      'object',
      'put',
      `${bucket}/${item.r2Key}`,
      '--file',
      localPath,
      '--content-type',
      item.mimeType,
      '--cache-control',
      'private, max-age=3600',
    ],
    { stdio: 'inherit', shell: true },
  );
  if (res.status !== 0) {
    throw new Error(`Failed uploading ${item.r2Key}`);
  }
  uploaded += 1;
}

console.log(`R2 migration complete: ${uploaded} uploaded, ${missing} missing.`);
