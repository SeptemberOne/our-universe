import assert from 'node:assert/strict';
import test from 'node:test';

import {
  attemptPlacePiece,
  computeDragOverlayTopLeft,
  createJigsawState,
  extractPlayableJigsawPhotos,
  getPieceCropTransform,
  getProgressPercent,
  getSlotCenter,
  getUnplacedPieces,
  isValidJigsawState,
  normalizeTouchPointToWindow,
  resolveDropSlotIndex,
  shuffleTrayOrder,
} from '../src/features/photoJigsaw/photoJigsawLogic.ts';
import { en } from '../src/i18n/locales/en.ts';
import { zhCN } from '../src/i18n/locales/zh-CN.ts';

test('createJigsawState generates valid 4x4 (easy, 16 pieces) and 5x5 (medium, 25 pieces) shuffled puzzles', () => {
  const easy = createJigsawState({
    photoPath: 'couple-1/photo-a.jpg',
    difficulty: 'easy',
    random: () => 0.4,
  });
  assert.equal(easy.ok, true);
  assert.equal(easy.state.gridSize, 4);
  assert.equal(easy.state.totalPieces, 16);
  assert.equal(easy.state.pieces.length, 16);
  assert.equal(easy.state.placedCount, 0);
  assert.equal(easy.state.attempts, 0);
  assert.equal(easy.state.status, 'playing');
  assert.equal(isValidJigsawState(easy.state), true);

  const medium = createJigsawState({
    photoPath: 'couple-1/photo-b.jpg',
    difficulty: 'medium',
    random: () => 0.7,
  });
  assert.equal(medium.ok, true);
  assert.equal(medium.state.gridSize, 5);
  assert.equal(medium.state.totalPieces, 25);
  assert.equal(medium.state.pieces.length, 25);
  assert.equal(isValidJigsawState(medium.state), true);

  // Even when random() would leave identity order, shuffleTrayOrder guarantees non-solved order for 16 & 25.
  for (const count of [16, 25]) {
    const forcedNonIdentity = shuffleTrayOrder(count, () => 0.999999);
    assert.equal(forcedNonIdentity.length, count);
    assert.equal(
      forcedNonIdentity.every((val, idx) => val === idx),
      false,
    );
    assert.deepEqual(
      [...forcedNonIdentity].sort((a, b) => a - b),
      Array.from({ length: count }, (_, idx) => idx),
    );
  }
});

test('getSlotCenter, resolveDropSlotIndex and getPieceCropTransform compute accurate geometry for 4x4 and 5x5', () => {
  const boardRect4 = { x: 20, y: 100, width: 360, height: 360 };
  // 4x4: cell size 90px -> slot 0 center (65, 145), slot 15 (row 3, col 3) center (335, 415)
  assert.deepEqual(getSlotCenter(boardRect4, 4, 0), { x: 65, y: 145 });
  assert.deepEqual(getSlotCenter(boardRect4, 4, 15), { x: 335, y: 415 });
  assert.equal(
    resolveDropSlotIndex({ dropPoint: { x: 335, y: 415 }, boardRect: boardRect4, gridSize: 4 }),
    15,
  );
  assert.equal(
    resolveDropSlotIndex({ dropPoint: { x: 80, y: 160 }, boardRect: boardRect4, gridSize: 4 }),
    0,
  );

  const boardRect5 = { x: 0, y: 0, width: 350, height: 350 };
  // 5x5: cell size 70px -> slot 12 (row 2, col 2) center (175, 175), slot 24 (row 4, col 4) center (315, 315)
  assert.deepEqual(getSlotCenter(boardRect5, 5, 12), { x: 175, y: 175 });
  assert.deepEqual(getSlotCenter(boardRect5, 5, 24), { x: 315, y: 315 });
  assert.equal(
    resolveDropSlotIndex({ dropPoint: { x: 315, y: 315 }, boardRect: boardRect5, gridSize: 5 }),
    24,
  );

  // Drop well outside the board returns null.
  assert.equal(
    resolveDropSlotIndex({ dropPoint: { x: 500, y: 500 }, boardRect: boardRect5, gridSize: 5 }),
    null,
  );

  // Invalid board dimensions return null safely.
  assert.equal(
    resolveDropSlotIndex({
      dropPoint: { x: 50, y: 50 },
      boardRect: { x: 0, y: 0, width: 0, height: 350 },
      gridSize: 5,
    }),
    null,
  );

  // Crop transform places row 3, col 2 of a 4x4 grid at (-180, -270) inside a 360x360 image.
  assert.deepEqual(getPieceCropTransform({ row: 3, col: 2, gridSize: 4, tileSize: 90 }), {
    imageWidth: 360,
    imageHeight: 360,
    offsetX: -180,
    offsetY: -270,
  });

  // Crop transform places row 4, col 3 of a 5x5 grid at (-210, -280) inside a 350x350 image.
  assert.deepEqual(getPieceCropTransform({ row: 4, col: 3, gridSize: 5, tileSize: 70 }), {
    imageWidth: 350,
    imageHeight: 350,
    offsetX: -210,
    offsetY: -280,
  });
});

