import type {
  CompanionAnimationState,
  CompanionId,
  CompanionPoint,
  CompanionRuntimeState,
  ScreenBounds,
} from '../companions/types';
import type { MahjongDifficulty } from './types';

export type MahjongTurnPhase =
  | 'player_turn'
  | 'spirit_thinking'
  | 'spirit_moving'
  | 'player_won'
  | 'spirit_won'
  | 'stuck';

export const MAHJONG_COMPANION_SIZE = 48;

export interface MahjongCompanionAnchors {
  readonly boardTopY: number;
  readonly boardBottomY: number;
  readonly hudBottomY: number;
  readonly controlsTopY: number;
}

export interface MahjongCompanionZone {
  readonly minX: number;
  readonly maxX: number;
  readonly y: number;
}

export interface MahjongDialogueMessage {
  readonly id: number;
  readonly speaker: CompanionId;
  readonly textKey: string;
  readonly animation: CompanionAnimationState;
  readonly persistent: boolean;
}

const LUNA_IDLE_ANIMATIONS: readonly CompanionAnimationState[] = [
  'gentle_floating',
  'idle_breathing',
  'looking_around',
  'looking_at_partner',
  'happy',
];

const SOL_IDLE_ANIMATIONS: readonly CompanionAnimationState[] = [
  'gentle_floating',
  'playful',
  'idle_breathing',
  'looking_around',
  'looking_at_partner',
];

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function computeMahjongCompanionZones(
  bounds: ScreenBounds,
  anchors: MahjongCompanionAnchors | null,
): { readonly luna: MahjongCompanionZone; readonly sol: MahjongCompanionZone } {
  const usableMinX = Math.max(12, Math.round(bounds.width * 0.14));
  const usableMaxX = Math.max(
    usableMinX,
    Math.min(
      bounds.width - MAHJONG_COMPANION_SIZE - 12,
      Math.round(bounds.width * 0.86) - MAHJONG_COMPANION_SIZE,
    ),
  );

  let lunaY: number;
  let solY: number;

  if (anchors) {
    const upperMin = Math.max(bounds.topInset + 40, anchors.hudBottomY + 1);
    const upperMax = Math.max(upperMin, anchors.boardTopY - MAHJONG_COMPANION_SIZE - 1);
    lunaY = Math.round((upperMin + upperMax) / 2);

    const lowerMin = anchors.boardBottomY + 1;
    const lowerMax = Math.max(
      lowerMin,
      Math.min(
        bounds.height - bounds.bottomInset - MAHJONG_COMPANION_SIZE - 50,
        anchors.controlsTopY - MAHJONG_COMPANION_SIZE - 1,
      ),
    );
    solY = Math.round((lowerMin + lowerMax) / 2);
  } else {
    lunaY = Math.max(bounds.topInset + 56, Math.round(bounds.height * 0.15));
    solY = Math.min(
      bounds.height - bounds.bottomInset - MAHJONG_COMPANION_SIZE - 110,
      Math.round(bounds.height * 0.72),
    );
  }

  // Ensure vertical separation even on very short viewports.
  if (solY < lunaY + MAHJONG_COMPANION_SIZE + 40) {
    lunaY = Math.max(bounds.topInset + 40, lunaY - 12);
    solY = Math.min(
      bounds.height - bounds.bottomInset - MAHJONG_COMPANION_SIZE - 52,
      lunaY + MAHJONG_COMPANION_SIZE + 40,
    );
  }

  return {
    luna: { minX: usableMinX, maxX: usableMaxX, y: lunaY },
    sol: { minX: usableMinX, maxX: usableMaxX, y: solY },
  };
}

