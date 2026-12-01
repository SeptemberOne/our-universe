import assert from 'node:assert/strict';
import test from 'node:test';

import {
  MAX_MEMORY_PAIRS,
  MIN_MEMORY_PAIRS,
  createDeck,
  createInitialGameState,
  createPhotoGameRound,
  extractPlayablePhotoPairIds,
  flipCard,
  formatElapsedTime,
  resolveMismatch,
  selectRoundPairIds,
  shouldRefreshPhotoLibraryOnFocus,
  shuffleArray,
} from '../src/features/memoryMatch/gameEngine.ts';

const SAMPLE_IDS = ['crescentMoon', 'ringedPlanet', 'twinStars'];
const NO_SHUFFLE_RNG = () => 0.9999;

test('createDeck creates two face-down cards per pair id', () => {
  const deck = createDeck(SAMPLE_IDS, () => 0.42);
  assert.equal(deck.length, SAMPLE_IDS.length * 2);

  for (const id of SAMPLE_IDS) {
    const matches = deck.filter((card) => card.pairId === id);
    assert.equal(matches.length, 2);
    assert.ok(matches.every((card) => !card.isFlipped && !card.isMatched));
  }
});

test('createDeck and createInitialGameState handle empty input safely', () => {
  const emptyDeck = createDeck([]);
  assert.deepEqual(emptyDeck, []);

  const emptyState = createInitialGameState([]);
  assert.deepEqual(emptyState.cards, []);
  assert.deepEqual(emptyState.selectedCardIds, []);
  assert.equal(emptyState.isResolvingMismatch, false);
  assert.equal(emptyState.moves, 0);
  assert.equal(emptyState.matchedPairs, 0);
  assert.equal(emptyState.totalPairs, 0);
  assert.equal(emptyState.status, 'idle');

  const flipEmpty = flipCard(emptyState, 'crescentMoon-a');
  assert.equal(flipEmpty.outcome, 'ignored');
  assert.strictEqual(flipEmpty.state, emptyState);

  const resolvedEmpty = resolveMismatch(emptyState);
  assert.strictEqual(resolvedEmpty, emptyState);
});

test('createInitialGameState deduplicates repeated pair IDs', () => {
  const state = createInitialGameState(['crescentMoon', 'crescentMoon', 'ringedPlanet'], NO_SHUFFLE_RNG);
  assert.equal(state.totalPairs, 2);
  assert.equal(state.cards.length, 4);

  const cardIds = new Set(state.cards.map((card) => card.cardId));
  assert.equal(cardIds.size, 4);
});

test('shuffleArray preserves every item once without mutating input and guards RNG bounds', () => {
  const original = ['a', 'b', 'c', 'd', 'e'];
  const snapshot = [...original];

  const shuffled = shuffleArray(original, () => 0);
  assert.deepEqual(original, snapshot);
  assert.notStrictEqual(shuffled, original);
  assert.equal(shuffled.length, original.length);
  assert.deepEqual([...shuffled].sort(), [...original].sort());
  assert.notDeepEqual(shuffled, original);

  // Out-of-range and non-finite RNG values do not produce undefined holes
  const outOfRangeValues = [-1, 1, Number.NaN];
  let idx = 0;
  const bounded = shuffleArray(original, () => {
    const val = outOfRangeValues[idx % outOfRangeValues.length];
    idx += 1;
    return val;
  });
  assert.deepEqual([...bounded].sort(), [...original].sort());
});

test('flipCard detects matching pairs, increments moves, and completes game', () => {
  const state = createInitialGameState(['crescentMoon', 'ringedPlanet'], NO_SHUFFLE_RNG);
  assert.equal(state.status, 'idle');

  const first = flipCard(state, 'crescentMoon-a');
  assert.equal(first.outcome, 'first-flip');
  assert.equal(first.state.status, 'playing');
  assert.equal(first.state.moves, 0);

  // Tapping the same already-flipped card is ignored
  const duplicateTap = flipCard(first.state, 'crescentMoon-a');
  assert.equal(duplicateTap.outcome, 'ignored');

  const matchOne = flipCard(first.state, 'crescentMoon-b');
  assert.equal(matchOne.outcome, 'matched');
  assert.equal(matchOne.state.moves, 1);
  assert.equal(matchOne.state.matchedPairs, 1);
  assert.equal(matchOne.state.status, 'playing');

  const secondFirst = flipCard(matchOne.state, 'ringedPlanet-a');
  const completed = flipCard(secondFirst.state, 'ringedPlanet-b');
  assert.equal(completed.outcome, 'completed');
  assert.equal(completed.state.moves, 2);
  assert.equal(completed.state.matchedPairs, 2);
  assert.equal(completed.state.status, 'completed');
});

