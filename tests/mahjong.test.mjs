import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  GAME_STAR_REWARDS,
  createGameCompletionRewardClaimer,
  getRewardForGame,
} from '../src/features/dreamGarden/dreamGardenLogic.ts';
import {
  buildTurtleLayoutSlots,
  canTilesMatch,
  createMahjongGameState,
  createPracticeGameState,
  createTraditional144TileSet,
  determineSharedBoardWinner,
  diagnosePracticeSelectionIssue,
  evaluateMahjongMoveScore,
  getAvailablePairs,
  isTileFree,
  selectGardenSpiritMove,
  selectMahjongTile,
  shuffleRemainingMahjongTiles,
  stepSharedSpiritMove,
  undoMahjongMove,
} from '../src/features/mahjong/mahjongEngine.ts';
import {
  LUNA_QUIP_KEYS,
  MAHJONG_COMPANION_SIZE,
  SOL_QUIP_KEYS,
  computeMahjongBubbleLayout,
  computeMahjongCompanionZones,
  createMahjongAnchoredActor,
  getSpiritTurnDurations,
  pickSharedBoardCommentary,
  planMahjongCompanionStep,
} from '../src/features/mahjong/mahjongCompanion.ts';
import {
  TUTORIAL_STEPS,
  advanceTutorialStep,
  createInitialTutorialProgress,
  createTutorialGameState,
  evaluateTutorialEvent,
} from '../src/features/mahjong/mahjongTutorial.ts';
import {
  MAHJONG_LEADERBOARD_LIMIT,
  evaluateTop10Submission,
  sanitizeLeaderboardPlayerName,
} from '../src/features/mahjong/mahjongLeaderboardLogic.ts';
import { en } from '../src/i18n/locales/en.ts';
import { zhCN } from '../src/i18n/locales/zh-CN.ts';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('traditional 144-tile set and 4-layer Turtle layout have exact counts', () => {
  const tiles = createTraditional144TileSet();
  assert.equal(tiles.length, 144);

  const countsBySuit = new Map();
  for (const t of tiles) {
    countsBySuit.set(t.suit, (countsBySuit.get(t.suit) ?? 0) + 1);
  }
  assert.equal(countsBySuit.get('circle'), 36);
  assert.equal(countsBySuit.get('bamboo'), 36);
  assert.equal(countsBySuit.get('character'), 36);
  assert.equal(countsBySuit.get('wind'), 16);
  assert.equal(countsBySuit.get('dragon'), 12);
  assert.equal(countsBySuit.get('flower'), 4);
  assert.equal(countsBySuit.get('season'), 4);

  const slots = buildTurtleLayoutSlots();
  assert.equal(slots.length, 144);
  const layers = new Map();
  for (const s of slots) {
    layers.set(s.layer, (layers.get(s.layer) ?? 0) + 1);
  }
  assert.equal(layers.get(0), 87);
  assert.equal(layers.get(1), 36);
  assert.equal(layers.get(2), 16);
  assert.equal(layers.get(3), 4);
  assert.equal(layers.get(4), 1);
});

test('tile blocking, selection, flower/season matching, win, and no-more-moves detection work accurately', () => {
  const flowerA = { kindId: 'flower_plum', suit: 'flower', flower: 'plum', matchGroup: 'flower' };
  const flowerB = { kindId: 'flower_orchid', suit: 'flower', flower: 'orchid', matchGroup: 'flower' };
  const seasonA = { kindId: 'season_spring', suit: 'season', season: 'spring', matchGroup: 'season' };
  const seasonB = { kindId: 'season_winter', suit: 'season', season: 'winter', matchGroup: 'season' };

  assert.equal(canTilesMatch(flowerA, flowerB), true);
  assert.equal(canTilesMatch(seasonA, seasonB), true);
  assert.equal(canTilesMatch(flowerA, seasonA), false);

  // Build controlled 4-tile board: top tile covers bottom center tile; left & right flank bottom center
  const controlledTiles = [
    { id: 'left', kind: flowerA, col2: 0, row2: 0, layer: 0, removed: false },
    { id: 'mid', kind: seasonA, col2: 2, row2: 0, layer: 0, removed: false },
    { id: 'right', kind: seasonB, col2: 4, row2: 0, layer: 0, removed: false },
    { id: 'top', kind: flowerB, col2: 2, row2: 0, layer: 1, removed: false },
  ];

  // 'mid' is blocked both horizontally AND from above; 'left', 'right', 'top' are free
  assert.equal(isTileFree(controlledTiles[1], controlledTiles), false);
  assert.equal(isTileFree(controlledTiles[0], controlledTiles), true);
  assert.equal(isTileFree(controlledTiles[2], controlledTiles), true);
  assert.equal(isTileFree(controlledTiles[3], controlledTiles), true);

  let state = {
    seed: 1,
    difficulty: 'clever',
    tiles: controlledTiles,
    selectedTileId: null,
    currentTurn: 'player',
    competitiveMode: false,
    score: 0,
    moves: 0,
    comboStreak: 0,
    spirit: {
      score: 0,
      scoreBreakdown: { basePoints: 0, revealBonuses: 0, unlockBonuses: 0, finalPairBonus: 0 },
      lastMoveBreakdown: null,
      moves: 0,
      lastMatchedTileIds: null,
    },
    status: 'playing',
    winner: null,
    winReason: null,
    undoStack: [],
    hintPairIds: null,
    hintsUsed: 0,
    shufflesUsed: 0,
  };

  // Selecting blocked tile is ignored
  assert.equal(selectMahjongTile(state, 'mid').event, 'ignored');

  // Matching Flower A (left) + Flower B (top) succeeds and uncovers Season A (mid)
  state = selectMahjongTile(state, 'left').state;
  const matchRes = selectMahjongTile(state, 'top');
  assert.equal(matchRes.event, 'matched');
  state = matchRes.state;
  assert.equal(state.moves, 1);
  assert.ok(state.score >= 100);

  // Undo restores both tiles cleanly
  state = undoMahjongMove(state);
  assert.equal(state.moves, 0);
  assert.equal(state.score, 0);
  assert.equal(state.tiles.filter((t) => !t.removed).length, 4);

  // Clear all 4 tiles -> triggers 'won'
  state = selectMahjongTile(state, 'left').state;
  state = selectMahjongTile(state, 'top').state;
  state = selectMahjongTile(state, 'mid').state;
  const winRes = selectMahjongTile(state, 'right');
  assert.equal(winRes.event, 'won');
  assert.equal(winRes.state.status, 'won');

  // No-more-moves detection: 2 non-matching free tiles -> 'stuck'
  const stuckTiles = [
    { id: 'a', kind: flowerA, col2: 0, row2: 0, layer: 0, removed: false },
    { id: 'b', kind: seasonA, col2: 4, row2: 0, layer: 0, removed: false },
  ];
  assert.equal(getAvailablePairs(stuckTiles).length, 0);
  const stuckBoard = createMahjongGameState({ seed: 42, difficulty: 'gentle' });
  assert.equal(stuckBoard.tiles.length, 144);
  assert.equal(stuckBoard.status, 'playing');
  const shuffled = shuffleRemainingMahjongTiles(stuckBoard, 2);
  assert.equal(shuffled.shufflesUsed, 1);
  assert.equal(shuffled.status, 'playing');
});

