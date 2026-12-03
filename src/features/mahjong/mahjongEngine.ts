import type {
  MahjongBaseMatchReason,
  MahjongBoardTile,
  MahjongDifficulty,
  MahjongDragon,
  MahjongFlower,
  MahjongGameState,
  MahjongMoveScoreBreakdown,
  MahjongPair,
  MahjongScoreBreakdownTotals,
  MahjongSeason,
  MahjongSpiritProgress,
  MahjongTileKind,
  MahjongTurnOwner,
  MahjongWind,
  MahjongWinnerResult,
} from './types';

export const EMPTY_SCORE_BREAKDOWN: MahjongScoreBreakdownTotals = {
  basePoints: 0,
  revealBonuses: 0,
  unlockBonuses: 0,
  finalPairBonus: 0,
};

export const EMPTY_SPIRIT_PROGRESS: MahjongSpiritProgress = {
  score: 0,
  scoreBreakdown: EMPTY_SCORE_BREAKDOWN,
  lastMoveBreakdown: null,
  moves: 0,
  lastMatchedTileIds: null,
};

export interface TurtleSlot {
  readonly col2: number;
  readonly row2: number;
  readonly layer: number;
}

/**
 * Deterministic Mulberry32 PRNG for reproducible deals and unit testing.
 */
export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffleWithRng<T>(items: readonly T[], rng: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i] as T;
    copy[i] = copy[j] as T;
    copy[j] = tmp;
  }
  return copy;
}

/**
 * Builds the traditional 144-tile Mahjong Solitaire set:
 * - 36 Circle tiles (1-9 x 4)
 * - 36 Bamboo tiles (1-9 x 4)
 * - 36 Character tiles (1-9 x 4)
 * - 16 Wind tiles (4 winds x 4)
 * - 12 Dragon tiles (3 dragons x 4)
 * - 4 Flower tiles (Plum, Orchid, Chrysanthemum, Bamboo)
 * - 4 Season tiles (Spring, Summer, Autumn, Winter)
 */
export function createTraditional144TileSet(): MahjongTileKind[] {
  const tiles: MahjongTileKind[] = [];

  for (const suit of ['circle', 'bamboo', 'character'] as const) {
    for (let rank = 1; rank <= 9; rank += 1) {
      const kindId = `${suit}_${rank}`;
      for (let copy = 0; copy < 4; copy += 1) {
        tiles.push({ kindId, suit, rank, matchGroup: kindId });
      }
    }
  }

  for (const wind of ['east', 'south', 'west', 'north'] as readonly MahjongWind[]) {
    const kindId = `wind_${wind}`;
    for (let copy = 0; copy < 4; copy += 1) {
      tiles.push({ kindId, suit: 'wind', wind, matchGroup: kindId });
    }
  }

  for (const dragon of ['red', 'green', 'white'] as readonly MahjongDragon[]) {
    const kindId = `dragon_${dragon}`;
    for (let copy = 0; copy < 4; copy += 1) {
      tiles.push({ kindId, suit: 'dragon', dragon, matchGroup: kindId });
    }
  }

  for (const flower of ['plum', 'orchid', 'chrysanthemum', 'bamboo_flower'] as readonly MahjongFlower[]) {
    tiles.push({
      kindId: `flower_${flower}`,
      suit: 'flower',
      flower,
      matchGroup: 'flower',
    });
  }

  for (const season of ['spring', 'summer', 'autumn', 'winter'] as readonly MahjongSeason[]) {
    tiles.push({
      kindId: `season_${season}`,
      suit: 'season',
      season,
      matchGroup: 'season',
    });
  }

  return tiles;
}

/**
 * Traditional 4-layer Turtle formation (144 positions in half-grid units where 1 tile = 2x2):
 * - Layer 0: 87 tiles (rows of 12, 8, 10, 12, 12, 10, 8, 12 + left/right wing ears)
 * - Layer 1: 36 tiles (6x6)
 * - Layer 2: 16 tiles (4x4)
 * - Layer 3: 4 tiles (2x2)
 * - Layer 4: 1 apex tile centered over Layer 3
 */
export function buildTurtleLayoutSlots(): TurtleSlot[] {
  const slots: TurtleSlot[] = [];

  // Layer 0 main rows (84 tiles)
  const layer0Rows: readonly { row2: number; startCol2: number; count: number }[] = [
    { row2: 0, startCol2: 2, count: 12 },
    { row2: 2, startCol2: 6, count: 8 },
    { row2: 4, startCol2: 4, count: 10 },
    { row2: 6, startCol2: 2, count: 12 },
    { row2: 8, startCol2: 2, count: 12 },
    { row2: 10, startCol2: 4, count: 10 },
    { row2: 12, startCol2: 6, count: 8 },
    { row2: 14, startCol2: 2, count: 12 },
  ];

  for (const row of layer0Rows) {
    for (let i = 0; i < row.count; i += 1) {
      slots.push({ col2: row.startCol2 + i * 2, row2: row.row2, layer: 0 });
    }
  }

  // Layer 0 wing ears (3 tiles -> 87 total on layer 0)
  slots.push({ col2: 0, row2: 7, layer: 0 });
  slots.push({ col2: 26, row2: 7, layer: 0 });
  slots.push({ col2: 28, row2: 7, layer: 0 });

  // Layer 1: 6x6 (36 tiles)
  for (let r = 0; r < 6; r += 1) {
    for (let c = 0; c < 6; c += 1) {
      slots.push({ col2: 8 + c * 2, row2: 2 + r * 2, layer: 1 });
    }
  }

  // Layer 2: 4x4 (16 tiles)
  for (let r = 0; r < 4; r += 1) {
    for (let c = 0; c < 4; c += 1) {
      slots.push({ col2: 10 + c * 2, row2: 4 + r * 2, layer: 2 });
    }
  }

  // Layer 3: 2x2 (4 tiles)
  for (let r = 0; r < 2; r += 1) {
    for (let c = 0; c < 2; c += 1) {
      slots.push({ col2: 12 + c * 2, row2: 6 + r * 2, layer: 3 });
    }
  }

  // Layer 4: 1 apex tile centered over Layer 3
  slots.push({ col2: 13, row2: 7, layer: 4 });

  return slots;
}

