import type {
  MahjongBoardTile,
  MahjongGameState,
  MahjongTileKind,
} from './types';

export type MahjongPlayMode = 'standard' | 'tutorial' | 'practice';

export type TutorialStepId =
  | 'matching_tiles'
  | 'free_tiles'
  | 'blocked_tiles'
  | 'hidden_layers'
  | 'flowers_seasons'
  | 'hints'
  | 'undo'
  | 'shuffle';

export interface TutorialStepDefinition {
  readonly id: TutorialStepId;
  readonly index: number;
  readonly requiresAction: boolean;
  readonly promptSpeaker: 'luna' | 'sol';
  readonly successSpeaker: 'luna' | 'sol';
  readonly highlightTileIds: readonly string[];
  readonly blockedTargetId?: string;
  readonly highlightControl?: 'hint' | 'undo' | 'shuffle';
}

export const TUTORIAL_STEPS: readonly TutorialStepDefinition[] = [
  {
    id: 'matching_tiles',
    index: 0,
    requiresAction: true,
    promptSpeaker: 'luna',
    successSpeaker: 'sol',
    highlightTileIds: ['tut-c1-a', 'tut-c1-b'],
  },
  {
    id: 'free_tiles',
    index: 1,
    requiresAction: true,
    promptSpeaker: 'luna',
    successSpeaker: 'sol',
    highlightTileIds: ['tut-b2-a', 'tut-b2-b'],
  },
  {
    id: 'blocked_tiles',
    index: 2,
    requiresAction: true,
    promptSpeaker: 'luna',
    successSpeaker: 'luna',
    highlightTileIds: ['tut-under-a'],
    blockedTargetId: 'tut-under-a',
  },
  {
    id: 'hidden_layers',
    index: 3,
    requiresAction: true,
    promptSpeaker: 'luna',
    successSpeaker: 'luna',
    highlightTileIds: ['tut-top-a', 'tut-top-b'],
  },
  {
    id: 'flowers_seasons',
    index: 4,
    requiresAction: true,
    promptSpeaker: 'luna',
    successSpeaker: 'sol',
    highlightTileIds: ['tut-fl-plum', 'tut-fl-orchid'],
  },
  {
    id: 'hints',
    index: 5,
    requiresAction: true,
    promptSpeaker: 'sol',
    successSpeaker: 'sol',
    highlightTileIds: [],
    highlightControl: 'hint',
  },
  {
    id: 'undo',
    index: 6,
    requiresAction: true,
    promptSpeaker: 'sol',
    successSpeaker: 'sol',
    highlightTileIds: [],
    highlightControl: 'undo',
  },
  {
    id: 'shuffle',
    index: 7,
    requiresAction: true,
    promptSpeaker: 'luna',
    successSpeaker: 'sol',
    highlightTileIds: [],
    highlightControl: 'shuffle',
  },
];

export interface TutorialProgressState {
  readonly stepIndex: number;
  readonly actionCompleted: boolean;
  readonly completedAll: boolean;
  readonly speaker: 'luna' | 'sol';
  readonly spiritMessageKey: string;
}

function makeKind(partial: Omit<MahjongTileKind, 'matchGroup'> & { matchGroup?: string }): MahjongTileKind {
  return {
    ...partial,
    matchGroup: partial.matchGroup ?? partial.kindId,
  };
}

/**
 * Compact 14-tile (7-pair) 2-layer board specifically crafted for the 8-step
 * interactive beginner tutorial, using the real Mahjong engine rules.
 */
export function createTutorialBoardTiles(): MahjongBoardTile[] {
  const c1 = makeKind({ kindId: 'circle-1', suit: 'circle', rank: 1 });
  const b2 = makeKind({ kindId: 'bamboo-2', suit: 'bamboo', rank: 2 });
  const c5 = makeKind({ kindId: 'character-5', suit: 'character', rank: 5 });
  const b5 = makeKind({ kindId: 'bamboo-5', suit: 'bamboo', rank: 5 });
  const c8 = makeKind({ kindId: 'circle-8', suit: 'circle', rank: 8 });
  const flPlum = makeKind({ kindId: 'flower-plum', suit: 'flower', flower: 'plum', matchGroup: 'flower' });
  const flOrchid = makeKind({
    kindId: 'flower-orchid',
    suit: 'flower',
    flower: 'orchid',
    matchGroup: 'flower',
  });
  const snSpring = makeKind({
    kindId: 'season-spring',
    suit: 'season',
    season: 'spring',
    matchGroup: 'season',
  });
  const snSummer = makeKind({
    kindId: 'season-summer',
    suit: 'season',
    season: 'summer',
    matchGroup: 'season',
  });

  return [
    { id: 'tut-c1-a', kind: c1, col2: 0, row2: 0, layer: 0, removed: false },
    { id: 'tut-c1-b', kind: c1, col2: 10, row2: 0, layer: 0, removed: false },
    { id: 'tut-b2-a', kind: b2, col2: 0, row2: 2, layer: 0, removed: false },
    { id: 'tut-b2-b', kind: b2, col2: 10, row2: 2, layer: 0, removed: false },
    { id: 'tut-under-a', kind: c8, col2: 4, row2: 2, layer: 0, removed: false },
    { id: 'tut-top-a', kind: b5, col2: 4, row2: 2, layer: 1, removed: false },
    { id: 'tut-top-b', kind: b5, col2: 8, row2: 2, layer: 0, removed: false },
    { id: 'tut-c5-a', kind: c5, col2: 0, row2: 4, layer: 0, removed: false },
    { id: 'tut-c5-b', kind: c5, col2: 10, row2: 4, layer: 0, removed: false },
    { id: 'tut-under-b', kind: c8, col2: 8, row2: 4, layer: 0, removed: false },
    { id: 'tut-fl-plum', kind: flPlum, col2: 0, row2: 6, layer: 0, removed: false },
    { id: 'tut-fl-orchid', kind: flOrchid, col2: 10, row2: 6, layer: 0, removed: false },
    { id: 'tut-sn-spring', kind: snSpring, col2: 2, row2: 6, layer: 0, removed: false },
    { id: 'tut-sn-summer', kind: snSummer, col2: 8, row2: 6, layer: 0, removed: false },
  ];
}