test('attemptPlacePiece handles correct snap, incorrect placement, occupied slot and full completion for 4x4 and 5x5', () => {
  for (const { difficulty, total } of [
    { difficulty: 'easy', total: 16 },
    { difficulty: 'medium', total: 25 },
  ]) {
    const created = createJigsawState({
      photoPath: 'couple-1/photo-a.jpg',
      difficulty,
      random: () => 0.3,
    });
    assert.equal(created.ok, true);
    let state = created.state;

    // Incorrect placement leaves piece unplaced and increments attempts.
    const wrong = attemptPlacePiece(state, { pieceId: 'piece-0', targetSlotIndex: total - 1 });
    assert.equal(wrong.outcome, 'incorrect');
    assert.equal(wrong.state.placedCount, 0);
    assert.equal(wrong.state.attempts, 1);
    assert.equal(wrong.state.pieces[0].placed, false);
    state = wrong.state;

    // Correct placement snaps piece into slot 0.
    const snapped = attemptPlacePiece(state, { pieceId: 'piece-0', targetSlotIndex: 0 });
    assert.equal(snapped.outcome, 'snapped');
    assert.equal(snapped.state.placedCount, 1);
    assert.equal(snapped.state.attempts, 2);
    assert.equal(snapped.state.pieces[0].placed, true);
    assert.equal(getProgressPercent(snapped.state), Math.round((1 / total) * 100));
    state = snapped.state;

    // Placing another piece onto already-occupied slot 0 is ignored.
    const occupied = attemptPlacePiece(state, { pieceId: 'piece-1', targetSlotIndex: 0 });
    assert.equal(occupied.outcome, 'ignored');
    assert.equal(occupied.state.attempts, 2);

    // Placing an already-placed piece again is ignored.
    const duplicate = attemptPlacePiece(state, { pieceId: 'piece-0', targetSlotIndex: 1 });
    assert.equal(duplicate.outcome, 'ignored');

    // Place remaining pieces up to total - 2.
    for (let i = 1; i < total - 1; i += 1) {
      const step = attemptPlacePiece(state, { pieceId: `piece-${i}`, targetSlotIndex: i });
      assert.equal(step.outcome, 'snapped');
      state = step.state;
    }

    const finalStep = attemptPlacePiece(state, {
      pieceId: `piece-${total - 1}`,
      targetSlotIndex: total - 1,
    });
    assert.equal(finalStep.outcome, 'completed');
    assert.equal(finalStep.state.status, 'completed');
    assert.equal(finalStep.state.placedCount, total);
    assert.equal(getProgressPercent(finalStep.state), 100);
    assert.equal(getUnplacedPieces(finalStep.state).length, 0);

    // Further placements after completion are ignored.
    const afterDone = attemptPlacePiece(finalStep.state, {
      pieceId: 'piece-0',
      targetSlotIndex: 0,
    });
    assert.equal(afterDone.outcome, 'ignored');
  }
});

test('restarting and changing difficulty resets progress cleanly between 4x4 and 5x5', () => {
  const initial = createJigsawState({
    photoPath: 'couple-1/photo-a.jpg',
    difficulty: 'easy',
    random: () => 0.25,
  });
  assert.equal(initial.ok, true);
  const afterOne = attemptPlacePiece(initial.state, { pieceId: 'piece-15', targetSlotIndex: 15 });
  assert.equal(afterOne.state.placedCount, 1);

  // Restart same difficulty -> resets placedCount and attempts to 0 with 16 unplaced pieces.
  const restarted = createJigsawState({
    photoPath: 'couple-1/photo-a.jpg',
    difficulty: 'easy',
    random: () => 0.65,
  });
  assert.equal(restarted.ok, true);
  assert.equal(restarted.state.gridSize, 4);
  assert.equal(restarted.state.totalPieces, 16);
  assert.equal(restarted.state.placedCount, 0);
  assert.equal(restarted.state.attempts, 0);
  assert.equal(restarted.state.status, 'playing');

  // Change difficulty to medium -> 5x5 (25 pieces).
  const medium = createJigsawState({
    photoPath: 'couple-1/photo-a.jpg',
    difficulty: 'medium',
    random: () => 0.15,
  });
  assert.equal(medium.ok, true);
  assert.equal(medium.state.gridSize, 5);
  assert.equal(medium.state.totalPieces, 25);
  assert.equal(getUnplacedPieces(medium.state).length, 25);
});