export function isTileBlockedAbove(
  tile: MahjongBoardTile,
  activeTiles: readonly MahjongBoardTile[],
): boolean {
  for (const other of activeTiles) {
    if (other.removed || other.id === tile.id) {
      continue;
    }
    if (
      other.layer > tile.layer &&
      Math.abs(other.col2 - tile.col2) < 2 &&
      Math.abs(other.row2 - tile.row2) < 2
    ) {
      return true;
    }
  }
  return false;
}

export function isTileFree(
  tile: MahjongBoardTile,
  activeTiles: readonly MahjongBoardTile[],
): boolean {
  if (tile.removed) {
    return false;
  }
  if (isTileBlockedAbove(tile, activeTiles)) {
    return false;
  }

  let leftBlocked = false;
  let rightBlocked = false;

  for (const other of activeTiles) {
    if (other.removed || other.id === tile.id || other.layer !== tile.layer) {
      continue;
    }
    if (Math.abs(other.row2 - tile.row2) < 2) {
      if (other.col2 === tile.col2 - 2) {
        leftBlocked = true;
      } else if (other.col2 === tile.col2 + 2) {
        rightBlocked = true;
      }
      if (leftBlocked && rightBlocked) {
        return false;
      }
    }
  }

  return true;
}

export function canTilesMatch(a: MahjongTileKind, b: MahjongTileKind): boolean {
  return a.matchGroup === b.matchGroup;
}

export function getFreeTiles(tiles: readonly MahjongBoardTile[]): MahjongBoardTile[] {
  const active = tiles.filter((t) => !t.removed);
  return active.filter((t) => isTileFree(t, active));
}

export function getAvailablePairs(tiles: readonly MahjongBoardTile[]): MahjongPair[] {
  const free = getFreeTiles(tiles);
  const byGroup = new Map<string, MahjongBoardTile[]>();

  for (const tile of free) {
    const bucket = byGroup.get(tile.kind.matchGroup);
    if (bucket) {
      bucket.push(tile);
    } else {
      byGroup.set(tile.kind.matchGroup, [tile]);
    }
  }

  const pairs: MahjongPair[] = [];
  for (const groupTiles of byGroup.values()) {
    for (let i = 0; i < groupTiles.length; i += 1) {
      for (let j = i + 1; j < groupTiles.length; j += 1) {
        const tileA = groupTiles[i];
        const tileB = groupTiles[j];
        if (tileA && tileB) {
          pairs.push({ tileA, tileB });
        }
      }
    }
  }

  return pairs;
}

function buildPairedKinds(rng: () => number): [MahjongTileKind, MahjongTileKind][] {
  const all = createTraditional144TileSet();
  const byGroup = new Map<string, MahjongTileKind[]>();
  for (const kind of all) {
    const list = byGroup.get(kind.matchGroup);
    if (list) {
      list.push(kind);
    } else {
      byGroup.set(kind.matchGroup, [kind]);
    }
  }

  const pairs: [MahjongTileKind, MahjongTileKind][] = [];
  for (const group of byGroup.values()) {
    const shuffled = shuffleWithRng(group, rng);
    for (let i = 0; i + 1 < shuffled.length; i += 2) {
      const first = shuffled[i];
      const second = shuffled[i + 1];
      if (first && second) {
        pairs.push([first, second]);
      }
    }
  }

  return shuffleWithRng(pairs, rng);
}

/**
 * Generates a guaranteed-solvable 144-tile Turtle deal by reverse-peeling free pairs
 * from the full Turtle geometry and assigning matched pairs to each peeled slot pair.
 */
export function dealSolvableTurtleBoard(seed: number): MahjongBoardTile[] {
  const rng = createSeededRng(seed);
  const slots = buildTurtleLayoutSlots();

  // Build dummy active board of all 144 slots and peel free pairs in reverse.
  const dummyKind: MahjongTileKind = { kindId: 'dummy', suit: 'circle', rank: 1, matchGroup: 'dummy' };

  for (let attempt = 0; attempt < 16; attempt += 1) {
    const simBoard: MahjongBoardTile[] = slots.map((slot, idx) => ({
      id: `t-${idx}`,
      kind: dummyKind,
      col2: slot.col2,
      row2: slot.row2,
      layer: slot.layer,
      removed: false,
    }));

    const slotPairs: [number, number][] = [];
    let failed = false;

    while (slotPairs.length < 72) {
      const free = getFreeTiles(simBoard);
      if (free.length < 2) {
        failed = true;
        break;
      }
      const idxA = Math.floor(rng() * free.length);
      let idxB = Math.floor(rng() * (free.length - 1));
      if (idxB >= idxA) {
        idxB += 1;
      }
      const pickA = free[idxA];
      const pickB = free[idxB];
      if (!pickA || !pickB) {
        failed = true;
        break;
      }
      const numA = Number(pickA.id.slice(2));
      const numB = Number(pickB.id.slice(2));
      simBoard[numA] = { ...pickA, removed: true };
      simBoard[numB] = { ...pickB, removed: true };
      slotPairs.push([numA, numB]);
    }

    if (!failed) {
      const pairedKinds = buildPairedKinds(rng);
      const assigned: MahjongBoardTile[] = slots.map((slot, idx) => ({
        id: `tile-${idx}`,
        kind: dummyKind,
        col2: slot.col2,
        row2: slot.row2,
        layer: slot.layer,
        removed: false,
      }));

      for (let i = 0; i < slotPairs.length; i += 1) {
        const sp = slotPairs[i];
        const kp = pairedKinds[i];
        if (!sp || !kp) {
          continue;
        }
        const [slotA, slotB] = sp;
        const [kindA, kindB] = kp;
        const baseA = assigned[slotA];
        const baseB = assigned[slotB];
        if (baseA && baseB) {
          assigned[slotA] = { ...baseA, kind: kindA };
          assigned[slotB] = { ...baseB, kind: kindB };
        }
      }

      if (getAvailablePairs(assigned).length > 0) {
        return assigned;
      }
    }
  }

  // Deterministic fallback shuffle if reverse-peeling hits a rare corner case
  const kinds = shuffleWithRng(createTraditional144TileSet(), rng);
  return slots.map((slot, idx) => ({
    id: `tile-${idx}`,
    kind: kinds[idx] ?? dummyKind,
    col2: slot.col2,
    row2: slot.row2,
    layer: slot.layer,
    removed: false,
  }));
}