export function createMahjongAnchoredActor(
  id: CompanionId,
  bounds: ScreenBounds,
  anchors: MahjongCompanionAnchors | null,
  reactionAnimation?: CompanionAnimationState,
): CompanionRuntimeState {
  const zones = computeMahjongCompanionZones(bounds, anchors);
  const zone = id === 'luna' ? zones.luna : zones.sol;
  const startX =
    id === 'luna'
      ? Math.round(zone.minX + (zone.maxX - zone.minX) * 0.3)
      : Math.round(zone.minX + (zone.maxX - zone.minX) * 0.7);

  return {
    id,
    x: startX,
    y: zone.y,
    targetX: startX,
    targetY: zone.y,
    facing: id === 'luna' ? 'right' : 'left',
    targetYawRad: id === 'luna' ? 0.18 : -0.18,
    animation: reactionAnimation ?? 'gentle_floating',
    flightPhase: 'normal',
    flightCurve: null,
    tapAwayVector: null,
    lastExitEdge: null,
    speedPxPerSec: 26,
    moveDurationMs: 650,
    holdDurationMs: 2600,
    isInteractingWithPartner: false,
  };
}

export function clampActorToMahjongZone(
  actor: CompanionRuntimeState,
  bounds: ScreenBounds,
  anchors: MahjongCompanionAnchors | null,
): CompanionRuntimeState {
  const zones = computeMahjongCompanionZones(bounds, anchors);
  const zone = actor.id === 'luna' ? zones.luna : zones.sol;
  const clampedX = clamp(actor.targetX, zone.minX, zone.maxX);
  const clampedY = zone.y;

  if (
    actor.flightPhase === 'normal' &&
    Math.abs(actor.targetX - clampedX) < 1 &&
    Math.abs(actor.targetY - clampedY) < 1
  ) {
    return actor;
  }

  return {
    ...actor,
    x: clampedX,
    y: clampedY,
    targetX: clampedX,
    targetY: clampedY,
    flightPhase: 'normal',
    flightCurve: null,
    tapAwayVector: null,
    moveDurationMs: 420,
  };
}

export function planMahjongCompanionStep(input: {
  readonly self: CompanionRuntimeState;
  readonly bounds: ScreenBounds;
  readonly anchors: MahjongCompanionAnchors | null;
  readonly activeSpeaker?: CompanionId | null;
  readonly speakerAnimation?: CompanionAnimationState | null;
  readonly rng?: () => number;
}): CompanionRuntimeState {
  const { self, bounds, anchors, activeSpeaker, speakerAnimation, rng = Math.random } = input;
  const zones = computeMahjongCompanionZones(bounds, anchors);
  const zone = self.id === 'luna' ? zones.luna : zones.sol;
  const span = Math.max(0, zone.maxX - zone.minX);

  // Subtle horizontal drift inside the restricted upper/lower zone (~25-75px).
  const currentX = clamp(self.targetX, zone.minX, zone.maxX);
  const shouldHoverInPlace = rng() < 0.32 || span < 20;
  let nextX = currentX;
  if (!shouldHoverInPlace) {
    const dir =
      currentX <= zone.minX + 18
        ? 1
        : currentX >= zone.maxX - 18
          ? -1
          : rng() < 0.5
            ? -1
            : 1;
    const step = 28 + rng() * Math.min(68, span * 0.42);
    nextX = Math.round(clamp(currentX + dir * step, zone.minX, zone.maxX));
  }

  const dx = nextX - currentX;
  const speed = 22 + rng() * 14;
  const moveDurationMs =
    Math.abs(dx) < 3 ? 0 : clamp(Math.round((Math.abs(dx) / speed) * 1000), 900, 2600);
  const holdDurationMs = Math.round(2400 + rng() * 2000);

  const pool = self.id === 'luna' ? LUNA_IDLE_ANIMATIONS : SOL_IDLE_ANIMATIONS;
  const idleAnim = pool[Math.floor(rng() * pool.length)] ?? 'gentle_floating';
  const animation =
    activeSpeaker === self.id && speakerAnimation ? speakerAnimation : idleAnim;

  const yawOffset = dx > 4 ? 0.28 : dx < -4 ? -0.28 : (rng() - 0.5) * 0.36;

  return {
    ...self,
    x: currentX,
    y: zone.y,
    targetX: nextX,
    targetY: zone.y,
    facing: yawOffset >= 0 ? 'right' : 'left',
    targetYawRad: clamp(yawOffset, -0.45, 0.45),
    animation,
    flightPhase: 'normal',
    flightCurve: null,
    tapAwayVector: null,
    speedPxPerSec: speed,
    moveDurationMs,
    holdDurationMs,
    isInteractingWithPartner: animation === 'looking_at_partner',
  };
}