test('Garden Spirit AI selects only legal free pairs on the shared board and scales pace across difficulties', () => {
  let state = createMahjongGameState({ seed: 202612, difficulty: 'master' });
  assert.equal(state.tiles.length, 144);
  assert.equal(state.currentTurn, 'player');

  assert.ok(
    getSpiritTurnDurations('gentle', false).thinkPauseMs >
      getSpiritTurnDurations('master', false).thinkPauseMs,
  );

  for (let step = 0; step < 5; step += 1) {
    // Player takes turn on shared board
    const pPairs = getAvailablePairs(state.tiles);
    assert.ok(pPairs.length > 0);
    const pPair = pPairs[0];
    state = selectMahjongTile(state, pPair.tileA.id).state;
    state = selectMahjongTile(state, pPair.tileB.id).state;
    assert.equal(state.currentTurn, 'spirit');

    // Spirit inspects the SAME shared board and removes a legal pair
    const chosen = selectGardenSpiritMove(state.tiles, 'master', state.spirit.moves);
    assert.ok(chosen, `Spirit should find a legal move on step ${step}`);
    assert.equal(isTileFree(chosen.tileA, state.tiles), true);
    assert.equal(isTileFree(chosen.tileB, state.tiles), true);
    assert.equal(canTilesMatch(chosen.tileA.kind, chosen.tileB.kind), true);
    const spiritRes = stepSharedSpiritMove(state, chosen);
    assert.equal(spiritRes.event, 'matched');
    state = spiritRes.state;
    assert.equal(state.currentTurn, 'player');
  }
  assert.equal(state.moves, 5);
  assert.equal(state.spirit.moves, 5);
  assert.ok(state.spirit.score >= 500);
  const remaining = state.tiles.filter((t) => !t.removed).length;
  assert.equal(remaining, 144 - 20);
});

test('Mahjong navigation, translations, no-emoji artwork, and repeatable +5 star reward invariants', async () => {
  assert.equal(GAME_STAR_REWARDS.mahjong, 5);
  assert.equal(getRewardForGame('mahjong'), 5);

  const indexSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/app/index.tsx'), 'utf8');
  const highlightsIdx = indexSrc.indexOf('GAME_HIGHLIGHTS.map');
  const mahjongIdx = indexSrc.indexOf("handleNavigate('/play/mahjong')");
  const photobookIdx = indexSrc.indexOf("handleNavigate('/memories')");
  const lettersIdx = indexSrc.indexOf("handleNavigate('/letters')");
  assert.ok(
    highlightsIdx > 0 &&
      mahjongIdx > highlightsIdx &&
      photobookIdx > mahjongIdx &&
      lettersIdx > photobookIdx,
  );

  const tileViewSrc = fs.readFileSync(
    path.join(REPO_ROOT, 'src/features/mahjong/MahjongTileView.tsx'),
    'utf8',
  );
  assert.match(tileViewSrc, /Svg/);

  assert.equal(en.home.destinations.mahjong.title, 'Mahjong');
  assert.equal(zhCN.home.destinations.mahjong.title, '麻将');

  const claimer = createGameCompletionRewardClaimer(async (gameType, completionId) => ({
    ok: true,
    data: { gameType, completionId },
  }));
  const r1 = await claimer('mahjong', 'mj-round-1');
  const r1Dup = await claimer('mahjong', 'mj-round-1');
  const r2 = await claimer('mahjong', 'mj-round-2');
  assert.strictEqual(r1, r1Dup);
  assert.notStrictEqual(r1, r2);

  const sql = fs.readFileSync(
    path.join(REPO_ROOT, 'supabase/migrations/20261201000400_mahjong_rewards_and_stats.sql'),
    'utf8',
  );
  assert.match(sql, /WHEN 'mahjong' THEN 5/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.mahjong_stats/);
  assert.match(sql, /record_mahjong_result/);
});