export function createMahjongGameState(input: {
  readonly seed: number;
  readonly difficulty: MahjongDifficulty;
}): MahjongGameState {
  const tiles = dealSolvableTurtleBoard(input.seed);
  const available = getAvailablePairs(tiles);

  return {
    seed: input.seed,
    difficulty: input.difficulty,
    tiles,
    selectedTileId: null,
    currentTurn: 'player',
    competitiveMode: true,
    score: 0,
    scoreBreakdown: EMPTY_SCORE_BREAKDOWN,
    lastMoveBreakdown: null,
    discoveredTileIds: [],
    moves: 0,
    comboStreak: 0,
    spirit: EMPTY_SPIRIT_PROGRESS,
    status: available.length > 0 ? 'playing' : 'stuck',
    winner: null,
    winReason: null,
    undoStack: [],
    hintPairIds: null,
    hintsUsed: 0,
    shufflesUsed: 0,
  };
}

function pairCanonicalKey(pair: MahjongPair): string {
  return pair.tileA.id < pair.tileB.id
    ? `${pair.tileA.id}|${pair.tileB.id}`
    : `${pair.tileB.id}|${pair.tileA.id}`;
}

export interface EvaluatedMoveScore {
  readonly breakdown: MahjongMoveScoreBreakdown;
  readonly nextDiscoveredTileIds: readonly string[];
}

/**
 * Deterministic, transparent scoring shared identically by the player and Garden Spirit:
 * - Ordinary pair: +100
 * - Flower / Season pair: +150
 * - Reveal previously covered tile(s): +50 (once per tile, never duplicated)
 * - Unlock 2+ new available pairs: +25
 * - Clear the final pair: +200
 */
export function evaluateMahjongMoveScore(
  tilesBefore: readonly MahjongBoardTile[],
  tilesAfter: readonly MahjongBoardTile[],
  tileA: MahjongBoardTile,
  discoveredTileIds: readonly string[] = [],
): EvaluatedMoveScore {
  const baseReason: MahjongBaseMatchReason =
    tileA.kind.suit === 'flower'
      ? 'flower_pair'
      : tileA.kind.suit === 'season'
        ? 'season_pair'
        : 'pair';
  const basePoints = baseReason === 'pair' ? 100 : 150;

  const activeBefore = tilesBefore.filter((t) => !t.removed);
  const activeAfter = tilesAfter.filter((t) => !t.removed);
  const discoveredSet = new Set(discoveredTileIds);
  const newlyDiscovered: string[] = [];

  for (const tile of activeAfter) {
    if (
      !discoveredSet.has(tile.id) &&
      isTileBlockedAbove(tile, activeBefore) &&
      !isTileBlockedAbove(tile, activeAfter)
    ) {
      newlyDiscovered.push(tile.id);
    }
  }

  const revealBonus = newlyDiscovered.length > 0 ? 50 : 0;
  const nextDiscoveredTileIds =
    newlyDiscovered.length > 0
      ? [...discoveredTileIds, ...newlyDiscovered]
      : discoveredTileIds;

  const beforePairKeys = new Set(getAvailablePairs(tilesBefore).map(pairCanonicalKey));
  const afterPairs = getAvailablePairs(tilesAfter);
  let unlockedPairsCount = 0;
  for (const pair of afterPairs) {
    if (!beforePairKeys.has(pairCanonicalKey(pair))) {
      unlockedPairsCount += 1;
    }
  }
  const unlockBonus = unlockedPairsCount >= 2 ? 25 : 0;

  const finalPairBonus = activeAfter.length === 0 ? 200 : 0;
  const total = basePoints + revealBonus + unlockBonus + finalPairBonus;

  return {
    breakdown: {
      total,
      basePoints,
      baseReason,
      revealBonus,
      revealedCount: newlyDiscovered.length,
      unlockBonus,
      unlockedPairsCount,
      finalPairBonus,
    },
    nextDiscoveredTileIds,
  };
}

function addBreakdownTotals(
  totals: MahjongScoreBreakdownTotals = EMPTY_SCORE_BREAKDOWN,
  move: MahjongMoveScoreBreakdown,
): MahjongScoreBreakdownTotals {
  return {
    basePoints: totals.basePoints + move.basePoints,
    revealBonuses: totals.revealBonuses + move.revealBonus,
    unlockBonuses: totals.unlockBonuses + move.unlockBonus,
    finalPairBonus: totals.finalPairBonus + move.finalPairBonus,
  };
}

function subtractBreakdownTotals(
  totals: MahjongScoreBreakdownTotals = EMPTY_SCORE_BREAKDOWN,
  move?: MahjongMoveScoreBreakdown,
): MahjongScoreBreakdownTotals {
  if (!move) {
    return totals;
  }
  return {
    basePoints: Math.max(0, totals.basePoints - move.basePoints),
    revealBonuses: Math.max(0, totals.revealBonuses - move.revealBonus),
    unlockBonuses: Math.max(0, totals.unlockBonuses - move.unlockBonus),
    finalPairBonus: Math.max(0, totals.finalPairBonus - move.finalPairBonus),
  };
}

/**
 * Legacy-compatible helper returning base + special points for a single tile pair.
 */
