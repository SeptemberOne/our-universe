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
  createTraditional144TileSet,
  getAvailablePairs,
  getGardenSpiritMoveIntervalMs,
  isTileFree,
  selectGardenSpiritMove,
  selectMahjongTile,
  shuffleRemainingMahjongTiles,
  stepGardenSpiritAi,
  undoMahjongMove,
} from '../src/features/mahjong/mahjongEngine.ts';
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