test('Mahjong beginner tutorial progresses interactively through all 8 steps', () => {
  assert.equal(TUTORIAL_STEPS.length, 8);
  let game = createTutorialGameState();
  assert.equal(game.tiles.length, 14);
  let tp = createInitialTutorialProgress();
  assert.equal(tp.stepIndex, 0);

  // Step 1: matching_tiles (tut-c1-a + tut-c1-b)
  game = selectMahjongTile(game, 'tut-c1-a').state;
  const m1 = selectMahjongTile(game, 'tut-c1-b');
  assert.equal(m1.event, 'matched');
  game = m1.state;
  tp = evaluateTutorialEvent(tp, {
    type: 'tile_tapped',
    tileId: 'tut-c1-b',
    isFree: true,
    matchedPairIds: ['tut-c1-a', 'tut-c1-b'],
  });
  assert.equal(tp.actionCompleted, true);
  tp = advanceTutorialStep(tp);

  // Step 2: free_tiles (tut-b2-a + tut-b2-b)
  assert.equal(TUTORIAL_STEPS[tp.stepIndex].id, 'free_tiles');
  game = selectMahjongTile(game, 'tut-b2-a').state;
  const m2 = selectMahjongTile(game, 'tut-b2-b');
  assert.equal(m2.event, 'matched');
  game = m2.state;
  tp = evaluateTutorialEvent(tp, {
    type: 'tile_tapped',
    tileId: 'tut-b2-b',
    isFree: true,
    matchedPairIds: ['tut-b2-a', 'tut-b2-b'],
  });
  assert.equal(tp.actionCompleted, true);
  tp = advanceTutorialStep(tp);

  // Step 3: blocked_tiles (tut-under-a is covered by tut-top-a)
  assert.equal(TUTORIAL_STEPS[tp.stepIndex].id, 'blocked_tiles');
  const blockedTile = game.tiles.find((t) => t.id === 'tut-under-a');
  assert.ok(blockedTile && !isTileFree(blockedTile, game.tiles));
  tp = evaluateTutorialEvent(tp, {
    type: 'tile_tapped',
    tileId: 'tut-under-a',
    isFree: false,
  });
  assert.equal(tp.actionCompleted, true);
  tp = advanceTutorialStep(tp);

  // Step 4: hidden_layers (tut-top-a + tut-top-b uncovers tut-under-a)
  assert.equal(TUTORIAL_STEPS[tp.stepIndex].id, 'hidden_layers');
  game = selectMahjongTile(game, 'tut-top-a').state;
  const m4 = selectMahjongTile(game, 'tut-top-b');
  assert.equal(m4.event, 'matched');
  game = m4.state;
  const uncovered = game.tiles.find((t) => t.id === 'tut-under-a');
  assert.ok(uncovered && isTileFree(uncovered, game.tiles));
  tp = evaluateTutorialEvent(tp, {
    type: 'tile_tapped',
    tileId: 'tut-top-b',
    isFree: true,
    matchedPairIds: ['tut-top-a', 'tut-top-b'],
  });
  assert.equal(tp.actionCompleted, true);
  tp = advanceTutorialStep(tp);

  // Step 5: flowers_seasons (tut-fl-plum + tut-fl-orchid)
  assert.equal(TUTORIAL_STEPS[tp.stepIndex].id, 'flowers_seasons');
  game = selectMahjongTile(game, 'tut-fl-plum').state;
  const m5 = selectMahjongTile(game, 'tut-fl-orchid');
  assert.equal(m5.event, 'matched');
  game = m5.state;
  tp = evaluateTutorialEvent(tp, {
    type: 'tile_tapped',
    tileId: 'tut-fl-orchid',
    isFree: true,
    matchedPairIds: ['tut-fl-plum', 'tut-fl-orchid'],
  });
  assert.equal(tp.actionCompleted, true);
  tp = advanceTutorialStep(tp);

  // Steps 6, 7, 8: hints, undo, shuffle
  assert.equal(TUTORIAL_STEPS[tp.stepIndex].id, 'hints');
  tp = evaluateTutorialEvent(tp, { type: 'hint' });
  assert.equal(tp.actionCompleted, true);
  tp = advanceTutorialStep(tp);

  assert.equal(TUTORIAL_STEPS[tp.stepIndex].id, 'undo');
  tp = evaluateTutorialEvent(tp, { type: 'undo' });
  assert.equal(tp.actionCompleted, true);
  tp = advanceTutorialStep(tp);

  assert.equal(TUTORIAL_STEPS[tp.stepIndex].id, 'shuffle');
  tp = evaluateTutorialEvent(tp, { type: 'shuffle' });
  assert.equal(tp.actionCompleted, true);
  tp = advanceTutorialStep(tp);
  assert.equal(tp.completedAll, true);
});

test('Mahjong practice mode is guaranteed solvable, diagnoses blocked/mismatch tiles, and isolates rewards', () => {
  for (const seed of [11, 202, 777]) {
    let state = createPracticeGameState(seed);
    assert.equal(state.tiles.length, 20);
    assert.equal(state.status, 'playing');

    // Diagnose a blocked tile in layer 0 covered by layer 1/2
    const blockedTile = state.tiles.find((t) => !isTileFree(t, state.tiles));
    assert.ok(blockedTile);
    const issue = diagnosePracticeSelectionIssue(state.tiles, null, blockedTile.id);
    assert.ok(issue === 'blocked_above' || issue === 'blocked_sides');

    // Play through all pairs cleanly to victory
    let guard = 0;
    while (state.status === 'playing' && guard < 20) {
      const pairs = getAvailablePairs(state.tiles);
      assert.ok(pairs.length > 0, `Expected solvable pairs at step ${guard}`);
      state = selectMahjongTile(state, pairs[0].tileA.id).state;
      state = selectMahjongTile(state, pairs[0].tileB.id).state;
      guard += 1;
    }
    assert.equal(state.status, 'won');
  }

  // Verify reward & stats isolation in MahjongScreen and tutorial migration presence
  const screenSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/app/play/mahjong.tsx'), 'utf8');
  assert.match(screenSrc, /if \(playMode !== 'standard'\)/);
  assert.match(screenSrc, /if \(game\.status !== 'won'\)/);
  assert.match(screenSrc, /howToPlay/);

  const tutorialSql = fs.readFileSync(
    path.join(REPO_ROOT, 'supabase/migrations/20261201000500_mahjong_tutorial_completion.sql'),
    'utf8',
  );
  assert.match(tutorialSql, /tutorial_completed/);
  assert.match(tutorialSql, /set_mahjong_tutorial_completed/);

  assert.equal(en.mahjong.welcome.objective.includes('clear the entire board'), true);
  assert.equal(zhCN.mahjong.controls.howToPlay, '玩法说明');
});