export function computeMatchPoints(tileA: MahjongBoardTile): number {
  return tileA.kind.suit === 'flower' || tileA.kind.suit === 'season' ? 150 : 100;
}

export interface TileSelectionOutcome {
  readonly state: MahjongGameState;
  readonly event: 'ignored' | 'selected' | 'deselected' | 'matched' | 'mismatch' | 'won' | 'stuck';
  readonly matchedPair?: readonly [MahjongBoardTile, MahjongBoardTile];
}

export function selectMahjongTile(
  state: MahjongGameState,
  tileId: string,
  options?: { readonly competitiveTurn?: boolean },
): TileSelectionOutcome {
  if (state.status !== 'playing' || state.currentTurn !== 'player') {
    return { state, event: 'ignored' };
  }

  const target = state.tiles.find((t) => t.id === tileId);
  if (!target || target.removed || !isTileFree(target, state.tiles)) {
    return { state, event: 'ignored' };
  }

  if (state.selectedTileId === tileId) {
    return {
      state: { ...state, selectedTileId: null },
      event: 'deselected',
    };
  }

  if (!state.selectedTileId) {
    return {
      state: { ...state, selectedTileId: tileId, hintPairIds: null },
      event: 'selected',
    };
  }

  const first = state.tiles.find((t) => t.id === state.selectedTileId);
  if (!first || first.removed) {
    return {
      state: { ...state, selectedTileId: tileId, hintPairIds: null },
      event: 'selected',
    };
  }

  if (!canTilesMatch(first.kind, target.kind)) {
    // Switch selection cleanly to the newly tapped free tile on mismatch
    return {
      state: { ...state, selectedTileId: tileId, comboStreak: 0, hintPairIds: null },
      event: 'mismatch',
    };
  }

  const nextTiles = state.tiles.map((t) =>
    t.id === first.id || t.id === target.id ? { ...t, removed: true } : t,
  );
  const scored = evaluateMahjongMoveScore(
    state.tiles,
    nextTiles,
    first,
    state.discoveredTileIds ?? [],
  );
  const points = scored.breakdown.total;
  const remainingCount = nextTiles.reduce((acc, t) => acc + (t.removed ? 0 : 1), 0);
  let resolvedTiles: readonly MahjongBoardTile[] = nextTiles;
  let resolvedShufflesUsed = state.shufflesUsed;
  let nextPairs = remainingCount > 0 ? getAvailablePairs(nextTiles) : [];

  if (remainingCount > 0 && nextPairs.length === 0) {
    const reshuffled = shuffleRemainingMahjongTiles(
      { ...state, tiles: nextTiles, status: 'playing' },
      1,
    );
    const reshuffledPairs = getAvailablePairs(reshuffled.tiles);
    if (reshuffledPairs.length > 0) {
      resolvedTiles = reshuffled.tiles;
      resolvedShufflesUsed = reshuffled.shufflesUsed;
      nextPairs = reshuffledPairs;
    }
  }

  const nextStatus =
    remainingCount === 0 ? 'won' : nextPairs.length === 0 ? 'stuck' : 'playing';
  const nextPlayerMoves = state.moves + 1;
  const nextPlayerScore = state.score + points;

  const outcomeWinner =
    nextStatus === 'won'
      ? determineSharedBoardWinner({
          clearedBy: 'player',
          playerPairsRemoved: nextPlayerMoves,
          spiritPairsRemoved: state.spirit.moves,
          playerScore: nextPlayerScore,
          spiritScore: state.spirit.score,
        })
      : nextStatus === 'stuck'
        ? determineSharedBoardWinner({
            clearedBy: null,
            playerPairsRemoved: nextPlayerMoves,
            spiritPairsRemoved: state.spirit.moves,
            playerScore: nextPlayerScore,
            spiritScore: state.spirit.score,
          })
        : null;

  const useTurnAlternation = options?.competitiveTurn ?? state.competitiveMode ?? false;
  const nextTurn: MahjongTurnOwner =
    nextStatus === 'playing' && useTurnAlternation ? 'spirit' : 'player';

  const nextState: MahjongGameState = {
    ...state,
    tiles: resolvedTiles,
    selectedTileId: null,
    currentTurn: nextTurn,
    score: nextPlayerScore,
    scoreBreakdown: addBreakdownTotals(state.scoreBreakdown, scored.breakdown),
    lastMoveBreakdown: scored.breakdown,
    discoveredTileIds: scored.nextDiscoveredTileIds,
    moves: nextPlayerMoves,
    comboStreak: state.comboStreak + 1,
    status: nextStatus,
    winner: outcomeWinner?.winner ?? null,
    winReason: outcomeWinner?.reason ?? null,
    hintPairIds: null,
    shufflesUsed: resolvedShufflesUsed,
    undoStack: [
      ...state.undoStack,
      {
        tileAId: first.id,
        tileBId: target.id,
        pointsEarned: points,
        breakdown: scored.breakdown,
      },
    ],
  };

  return {
    state: nextState,
    event: nextStatus === 'won' ? 'won' : nextStatus === 'stuck' ? 'stuck' : 'matched',
    matchedPair: [first, target],
  };
}

export function undoMahjongMove(state: MahjongGameState): MahjongGameState {
  if (
    state.undoStack.length === 0 ||
    state.status === 'won' ||
    state.status === 'paused' ||
    state.currentTurn !== 'player'
  ) {
    return state;
  }

  const last = state.undoStack[state.undoStack.length - 1];
  if (!last) {
    return state;
  }

  const nextTiles = state.tiles.map((t) =>
    t.id === last.tileAId || t.id === last.tileBId ? { ...t, removed: false } : t,
  );

  return {
    ...state,
    tiles: nextTiles,
    selectedTileId: null,
    currentTurn: 'player',
    score: Math.max(0, state.score - last.pointsEarned),
    scoreBreakdown: subtractBreakdownTotals(state.scoreBreakdown, last.breakdown),
    lastMoveBreakdown: null,
    moves: Math.max(0, state.moves - 1),
    comboStreak: 0,
    status: 'playing',
    winner: null,
    winReason: null,
    hintPairIds: null,
    undoStack: state.undoStack.slice(0, -1),
  };
}