test('flipCard ignores invalid card IDs in idle and playing states', () => {
  const initial = createInitialGameState(SAMPLE_IDS, NO_SHUFFLE_RNG);

  const unknownIdle = flipCard(initial, 'nonexistent-card');
  assert.equal(unknownIdle.outcome, 'ignored');
  assert.strictEqual(unknownIdle.state, initial);

  const emptyIdIdle = flipCard(initial, '');
  assert.equal(emptyIdIdle.outcome, 'ignored');
  assert.strictEqual(emptyIdIdle.state, initial);

  const firstFlip = flipCard(initial, 'crescentMoon-a');
  const unknownPlaying = flipCard(firstFlip.state, 'nonexistent-card');
  assert.equal(unknownPlaying.outcome, 'ignored');
  assert.strictEqual(unknownPlaying.state, firstFlip.state);
});

test('already matched cards cannot be flipped again while playing', () => {
  const initial = createInitialGameState(['crescentMoon', 'ringedPlanet'], NO_SHUFFLE_RNG);
  const first = flipCard(initial, 'crescentMoon-a');
  const matched = flipCard(first.state, 'crescentMoon-b');
  assert.equal(matched.state.status, 'playing');

  const reflipA = flipCard(matched.state, 'crescentMoon-a');
  assert.equal(reflipA.outcome, 'ignored');
  assert.strictEqual(reflipA.state, matched.state);
  assert.equal(reflipA.state.moves, 1);
  assert.deepEqual(reflipA.state.selectedCardIds, []);

  const reflipB = flipCard(matched.state, 'crescentMoon-b');
  assert.equal(reflipB.outcome, 'ignored');
  assert.strictEqual(reflipB.state, matched.state);
});

test('matching a pair does not modify unrelated cards', () => {
  const initial = createInitialGameState(SAMPLE_IDS, NO_SHUFFLE_RNG);
  const first = flipCard(initial, 'crescentMoon-a');
  const matched = flipCard(first.state, 'crescentMoon-b');

  const unrelatedCards = matched.state.cards.filter(
    (card) => card.pairId !== 'crescentMoon',
  );
  assert.equal(unrelatedCards.length, 4);
  assert.ok(
    unrelatedCards.every(
      (card) =>
        !card.isFlipped &&
        !card.isMatched &&
        initial.cards.some(
          (orig) => orig.cardId === card.cardId && orig.pairId === card.pairId,
        ),
    ),
  );
});

test('flipCard locks board on mismatch until resolveMismatch is called', () => {
  const initial = createInitialGameState(['crescentMoon', 'ringedPlanet'], NO_SHUFFLE_RNG);
  const first = flipCard(initial, 'crescentMoon-a');
  const mismatch = flipCard(first.state, 'ringedPlanet-a');

  assert.equal(mismatch.outcome, 'mismatch-pending');
  assert.equal(mismatch.state.isResolvingMismatch, true);
  assert.equal(mismatch.state.moves, 1);
  assert.equal(mismatch.state.matchedPairs, 0);

  // Additional taps are blocked during mismatch resolution
  const blocked = flipCard(mismatch.state, 'crescentMoon-b');
  assert.equal(blocked.outcome, 'ignored');
  assert.strictEqual(blocked.state, mismatch.state);

  // Resolving flips mismatched cards back face-down and unlocks the board
  const resolved = resolveMismatch(mismatch.state);
  assert.equal(resolved.isResolvingMismatch, false);
  assert.equal(resolved.selectedCardIds.length, 0);
  assert.ok(resolved.cards.every((card) => !card.isFlipped));
});

test('resolveMismatch is idempotent when called twice', () => {
  const initial = createInitialGameState(['crescentMoon', 'ringedPlanet'], NO_SHUFFLE_RNG);
  const first = flipCard(initial, 'crescentMoon-a');
  const mismatch = flipCard(first.state, 'ringedPlanet-a');

  const firstResolve = resolveMismatch(mismatch.state);
  const secondResolve = resolveMismatch(firstResolve);

  assert.strictEqual(secondResolve, firstResolve);
  assert.equal(secondResolve.isResolvingMismatch, false);
  assert.deepEqual(secondResolve.selectedCardIds, []);
  assert.equal(secondResolve.moves, 1);
});

