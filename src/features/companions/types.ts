export type CompanionId = 'luna' | 'sol';

/**
 * All 12 expressive animation states supported by both 3D Luna and Sol.
 */
export type CompanionAnimationState =
  | 'idle_breathing'
  | 'gentle_floating'
  | 'walking'
  | 'flying'
  | 'looking_around'
  | 'looking_at_partner'
  | 'sitting'
  | 'sleeping'
  | 'happy'
  | 'surprised'
  | 'playful'
  | 'interacting';

export type CompanionFacing = 'left' | 'right';

export type CompanionFlightPhase =
  | 'normal'
  | 'surprised_takeoff'
  | 'flying_away'
  | 'away'
  | 'returning';

export type ScreenEdge = 'left' | 'right' | 'top' | 'bottom';

export interface CompanionPoint {
  readonly x: number;
  readonly y: number;
}

export interface FlightBezierCurve {
  readonly p0: CompanionPoint;
  readonly control: CompanionPoint;
  readonly p2: CompanionPoint;
  readonly exitEdge: ScreenEdge;
}

export interface ScreenBounds {
  readonly width: number;
  readonly height: number;
  readonly topInset: number;
  readonly bottomInset: number;
}

export interface ExclusionZone {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export type ScreenAtmosphere =
  | 'home'
  | 'games'
  | 'memory_match'
  | 'photo_jigsaw'
  | 'mahjong'
  | 'our_memories'
  | 'photos'
  | 'letters'
  | 'dream_garden'
  | 'other';

export interface ScreenBehaviorProfile {
  readonly atmosphere: ScreenAtmosphere;
  readonly speedMultiplier: number;
  readonly calmWeight: number;
  readonly edgeOnly: boolean;
  readonly disableCompanionTouch: boolean;
  readonly preferredEdgeMargin: number;
}

export interface CompanionRuntimeState {
  readonly id: CompanionId;
  readonly x: number;
  readonly y: number;
  readonly targetX: number;
  readonly targetY: number;
  readonly facing: CompanionFacing;
  /** Target 360-degree yaw angle in radians (0 = front, +PI/2 = right, -PI/2 = left, PI = rear). */
  readonly targetYawRad: number;
  readonly animation: CompanionAnimationState;
  readonly flightPhase: CompanionFlightPhase;
  readonly flightCurve: FlightBezierCurve | null;
  readonly tapAwayVector?: CompanionPoint | null;
  readonly lastExitEdge: ScreenEdge | null;
  readonly speedPxPerSec: number;
  readonly moveDurationMs: number;
  readonly holdDurationMs: number;
  readonly isInteractingWithPartner: boolean;
}