export function shuffleRemainingMahjongTiles(
  state: MahjongGameState,
  seedOffset = 1,
): MahjongGameState {
  if (state.status === 'won' || state.status === 'paused') {
    return state;
  }

  const activeIndices: number[] = [];
  const activeKinds: MahjongTileKind[] = [];
  state.tiles.forEach((tile, idx) => {
    if (!tile.removed) {
      activeIndices.push(idx);
      activeKinds.push(tile.kind);
    }
  });

  if (activeIndices.length < 2) {
    return state;
  }

  const rng = createSeededRng(state.seed + state.shufflesUsed * 97 + seedOffset * 13);
  for (let attempt = 0; attempt < 24; attempt += 1) {
    const shuffled = shuffleWithRng(activeKinds, rng);
    const candidate = [...state.tiles];
    activeIndices.forEach((tileIdx, i) => {
      const existing = candidate[tileIdx];
      const nextKind = shuffled[i];
      if (existing && nextKind) {
        candidate[tileIdx] = { ...existing, kind: nextKind };
      }
    });

    if (getAvailablePairs(candidate).length > 0) {
      return {
        ...state,
        tiles: candidate,
        selectedTileId: null,
        comboStreak: 0,
        status: 'playing',
        hintPairIds: null,
        shufflesUsed: state.shufflesUsed + 1,
      };
    }
  }

  // Deterministic fallback: if matching pairs still exist among remaining tiles
  // and at least 2 free positions exist, swap one matching pair onto free slots
  // without removing any tiles or awarding any points.
  const freeTiles = getFreeTiles(state.tiles);
  if (freeTiles.length >= 2) {
    const countByGroup = new Map<string, number>();
    for (const tile of state.tiles) {
      if (!tile.removed) {
        countByGroup.set(tile.kind.matchGroup, (countByGroup.get(tile.kind.matchGroup) ?? 0) + 1);
      }
    }
    const targetGroup = Array.from(countByGroup.entries()).find(([, count]) => count >= 2)?.[0];
    if (targetGroup) {
      const candidate = [...state.tiles];
      const targetFreeA = freeTiles[0];
      const targetFreeB = freeTiles[freeTiles.length - 1];
      if (targetFreeA && targetFreeB && targetFreeA.id !== targetFreeB.id) {
        const idxFreeA = candidate.findIndex((t) => t.id === targetFreeA.id);
        const idxFreeB = candidate.findIndex((t) => t.id === targetFreeB.id);
        const matchIndices: number[] = [];
        for (let i = 0; i < candidate.length; i += 1) {
          const tile = candidate[i];
          if (tile && !tile.removed && tile.kind.matchGroup === targetGroup) {
            matchIndices.push(i);
            if (matchIndices.length === 2) break;
          }
        }
        const [m0, m1] = matchIndices;
        if (idxFreeA !== -1 && idxFreeB !== -1 && m0 !== undefined && m1 !== undefined) {
          const swapKind = (idx1: number, idx2: number) => {
            if (idx1 === idx2) return;
            const t1 = candidate[idx1];
            const t2 = candidate[idx2];
            if (t1 && t2) {
              candidate[idx1] = { ...t1, kind: t2.kind };
              candidate[idx2] = { ...t2, kind: t1.kind };
            }
          };
          swapKind(idxFreeA, m0);
          const secondMatchIdx = m1 === idxFreeA ? m0 : m1;
          swapKind(idxFreeB, secondMatchIdx);

          if (getAvailablePairs(candidate).length > 0) {
            return {
              ...state,
              tiles: candidate,
              selectedTileId: null,
              comboStreak: 0,
              status: 'playing',
              hintPairIds: null,
              shufflesUsed: state.shufflesUsed + 1,
            };
          }
        }
      }
    }
  }

  return state;
}

export function requestMahjongHint(
  state: MahjongGameState,
  bestPairPicker?: (tiles: readonly MahjongBoardTile[]) => MahjongPair | null,
): MahjongGameState {
  if (state.status !== 'playing') {
    return state;
  }
  const pair = bestPairPicker ? bestPairPicker(state.tiles) : getAvailablePairs(state.tiles)[0] ?? null;
  if (!pair) {
    return { ...state, status: 'stuck', hintPairIds: null };
  }
  return {
    ...state,
    selectedTileId: null,
    hintPairIds: [pair.tileA.id, pair.tileB.id],
    hintsUsed: state.hintsUsed + 1,
  };
}

function applyPairRemoval(
  tiles: readonly MahjongBoardTile[],
  pair: MahjongPair,
): MahjongBoardTile[] {
  return tiles.map((t) =>
    t.id === pair.tileA.id || t.id === pair.tileB.id ? { ...t, removed: true } : t,
  );
}

function evaluateImmediateUnblock(
  tiles: readonly MahjongBoardTile[],
  nextTiles: readonly MahjongBoardTile[],
  pair: MahjongPair,
): { readonly newlyFreed: number; readonly nextPairCount: number; readonly layerWeight: number } {
  const activeBefore = tiles.filter((t) => !t.removed);
  const freeBeforeIds = new Set(getFreeTiles(activeBefore).map((t) => t.id));
  const activeAfter = nextTiles.filter((t) => !t.removed);
  const freeAfter = activeAfter.filter((t) => isTileFree(t, activeAfter));

  let newlyFreed = 0;
  for (const t of freeAfter) {
    if (!freeBeforeIds.has(t.id)) {
      newlyFreed += 1;
    }
  }

  const nextPairs = getAvailablePairs(nextTiles);
  const layerWeight = pair.tileA.layer * 2.2 + pair.tileB.layer * 2.2;

  return {
    newlyFreed,
    nextPairCount: nextPairs.length,
    layerWeight,
  };
}

