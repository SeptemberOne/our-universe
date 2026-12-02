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

export const MAHJONG_COMPANION_SIZE = 58;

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

export function getSpiritTurnDurations(
  difficulty: MahjongDifficulty,
  reduceMotion: boolean,
): { readonly thinkingMs: number; readonly moveDisplayMs: number } {
  if (reduceMotion) {
    return { thinkingMs: 140, moveDisplayMs: 320 };
  }
  switch (difficulty) {
    case 'gentle':
      return { thinkingMs: 950, moveDisplayMs: 900 };
    case 'clever':
      return { thinkingMs: 750, moveDisplayMs: 850 };
    case 'master':
      return { thinkingMs: 580, moveDisplayMs: 750 };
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