export interface MahjongBubbleLayout {
  readonly left: number;
  readonly top: number;
  readonly maxWidth: number;
  readonly placeOnRight: boolean;
}

/**
 * Computes non-overlapping coordinates for Luna's upper bubble and Sol's lower bubble
 * so neither is hidden behind the board, clipped by screen edges, or covered by controls.
 */
export function computeMahjongBubbleLayout(input: {
  readonly speaker: CompanionId;
  readonly speakerPos: CompanionPoint;
  readonly bounds: ScreenBounds;
  readonly anchors: MahjongCompanionAnchors | null;
}): MahjongBubbleLayout {
  const { speaker, speakerPos, bounds, anchors } = input;
  const isLuna = speaker === 'luna';

  const maxWidth = Math.min(248, Math.max(176, bounds.width - MAHJONG_COMPANION_SIZE - 44));
  const speakerCenterX = speakerPos.x + MAHJONG_COMPANION_SIZE / 2;
  const placeOnRight = speakerCenterX < bounds.width * 0.52;

  const rawLeft = placeOnRight
    ? speakerPos.x + MAHJONG_COMPANION_SIZE + 8
    : speakerPos.x - maxWidth - 8;
  const left = Math.max(10, Math.min(bounds.width - maxWidth - 10, rawLeft));

  const rawTop = speakerPos.y + 2;
  const minTop = isLuna
    ? Math.max(bounds.topInset + 40, anchors ? anchors.hudBottomY + 2 : 0)
    : anchors
      ? Math.max(bounds.topInset + 40, anchors.boardBottomY - 6)
      : bounds.topInset + 40;
  const maxTop = isLuna
    ? anchors
      ? Math.max(minTop, anchors.boardTopY - 56)
      : bounds.height - bounds.bottomInset - 110
    : anchors
      ? Math.max(minTop, anchors.controlsTopY - 58)
      : bounds.height - bounds.bottomInset - 110;
  const top = Math.max(minTop, Math.min(maxTop, rawTop));

  return { left, top, maxWidth, placeOnRight };
}

export const LUNA_QUIP_KEYS: readonly string[] = [
  'mahjong.quip.luna.01',
  'mahjong.quip.luna.02',
  'mahjong.quip.luna.03',
  'mahjong.quip.luna.04',
  'mahjong.quip.luna.05',
  'mahjong.quip.luna.06',
  'mahjong.quip.luna.07',
  'mahjong.quip.luna.08',
  'mahjong.quip.luna.09',
  'mahjong.quip.luna.10',
  'mahjong.quip.luna.11',
  'mahjong.quip.luna.12',
  'mahjong.quip.luna.13',
  'mahjong.quip.luna.14',
  'mahjong.quip.luna.15',
  'mahjong.quip.luna.16',
  'mahjong.quip.luna.17',
  'mahjong.quip.luna.18',
  'mahjong.quip.luna.19',
  'mahjong.quip.luna.20',
];

export const SOL_QUIP_KEYS: readonly string[] = [
  'mahjong.quip.sol.01',
  'mahjong.quip.sol.02',
  'mahjong.quip.sol.03',
  'mahjong.quip.sol.04',
  'mahjong.quip.sol.05',
  'mahjong.quip.sol.06',
  'mahjong.quip.sol.07',
  'mahjong.quip.sol.08',
  'mahjong.quip.sol.09',
  'mahjong.quip.sol.10',
  'mahjong.quip.sol.11',
  'mahjong.quip.sol.12',
  'mahjong.quip.sol.13',
  'mahjong.quip.sol.14',
  'mahjong.quip.sol.15',
  'mahjong.quip.sol.16',
  'mahjong.quip.sol.17',
  'mahjong.quip.sol.18',
  'mahjong.quip.sol.19',
  'mahjong.quip.sol.20',
];

export interface CompanionCommentaryDecision {
  readonly speaker: CompanionId;
  readonly textKey: string;
  readonly animation: CompanionAnimationState;
}

/**
 * Selects contextual Luna or Sol commentary with turn-based cooldowns and
 * intentional silent turns so companions never chatter after every move.
 */
