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
  createInitialGardenSpiritState,
  createMahjongGameState,
  createPracticeGameState,
  createTraditional144TileSet,
  determineMahjongWinner,
  diagnosePracticeSelectionIssue,
  evaluateMahjongMoveScore,
  getAvailablePairs,
  getGardenSpiritMoveIntervalMs,
  isTileFree,
  selectGardenSpiritMove,
  selectMahjongTile,
  shuffleRemainingMahjongTiles,
  stepGardenSpiritAi,
  undoMahjongMove,
} from '../src/features/mahjong/mahjongEngine.ts';
import {
  MAHJONG_COMPANION_SIZE,
  computeMahjongBubbleLayout,
  computeMahjongCompanionZones,
  createMahjongAnchoredActor,
  didPlayerBeatSpirit,
  getSpiritTurnDurations,
  pickSpiritMoveReactionKey,
  planMahjongCompanionStep,
} from '../src/features/mahjong/mahjongCompanion.ts';
import {
  TUTORIAL_STEPS,
  advanceTutorialStep,
  createInitialTutorialProgress,
  createTutorialGameState,
  evaluateTutorialEvent,
} from '../src/features/mahjong/mahjongTutorial.ts';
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
    score: 0,
    moves: 0,
    comboStreak: 0,
    status: 'playing',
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

test('Garden Spirit AI selects only legal free pairs and scales pace across difficulties', () => {
  const initial = createMahjongGameState({ seed: 202612, difficulty: 'master' });
  let spirit = createInitialGardenSpiritState(initial.tiles, 'master');

  assert.ok(
    getGardenSpiritMoveIntervalMs('gentle') > getGardenSpiritMoveIntervalMs('clever') &&
      getGardenSpiritMoveIntervalMs('clever') > getGardenSpiritMoveIntervalMs('master'),
  );

  for (let step = 0; step < 5; step += 1) {
    const chosen = selectGardenSpiritMove(spirit.tiles, 'master', step);
    assert.ok(chosen, `Spirit should find a legal move on step ${step}`);
    assert.equal(isTileFree(chosen.tileA, spirit.tiles), true);
    assert.equal(isTileFree(chosen.tileB, spirit.tiles), true);
    assert.equal(canTilesMatch(chosen.tileA.kind, chosen.tileB.kind), true);
    spirit = stepGardenSpiritAi(spirit, (step + 1) * 2);
  }
  assert.equal(spirit.moves, 5);
  assert.ok(spirit.score >= 500);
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

test('Garden Spirit turn system, win condition, and scoreboard labels are clear and contextual', () => {
  // Turn durations respect difficulty and reduced motion
  assert.ok(getSpiritTurnDurations('gentle', false).thinkingMs > getSpiritTurnDurations('master', false).thinkingMs);
  assert.equal(getSpiritTurnDurations('clever', true).thinkingMs, 140);

  // Win condition: beat Spirit if Spirit hasn't finished OR playerScore >= spiritScore
  assert.equal(didPlayerBeatSpirit(100, 9999, false), true);
  assert.equal(didPlayerBeatSpirit(2000, 2000, true), true);
  assert.equal(didPlayerBeatSpirit(1800, 2200, true), false);

  // Contextual Sol reactions
  assert.equal(
    pickSpiritMoveReactionKey({
      playerScore: 200,
      spiritScore: 100,
      spiritMoves: 1,
      spiritRemaining: 142,
      spiritCompleted: false,
      spiritStuck: false,
    }),
    'mahjong.reactions.spiritMatched',
  );
  assert.equal(
    pickSpiritMoveReactionKey({
      playerScore: 200,
      spiritScore: 400,
      spiritMoves: 3,
      spiritRemaining: 100,
      spiritCompleted: false,
      spiritStuck: false,
    }),
    'mahjong.reactions.spiritCatchUp',
  );
  assert.equal(
    pickSpiritMoveReactionKey({
      playerScore: 500,
      spiritScore: 300,
      spiritMoves: 54,
      spiritRemaining: 30,
      spiritCompleted: false,
      spiritStuck: false,
    }),
    'mahjong.reactions.spiritCloser',
  );
  assert.equal(
    pickSpiritMoveReactionKey({
      playerScore: 500,
      spiritScore: 900,
      spiritMoves: 72,
      spiritRemaining: 0,
      spiritCompleted: true,
      spiritStuck: false,
    }),
    'mahjong.reactions.spiritCompletedBoard',
  );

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

  // 2. Player and AI use identical scoring calculations on the same move
  const stdGame = createMahjongGameState({ seed: 1234, difficulty: 'clever' });
  const aiInitial = createInitialGardenSpiritState(stdGame.tiles, 'clever');
  const aiAfter = stepGardenSpiritAi(aiInitial, 5);
  assert.ok(aiAfter.lastMatchedTileIds);
  const [aiA, aiB] = aiAfter.lastMatchedTileIds;
  const pMove1 = selectMahjongTile(stdGame, aiA).state;
  const pMove2 = selectMahjongTile(pMove1, aiB).state;
  assert.equal(pMove2.score, aiAfter.score);
  assert.deepEqual(pMove2.scoreBreakdown, aiAfter.scoreBreakdown);
  assert.equal(pMove2.moves, aiAfter.moves);

  // 3. 4-tier winner determination rules
  const allRemoved = stdGame.tiles.map((t) => ({ ...t, removed: true }));
  const halfRemoved = stdGame.tiles.map((t, i) => ({ ...t, removed: i < 40 }));
  const quarterRemoved = stdGame.tiles.map((t, i) => ({ ...t, removed: i < 20 }));

  assert.equal(
    determineMahjongWinner({
      playerTiles: allRemoved,
      spiritTiles: halfRemoved,
      playerScore: 1000,
      spiritScore: 9999,
      playerCompleted: true,
      spiritCompleted: false,
    }).winner,
    'player',
  );
  assert.equal(
    determineMahjongWinner({
      playerTiles: halfRemoved,
      spiritTiles: allRemoved,
      playerScore: 9999,
      spiritScore: 1000,
      playerCompleted: false,
      spiritCompleted: true,
    }).winner,
    'spirit',
  );
  assert.equal(
    determineMahjongWinner({
      playerTiles: halfRemoved,
      spiritTiles: quarterRemoved,
      playerScore: 500,
      spiritScore: 900,
      playerCompleted: false,
      spiritCompleted: false,
    }).reason,
    'more_tiles',
  );
  assert.equal(
    determineMahjongWinner({
      playerTiles: halfRemoved,
      spiritTiles: halfRemoved,
      playerScore: 2400,
      spiritScore: 2100,
      playerCompleted: false,
      spiritCompleted: false,
    }).reason,
    'higher_score',
  );
  assert.equal(
    determineMahjongWinner({
      playerTiles: halfRemoved,
      spiritTiles: halfRemoved,
      playerScore: 2400,
      spiritScore: 2400,
      playerCompleted: false,
      spiritCompleted: false,
    }).winner,
    'draw',
  );

  // Verify evaluateMahjongMoveScore export is pure and deterministic
  const evalCheck = evaluateMahjongMoveScore(stdGame.tiles, pMove2.tiles, stdGame.tiles.find((t) => t.id === aiA), []);
  assert.equal(evalCheck.breakdown.total, pMove2.score);
});