test('edge cases and invalid puzzle states are safely rejected', () => {
  assert.deepEqual(createJigsawState({ photoPath: '   ', difficulty: 'easy' }), {
    ok: false,
    error: 'invalidPhoto',
  });
  assert.deepEqual(createJigsawState({ photoPath: 'couple/p.jpg', difficulty: 'hard' }), {
    ok: false,
    error: 'invalidDifficulty',
  });

  const valid = createJigsawState({ photoPath: 'couple/p.jpg', difficulty: 'easy' });
  assert.equal(valid.ok, true);

  // Out-of-bounds slot and unknown piece ID are safely ignored.
  assert.equal(
    attemptPlacePiece(valid.state, { pieceId: 'piece-0', targetSlotIndex: -1 }).outcome,
    'ignored',
  );
  assert.equal(
    attemptPlacePiece(valid.state, { pieceId: 'piece-0', targetSlotIndex: 16 }).outcome,
    'ignored',
  );
  assert.equal(
    attemptPlacePiece(valid.state, { pieceId: 'piece-unknown', targetSlotIndex: 0 }).outcome,
    'ignored',
  );

  // Corrupted placedCount fails state validation and refuses mutation.
  const corrupted = { ...valid.state, placedCount: 5 };
  assert.equal(isValidJigsawState(corrupted), false);
  assert.equal(
    attemptPlacePiece(corrupted, { pieceId: 'piece-0', targetSlotIndex: 0 }).outcome,
    'ignored',
  );

  // Playable photo extraction filters empty URLs/paths and deduplicates.
  const playable = extractPlayableJigsawPhotos([
    { path: 'c/1.jpg', signedUrl: 'https://signed.example/1' },
    { path: 'c/1.jpg', signedUrl: 'https://signed.example/dup' },
    { path: '', signedUrl: 'https://signed.example/empty-path' },
    { path: 'c/2.jpg', signedUrl: '   ' },
    { path: 'c/3.jpg', signedUrl: 'https://signed.example/3' },
  ]);
  assert.equal(playable.length, 2);
  assert.deepEqual(
    playable.map((p) => p.path),
    ['c/1.jpg', 'c/3.jpg'],
  );
});

test('Photo Jigsaw English and Simplified Chinese translations reflect 4x4 / 5x5 and have complete key parity', () => {
  function flattenKeys(obj, prefix = '') {
    return Object.entries(obj).flatMap(([key, value]) => {
      const next = prefix ? `${prefix}.${key}` : key;
      return typeof value === 'object' && value !== null ? flattenKeys(value, next) : [next];
    });
  }

  assert.equal(typeof en.home.destinations.photoJigsaw.title, 'string');
  assert.equal(typeof zhCN.home.destinations.photoJigsaw.title, 'string');
  assert.deepEqual(
    flattenKeys(zhCN.photoJigsaw).sort(),
    flattenKeys(en.photoJigsaw).sort(),
  );

  assert.equal(en.photoJigsaw.difficulty.easy.short, '4×4');
  assert.match(en.photoJigsaw.difficulty.easy.detail, /16/);
  assert.equal(en.photoJigsaw.difficulty.medium.short, '5×5');
  assert.match(en.photoJigsaw.difficulty.medium.detail, /25/);

  assert.equal(zhCN.photoJigsaw.difficulty.easy.short, '4×4');
  assert.match(zhCN.photoJigsaw.difficulty.easy.detail, /16/);
  assert.equal(zhCN.photoJigsaw.difficulty.medium.short, '5×5');
  assert.match(zhCN.photoJigsaw.difficulty.medium.detail, /25/);

  assert.equal(
    en.home.destinations.letters.subtitle,
    'Words from our heart, saved for our universe.',
  );
  assert.equal(
    en.gamesHub.subtitle,
    'Play to revisit memories and collect stars for our Dream Garden',
  );
  assert.doesNotMatch(en.photoJigsaw.tray.pieceHint, /tap/i);
  assert.doesNotMatch(zhCN.photoJigsaw.tray.pieceHint, /轻点/);
});

test('normalizeTouchPointToWindow and computeDragOverlayTopLeft align native and scrolled web drag coordinates', () => {
  // Native iOS/Android uses pageX/pageY directly in window coordinates.
  assert.deepEqual(
    normalizeTouchPointToWindow({
      pageX: 185,
      pageY: 412,
      isWeb: false,
      scrollX: 0,
      scrollY: 120,
    }),
    { x: 185, y: 412 },
  );

  // Web prefers viewport clientX/clientY directly so scrolled pages match getBoundingClientRect().
  assert.deepEqual(
    normalizeTouchPointToWindow({
      pageX: 200,
      pageY: 640,
      clientX: 200,
      clientY: 420,
      isWeb: true,
      scrollX: 0,
      scrollY: 220,
    }),
    { x: 200, y: 420 },
  );

  // Web falls back to pageX - scrollX, pageY - scrollY when clientX/clientY are absent.
  assert.deepEqual(
    normalizeTouchPointToWindow({
      pageX: 210,
      pageY: 590,
      isWeb: true,
      scrollX: 10,
      scrollY: 190,
    }),
    { x: 200, y: 400 },
  );

  // Missing/non-finite coordinates return null safely.
  assert.equal(
    normalizeTouchPointToWindow({ pageX: Number.NaN, pageY: 100, isWeb: false }),
    null,
  );

  // Floating overlay top-left centers an 80px piece on the touch point relative to rootOffset.
  assert.deepEqual(
    computeDragOverlayTopLeft({
      windowPoint: { x: 200, y: 350 },
      rootOffset: { x: 20, y: 50 },
      pieceSize: 80,
    }),
    { x: 140, y: 260 },
  );
});