function scorePairMaster(tiles: readonly MahjongBoardTile[], pair: MahjongPair): number {
  const afterMove1 = applyPairRemoval(tiles, pair);
  const eval1 = evaluateImmediateUnblock(tiles, afterMove1, pair);
  const nextPairs = getAvailablePairs(afterMove1);
  const trappedPenalty =
    nextPairs.length === 0 && afterMove1.some((t) => !t.removed) ? 500 : 0;

  let bestFollowupScore = 0;
  for (const followPair of nextPairs.slice(0, 6)) {
    const afterMove2 = applyPairRemoval(afterMove1, followPair);
    const eval2 = evaluateImmediateUnblock(afterMove1, afterMove2, followPair);
    const s = eval2.nextPairCount * 2.4 + eval2.newlyFreed * 3.5 + eval2.layerWeight;
    if (s > bestFollowupScore) {
      bestFollowupScore = s;
    }
  }

  return (
    eval1.newlyFreed * 5.0 +
    eval1.nextPairCount * 3.2 +
    eval1.layerWeight * 1.4 +
    bestFollowupScore * 0.45 -
    trappedPenalty
  );
}

function scorePairClever(tiles: readonly MahjongBoardTile[], pair: MahjongPair): number {
  const afterMove = applyPairRemoval(tiles, pair);
  const eval1 = evaluateImmediateUnblock(tiles, afterMove, pair);
  const deadEndPenalty =
    eval1.nextPairCount === 0 && afterMove.some((t) => !t.removed) ? 350 : 0;

  return (
    eval1.newlyFreed * 4.0 +
    eval1.nextPairCount * 2.4 +
    eval1.layerWeight -
    deadEndPenalty
  );
}

export function selectGardenSpiritMove(
  tiles: readonly MahjongBoardTile[],
  difficulty: MahjongDifficulty,
  moveSeed = 0,
): MahjongPair | null {
  const available = getAvailablePairs(tiles);
  if (available.length === 0) {
    return null;
  }

  if (difficulty === 'gentle') {
    const scored = available.map((pair) => {
      const nextTiles = applyPairRemoval(tiles, pair);
      const ev = evaluateImmediateUnblock(tiles, nextTiles, pair);
      return { pair, score: ev.newlyFreed * 2 + ev.layerWeight * 0.5 };
    });
    scored.sort((a, b) => b.score - a.score);
    const topPool = scored.slice(0, Math.min(3, scored.length));
    const idx = Math.abs(moveSeed) % topPool.length;
    return topPool[idx]?.pair ?? available[0] ?? null;
  }

  let bestPair = available[0] ?? null;
  let bestScore = -Infinity;

  for (const pair of available) {
    const score =
      difficulty === 'master'
        ? scorePairMaster(tiles, pair)
        : scorePairClever(tiles, pair);
    if (score > bestScore) {
      bestScore = score;
      bestPair = pair;
    }
  }

  return bestPair;
}

export interface SpiritMoveOutcome {
  readonly state: MahjongGameState;
  readonly event: 'ignored' | 'matched' | 'won' | 'stuck';
  readonly matchedPair?: readonly [MahjongBoardTile, MahjongBoardTile];
}

/**
 * Executes Garden Spirit's move on the ONE shared Mahjong board.
 * Validates both tile IDs against the current board state so stale, blocked,
 * or already-removed tiles can never be matched.
 */
export function stepSharedSpiritMove(
  state: MahjongGameState,
  chosenPair?: MahjongPair | null,
): SpiritMoveOutcome {
  if (state.status !== 'playing' || state.currentTurn !== 'spirit') {
    return { state, event: 'ignored' };
  }

  const candidate =
    chosenPair ?? selectGardenSpiritMove(state.tiles, state.difficulty, state.spirit.moves);

  if (!candidate) {
    const stuckWinner = determineSharedBoardWinner({
      clearedBy: null,
      playerPairsRemoved: state.moves,
      spiritPairsRemoved: state.spirit.moves,
      playerScore: state.score,
      spiritScore: state.spirit.score,
    });
    return {
      state: {
        ...state,
        status: 'stuck',
        winner: stuckWinner.winner,
        winReason: stuckWinner.reason,
        selectedTileId: null,
      },
      event: 'stuck',
    };
  }

  const tileA = state.tiles.find((t) => t.id === candidate.tileA.id);
  const tileB = state.tiles.find((t) => t.id === candidate.tileB.id);
  if (
    !tileA ||
    !tileB ||
    tileA.id === tileB.id ||
    tileA.removed ||
    tileB.removed ||
    !isTileFree(tileA, state.tiles) ||
    !isTileFree(tileB, state.tiles) ||
    !canTilesMatch(tileA.kind, tileB.kind)
  ) {
    return { state, event: 'ignored' };
  }

  const nextTiles = state.tiles.map((t) =>
    t.id === tileA.id || t.id === tileB.id ? { ...t, removed: true } : t,
  );
  const scored = evaluateMahjongMoveScore(
    state.tiles,
    nextTiles,
    tileA,
    state.discoveredTileIds ?? [],
  );
  const remainingCount = nextTiles.reduce((acc, t) => acc + (t.removed ? 0 : 1), 0);
  let resolvedTiles: readonly MahjongBoardTile[] = nextTiles;
  let resolvedShufflesUsed = state.shufflesUsed;
  let nextAvailable = remainingCount > 0 ? getAvailablePairs(nextTiles) : [];

  if (remainingCount > 0 && nextAvailable.length === 0) {
    const reshuffled = shuffleRemainingMahjongTiles(
      { ...state, tiles: nextTiles, status: 'playing' },
      1,
    );
    const reshuffledPairs = getAvailablePairs(reshuffled.tiles);
    if (reshuffledPairs.length > 0) {
      resolvedTiles = reshuffled.tiles;
      resolvedShufflesUsed = reshuffled.shufflesUsed;
      nextAvailable = reshuffledPairs;
    }
  }

  const nextStatus =
    remainingCount === 0 ? 'won' : nextAvailable.length === 0 ? 'stuck' : 'playing';

  const nextSpiritMoves = state.spirit.moves + 1;
  const nextSpiritScore = state.spirit.score + scored.breakdown.total;

  const outcomeWinner =
    nextStatus === 'won'
      ? determineSharedBoardWinner({
          clearedBy: 'spirit',
          playerPairsRemoved: state.moves,
          spiritPairsRemoved: nextSpiritMoves,
          playerScore: state.score,
          spiritScore: nextSpiritScore,
        })
      : nextStatus === 'stuck'
        ? determineSharedBoardWinner({
            clearedBy: null,
            playerPairsRemoved: state.moves,
            spiritPairsRemoved: nextSpiritMoves,
            playerScore: state.score,
            spiritScore: nextSpiritScore,
          })
        : null;

  const nextState: MahjongGameState = {
    ...state,
    tiles: resolvedTiles,
    selectedTileId: null,
    currentTurn: nextStatus === 'playing' ? 'player' : 'spirit',
    discoveredTileIds: scored.nextDiscoveredTileIds,
    hintPairIds: null,
    shufflesUsed: resolvedShufflesUsed,
    status: nextStatus,
    winner: outcomeWinner?.winner ?? null,
    winReason: outcomeWinner?.reason ?? null,
    spirit: {
      score: nextSpiritScore,
      scoreBreakdown: addBreakdownTotals(state.spirit.scoreBreakdown, scored.breakdown),
      lastMoveBreakdown: scored.breakdown,
      moves: nextSpiritMoves,
      lastMatchedTileIds: [tileA.id, tileB.id],
    },
  };

  return {
    state: nextState,
    event: nextStatus === 'won' ? 'won' : nextStatus === 'stuck' ? 'stuck' : 'matched',
    matchedPair: [tileA, tileB],
  };
}