test('resolveMismatch preserves previously matched pairs and untouched cards', () => {
  const initial = createInitialGameState(SAMPLE_IDS, NO_SHUFFLE_RNG);
  const matchStep1 = flipCard(initial, 'crescentMoon-a');
  const matchStep2 = flipCard(matchStep1.state, 'crescentMoon-b');
  assert.equal(matchStep2.state.matchedPairs, 1);

  const mismatchStep1 = flipCard(matchStep2.state, 'ringedPlanet-a');
  const mismatchStep2 = flipCard(mismatchStep1.state, 'twinStars-a');
  assert.equal(mismatchStep2.outcome, 'mismatch-pending');

  const resolved = resolveMismatch(mismatchStep2.state);
  assert.equal(resolved.isResolvingMismatch, false);
  assert.equal(resolved.matchedPairs, 1);
  assert.deepEqual(resolved.selectedCardIds, []);

  const matchedPair = resolved.cards.filter((card) => card.pairId === 'crescentMoon');
  assert.ok(matchedPair.every((card) => card.isFlipped && card.isMatched));

  const mismatchedA = resolved.cards.find((card) => card.cardId === 'ringedPlanet-a');
  const mismatchedB = resolved.cards.find((card) => card.cardId === 'twinStars-a');
  assert.equal(mismatchedA?.isFlipped, false);
  assert.equal(mismatchedA?.isMatched, false);
  assert.equal(mismatchedB?.isFlipped, false);
  assert.equal(mismatchedB?.isMatched, false);

  const untouched = resolved.cards.filter(
    (card) => card.cardId === 'ringedPlanet-b' || card.cardId === 'twinStars-b',
  );
  assert.ok(untouched.every((card) => !card.isFlipped && !card.isMatched));
});

test('game completion prevents further moves on any card ID', () => {
  let state = createInitialGameState(['crescentMoon', 'ringedPlanet'], NO_SHUFFLE_RNG);
  state = flipCard(state, 'crescentMoon-a').state;
  state = flipCard(state, 'crescentMoon-b').state;
  state = flipCard(state, 'ringedPlanet-a').state;
  const completed = flipCard(state, 'ringedPlanet-b');

  assert.equal(completed.outcome, 'completed');
  assert.equal(completed.state.status, 'completed');
  assert.equal(completed.state.moves, 2);

  for (const id of ['crescentMoon-a', 'ringedPlanet-b', 'unknown-card']) {
    const attempt = flipCard(completed.state, id);
    assert.equal(attempt.outcome, 'ignored');
    assert.strictEqual(attempt.state, completed.state);
    assert.equal(attempt.state.moves, 2);
    assert.equal(attempt.state.status, 'completed');
  }
});

test('formatElapsedTime formats seconds as MM:SS across boundaries', () => {
  assert.equal(formatElapsedTime(0), '00:00');
  assert.equal(formatElapsedTime(9), '00:09');
  assert.equal(formatElapsedTime(59), '00:59');
  assert.equal(formatElapsedTime(60), '01:00');
  assert.equal(formatElapsedTime(75), '01:15');
  assert.equal(formatElapsedTime(3599), '59:59');
  assert.equal(formatElapsedTime(3600), '60:00');
  assert.equal(formatElapsedTime(-5), '00:00');
  assert.equal(formatElapsedTime(Number.NaN), '00:00');
  assert.equal(formatElapsedTime(Number.POSITIVE_INFINITY), '00:00');
});

function buildSamplePhotos(count) {
  return Array.from({ length: count }, (_, index) => ({
    path: `couple-123/photo-${index + 1}.jpg`,
    signedUrl: `https://example.supabase.co/storage/v1/object/sign/couple-photos/couple-123/photo-${index + 1}.jpg?token=sig-${index + 1}`,
  }));
}

test('createDeck and createInitialGameState support dynamic photo storage path identifiers', () => {
  const photoPaths = [
    'couple-1/uuid-101.jpg',
    'couple-1/uuid-102.webp',
    'couple-1/uuid-103.png',
  ];
  const state = createInitialGameState(photoPaths, () => 0.37);

  assert.equal(state.totalPairs, 3);
  assert.equal(state.cards.length, 6);

  const uniqueCardIds = new Set(state.cards.map((card) => card.cardId));
  assert.equal(uniqueCardIds.size, 6);

  for (const path of photoPaths) {
    const pairCards = state.cards.filter((card) => card.pairId === path);
    assert.equal(pairCards.length, 2);
    assert.ok(pairCards.every((card) => !card.isFlipped && !card.isMatched));
  }
});

