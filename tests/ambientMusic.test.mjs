import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import {
  AMBIENT_MUSIC_FADE_IN_MS,
  AMBIENT_MUSIC_FADE_OUT_MS,
  AMBIENT_MUSIC_STORAGE_KEY,
  AMBIENT_MUSIC_TARGET_VOLUME,
  clampVolume,
  computeFadeVolume,
  parseAmbientMusicPreference,
  resolveAmbientToggleAction,
  resolveAmbientVisualState,
  serializeAmbientMusicPreference,
} from '../src/features/ambientMusic/ambientMusicLogic.ts';
import {
  AMBIENT_NATIVE_ASSET_DOC_PATH,
  AMBIENT_TRACK_REQUIREMENTS,
  AMBIENT_WEB_TRACK_PATH,
  resolveAmbientNativeSource,
} from '../src/features/ambientMusic/ambientMusicTrack.ts';
import { en } from '../src/i18n/locales/en.ts';
import { zhCN } from '../src/i18n/locales/zh-CN.ts';

test('ambient music target volume stays gentle between 25% and 30%', () => {
  assert.ok(AMBIENT_MUSIC_TARGET_VOLUME >= 0.25 && AMBIENT_MUSIC_TARGET_VOLUME <= 0.3);
  assert.ok(AMBIENT_MUSIC_FADE_IN_MS >= 800);
  assert.ok(AMBIENT_MUSIC_FADE_OUT_MS >= 400);
  assert.equal(AMBIENT_MUSIC_STORAGE_KEY, 'our-universe:ambient-music-enabled');
});

test('preference serialization and parsing default safely to disabled', () => {
  assert.equal(parseAmbientMusicPreference(null), 'disabled');
  assert.equal(parseAmbientMusicPreference(''), 'disabled');
  assert.equal(parseAmbientMusicPreference('unexpected'), 'disabled');
  assert.equal(parseAmbientMusicPreference('disabled'), 'disabled');
  assert.equal(parseAmbientMusicPreference('enabled'), 'enabled');

  assert.equal(serializeAmbientMusicPreference('enabled'), 'enabled');
  assert.equal(serializeAmbientMusicPreference('disabled'), 'disabled');
});

test('computeFadeVolume interpolates smoothly and monotonically for fade-in and fade-out', () => {
  assert.equal(clampVolume(-0.2), 0);
  assert.equal(clampVolume(1.5), 1);
  assert.equal(clampVolume(Number.NaN), 0);

  const fadeInStart = computeFadeVolume({ from: 0, to: 0.28, elapsedMs: 0, durationMs: 1400 });
  const fadeInQuarter = computeFadeVolume({ from: 0, to: 0.28, elapsedMs: 350, durationMs: 1400 });
  const fadeInHalf = computeFadeVolume({ from: 0, to: 0.28, elapsedMs: 700, durationMs: 1400 });
  const fadeInEnd = computeFadeVolume({ from: 0, to: 0.28, elapsedMs: 1400, durationMs: 1400 });

  assert.equal(fadeInStart, 0);
  assert.ok(fadeInQuarter > 0 && fadeInQuarter < fadeInHalf);
  assert.ok(Math.abs(fadeInHalf - 0.14) < 1e-9);
  assert.equal(fadeInEnd, 0.28);

  const fadeOutStart = computeFadeVolume({ from: 0.28, to: 0, elapsedMs: 0, durationMs: 700 });
  const fadeOutHalf = computeFadeVolume({ from: 0.28, to: 0, elapsedMs: 350, durationMs: 700 });
  const fadeOutEnd = computeFadeVolume({ from: 0.28, to: 0, elapsedMs: 900, durationMs: 700 });

  assert.equal(fadeOutStart, 0.28);
  assert.ok(Math.abs(fadeOutHalf - 0.14) < 1e-9);
  assert.equal(fadeOutEnd, 0);
});

test('toggle resolution respects explicit-start autoplay rule and visual state cues', () => {
  // Fresh disabled session -> tap enables and plays
  assert.deepEqual(
    resolveAmbientToggleAction({ isPlaying: false, preferredEnabled: false }),
    { nextPlaying: true, nextPreference: 'enabled' },
  );

  // Saved enabled preference before user gesture -> shows pending_tap and tap starts playback
  assert.equal(resolveAmbientVisualState({ isPlaying: false, preferredEnabled: true }), 'pending_tap');
  assert.deepEqual(
    resolveAmbientToggleAction({ isPlaying: false, preferredEnabled: true }),
    { nextPlaying: true, nextPreference: 'enabled' },
  );

  // Actively playing -> visual state is playing, tap fades out and stores disabled
  assert.equal(resolveAmbientVisualState({ isPlaying: true, preferredEnabled: true }), 'playing');
  assert.deepEqual(
    resolveAmbientToggleAction({ isPlaying: true, preferredEnabled: true }),
    { nextPlaying: false, nextPreference: 'disabled' },
  );

  assert.equal(resolveAmbientVisualState({ isPlaying: false, preferredEnabled: false }), 'muted');
});

test('track metadata and localization keys remain aligned without broken native requires', () => {
  assert.equal(AMBIENT_TRACK_REQUIREMENTS.vocals, false);
  assert.equal(AMBIENT_TRACK_REQUIREMENTS.seamlessLoop, true);
  assert.equal(AMBIENT_WEB_TRACK_PATH, '/audio/our-universe-ambient.mp3');
  assert.equal(AMBIENT_NATIVE_ASSET_DOC_PATH, 'assets/audio/our-universe-ambient.mp3');

  // Unless EXPO_PUBLIC_AMBIENT_MUSIC_URL is set or local asset is added, resolves cleanly to null.
  assert.equal(resolveAmbientNativeSource(), null);

  for (const key of [
    'enableLabel',
    'disableLabel',
    'enableHint',
    'disableHint',
    'resumeHint',
    'assetPendingHint',
  ]) {
    assert.ok(en.ambientMusic[key]?.trim().length > 0, `Missing EN key: ${key}`);
    assert.ok(zhCN.ambientMusic[key]?.trim().length > 0, `Missing ZH key: ${key}`);
  }

  const rootLayoutSource = fs.readFileSync(path.resolve('src/app/_layout.tsx'), 'utf8');
  assert.match(rootLayoutSource, /AmbientMusicProvider/);
  assert.match(rootLayoutSource, /AmbientMusicButton/);
});