/**
 * Shared-board competitive winner rules:
 * 1. The player who clears the final pair on the shared board wins.
 * 2. If the shared board becomes stuck, the player with more pairs removed wins.
 * 3. If pairs removed are equal, the higher score wins.
 * 4. If both pairs and scores are equal, the match is a draw.
 */
export function determineSharedBoardWinner(input: {
  readonly clearedBy: MahjongTurnOwner | null;
  readonly playerPairsRemoved: number;
  readonly spiritPairsRemoved: number;
  readonly playerScore: number;
  readonly spiritScore: number;
}): MahjongWinnerResult {
  const playerTilesRemoved = input.playerPairsRemoved * 2;
  const spiritTilesRemoved = input.spiritPairsRemoved * 2;

  if (input.clearedBy === 'player' || input.clearedBy === 'spirit') {
    return {
      winner: input.clearedBy,
      reason: 'cleared_first',
      playerPairsRemoved: input.playerPairsRemoved,
      spiritPairsRemoved: input.spiritPairsRemoved,
      playerTilesRemoved,
      spiritTilesRemoved,
    };
  }

  if (input.playerPairsRemoved !== input.spiritPairsRemoved) {
    return {
      winner: input.playerPairsRemoved > input.spiritPairsRemoved ? 'player' : 'spirit',
      reason: 'more_pairs',
      playerPairsRemoved: input.playerPairsRemoved,
      spiritPairsRemoved: input.spiritPairsRemoved,
      playerTilesRemoved,
      spiritTilesRemoved,
    };
  }

  if (input.playerScore !== input.spiritScore) {
    return {
      winner: input.playerScore > input.spiritScore ? 'player' : 'spirit',
      reason: 'higher_score',
      playerPairsRemoved: input.playerPairsRemoved,
      spiritPairsRemoved: input.spiritPairsRemoved,
      playerTilesRemoved,
      spiritTilesRemoved,
    };
  }

  return {
    winner: 'draw',
    reason: 'draw',
    playerPairsRemoved: input.playerPairsRemoved,
    spiritPairsRemoved: input.spiritPairsRemoved,
    playerTilesRemoved,
    spiritTilesRemoved,
  };
}

export function chooseHintPairForDifficulty(
  tiles: readonly MahjongBoardTile[],
  difficulty: MahjongDifficulty,
): MahjongPair | null {
  return selectGardenSpiritMove(tiles, difficulty === 'gentle' ? 'clever' : difficulty);
}

interface PracticeSlot {
  readonly col2: number;
  readonly row2: number;
  readonly layer: number;
}

const PRACTICE_SLOTS: readonly PracticeSlot[] = [
  // Layer 0 (12 tiles: 3 rows x 4 cols)
  { col2: 2, row2: 0, layer: 0 },
  { col2: 4, row2: 0, layer: 0 },
  { col2: 6, row2: 0, layer: 0 },
  { col2: 8, row2: 0, layer: 0 },
  { col2: 2, row2: 2, layer: 0 },
  { col2: 4, row2: 2, layer: 0 },
  { col2: 6, row2: 2, layer: 0 },
  { col2: 8, row2: 2, layer: 0 },
  { col2: 2, row2: 4, layer: 0 },
  { col2: 4, row2: 4, layer: 0 },
  { col2: 6, row2: 4, layer: 0 },
  { col2: 8, row2: 4, layer: 0 },
  // Layer 1 (6 tiles: central 3x2)
  { col2: 3, row2: 1, layer: 1 },
  { col2: 5, row2: 1, layer: 1 },
  { col2: 7, row2: 1, layer: 1 },
  { col2: 3, row2: 3, layer: 1 },
  { col2: 5, row2: 3, layer: 1 },
  { col2: 7, row2: 3, layer: 1 },
  // Layer 2 (2 crown tiles)
  { col2: 4, row2: 2, layer: 2 },
  { col2: 6, row2: 2, layer: 2 },
];

function makePracticeKind(
  partial: Omit<MahjongTileKind, 'matchGroup'> & { matchGroup?: string },
): MahjongTileKind {
  return {
    ...partial,
    matchGroup: partial.matchGroup ?? partial.kindId,
  };
}