test('createPhotoGameRound requires 10 distinct photos and builds 10 pairs (20 cards) with 2 cards per photo', () => {
  assert.equal(MIN_MEMORY_PAIRS, 10);
  assert.equal(MAX_MEMORY_PAIRS, 10);

  // Fewer than 10 distinct photos must be rejected as insufficient.
  for (let count = 1; count <= 9; count += 1) {
    const photos = buildSamplePhotos(count);
    assert.deepEqual(createPhotoGameRound(photos, () => 0.25), {
      ok: false,
      reason: 'insufficient',
      availableCount: count,
    });
  }

  // Exactly 10 distinct photos produces 10 pairs and 20 unique cards (2 per photo).
  const tenPhotos = buildSamplePhotos(10);
  const round = createPhotoGameRound(tenPhotos, () => 0.25);

  assert.equal(round.ok, true);
  if (!round.ok) return;

  assert.equal(round.pairIds.length, 10);
  assert.equal(round.state.totalPairs, 10);
  assert.equal(round.state.cards.length, 20);
  assert.equal(new Set(round.state.cards.map((c) => c.cardId)).size, 20);

  for (const photo of tenPhotos) {
    assert.equal(
      round.state.cards.filter((card) => card.pairId === photo.path).length,
      2,
    );
    // Pair identifiers use stable storage paths, never signed URLs.
    assert.equal(
      round.state.cards.some((card) => card.pairId === photo.signedUrl),
      false,
    );
  }
});

test('createPhotoGameRound selects exactly 10 distinct photos (20 cards) when more than 10 exist', () => {
  const photos = buildSamplePhotos(15);

  let stepA = 0;
  const rngA = () => {
    stepA += 1;
    return ((stepA * 37) % 100) / 100;
  };
  let stepB = 0;
  const rngB = () => {
    stepB += 1;
    return ((stepB * 73) % 100) / 100;
  };

  const roundA = createPhotoGameRound(photos, rngA);
  const roundB = createPhotoGameRound(photos, rngB);

  assert.equal(roundA.ok, true);
  assert.equal(roundB.ok, true);
  if (!roundA.ok || !roundB.ok) return;

  assert.equal(roundA.pairIds.length, 10);
  assert.equal(roundA.state.totalPairs, 10);
  assert.equal(roundA.state.cards.length, 20);
  assert.equal(new Set(roundA.pairIds).size, 10);
  assert.equal(new Set(roundA.state.cards.map((c) => c.cardId)).size, 20);

  for (const pairId of roundA.pairIds) {
    assert.equal(roundA.state.cards.filter((c) => c.pairId === pairId).length, 2);
  }

  // Shuffling and new-game reset with another RNG yields a fresh idle state and different deck.
  assert.equal(roundB.state.status, 'idle');
  assert.equal(roundB.state.moves, 0);
  assert.equal(roundB.state.matchedPairs, 0);
  assert.notDeepEqual(
    roundA.state.cards.map((c) => c.cardId),
    roundB.state.cards.map((c) => c.cardId),
  );
});

test('createPhotoGameRound and selectRoundPairIds reject empty, invalid, or insufficient (< 10) collections', () => {
  assert.deepEqual(createPhotoGameRound([]), {
    ok: false,
    reason: 'empty',
    availableCount: 0,
  });

  assert.deepEqual(
    createPhotoGameRound([
      { path: '   ', signedUrl: 'https://example.com/signed' },
      { path: 'couple-1/a.jpg', signedUrl: '   ' },
    ]),
    {
      ok: false,
      reason: 'empty',
      availableCount: 0,
    },
  );

  assert.deepEqual(createPhotoGameRound(buildSamplePhotos(9)), {
    ok: false,
    reason: 'insufficient',
    availableCount: 9,
  });

  // Duplicate storage paths must collapse and still enforce >= 10 distinct photos.
  const nineUniquePlusDup = [
    ...buildSamplePhotos(9),
    { path: 'couple-123/photo-1.jpg', signedUrl: 'https://example.com/dup' },
  ];
  assert.deepEqual(createPhotoGameRound(nineUniquePlusDup), {
    ok: false,
    reason: 'insufficient',
    availableCount: 9,
  });

  const extracted = extractPlayablePhotoPairIds([
    { path: '', signedUrl: 'https://example.com/ignored' },
    { path: 'couple-1/valid-a.jpg', signedUrl: '' },
    { path: 'couple-1/valid-b.jpg', signedUrl: 'https://example.com/b' },
    { path: 'couple-1/valid-b.jpg', signedUrl: 'https://example.com/b-dup' },
    { path: 'couple-1/valid-c.jpg', signedUrl: 'https://example.com/c' },
  ]);
  assert.deepEqual(extracted, ['couple-1/valid-b.jpg', 'couple-1/valid-c.jpg']);
  assert.equal(selectRoundPairIds(extracted, NO_SHUFFLE_RNG).ok, false);
});