export function createTutorialGameState(): MahjongGameState {
  return {
    seed: 101,
    difficulty: 'gentle',
    tiles: createTutorialBoardTiles(),
    selectedTileId: null,
    currentTurn: 'player',
    competitiveMode: false,
    score: 0,
    scoreBreakdown: {
      basePoints: 0,
      revealBonuses: 0,
      unlockBonuses: 0,
      finalPairBonus: 0,
    },
    lastMoveBreakdown: null,
    discoveredTileIds: [],
    moves: 0,
    comboStreak: 0,
    spirit: {
      score: 0,
      scoreBreakdown: {
        basePoints: 0,
        revealBonuses: 0,
        unlockBonuses: 0,
        finalPairBonus: 0,
      },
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
}

export function createInitialTutorialProgress(): TutorialProgressState {
  return {
    stepIndex: 0,
    actionCompleted: false,
    completedAll: false,
    speaker: 'luna',
    spiritMessageKey: 'mahjong.tutorial.steps.matching_tiles.spiritPrompt',
  };
}

export function getTutorialStep(stepIndex: number): TutorialStepDefinition {
  const clamped = Math.max(0, Math.min(TUTORIAL_STEPS.length - 1, stepIndex));
  return TUTORIAL_STEPS[clamped]!;
}

export function advanceTutorialStep(progress: TutorialProgressState): TutorialProgressState {
  if (progress.stepIndex >= TUTORIAL_STEPS.length - 1) {
    return {
      ...progress,
      actionCompleted: true,
      completedAll: true,
      speaker: 'sol',
      spiritMessageKey: 'mahjong.tutorial.completedSpirit',
    };
  }
  const nextIndex = progress.stepIndex + 1;
  const nextStep = getTutorialStep(nextIndex);
  return {
    stepIndex: nextIndex,
    actionCompleted: false,
    completedAll: false,
    speaker: nextStep.promptSpeaker,
    spiritMessageKey: `mahjong.tutorial.steps.${nextStep.id}.spiritPrompt`,
  };
}

export function evaluateTutorialEvent(
  progress: TutorialProgressState,
  event:
    | { type: 'tile_tapped'; tileId: string; isFree: boolean; matchedPairIds?: readonly [string, string] }
    | { type: 'hint' }
    | { type: 'undo' }
    | { type: 'shuffle' },
): TutorialProgressState {
  const step = getTutorialStep(progress.stepIndex);

  if (step.id === 'matching_tiles' && event.type === 'tile_tapped' && event.matchedPairIds) {
    return {
      ...progress,
      actionCompleted: true,
      speaker: step.successSpeaker,
      spiritMessageKey: 'mahjong.tutorial.steps.matching_tiles.spiritSuccess',
    };
  }

  if (step.id === 'free_tiles' && event.type === 'tile_tapped' && event.matchedPairIds) {
    return {
      ...progress,
      actionCompleted: true,
      speaker: step.successSpeaker,
      spiritMessageKey: 'mahjong.tutorial.steps.free_tiles.spiritSuccess',
    };
  }

  if (step.id === 'blocked_tiles' && event.type === 'tile_tapped' && !event.isFree) {
    return {
      ...progress,
      actionCompleted: true,
      speaker: step.successSpeaker,
      spiritMessageKey: 'mahjong.tutorial.steps.blocked_tiles.spiritSuccess',
    };
  }

  if (step.id === 'hidden_layers' && event.type === 'tile_tapped' && event.matchedPairIds) {
    return {
      ...progress,
      actionCompleted: true,
      speaker: step.successSpeaker,
      spiritMessageKey: 'mahjong.tutorial.steps.hidden_layers.spiritSuccess',
    };
  }

  if (step.id === 'flowers_seasons' && event.type === 'tile_tapped' && event.matchedPairIds) {
    return {
      ...progress,
      actionCompleted: true,
      speaker: step.successSpeaker,
      spiritMessageKey: 'mahjong.tutorial.steps.flowers_seasons.spiritSuccess',
    };
  }

  if (step.id === 'hints' && event.type === 'hint') {
    return {
      ...progress,
      actionCompleted: true,
      speaker: step.successSpeaker,
      spiritMessageKey: 'mahjong.tutorial.steps.hints.spiritSuccess',
    };
  }

  if (step.id === 'undo' && event.type === 'undo') {
    return {
      ...progress,
      actionCompleted: true,
      speaker: step.successSpeaker,
      spiritMessageKey: 'mahjong.tutorial.steps.undo.spiritSuccess',
    };
  }

  if (step.id === 'shuffle' && event.type === 'shuffle') {
    return {
      ...progress,
      actionCompleted: true,
      speaker: step.successSpeaker,
      spiritMessageKey: 'mahjong.tutorial.steps.shuffle.spiritSuccess',
    };
  }

  return progress;
}
