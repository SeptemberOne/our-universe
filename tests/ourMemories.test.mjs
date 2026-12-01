import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  PHOTOS_PER_SPREAD,
  applyRefreshedSignedUrls,
  buildScrapbookSpreads,
  clampSpreadIndex,
  formatHandwrittenPhotoDate,
  mergeSyncedPhotos,
  sortPhotosForAlbum,
} from '../src/features/ourMemories/albumLayout.ts';
import { en } from '../src/i18n/locales/en.ts';
import { zhCN } from '../src/i18n/locales/zh-CN.ts';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function makePhoto(index, createdAtOffsetDays = index, urlSuffix = 'v1') {
  const date = new Date(Date.UTC(2026, 0, 1 + createdAtOffsetDays, 12, 0, 0));
  const id = String(index).padStart(4, '0');
  const filePath = `couple-1/00000000-0000-4000-8000-00000000${id}.jpg`;
  return {
    path: filePath,
    name: `${id}.jpg`,
    createdAt: date.toISOString(),
    sizeBytes: 120000 + index,
    mimeType: 'image/jpeg',
    signedUrl: `https://example.invalid/${filePath}?token=${urlSuffix}`,
  };
}

function collectLeafKeys(obj, prefix = '') {
  const keys = [];
  for (const [key, value] of Object.entries(obj)) {
    const full = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') {
      keys.push(full);
    } else if (value && typeof value === 'object') {
      keys.push(...collectLeafKeys(value, full));
    }
  }
  return keys;
}

test('sortPhotosForAlbum deduplicates by path and orders oldest-first for stable pages', () => {
  const p1 = makePhoto(1, 5);
  const p2 = makePhoto(2, 1);
  const p3 = makePhoto(3, 10);
  const dupP2Refreshed = makePhoto(2, 1, 'v2');

  const sorted = sortPhotosForAlbum([p3, p1, p2, dupP2Refreshed]);
  assert.equal(sorted.length, 3);
  assert.equal(sorted[0].path, p2.path);
  assert.equal(sorted[0].signedUrl, dupP2Refreshed.signedUrl);
  assert.equal(sorted[1].path, p1.path);
  assert.equal(sorted[2].path, p3.path);
});

test('mergeSyncedPhotos appends new photos, reflects deletions, and preserves earlier page stability', () => {
  const initial = [makePhoto(1), makePhoto(2), makePhoto(3), makePhoto(4)];
  const initialSpreads = buildScrapbookSpreads(initial);
  assert.equal(initialSpreads.length, 1);

  // Add a 5th photo -> spread 0 keeps the exact same 4 photos; spread 1 gains photo 5
  const withNew = mergeSyncedPhotos(initial, [
    makePhoto(1, 1, 'v2'),
    makePhoto(2, 2, 'v2'),
    makePhoto(3, 3, 'v2'),
    makePhoto(4, 4, 'v2'),
    makePhoto(5, 5, 'v2'),
  ]);
  assert.equal(withNew.length, 5);
  const spreadsWithNew = buildScrapbookSpreads(withNew);
  assert.equal(spreadsWithNew.length, 2);
  assert.equal(spreadsWithNew[0].leftSlots[0].photo.path, initialSpreads[0].leftSlots[0].photo.path);
  assert.equal(spreadsWithNew[1].leftSlots[0].photo.path, makePhoto(5).path);

  // Delete photo 2 -> reflected immediately
  const afterDelete = mergeSyncedPhotos(withNew, [withNew[0], withNew[2], withNew[3], withNew[4]]);
  assert.equal(afterDelete.length, 4);
  assert.equal(afterDelete.some((p) => p.path === makePhoto(2).path), false);
});

test('applyRefreshedSignedUrls updates URLs cleanly without altering album ordering', () => {
  const initial = [makePhoto(1, 1, 'old1'), makePhoto(2, 2, 'old2')];
  const refreshed = [makePhoto(2, 2, 'new2'), makePhoto(1, 1, 'new1')];
  const updated = applyRefreshedSignedUrls(initial, refreshed);
  assert.equal(updated[0].path, initial[0].path);
  assert.equal(updated[0].signedUrl, refreshed[1].signedUrl);
  assert.equal(updated[1].signedUrl, refreshed[0].signedUrl);
});

test('buildScrapbookSpreads includes 100% of photos across large collections without discarding any', () => {
  assert.deepEqual(buildScrapbookSpreads([]), []);

  for (const count of [1, 3, 4, 5, 13, 53]) {
    const photos = Array.from({ length: count }, (_, i) => makePhoto(i + 1));
    const spreads = buildScrapbookSpreads(photos);
    assert.equal(spreads.length, Math.ceil(count / PHOTOS_PER_SPREAD));

    const renderedPaths = spreads.flatMap((spread) => [
      ...spread.leftSlots.map((s) => s.photo.path),
      ...spread.rightSlots.map((s) => s.photo.path),
    ]);
    assert.equal(renderedPaths.length, count);
    assert.equal(new Set(renderedPaths).size, count);

    for (const spread of spreads) {
      assert.ok(spread.leftDecorations.length >= 2);
      assert.ok(spread.rightDecorations.length >= 2);
      for (const slot of [...spread.leftSlots, ...spread.rightSlots]) {
        assert.ok(Math.abs(slot.rotationDeg) <= 7);
        assert.ok(slot.centerXRatio >= 0.3 && slot.centerXRatio <= 0.7);
      }
    }
  }

  assert.equal(clampSpreadIndex(-3, 5), 0);
  assert.equal(clampSpreadIndex(10, 5), 4);
  assert.equal(clampSpreadIndex(2, 0), 0);
  assert.ok(formatHandwrittenPhotoDate('2026-03-14T12:00:00Z', 'en').length > 0);
  assert.ok(formatHandwrittenPhotoDate('2026-03-14T12:00:00Z', 'zh-CN').includes('2026.'));
});

test('Our Memories localization parity and Guess the Memory removal', () => {
  const enKeys = collectLeafKeys(en.ourMemories, 'ourMemories').sort();
  const zhKeys = collectLeafKeys(zhCN.ourMemories, 'ourMemories').sort();
  assert.deepEqual(enKeys, zhKeys);

  assert.ok(en.home.destinations.ourMemories.title.length > 0);
  assert.ok(zhCN.home.destinations.ourMemories.title.length > 0);
  assert.equal('guessTheMemory' in en, false);
  assert.equal('guessTheMemory' in zhCN, false);
  assert.equal(fs.existsSync(path.join(REPO_ROOT, 'src/app/play/guess-the-memory.tsx')), false);
  assert.equal(fs.existsSync(path.join(REPO_ROOT, 'src/features/guessTheMemory')), false);
  assert.equal(fs.existsSync(path.join(REPO_ROOT, 'src/app/memories.tsx')), true);
});