test('full match, mismatch resolution, and completion flow work across all 10 photo pairs (20 cards)', () => {
  const photos = buildSamplePhotos(10);
  const round = createPhotoGameRound(photos, NO_SHUFFLE_RNG);
  assert.equal(round.ok, true);
  if (!round.ok) return;

  const firstPath = photos[0].path;
  const secondPath = photos[1].path;

  const step1 = flipCard(round.state, `${firstPath}-a`);
  assert.equal(step1.outcome, 'first-flip');

  const mismatch = flipCard(step1.state, `${secondPath}-a`);
  assert.equal(mismatch.outcome, 'mismatch-pending');
  assert.equal(mismatch.state.isResolvingMismatch, true);

  let state = resolveMismatch(mismatch.state);
  assert.equal(state.isResolvingMismatch, false);

  for (let i = 0; i < photos.length; i += 1) {
    const p = photos[i].path;
    const flipA = flipCard(state, `${p}-a`);
    assert.equal(flipA.outcome, 'first-flip');
    const flipB = flipCard(flipA.state, `${p}-b`);
    assert.equal(flipB.outcome, i === photos.length - 1 ? 'completed' : 'matched');
    state = flipB.state;
  }

  assert.equal(state.status, 'completed');
  assert.equal(state.matchedPairs, 10);
  assert.equal(state.totalPairs, 10);
  assert.equal(state.moves, 11);
});

test('shouldRefreshPhotoLibraryOnFocus avoids reloading signed URLs during an active playable session', () => {
  // Initial focus never triggers a duplicate refresh (prevents loading->loaded loops).
  assert.equal(
    shouldRefreshPhotoLibraryOnFocus({
      wasBlurred: false,
      isConfigured: true,
      isAuthenticated: true,
      hasCouple: true,
      photoStatus: 'loaded',
      playablePhotoCount: 0,
    }),
    false,
  );

  // Returning to an already playable deck (>= 10 photos) preserves signed URLs in memory without flickering.
  assert.equal(
    shouldRefreshPhotoLibraryOnFocus({
      wasBlurred: true,
      isConfigured: true,
      isAuthenticated: true,
      hasCouple: true,
      photoStatus: 'loaded',
      playablePhotoCount: 10,
    }),
    false,
  );

  // Returning while a load is already in progress does not start another fetch.
  assert.equal(
    shouldRefreshPhotoLibraryOnFocus({
      wasBlurred: true,
      isConfigured: true,
      isAuthenticated: true,
      hasCouple: true,
      photoStatus: 'loading',
      playablePhotoCount: 5,
    }),
    false,
  );

  // Returning from /photos after uploading when < 10 photos were available refreshes once.
  assert.equal(
    shouldRefreshPhotoLibraryOnFocus({
      wasBlurred: true,
      isConfigured: true,
      isAuthenticated: true,
      hasCouple: true,
      photoStatus: 'loaded',
      playablePhotoCount: 9,
    }),
    true,
  );

  // Returning after a load error retries once.
  assert.equal(
    shouldRefreshPhotoLibraryOnFocus({
      wasBlurred: true,
      isConfigured: true,
      isAuthenticated: true,
      hasCouple: true,
      photoStatus: 'error',
      playablePhotoCount: 12,
    }),
    true,
  );
});

test('repeated flips, mismatches, matches, and completion keep cardIds and pairIds completely stable', () => {
  const photos = buildSamplePhotos(10);
  const round = createPhotoGameRound(photos, NO_SHUFFLE_RNG);
  assert.equal(round.ok, true);
  if (!round.ok) return;

  const initialKeyMap = new Map(round.state.cards.map((card) => [card.cardId, card.pairId]));
  let state = round.state;

  const assertKeysUnchanged = (currentState) => {
    assert.equal(currentState.cards.length, initialKeyMap.size);
    for (const card of currentState.cards) {
      assert.equal(initialKeyMap.get(card.cardId), card.pairId);
    }
  };

  // Flip -> mismatch -> resolve -> match all 10 pairs -> complete
  state = flipCard(state, `${photos[0].path}-a`).state;
  assertKeysUnchanged(state);

  state = flipCard(state, `${photos[1].path}-a`).state;
  assertKeysUnchanged(state);

  state = resolveMismatch(state);
  assertKeysUnchanged(state);

  for (const photo of photos) {
    state = flipCard(state, `${photo.path}-a`).state;
    assertKeysUnchanged(state);
    state = flipCard(state, `${photo.path}-b`).state;
    assertKeysUnchanged(state);
  }

  assert.equal(state.status, 'completed');
  assert.equal(state.matchedPairs, 10);
});