const PRACTICE_PAIR_KINDS: readonly [MahjongTileKind, MahjongTileKind][] = [
  [
    makePracticeKind({ kindId: 'circle-1', suit: 'circle', rank: 1 }),
    makePracticeKind({ kindId: 'circle-1', suit: 'circle', rank: 1 }),
  ],
  [
    makePracticeKind({ kindId: 'bamboo-2', suit: 'bamboo', rank: 2 }),
    makePracticeKind({ kindId: 'bamboo-2', suit: 'bamboo', rank: 2 }),
  ],
  [
    makePracticeKind({ kindId: 'character-3', suit: 'character', rank: 3 }),
    makePracticeKind({ kindId: 'character-3', suit: 'character', rank: 3 }),
  ],
  [
    makePracticeKind({ kindId: 'dragon-red', suit: 'dragon', dragon: 'red' }),
    makePracticeKind({ kindId: 'dragon-red', suit: 'dragon', dragon: 'red' }),
  ],
  [
    makePracticeKind({ kindId: 'dragon-green', suit: 'dragon', dragon: 'green' }),
    makePracticeKind({ kindId: 'dragon-green', suit: 'dragon', dragon: 'green' }),
  ],
  [
    makePracticeKind({ kindId: 'wind-east', suit: 'wind', wind: 'east' }),
    makePracticeKind({ kindId: 'wind-east', suit: 'wind', wind: 'east' }),
  ],
  [
    makePracticeKind({ kindId: 'circle-5', suit: 'circle', rank: 5 }),
    makePracticeKind({ kindId: 'circle-5', suit: 'circle', rank: 5 }),
  ],
  [
    makePracticeKind({ kindId: 'bamboo-7', suit: 'bamboo', rank: 7 }),
    makePracticeKind({ kindId: 'bamboo-7', suit: 'bamboo', rank: 7 }),
  ],
  [
    makePracticeKind({
      kindId: 'flower-plum',
      suit: 'flower',
      flower: 'plum',
      matchGroup: 'flower',
    }),
    makePracticeKind({
      kindId: 'flower-orchid',
      suit: 'flower',
      flower: 'orchid',
      matchGroup: 'flower',
    }),
  ],
  [
    makePracticeKind({
      kindId: 'season-spring',
      suit: 'season',
      season: 'spring',
      matchGroup: 'season',
    }),
    makePracticeKind({
      kindId: 'season-autumn',
      suit: 'season',
      season: 'autumn',
      matchGroup: 'season',
    }),
  ],
];

/**
 * Generates a guaranteed-solvable 20-tile practice board by reverse-removing
 * free pairs from the practice layout and assigning matching pairs in reverse.
 */
export function dealPracticeBoardTiles(seed: number): MahjongBoardTile[] {
  const rng = createSeededRng(seed);
  const shuffledPairs = shuffleWithRng(PRACTICE_PAIR_KINDS, rng);

  const slots: MahjongBoardTile[] = PRACTICE_SLOTS.map((slot, idx) => ({
    id: `prac-${idx}`,
    kind: PRACTICE_PAIR_KINDS[0]![0],
    col2: slot.col2,
    row2: slot.row2,
    layer: slot.layer,
    removed: false,
  }));

  const removalOrder: [number, number][] = [];
  const remaining = new Set<number>(slots.map((_, idx) => idx));

  while (remaining.size >= 2) {
    const activeTiles = slots.filter((_, idx) => remaining.has(idx));
    const freeIndices: number[] = [];
    for (const idx of remaining) {
      if (isTileFree(slots[idx]!, activeTiles)) {
        freeIndices.push(idx);
      }
    }
    const picked = shuffleWithRng(freeIndices, rng);
    const a = picked[0]!;
    const b = picked[1]!;
    removalOrder.push([a, b]);
    remaining.delete(a);
    remaining.delete(b);
  }

  for (let i = 0; i < removalOrder.length; i += 1) {
    const [idxA, idxB] = removalOrder[i]!;
    const [kindA, kindB] = shuffledPairs[i]!;
    slots[idxA] = { ...slots[idxA]!, kind: kindA };
    slots[idxB] = { ...slots[idxB]!, kind: kindB };
  }

  return slots;
}

export function createPracticeGameState(seed = 202): MahjongGameState {
  const tiles = dealPracticeBoardTiles(seed);
  return {
    seed,
    difficulty: 'gentle',
    tiles,
    selectedTileId: null,
    currentTurn: 'player',
    competitiveMode: false,
    score: 0,
    scoreBreakdown: EMPTY_SCORE_BREAKDOWN,
    lastMoveBreakdown: null,
    discoveredTileIds: [],
    moves: 0,
    comboStreak: 0,
    spirit: EMPTY_SPIRIT_PROGRESS,
    status: getAvailablePairs(tiles).length > 0 ? 'playing' : 'stuck',
    winner: null,
    winReason: null,
    undoStack: [],
    hintPairIds: null,
    hintsUsed: 0,
    shufflesUsed: 0,
  };
}

/**
 * Explains in plain language why a tapped tile in Practice Mode was blocked or mismatched.
 */
export function diagnosePracticeSelectionIssue(
  tiles: readonly MahjongBoardTile[],
  selectedTileId: string | null,
  tappedTileId: string,
): 'blocked_above' | 'blocked_sides' | 'mismatch' | null {
  const target = tiles.find((t) => t.id === tappedTileId);
  if (!target || target.removed) {
    return null;
  }
  const active = tiles.filter((t) => !t.removed);
  if (!isTileFree(target, active)) {
    return isTileBlockedAbove(target, active) ? 'blocked_above' : 'blocked_sides';
  }
  if (selectedTileId && selectedTileId !== tappedTileId) {
    const first = active.find((t) => t.id === selectedTileId);
    if (first && !canTilesMatch(first.kind, target.kind)) {
      return 'mismatch';
    }
  }
  return null;
}