export function pickSharedBoardCommentary(input: {
  readonly turnIndex: number;
  readonly lastSpokeTurn: number;
  readonly actor: 'player' | 'spirit';
  readonly remainingTiles: number;
  readonly playerScore: number;
  readonly spiritScore: number;
  readonly revealBonus: number;
  readonly unlockBonus: number;
  readonly isSpecialPair: boolean;
  readonly allowSilent?: boolean;
}): CompanionCommentaryDecision | null {
  const {
    turnIndex,
    lastSpokeTurn,
    actor,
    remainingTiles,
    playerScore,
    spiritScore,
    revealBonus,
    unlockBonus,
    isSpecialPair,
    allowSilent = true,
  } = input;

  const isNotable =
    turnIndex <= 1 ||
    remainingTiles <= 16 ||
    revealBonus > 0 ||
    unlockBonus > 0 ||
    isSpecialPair;

  // Enforce a 2-turn cooldown on routine moves and allow silent turns.
  if (allowSilent && !isNotable && turnIndex - lastSpokeTurn < 2) {
    return null;
  }
  if (allowSilent && !isNotable && turnIndex % 3 === 0) {
    return null;
  }

  const speaker: CompanionId = actor === 'player' ? 'luna' : 'sol';
  const pool = speaker === 'luna' ? LUNA_QUIP_KEYS : SOL_QUIP_KEYS;

  let idx = turnIndex % pool.length;
  if (remainingTiles <= 12) {
    idx = 18 + (turnIndex % 2); // endgame lines
  } else if (revealBonus > 0) {
    idx = 4 + (turnIndex % 3); // layer reveal lines
  } else if (isSpecialPair) {
    idx = 7 + (turnIndex % 3); // flower/season lines
  } else if (unlockBonus > 0) {
    idx = 10 + (turnIndex % 3); // unlock lines
  } else if (actor === 'spirit' && spiritScore > playerScore) {
    idx = 13 + (turnIndex % 3); // spirit ahead lines
  } else if (actor === 'player' && playerScore > spiritScore) {
    idx = 15 + (turnIndex % 3); // player ahead lines
  }

  const textKey = pool[idx % pool.length]!;
  const animation: CompanionAnimationState =
    remainingTiles <= 12
      ? 'happy'
      : speaker === 'luna'
        ? 'happy'
        : 'playful';

  return { speaker, textKey, animation };
}

export function getSpiritTurnDurations(
  difficulty: MahjongDifficulty,
  reduceMotion: boolean,
): { readonly thinkPauseMs: number; readonly pickPauseMs: number; readonly holdBothMs: number } {
  if (reduceMotion) {
    return { thinkPauseMs: 120, pickPauseMs: 2140, holdBothMs: 160 };
  }
  switch (difficulty) {
    case 'gentle':
      return { thinkPauseMs: 420, pickPauseMs: 2520, holdBothMs: 520 };
    case 'clever':
      return { thinkPauseMs: 360, pickPauseMs: 2450, holdBothMs: 460 };
    case 'master':
      return { thinkPauseMs: 300, pickPauseMs: 2380, holdBothMs: 400 };
  }
}

export function didPlayerBeatSpirit(
  playerScore: number,
  spiritScore: number,
  spiritCompleted: boolean,
): boolean {
  return !spiritCompleted || playerScore >= spiritScore;
}

export function pickSpiritMoveReactionKey(input: {
  readonly playerScore: number;
  readonly spiritScore: number;
  readonly spiritMoves: number;
  readonly spiritRemaining: number;
  readonly spiritCompleted: boolean;
  readonly spiritStuck: boolean;
}): string {
  if (input.spiritCompleted) {
    return 'mahjong.reactions.spiritCompletedBoard';
  }
  if (input.spiritStuck) {
    return 'mahjong.reactions.spiritStuck';
  }
  if (input.spiritRemaining <= 36) {
    return 'mahjong.reactions.spiritCloser';
  }
  if (input.spiritScore > input.playerScore) {
    return 'mahjong.reactions.spiritCatchUp';
  }
  return input.spiritMoves % 2 === 0
    ? 'mahjong.reactions.spiritClever'
    : 'mahjong.reactions.spiritMatched';
}