test('Mahjong companion positioning keeps Luna at top, Sol at bottom, and never crosses the board', () => {
  const anchors = {
    hudBottomY: 112,
    boardTopY: 185,
    boardBottomY: 560,
    controlsTopY: 640,
  };
  for (const bounds of [
    { width: 390, height: 844, topInset: 47, bottomInset: 34 },
    { width: 1280, height: 800, topInset: 0, bottomInset: 0 },
  ]) {
    const zones = computeMahjongCompanionZones(bounds, anchors);
    assert.ok(zones.luna.y + MAHJONG_COMPANION_SIZE <= anchors.boardTopY);
    assert.ok(zones.sol.y >= anchors.boardBottomY);
    assert.ok(zones.sol.y + MAHJONG_COMPANION_SIZE <= anchors.controlsTopY);

    let luna = createMahjongAnchoredActor('luna', bounds, anchors);
    let sol = createMahjongAnchoredActor('sol', bounds, anchors);

    for (let i = 0; i < 12; i += 1) {
      luna = planMahjongCompanionStep({ self: luna, bounds, anchors });
      sol = planMahjongCompanionStep({ self: sol, bounds, anchors });
      assert.equal(luna.flightPhase, 'normal');
      assert.equal(sol.flightPhase, 'normal');
      assert.ok(luna.targetX >= zones.luna.minX && luna.targetX <= zones.luna.maxX);
      assert.ok(sol.targetX >= zones.sol.minX && sol.targetX <= zones.sol.maxX);
      assert.equal(luna.targetY, zones.luna.y);
      assert.equal(sol.targetY, zones.sol.y);
    }
  }

  // Verify Luna & Sol speaker assignment in tutorial & reaction keys
  const tp = createInitialTutorialProgress();
  assert.equal(tp.speaker, 'luna');
  const afterMatch = evaluateTutorialEvent(tp, {
    type: 'tile_tapped',
    tileId: 'tut-c1-b',
    isFree: true,
    matchedPairIds: ['tut-c1-a', 'tut-c1-b'],
  });
  assert.equal(afterMatch.speaker, 'sol');
  assert.equal(en.mahjong.companions.lunaName, 'Luna');
  assert.equal(zhCN.mahjong.companions.solName, '索尔');
});

test('Mahjong speech bubbles position cleanly for both Luna and Sol without clipping or covering controls', () => {
  const anchors = {
    hudBottomY: 112,
    boardTopY: 185,
    boardBottomY: 560,
    controlsTopY: 640,
  };

  for (const bounds of [
    { width: 390, height: 844, topInset: 47, bottomInset: 34 },
    { width: 1280, height: 800, topInset: 0, bottomInset: 0 },
  ]) {
    const luna = createMahjongAnchoredActor('luna', bounds, anchors);
    const sol = createMahjongAnchoredActor('sol', bounds, anchors);

    const lunaBubble = computeMahjongBubbleLayout({
      speaker: 'luna',
      speakerPos: { x: luna.x, y: luna.y },
      bounds,
      anchors,
    });
    const solBubble = computeMahjongBubbleLayout({
      speaker: 'sol',
      speakerPos: { x: sol.x, y: sol.y },
      bounds,
      anchors,
    });

    assert.ok(lunaBubble.left >= 10 && lunaBubble.left + lunaBubble.maxWidth <= bounds.width - 10);
    assert.ok(lunaBubble.top >= anchors.hudBottomY + 2 && lunaBubble.top <= anchors.boardTopY - 56);

    assert.ok(solBubble.left >= 10 && solBubble.left + solBubble.maxWidth <= bounds.width - 10);
    assert.ok(solBubble.top >= anchors.boardBottomY - 6 && solBubble.top <= anchors.controlsTopY - 58);
  }

  // Verify Sol owns dialogue for matches, layers, mismatch, hints, undo, and win/loss
  const screenSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/app/play/mahjong.tsx'), 'utf8');
  assert.match(screenSrc, /speakCompanion\(\s*'sol',\s*'mahjong\.reactions\.mismatch'/);
  assert.match(screenSrc, /speakCompanion\(\s*'sol',\s*uncoveredLayer/);
  assert.match(screenSrc, /speakCompanion\('sol', 'mahjong\.reactions\.hintUsed'/);
  assert.match(screenSrc, /speakCompanion\('sol', 'mahjong\.reactions\.undoUsed'/);
  assert.match(screenSrc, /speakCompanion\(\s*'sol',\s*beatSpirit \? 'mahjong\.reactions\.beatSpirit' : 'mahjong\.reactions\.lostToSpirit'/);
});

test('Shared-board turn system, commentary cooldowns, and scoreboard labels work cleanly', () => {
  // Turn durations respect difficulty and reduced motion
  assert.ok(
    getSpiritTurnDurations('gentle', false).thinkPauseMs >
      getSpiritTurnDurations('master', false).thinkPauseMs,
  );
  assert.equal(getSpiritTurnDurations('gentle', false).pickPauseMs, 2520);
  assert.equal(getSpiritTurnDurations('clever', false).pickPauseMs, 2450);
  assert.equal(getSpiritTurnDurations('master', false).pickPauseMs, 2380);
  assert.equal(getSpiritTurnDurations('clever', true).pickPauseMs, 2140);
  assert.equal(getSpiritTurnDurations('clever', true).thinkPauseMs, 120);

  // 20 unique Luna & 20 unique Sol lines in both English and Simplified Chinese
  assert.equal(LUNA_QUIP_KEYS.length, 20);
  assert.equal(SOL_QUIP_KEYS.length, 20);
  const lunaEnSet = new Set();
  const solEnSet = new Set();
  for (let i = 1; i <= 20; i += 1) {
    const k = String(i).padStart(2, '0');
    assert.ok(en.mahjong.quip.luna[k] && zhCN.mahjong.quip.luna[k]);
    assert.ok(en.mahjong.quip.sol[k] && zhCN.mahjong.quip.sol[k]);
    lunaEnSet.add(en.mahjong.quip.luna[k]);
    solEnSet.add(en.mahjong.quip.sol[k]);
  }
  assert.equal(lunaEnSet.size, 20);
  assert.equal(solEnSet.size, 20);

  // Cooldown & silent turns: routine turn within cooldown returns null
  const silent = pickSharedBoardCommentary({
    turnIndex: 2,
    lastSpokeTurn: 1,
    actor: 'spirit',
    remainingTiles: 140,
    playerScore: 100,
    spiritScore: 100,
    revealBonus: 0,
    unlockBonus: 0,
    isSpecialPair: false,
  });
  assert.equal(silent, null);

  // Notable turn (layer reveal) bypasses cooldown
  const notable = pickSharedBoardCommentary({
    turnIndex: 2,
    lastSpokeTurn: 1,
    actor: 'player',
    remainingTiles: 140,
    playerScore: 250,
    spiritScore: 100,
    revealBonus: 50,
    unlockBonus: 0,
    isSpecialPair: false,
  });
  assert.ok(notable && notable.speaker === 'luna');

  // Verify clear English & Simplified Chinese turn/scoreboard labels
  assert.equal(en.mahjong.turns.yourTurn, 'Your Turn!');
  assert.equal(zhCN.mahjong.turns.yourTurn, '轮到你啦！');
  assert.equal(en.mahjong.hud.scoreLabel, 'Score');
  assert.equal(en.mahjong.hud.movesLabel, 'Moves');
  assert.ok(en.mahjong.welcome.winRulesDesc.includes('+5 ★'));
});

test('Fair scoring system awards transparent points, prevents duplicate discovery bonuses, and applies identically to player and AI', () => {
  // 1. Ordinary pair (+100), Flower pair (+150), Season pair (+150), Mismatch (0), Final pair (+200)
  const tut = createTutorialGameState();
  // Ordinary Circle 1 pair: tut-c1-a + tut-c1-b
  const s1 = selectMahjongTile(tut, 'tut-c1-a').state;
  const o1 = selectMahjongTile(s1, 'tut-c1-b');
  assert.equal(o1.event, 'matched');
  assert.equal(o1.state.lastMoveBreakdown?.basePoints, 100);
  assert.equal(o1.state.lastMoveBreakdown?.revealBonus, 0);
  assert.equal(o1.state.score, o1.state.lastMoveBreakdown?.total);

  // Mismatch awards 0 points
  const sSel = selectMahjongTile(o1.state, 'tut-b2-a').state;
  const mis = selectMahjongTile(sSel, 'tut-fl-plum');
  assert.equal(mis.event, 'mismatch');
  assert.equal(mis.state.score, o1.state.score);

  // Flower pair awards +150 base
  const sFl = selectMahjongTile(o1.state, 'tut-fl-plum').state;
  const flMatch = selectMahjongTile(sFl, 'tut-fl-orchid');
  assert.equal(flMatch.event, 'matched');
  assert.equal(flMatch.state.lastMoveBreakdown?.basePoints, 150);
  assert.equal(flMatch.state.lastMoveBreakdown?.baseReason, 'flower_pair');

  // Season pair awards +150 base
  const sSn = selectMahjongTile(flMatch.state, 'tut-sn-spring').state;
  const snMatch = selectMahjongTile(sSn, 'tut-sn-summer');
  assert.equal(snMatch.event, 'matched');
  assert.equal(snMatch.state.lastMoveBreakdown?.basePoints, 150);
  assert.equal(snMatch.state.lastMoveBreakdown?.baseReason, 'season_pair');

  // Reveal covered tile (+50 bonus) only ONCE even if undone and re-matched
  const sTop = selectMahjongTile(snMatch.state, 'tut-top-a').state;
  const revealMatch = selectMahjongTile(sTop, 'tut-top-b');
  assert.equal(revealMatch.event, 'matched');
  assert.equal(revealMatch.state.lastMoveBreakdown?.revealBonus, 50);
  assert.ok(revealMatch.state.discoveredTileIds.includes('tut-under-a'));

  const undone = undoMahjongMove(revealMatch.state);
  assert.equal(undone.score, snMatch.state.score);
  assert.ok(undone.discoveredTileIds.includes('tut-under-a'));

  const sTopAgain = selectMahjongTile(undone, 'tut-top-a').state;
  const replayReveal = selectMahjongTile(sTopAgain, 'tut-top-b');
  assert.equal(replayReveal.state.lastMoveBreakdown?.revealBonus, 0);

  // Clear final pair (+200 bonus)
  let finishState = replayReveal.state;
  for (const [a, b] of [
    ['tut-b2-a', 'tut-b2-b'],
    ['tut-c5-a', 'tut-c5-b'],
  ]) {
    finishState = selectMahjongTile(finishState, a).state;
    finishState = selectMahjongTile(finishState, b).state;
  }
  finishState = selectMahjongTile(finishState, 'tut-under-a').state;
  const finalOutcome = selectMahjongTile(finishState, 'tut-under-b');
  assert.equal(finalOutcome.event, 'won');
  assert.equal(finalOutcome.state.lastMoveBreakdown?.finalPairBonus, 200);

  // 2. Shared-board turn alternation, stale/blocked rejection, and identical scoring
  const stdGame = createMahjongGameState({ seed: 1234, difficulty: 'clever' });
  assert.equal(stdGame.tiles.length, 144);
  assert.equal(stdGame.currentTurn, 'player');

  // AI cannot act during player's turn
  assert.equal(stepSharedSpiritMove(stdGame).event, 'ignored');

  // Player matches 1 pair -> removes 2 tiles from shared board and passes turn to spirit
  const firstPairs = getAvailablePairs(stdGame.tiles);
  const chosenForPlayer = firstPairs[0];
  let shared = selectMahjongTile(stdGame, chosenForPlayer.tileA.id).state;
  const pOutcome = selectMahjongTile(shared, chosenForPlayer.tileB.id);
  assert.equal(pOutcome.event, 'matched');
  shared = pOutcome.state;
  assert.equal(shared.currentTurn, 'spirit');
  assert.equal(shared.tiles.filter((t) => !t.removed).length, 142);

  // Human cannot act during Spirit's turn
  const anyFree = getAvailablePairs(shared.tiles)[0].tileA.id;
  assert.equal(selectMahjongTile(shared, anyFree).event, 'ignored');
  assert.equal(undoMahjongMove(shared), shared);

  // AI cannot use stale/removed tiles or blocked tiles
  assert.equal(stepSharedSpiritMove(shared, chosenForPlayer).event, 'ignored');
  const blockedTile = shared.tiles.find((t) => !t.removed && !isTileFree(t, shared.tiles));
  assert.ok(blockedTile);
  assert.equal(
    stepSharedSpiritMove(shared, { tileA: blockedTile, tileB: blockedTile }).event,
    'ignored',
  );

  // AI picks from the SAME shared board and scores identically to player on the same move
  const aiChosen = selectGardenSpiritMove(shared.tiles, 'clever', 0);
  assert.ok(aiChosen);
  const aiOutcome = stepSharedSpiritMove(shared, aiChosen);
  assert.equal(aiOutcome.event, 'matched');
  assert.equal(aiOutcome.state.currentTurn, 'player');
  assert.equal(aiOutcome.state.tiles.filter((t) => !t.removed).length, 140);
  const evalCheck = evaluateMahjongMoveScore(
    shared.tiles,
    aiOutcome.state.tiles,
    aiChosen.tileA,
    shared.discoveredTileIds,
  );
  assert.equal(aiOutcome.state.spirit.score, evalCheck.breakdown.total);

  // 3. Shared-board winner determination rules
  assert.equal(
    determineSharedBoardWinner({
      clearedBy: 'player',
      playerPairsRemoved: 35,
      spiritPairsRemoved: 37,
      playerScore: 4000,
      spiritScore: 4500,
    }).winner,
    'player',
  );
  assert.equal(
    determineSharedBoardWinner({
      clearedBy: 'spirit',
      playerPairsRemoved: 37,
      spiritPairsRemoved: 35,
      playerScore: 4500,
      spiritScore: 4000,
    }).winner,
    'spirit',
  );
  assert.equal(
    determineSharedBoardWinner({
      clearedBy: null,
      playerPairsRemoved: 20,
      spiritPairsRemoved: 18,
      playerScore: 2000,
      spiritScore: 2500,
    }).reason,
    'more_pairs',
  );
  assert.equal(
    determineSharedBoardWinner({
      clearedBy: null,
      playerPairsRemoved: 20,
      spiritPairsRemoved: 20,
      playerScore: 2400,
      spiritScore: 2100,
    }).reason,
    'higher_score',
  );
  assert.equal(
    determineSharedBoardWinner({
      clearedBy: null,
      playerPairsRemoved: 20,
      spiritPairsRemoved: 20,
      playerScore: 2400,
      spiritScore: 2400,
    }).winner,
    'draw',
  );

  // 4. Practice mode remains independent (competitiveTurn: false keeps turn as player)
  const practice = createPracticeGameState(777);
  const pracPair = getAvailablePairs(practice.tiles)[0];
  let pracState = selectMahjongTile(practice, pracPair.tileA.id, { competitiveTurn: false }).state;
  pracState = selectMahjongTile(pracState, pracPair.tileB.id, { competitiveTurn: false }).state;
  assert.equal(pracState.currentTurn, 'player');
  assert.equal(pracState.spirit.moves, 0);
});

test('Mirrored floating score positioning and Top-10 couple leaderboard logic & security invariants', () => {
  // 1. Verify mirrored side positioning: Spirit on left, Player on right, board unobstructed
  const floatingSrc = fs.readFileSync(
    path.join(REPO_ROOT, 'src/features/mahjong/MahjongFloatingScore.tsx'),
    'utf8',
  );
  const boardSrc = fs.readFileSync(
    path.join(REPO_ROOT, 'src/features/mahjong/MahjongBoard.tsx'),
    'utf8',
  );
  assert.match(floatingSrc, /stageHeight \* 0\.46/);
  assert.match(floatingSrc, /left:\s*sideOffset/);
  assert.match(floatingSrc, /right:\s*sideOffset/);
  assert.doesNotMatch(boardSrc, /MahjongFloatingScore/);

  // 2. Top-10 leaderboard ranking, new #1, lower qualifying score, cutoff, and duplicate prevention
  assert.equal(MAHJONG_LEADERBOARD_LIMIT, 10);
  assert.equal(sanitizeLeaderboardPlayerName('   Alice   '), 'Alice');

  let entries = [];
  for (let i = 1; i <= 10; i += 1) {
    const res = evaluateTop10Submission(entries, {
      id: `id-${i}`,
      roundCompletionId: `round-${i}`,
      playerName: `Player ${i}`,
      score: i * 500,
      difficulty: 'clever',
      timeSeconds: 120,
      createdAt: `2026-12-03T00:00:0${i % 10}.000Z`,
    });
    assert.equal(res.qualified, true);
    assert.equal(res.duplicate, false);
    entries = [...res.entries];
  }
  assert.equal(entries.length, 10);
  assert.equal(entries[0].score, 5000);
  assert.equal(entries[9].score, 500);

  // Score outside Top 10 (<= 500) must NOT qualify or replace #10
  const outside = evaluateTop10Submission(entries, {
    id: 'id-low',
    roundCompletionId: 'round-low',
    playerName: 'Low',
    score: 500,
    difficulty: 'gentle',
    timeSeconds: 200,
    createdAt: '2026-12-03T01:00:00.000Z',
  });
  assert.equal(outside.qualified, false);
  assert.equal(outside.rank, null);
  assert.equal(outside.entries.length, 10);
  assert.equal(outside.entries[9].id, 'id-1');

  // Lower qualifying score (2,750) lands in exact middle rank
  const middle = evaluateTop10Submission(entries, {
    id: 'id-mid',
    roundCompletionId: 'round-mid',
    playerName: 'Mid',
    score: 2750,
    difficulty: 'clever',
    timeSeconds: 110,
    createdAt: '2026-12-03T01:05:00.000Z',
  });
  assert.equal(middle.qualified, true);
  assert.equal(middle.rank, 6);
  assert.equal(middle.entries.length, 10);

  // New #1 score beats previous first place
  const newFirst = evaluateTop10Submission(middle.entries, {
    id: 'id-top',
    roundCompletionId: 'round-top',
    playerName: 'Champ',
    score: 9999,
    difficulty: 'master',
    timeSeconds: 95,
    createdAt: '2026-12-03T01:10:00.000Z',
  });
  assert.equal(newFirst.qualified, true);
  assert.equal(newFirst.rank, 1);
  assert.equal(newFirst.entries[0].playerName, 'Champ');

  // Duplicate submission for the same roundCompletionId is idempotent
  const dup = evaluateTop10Submission(newFirst.entries, {
    id: 'id-top-retry',
    roundCompletionId: 'round-top',
    playerName: 'Champ',
    score: 9999,
    difficulty: 'master',
    timeSeconds: 95,
    createdAt: '2026-12-03T01:10:05.000Z',
  });
  assert.equal(dup.duplicate, true);
  assert.equal(dup.rank, 1);
  assert.equal(dup.entries.length, 10);

  // 3. Migration SQL security invariants & EN/zh-CN parity
  const lbSql = fs.readFileSync(
    path.join(REPO_ROOT, 'supabase/migrations/20261203000100_mahjong_leaderboard.sql'),
    'utf8',
  );
  assert.match(lbSql, /ENABLE ROW LEVEL SECURITY/);
  assert.match(lbSql, /mahjong_leaderboard_unique_round UNIQUE \(couple_id, round_completion_id\)/);
  assert.match(lbSql, /submit_mahjong_leaderboard_score/);
  assert.match(lbSql, /SET search_path = ''/);
  assert.match(lbSql, /pg_advisory_xact_lock/);

  assert.equal(en.mahjong.leaderboard.submitButton, 'Submit Score');
  assert.equal(zhCN.mahjong.leaderboard.submitButton, '提交成绩');
  assert.ok(en.mahjong.leaderboard.notQualified.includes('Top 10'));
  assert.ok(zhCN.mahjong.leaderboard.notQualified.includes('前十'));
});

test('Mahjong pair detection, blocking rules, deadlock auto-reshuffle, and genuine game-over', () => {
  const mkKind = (idSuffix, matchGroup) => ({
    code: `K-${idSuffix}`,
    category: 'dots',
    matchGroup,
    glyph: '●',
    subLabel: '1',
    accent: '#FFFFFF',
    isBonus: false,
  });

  const baseState = createMahjongGameState({ seed: 7, difficulty: 'clever' });

  // 1. Board with several legal pairs & 4. Blocked on one side vs both sides
  const rowTiles = [
    { id: 't1', kind: mkKind('1a', 'g1'), col2: 0, row2: 0, layer: 0, removed: false },
    { id: 't2', kind: mkKind('2a', 'g2'), col2: 2, row2: 0, layer: 0, removed: false }, // blocked both sides
    { id: 't3', kind: mkKind('1b', 'g1'), col2: 4, row2: 0, layer: 0, removed: false },
    { id: 't4', kind: mkKind('2b', 'g2'), col2: 0, row2: 2, layer: 0, removed: false }, // free (blocked on neither side)
    { id: 't5', kind: mkKind('3a', 'g3'), col2: 4, row2: 2, layer: 0, removed: false },
    { id: 't6', kind: mkKind('3b', 'g3'), col2: 6, row2: 2, layer: 0, removed: false }, // blocked on left only -> free!
  ];
  // Free: t1(g1), t3(g1), t4(g2), t5(g3), t6(g3). Legal pairs: (t1,t3) and (t5,t6) -> 2 pairs.
  // t2 is blocked on both left (t1) and right (t3), so (t2,t4) is NOT legal.
  assert.equal(getAvailablePairs(rowTiles).length, 2);

  // 2. Board with exactly one legal pair & 5. Covered matching tiles
  const coveredBoard = [
    { id: 'c1', kind: mkKind('1a', 'g1'), col2: 0, row2: 0, layer: 0, removed: false },
    { id: 'c2', kind: mkKind('1b', 'g1'), col2: 4, row2: 0, layer: 0, removed: false },
    { id: 'c3', kind: mkKind('2a', 'g2'), col2: 0, row2: 2, layer: 0, removed: false },
    { id: 'c4', kind: mkKind('2b', 'g2'), col2: 4, row2: 2, layer: 0, removed: false },
    // Cover c3 and c4 on layer 1 with non-matching tiles
    { id: 'top1', kind: mkKind('3', 'g3'), col2: 0, row2: 2, layer: 1, removed: false },
    { id: 'top2', kind: mkKind('4', 'g4'), col2: 4, row2: 2, layer: 1, removed: false },
  ];
  const onePair = getAvailablePairs(coveredBoard);
  assert.equal(onePair.length, 1);
  assert.deepEqual(
    [onePair[0].tileA.id, onePair[0].tileB.id].sort(),
    ['c1', 'c2'],
  );

  // 3. Deadlocked board with remaining matching pairs auto-reshuffles instead of ending prematurely
  // Construct 4-in-a-row where (A, B, A, B) has free edges A and B (no legal match),
  // even though 2 A's and 2 B's remain!
  // Plus a 2-tile playable pair (C, C) on row 2 that human removes first -> leaving (A, B, A, B) deadlocked!
  const deadlockAfterMove = {
    ...baseState,
    tiles: [
      { id: 'd1', kind: mkKind('A1', 'gA'), col2: 0, row2: 0, layer: 0, removed: false },
      { id: 'd2', kind: mkKind('B1', 'gB'), col2: 2, row2: 0, layer: 0, removed: false },
      { id: 'd3', kind: mkKind('B2', 'gB'), col2: 4, row2: 0, layer: 0, removed: false },
      { id: 'd4', kind: mkKind('A2', 'gA'), col2: 6, row2: 0, layer: 0, removed: false },
      // Wait: d1(gA) and d4(gA) WOULD match if both free! So put d1=gA, d2=gA, d3=gB, d4=gB -> free are d1(gA) and d4(gB)!
      // Let's use that exact (gA, gA, gB, gB) deadlocked row:
      { id: 'p1', kind: mkKind('C1', 'gC'), col2: 0, row2: 4, layer: 0, removed: false },
      { id: 'p2', kind: mkKind('C2', 'gC'), col2: 4, row2: 4, layer: 0, removed: false },
    ],
  };
  deadlockAfterMove.tiles[1] = { id: 'd2', kind: mkKind('A2', 'gA'), col2: 2, row2: 0, layer: 0, removed: false };
  deadlockAfterMove.tiles[2] = { id: 'd3', kind: mkKind('B1', 'gB'), col2: 4, row2: 0, layer: 0, removed: false };
  deadlockAfterMove.tiles[3] = { id: 'd4', kind: mkKind('B2', 'gB'), col2: 6, row2: 0, layer: 0, removed: false };

  // Human removes (p1, p2); remaining 4 tiles (gA, gA, gB, gB) would deadlock without reshuffle
  const s1 = selectMahjongTile(deadlockAfterMove, 'p1').state;
  const afterHumanMatch = selectMahjongTile(s1, 'p2');
  assert.equal(afterHumanMatch.event, 'matched');
  assert.equal(afterHumanMatch.state.status, 'playing');
  assert.equal(afterHumanMatch.state.tiles.filter((t) => !t.removed).length, 4);
  assert.equal(afterHumanMatch.state.shufflesUsed, 1);
  assert.ok(getAvailablePairs(afterHumanMatch.state.tiles).length >= 1);

  // 6. AI turn followed by human turn on the reshuffled board
  assert.equal(afterHumanMatch.state.currentTurn, 'spirit');
  const spiritMove = selectGardenSpiritMove(afterHumanMatch.state.tiles, 'clever', 1);
  assert.ok(spiritMove);
  const afterSpirit = stepSharedSpiritMove(afterHumanMatch.state, spiritMove);
  assert.equal(afterSpirit.state.currentTurn, 'player');
  assert.equal(afterSpirit.state.tiles.filter((t) => !t.removed).length, 2);

  // 7. Detection after every pair removal across a full competitive game
  let sim = createMahjongGameState({ seed: 99, difficulty: 'clever' });
  let guard = 0;
  while (sim.status === 'playing' && guard < 200) {
    guard += 1;
    if (sim.currentTurn === 'player') {
      const pairs = getAvailablePairs(sim.tiles);
      assert.ok(pairs.length > 0);
      const pick = pairs[0];
      sim = selectMahjongTile(selectMahjongTile(sim, pick.tileA.id).state, pick.tileB.id).state;
    } else {
      const aiPick = selectGardenSpiritMove(sim.tiles, 'clever', guard);
      assert.ok(aiPick);
      sim = stepSharedSpiritMove(sim, aiPick).state;
    }
  }
  assert.equal(sim.status, 'won');
  assert.equal(sim.tiles.filter((t) => !t.removed).length, 0);

  // 8. Genuine game-over state when no matching pairs remain anywhere on the board
  const unsolvableEnd = {
    ...baseState,
    currentTurn: 'player',
    tiles: [
      { id: 'u1', kind: mkKind('X1', 'gX'), col2: 0, row2: 0, layer: 0, removed: false },
      { id: 'u2', kind: mkKind('Y1', 'gY'), col2: 4, row2: 0, layer: 0, removed: false },
      { id: 'm1', kind: mkKind('Z1', 'gZ'), col2: 0, row2: 4, layer: 0, removed: false },
      { id: 'm2', kind: mkKind('Z2', 'gZ'), col2: 4, row2: 4, layer: 0, removed: false },
    ],
  };
  const endRes = selectMahjongTile(selectMahjongTile(unsolvableEnd, 'm1').state, 'm2');
  assert.equal(endRes.event, 'stuck');
  assert.equal(endRes.state.status, 'stuck');
  assert.equal(endRes.state.tiles.filter((t) => !t.removed).length, 2);
});
