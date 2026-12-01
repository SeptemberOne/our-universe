import type {
  CompanionAnimationState,
  CompanionFacing,
  CompanionId,
  CompanionPoint,
  CompanionRuntimeState,
  ExclusionZone,
  FlightBezierCurve,
  ScreenAtmosphere,
  ScreenBehaviorProfile,
  ScreenBounds,
  ScreenEdge,
} from './types';

export const COMPANION_SIZE = 58;
export const COMPANION_HALF = COMPANION_SIZE / 2;
const PARTNER_MEET_DISTANCE = 66;
const PARTNER_SEPARATION_X = 52;
const BOTTOM_NAV_CLEARANCE = 92;
const OFFSCREEN_MARGIN = 76;

export const ALL_COMPANION_ANIMATION_STATES: readonly CompanionAnimationState[] = [
  'idle_breathing',
  'gentle_floating',
  'walking',
  'flying',
  'looking_around',
  'looking_at_partner',
  'sitting',
  'sleeping',
  'happy',
  'surprised',
  'playful',
  'interacting',
] as const;

/**
 * Shortest signed angular delta between two angles in radians ([-PI, PI]).
 * Ensures smooth 360-degree rotation without snapping across +/-PI.
 */
export function shortestAngleDelta(fromRad: number, toRad: number): number {
  let diff = (toRad - fromRad) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

/**
 * Compute natural 3D yaw angle (radians around Y axis) for a 2D screen movement vector.
 * 0 = facing viewer (front), +PI/2 = right, -PI/2 = left, +/-PI = away (rear).
 */
export function computeYawForVector(
  dx: number,
  dy: number,
  fallbackYaw: number,
): number {
  const mag = Math.hypot(dx, dy);
  if (mag < 2) {
    return fallbackYaw;
  }
  // Map screen movement (+x right, +y down toward front, -y up toward rear) to full 360° yaw.
  return Math.atan2(dx, dy * 0.85);
}

/**
 * Evaluate a quadratic Bézier curve at progress t in [0, 1].
 */
export function evaluateQuadraticBezier(
  curve: Pick<FlightBezierCurve, 'p0' | 'control' | 'p2'>,
  t: number,
): CompanionPoint {
  const clamped = Math.min(1, Math.max(0, t));
  const inv = 1 - clamped;
  return {
    x: inv * inv * curve.p0.x + 2 * inv * clamped * curve.control.x + clamped * clamped * curve.p2.x,
    y: inv * inv * curve.p0.y + 2 * inv * clamped * curve.control.y + clamped * clamped * curve.p2.y,
  };
}

/**
 * Evaluate the derivative tangent vector of a quadratic Bézier curve at t in [0, 1].
 */
export function evaluateQuadraticBezierTangent(
  curve: Pick<FlightBezierCurve, 'p0' | 'control' | 'p2'>,
  t: number,
): CompanionPoint {
  const clamped = Math.min(1, Math.max(0, t));
  const inv = 1 - clamped;
  return {
    x: 2 * inv * (curve.control.x - curve.p0.x) + 2 * clamped * (curve.p2.x - curve.control.x),
    y: 2 * inv * (curve.control.y - curve.p0.y) + 2 * clamped * (curve.p2.y - curve.control.y),
  };
}

/**
 * Resolve how Luna and Sol adapt their behaviour to the active route.
 */
export function getScreenBehaviorProfile(pathname: string): ScreenBehaviorProfile {
  const normalized = pathname.trim().toLowerCase();

  if (normalized === '/' || normalized === '/index') {
    return {
      atmosphere: 'home',
      speedMultiplier: 1.0,
      calmWeight: 0.55,
      edgeOnly: false,
      disableCompanionTouch: false,
      preferredEdgeMargin: 12,
    };
  }

  if (normalized === '/dream-garden') {
    return {
      atmosphere: 'dream_garden',
      speedMultiplier: 0.92,
      calmWeight: 0.62,
      edgeOnly: true,
      disableCompanionTouch: false,
      preferredEdgeMargin: 10,
    };
  }

  if (normalized.startsWith('/play/photo-jigsaw')) {
    return {
      atmosphere: 'photo_jigsaw',
      speedMultiplier: 0.8,
      calmWeight: 0.72,
      edgeOnly: true,
      disableCompanionTouch: true,
      preferredEdgeMargin: 6,
    };
  }

  if (normalized.startsWith('/play/mahjong')) {
    return {
      atmosphere: 'mahjong',
      speedMultiplier: 0.78,
      calmWeight: 0.75,
      edgeOnly: true,
      disableCompanionTouch: true,
      preferredEdgeMargin: 6,
    };
  }

  if (normalized.startsWith('/play/memory-match')) {
    return {
      atmosphere: 'memory_match',
      speedMultiplier: 0.84,
      calmWeight: 0.68,
      edgeOnly: true,
      disableCompanionTouch: true,
      preferredEdgeMargin: 8,
    };
  }

  if (normalized === '/memories') {
    return {
      atmosphere: 'our_memories',
      speedMultiplier: 0.85,
      calmWeight: 0.72,
      edgeOnly: true,
      disableCompanionTouch: false,
      preferredEdgeMargin: 8,
    };
  }

  if (normalized === '/games') {
    return {
      atmosphere: 'games',
      speedMultiplier: 0.95,
      calmWeight: 0.58,
      edgeOnly: true,
      disableCompanionTouch: false,
      preferredEdgeMargin: 10,
    };
  }

  if (normalized === '/photos') {
    return {
      atmosphere: 'photos',
      speedMultiplier: 0.82,
      calmWeight: 0.72,
      edgeOnly: true,
      disableCompanionTouch: false,
      preferredEdgeMargin: 8,
    };
  }

  if (normalized === '/letters') {
    return {
      atmosphere: 'letters',
      speedMultiplier: 0.7,
      calmWeight: 0.82,
      edgeOnly: true,
      disableCompanionTouch: false,
      preferredEdgeMargin: 8,
    };
  }

  return {
    atmosphere: 'other',
    speedMultiplier: 0.88,
    calmWeight: 0.65,
    edgeOnly: true,
    disableCompanionTouch: false,
    preferredEdgeMargin: 10,
  };
}

/**
 * Compute generous visible interior bounds (top-left coordinates for a companion box)
 * keeping Luna and Sol comfortably away from all four screen boundaries.
 */
export function getSafeMovementRect(bounds: ScreenBounds): {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
} {
  const padX = Math.max(36, Math.round(bounds.width * 0.11));
  const rawMaxX = bounds.width - COMPANION_SIZE - padX;
  const fallbackPadX = Math.max(16, Math.floor((bounds.width - COMPANION_SIZE) / 2));
  const minX = rawMaxX >= padX ? padX : fallbackPadX;
  const maxX = Math.max(minX, rawMaxX);

  const minY = Math.max(76, bounds.topInset + 72);
  const maxY = Math.max(
    minY,
    bounds.height - COMPANION_SIZE - Math.max(bounds.bottomInset, 16) - BOTTOM_NAV_CLEARANCE - 24,
  );
  return { minX, maxX, minY, maxY };
}

export function isPointInSafeArea(point: CompanionPoint, bounds: ScreenBounds): boolean {
  const safe = getSafeMovementRect(bounds);
  return (
    point.x >= safe.minX &&
    point.x <= safe.maxX &&
    point.y >= safe.minY &&
    point.y <= safe.maxY
  );
}

/**
 * Compute a natural resting yaw pointing gently inward toward the screen center
 * and viewer so companions never stop facing an outer screen boundary.
 */
export function computeInwardViewerYaw(
  point: CompanionPoint,
  bounds: Pick<ScreenBounds, 'width'>,
  subtleOffsetRad = 0,
): number {
  const safeCenterX = bounds.width * 0.5;
  const actorCenterX = point.x + COMPANION_HALF;
  const halfSpan = Math.max(1, bounds.width * 0.5);
  const inwardBias = Math.max(-0.48, Math.min(0.48, ((safeCenterX - actorCenterX) / halfSpan) * 0.52));

  // If already biased left/right inward, keep any subtle curiosity offset within front-inward bounds.
  const combined = inwardBias + subtleOffsetRad;
  if (actorCenterX < safeCenterX - 18) {
    return Math.max(0.05, Math.min(0.62, combined));
  }
  if (actorCenterX > safeCenterX + 18) {
    return Math.min(-0.05, Math.max(-0.62, combined));
  }
  return Math.max(-0.45, Math.min(0.45, combined));
}

export function clampCompanionPoint(point: CompanionPoint, bounds: ScreenBounds): CompanionPoint {
  const safe = getSafeMovementRect(bounds);
  return {
    x: Math.min(safe.maxX, Math.max(safe.minX, point.x)),
    y: Math.min(safe.maxY, Math.max(safe.minY, point.y)),
  };
}

export function isPointInExclusionZone(
  point: CompanionPoint,
  zones: readonly ExclusionZone[],
): boolean {
  const cLeft = point.x;
  const cRight = point.x + COMPANION_SIZE;
  const cTop = point.y;
  const cBottom = point.y + COMPANION_SIZE;

  for (const zone of zones) {
    if (zone.width <= 0 || zone.height <= 0) {
      continue;
    }
    const zRight = zone.x + zone.width;
    const zBottom = zone.y + zone.height;
    const overlaps = cLeft < zRight && cRight > zone.x && cTop < zBottom && cBottom > zone.y;
    if (overlaps) {
      return true;
    }
  }
  return false;
}

/**
 * Generate a safe interior roaming destination weighted toward central/middle areas
 * and nearby wandering steps, strictly rejecting edges and UI exclusion zones.
 */
export function pickSafeDestination(input: {
  readonly bounds: ScreenBounds;
  readonly profile: ScreenBehaviorProfile;
  readonly exclusionZones: readonly ExclusionZone[];
  readonly currentPos?: CompanionPoint;
  readonly random?: () => number;
}): CompanionPoint {
  const rand = input.random ?? Math.random;
  const safe = getSafeMovementRect(input.bounds);
  const spanX = Math.max(0, safe.maxX - safe.minX);
  const spanY = Math.max(0, safe.maxY - safe.minY);
  const interiorCenter: CompanionPoint = {
    x: safe.minX + spanX * 0.5,
    y: safe.minY + spanY * 0.48,
  };

  for (let attempt = 0; attempt < 18; attempt += 1) {
    let candidate: CompanionPoint;

    if (input.currentPos && attempt < 11 && rand() < 0.65) {
      // Short nearby flight/walk pulled gently toward the screen center for organic wandering.
      const radius = 52 + rand() * 96;
      const angle = rand() * Math.PI * 2;
      const pulledX = input.currentPos.x + (interiorCenter.x - input.currentPos.x) * 0.22;
      const pulledY = input.currentPos.y + (interiorCenter.y - input.currentPos.y) * 0.18;
      candidate = {
        x: pulledX + Math.cos(angle) * radius,
        y: pulledY + Math.sin(angle) * (radius * 0.8),
      };
    } else {
      // Triangular bell weighting strongly favors middle/interior coordinates over outer safe rims.
      const wx = (rand() + rand()) * 0.5;
      const wy = (rand() + rand()) * 0.5;
      candidate = {
        x: safe.minX + wx * spanX,
        y: safe.minY + wy * spanY,
      };
    }

    if (!isPointInSafeArea(candidate, input.bounds)) {
      continue;
    }

    if (!isPointInExclusionZone(candidate, input.exclusionZones)) {
      return candidate;
    }
  }

  // Fallback scan across safe interior grid if central zones are occluded (never picks an outer screen edge).
  for (const wy of [0.48, 0.25, 0.72, 0.04, 0.96, 0, 1]) {
    for (const wx of [0.5, 0.28, 0.72, 0.08, 0.92, 0, 1]) {
      const probe: CompanionPoint = {
        x: safe.minX + wx * spanX,
        y: safe.minY + wy * spanY,
      };
      if (!isPointInExclusionZone(probe, input.exclusionZones)) {
        return probe;
      }
    }
  }

  // If no unobstructed spot is found, stay calmly at the current safe interior position.
  if (input.currentPos) {
    const safeCurrent = clampCompanionPoint(input.currentPos, input.bounds);
    if (!isPointInExclusionZone(safeCurrent, input.exclusionZones)) {
      return safeCurrent;
    }
    return safeCurrent;
  }

  return interiorCenter;
}

export function createInitialCompanions(
  bounds: ScreenBounds,
): { readonly luna: CompanionRuntimeState; readonly sol: CompanionRuntimeState } {
  const safe = getSafeMovementRect(bounds);
  const spanX = Math.max(0, safe.maxX - safe.minX);
  const spanY = Math.max(0, safe.maxY - safe.minY);
  const lunaStart = clampCompanionPoint(
    { x: safe.minX + spanX * 0.24, y: safe.minY + spanY * 0.66 },
    bounds,
  );
  const solStart = clampCompanionPoint(
    { x: safe.minX + spanX * 0.76, y: safe.minY + spanY * 0.26 },
    bounds,
  );

  return {
    luna: {
      id: 'luna',
      x: lunaStart.x,
      y: lunaStart.y,
      targetX: lunaStart.x,
      targetY: lunaStart.y,
      facing: 'right',
      targetYawRad: computeInwardViewerYaw(lunaStart, bounds),
      animation: 'gentle_floating',
      flightPhase: 'normal',
      flightCurve: null,
      lastExitEdge: null,
      speedPxPerSec: 30,
      moveDurationMs: 0,
      holdDurationMs: 3200,
      isInteractingWithPartner: false,
    },
    sol: {
      id: 'sol',
      x: solStart.x,
      y: solStart.y,
      targetX: solStart.x,
      targetY: solStart.y,
      facing: 'left',
      targetYawRad: computeInwardViewerYaw(solStart, bounds),
      animation: 'idle_breathing',
      flightPhase: 'normal',
      flightCurve: null,
      lastExitEdge: null,
      speedPxPerSec: 44,
      moveDurationMs: 0,
      holdDurationMs: 2600,
      isInteractingWithPartner: false,
    },
  };
}

function getDistance(a: CompanionPoint, b: CompanionPoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function resolveFacing(fromX: number, toX: number, fallback: CompanionFacing): CompanionFacing {
  if (Math.abs(toX - fromX) < 4) {
    return fallback;
  }
  return toX >= fromX ? 'right' : 'left';
}

/**
 * Step 1 of tap fly-away: surprised reaction before accelerating into curved flight
 * directly away from the tap position.
 */
export function startTapFlyAway(
  self: CompanionRuntimeState,
  currentPos: CompanionPoint,
  tapPoint?: CompanionPoint,
): CompanionRuntimeState {
  const centerX = currentPos.x + COMPANION_HALF;
  const centerY = currentPos.y + COMPANION_HALF;

  let awayVector: CompanionPoint | null = null;
  if (tapPoint) {
    const dx = centerX - tapPoint.x;
    const dy = centerY - tapPoint.y;
    const mag = Math.hypot(dx, dy);
    awayVector = mag >= 2 ? { x: dx / mag, y: dy / mag } : { x: 0, y: -1 };
  }

  return {
    ...self,
    x: currentPos.x,
    y: currentPos.y,
    targetX: currentPos.x,
    targetY: currentPos.y,
    targetYawRad: awayVector
      ? computeYawForVector(awayVector.x, awayVector.y, self.targetYawRad)
      : 0,
    animation: 'surprised',
    flightPhase: 'surprised_takeoff',
    flightCurve: null,
    tapAwayVector: awayVector,
    moveDurationMs: 0,
    holdDurationMs: self.id === 'sol' ? 140 : 180,
    isInteractingWithPartner: false,
  };
}

/**
 * Step 2 of tap fly-away: build a varied curved quadratic Bézier trajectory off-screen.
 * When triggered by a tap, the initial flight tangent points directly away from the tap
 * position and curves smoothly off-screen.
 */
export function buildFlyAwayDeparture(input: {
  readonly self: CompanionRuntimeState;
  readonly bounds: ScreenBounds;
  readonly random?: () => number;
}): CompanionRuntimeState {
  const rand = input.random ?? Math.random;
  const { self, bounds } = input;
  const isSol = self.id === 'sol';
  const p0: CompanionPoint = { x: self.x, y: self.y };

  let exitEdge: ScreenEdge;
  let p2: CompanionPoint;
  let control: CompanionPoint;

  if (self.tapAwayVector) {
    const { x: dirX, y: dirY } = self.tapAwayVector;
    const minX = -OFFSCREEN_MARGIN;
    const maxX = bounds.width + OFFSCREEN_MARGIN;
    const minY = -OFFSCREEN_MARGIN;
    const maxY = bounds.height + OFFSCREEN_MARGIN;

    const candidates: { readonly edge: ScreenEdge; readonly t: number }[] = [];
    if (dirX < -1e-4) {
      candidates.push({ edge: 'left', t: Math.max(40, (minX - p0.x) / dirX) });
    } else if (dirX > 1e-4) {
      candidates.push({ edge: 'right', t: Math.max(40, (maxX - p0.x) / dirX) });
    }
    if (dirY < -1e-4) {
      candidates.push({ edge: 'top', t: Math.max(40, (minY - p0.y) / dirY) });
    } else if (dirY > 1e-4) {
      candidates.push({ edge: 'bottom', t: Math.max(40, (maxY - p0.y) / dirY) });
    }

    candidates.sort((a, b) => a.t - b.t);
    const chosen = candidates[0] ?? { edge: 'top' as ScreenEdge, t: 320 };
    exitEdge = chosen.edge;

    const rayEndX = p0.x + dirX * chosen.t;
    const rayEndY = p0.y + dirY * chosen.t;

    // Subtle playful arc on the exit endpoint while control strictly follows tapAwayVector,
    // so initial velocity tangent is strictly away from the tap position.
    const perpX = -dirY;
    const perpY = dirX;
    const arcAmount = (rand() < 0.5 ? -1 : 1) * (isSol ? 52 : 34);
    const controlDist = Math.max(90, chosen.t * 0.45);
    control = {
      x: p0.x + dirX * controlDist,
      y: p0.y + dirY * controlDist,
    };

    let endX = rayEndX + perpX * arcAmount;
    let endY = rayEndY + perpY * arcAmount;
    if (exitEdge === 'left') endX = Math.min(minX, endX);
    if (exitEdge === 'right') endX = Math.max(maxX, endX);
    if (exitEdge === 'top') endY = Math.min(minY, endY);
    if (exitEdge === 'bottom') endY = Math.max(maxY, endY);
    p2 = { x: endX, y: endY };
  } else {
    const edges: readonly ScreenEdge[] = ['left', 'right', 'top'];
    exitEdge = edges[Math.floor(rand() * edges.length)] ?? 'top';

    if (exitEdge === 'left') {
      p2 = {
        x: -OFFSCREEN_MARGIN,
        y: Math.max(40, Math.min(bounds.height * 0.72, p0.y - 80 + (rand() - 0.5) * 180)),
      };
    } else if (exitEdge === 'right') {
      p2 = {
        x: bounds.width + OFFSCREEN_MARGIN,
        y: Math.max(40, Math.min(bounds.height * 0.72, p0.y - 80 + (rand() - 0.5) * 180)),
      };
    } else {
      p2 = {
        x: Math.max(24, Math.min(bounds.width - 24, p0.x + (rand() - 0.5) * 260)),
        y: -OFFSCREEN_MARGIN,
      };
    }

    const midX = (p0.x + p2.x) * 0.5;
    const midY = (p0.y + p2.y) * 0.5;
    const arcScale = isSol ? 125 : 78;
    const curveSign = rand() < 0.5 ? -1 : 1;
    control = {
      x: midX + curveSign * (32 + rand() * arcScale * 0.65),
      y: midY - (36 + rand() * arcScale * 0.75),
    };
  }

  const curve: FlightBezierCurve = { p0, control, p2, exitEdge };
  const initialTangent = evaluateQuadraticBezierTangent(curve, 0.15);
  const flightDurationMs = isSol
    ? 980 + Math.round(rand() * 260)
    : 1320 + Math.round(rand() * 320);

  return {
    ...self,
    targetX: p2.x,
    targetY: p2.y,
    facing: resolveFacing(p0.x, p2.x, self.facing),
    targetYawRad: computeYawForVector(initialTangent.x, initialTangent.y, self.targetYawRad),
    animation: 'flying',
    flightPhase: 'flying_away',
    flightCurve: curve,
    tapAwayVector: null,
    lastExitEdge: exitEdge,
    moveDurationMs: flightDurationMs,
    holdDurationMs: flightDurationMs,
    isInteractingWithPartner: false,
  };
}

/**
 * Step 3 of tap fly-away: stay off-screen for a random 3–7 second delay.
 */
export function buildAwayWaitState(
  self: CompanionRuntimeState,
  random: () => number = Math.random,
): CompanionRuntimeState {
  const delayMs = 3000 + Math.round(random() * 4000); // 3.0s – 7.0s
  return {
    ...self,
    x: self.targetX,
    y: self.targetY,
    animation: 'flying',
    flightPhase: 'away',
    flightCurve: null,
    moveDurationMs: 0,
    holdDurationMs: delayMs,
    isInteractingWithPartner: false,
  };
}

/**
 * Step 4 of tap fly-away: return smoothly from a DIFFERENT screen edge than exitEdge.
 */
export function buildReturnFlightState(input: {
  readonly self: CompanionRuntimeState;
  readonly bounds: ScreenBounds;
  readonly profile: ScreenBehaviorProfile;
  readonly exclusionZones: readonly ExclusionZone[];
  readonly random?: () => number;
}): CompanionRuntimeState {
  const rand = input.random ?? Math.random;
  const { self, bounds, profile, exclusionZones } = input;
  const isSol = self.id === 'sol';

  const allEdges: readonly ScreenEdge[] = ['left', 'right', 'top'];
  const candidateEdges = allEdges.filter((edge) => edge !== self.lastExitEdge);
  const entryEdge =
    candidateEdges[Math.floor(rand() * candidateEdges.length)] ??
    (self.lastExitEdge === 'left' ? 'right' : 'left');

  const landing = pickSafeDestination({ bounds, profile, exclusionZones, random: rand });

  let p0: CompanionPoint;
  if (entryEdge === 'left') {
    p0 = { x: -OFFSCREEN_MARGIN, y: Math.max(50, landing.y - 60 + (rand() - 0.5) * 120) };
  } else if (entryEdge === 'right') {
    p0 = {
      x: bounds.width + OFFSCREEN_MARGIN,
      y: Math.max(50, landing.y - 60 + (rand() - 0.5) * 120),
    };
  } else {
    p0 = { x: Math.max(30, Math.min(bounds.width - 30, landing.x + (rand() - 0.5) * 160)), y: -OFFSCREEN_MARGIN };
  }

  const curve: FlightBezierCurve = {
    p0,
    control: {
      x: (p0.x + landing.x) * 0.5 + (rand() - 0.5) * (isSol ? 90 : 55),
      y: Math.min(p0.y, landing.y) - (25 + rand() * 55),
    },
    p2: landing,
    exitEdge: entryEdge,
  };

  const entryTangent = evaluateQuadraticBezierTangent(curve, 0.25);
  const returnDurationMs = isSol
    ? 1250 + Math.round(rand() * 280)
    : 1550 + Math.round(rand() * 320);

  return {
    ...self,
    x: p0.x,
    y: p0.y,
    targetX: landing.x,
    targetY: landing.y,
    facing: resolveFacing(p0.x, landing.x, self.facing),
    targetYawRad: computeYawForVector(entryTangent.x, entryTangent.y, 0),
    animation: isSol ? 'flying' : 'gentle_floating',
    flightPhase: 'returning',
    flightCurve: curve,
    moveDurationMs: returnDurationMs,
    holdDurationMs: returnDurationMs,
    isInteractingWithPartner: false,
  };
}

/**
 * Decide the next organic behaviour step for one companion.
 * Handles both the tap fly-away lifecycle and normal autonomous wandering/interaction.
 */
export function planNextCompanionStep(input: {
  readonly self: CompanionRuntimeState;
  readonly partner: CompanionRuntimeState;
  readonly bounds: ScreenBounds;
  readonly profile: ScreenBehaviorProfile;
  readonly exclusionZones: readonly ExclusionZone[];
  readonly random?: () => number;
}): {
  readonly nextSelf: CompanionRuntimeState;
  readonly partnerReaction?: {
    readonly animation: CompanionAnimationState;
    readonly facing: CompanionFacing;
    readonly targetYawRad: number;
    readonly isInteractingWithPartner: boolean;
  };
} {
  const rand = input.random ?? Math.random;
  const { self, partner, bounds, profile, exclusionZones } = input;

  // Handle active fly-away lifecycle transitions first.
  if (self.flightPhase === 'surprised_takeoff') {
    const departure = buildFlyAwayDeparture({ self, bounds, random: rand });
    const partnerGlances = partner.flightPhase === 'normal' && rand() < 0.65;
    return {
      nextSelf: departure,
      partnerReaction: partnerGlances
        ? {
            animation: 'looking_at_partner',
            facing: resolveFacing(partner.targetX, departure.targetX, partner.facing),
            targetYawRad: computeYawForVector(
              departure.targetX - partner.targetX,
              departure.targetY - partner.targetY,
              partner.targetYawRad,
            ),
            isInteractingWithPartner: false,
          }
        : undefined,
    };
  }

  if (self.flightPhase === 'flying_away') {
    return { nextSelf: buildAwayWaitState(self, rand) };
  }

  if (self.flightPhase === 'away') {
    return {
      nextSelf: buildReturnFlightState({ self, bounds, profile, exclusionZones, random: rand }),
    };
  }

  if (self.flightPhase === 'returning') {
    const settled = clampCompanionPoint({ x: self.targetX, y: self.targetY }, bounds);
    const inwardYaw = computeInwardViewerYaw(settled, bounds);
    return {
      nextSelf: {
        ...self,
        x: settled.x,
        y: settled.y,
        targetX: settled.x,
        targetY: settled.y,
        facing: inwardYaw >= 0 ? 'right' : 'left',
        targetYawRad: inwardYaw,
        animation: self.id === 'sol' ? 'happy' : 'gentle_floating',
        flightPhase: 'normal',
        flightCurve: null,
        moveDurationMs: 0,
        holdDurationMs: 2200 + Math.round(rand() * 1400),
        isInteractingWithPartner: false,
      },
    };
  }

  const isLuna = self.id === 'luna';
  const partnerIsPresent = partner.flightPhase === 'normal';
  const distToPartner = getDistance(self, partner);
  const currentPos = clampCompanionPoint({ x: self.targetX, y: self.targetY }, bounds);

  if (self.isInteractingWithPartner) {
    const restTogether = rand() < (profile.atmosphere === 'letters' ? 0.55 : 0.35);
    if (restTogether) {
      const calmAnim: CompanionAnimationState =
        isLuna && rand() < 0.5 ? 'sleeping' : 'sitting';
      return {
        nextSelf: {
          ...self,
          x: currentPos.x,
          y: currentPos.y,
          targetX: currentPos.x,
          targetY: currentPos.y,
          targetYawRad: computeInwardViewerYaw(currentPos, bounds),
          animation: calmAnim,
          flightPhase: 'normal',
          flightCurve: null,
          moveDurationMs: 0,
          holdDurationMs: 4200 + Math.round(rand() * 3400),
          isInteractingWithPartner: false,
        },
      };
    }
  }

  // If close to partner (and partner is present), occasionally share an affectionate duo interaction.
  if (partnerIsPresent && distToPartner <= PARTNER_MEET_DISTANCE + 16 && rand() < 0.42) {
    const selfFacing = resolveFacing(currentPos.x, partner.targetX, self.facing);
    const partnerFacing = resolveFacing(partner.targetX, currentPos.x, partner.facing);
    return {
      nextSelf: {
        ...self,
        x: currentPos.x,
        y: currentPos.y,
        targetX: currentPos.x,
        targetY: currentPos.y,
        facing: selfFacing,
        targetYawRad: computeYawForVector(
          partner.targetX - currentPos.x,
          partner.targetY - currentPos.y,
          selfFacing === 'right' ? Math.PI * 0.45 : -Math.PI * 0.45,
        ),
        animation: 'interacting',
        flightPhase: 'normal',
        flightCurve: null,
        moveDurationMs: 0,
        holdDurationMs: 3200 + Math.round(rand() * 1800),
        isInteractingWithPartner: true,
      },
      partnerReaction: {
        animation: 'interacting',
        facing: partnerFacing,
        targetYawRad: computeYawForVector(
          currentPos.x - partner.targetX,
          currentPos.y - partner.targetY,
          partnerFacing === 'right' ? Math.PI * 0.45 : -Math.PI * 0.45,
        ),
        isInteractingWithPartner: true,
      },
    };
  }

  const roll = rand();
  const calmThreshold = Math.min(0.84, profile.calmWeight + (isLuna ? 0.08 : -0.06));

  // 1. Quiet resting / observing in place with subtle inward-facing 3D turns (never staring out an edge).
  if (roll < calmThreshold) {
    const sub = rand();
    let animation: CompanionAnimationState;
    let facing = self.facing;
    let targetYawRad = computeInwardViewerYaw(currentPos, bounds, (rand() - 0.5) * 0.24);

    if (sub < 0.22) {
      animation = 'idle_breathing';
    } else if (sub < 0.4) {
      animation = 'gentle_floating';
    } else if (sub < 0.56) {
      animation = 'sitting';
    } else if (sub < 0.68) {
      animation = isLuna || profile.atmosphere === 'letters' ? 'sleeping' : 'sitting';
      targetYawRad = computeInwardViewerYaw(currentPos, bounds);
    } else if (sub < 0.8) {
      animation = 'looking_around';
      targetYawRad = computeInwardViewerYaw(currentPos, bounds, (rand() - 0.5) * 0.44);
    } else if (sub < 0.91 && partnerIsPresent) {
      animation = 'looking_at_partner';
      facing = resolveFacing(currentPos.x, partner.targetX, self.facing);
      targetYawRad = computeYawForVector(
        partner.targetX - currentPos.x,
        partner.targetY - currentPos.y,
        computeInwardViewerYaw(currentPos, bounds),
      );
    } else {
      animation = isLuna ? 'happy' : 'playful';
      targetYawRad = computeInwardViewerYaw(currentPos, bounds);
    }

    return {
      nextSelf: {
        ...self,
        x: currentPos.x,
        y: currentPos.y,
        targetX: currentPos.x,
        targetY: currentPos.y,
        facing,
        targetYawRad,
        animation,
        flightPhase: 'normal',
        flightCurve: null,
        moveDurationMs: 0,
        holdDurationMs: 3000 + Math.round(rand() * 3600),
        isInteractingWithPartner: false,
      },
    };
  }

  // 2. Short natural roaming or intentional approach toward partner inside the safe interior.
  const wantsToVisitPartner =
    partnerIsPresent && roll < calmThreshold + (1 - calmThreshold) * 0.28;
  let destination: CompanionPoint;

  if (wantsToVisitPartner) {
    const offsetX = currentPos.x <= partner.targetX ? -PARTNER_SEPARATION_X : PARTNER_SEPARATION_X;
    const rawNear = clampCompanionPoint(
      {
        x: partner.targetX + offsetX,
        y: partner.targetY + (rand() - 0.5) * 20,
      },
      bounds,
    );
    destination = isPointInExclusionZone(rawNear, exclusionZones)
      ? pickSafeDestination({
          bounds,
          profile,
          exclusionZones,
          currentPos,
          random: rand,
        })
      : rawNear;
  } else {
    destination = pickSafeDestination({
      bounds,
      profile,
      exclusionZones,
      currentPos,
      random: rand,
    });
  }

  const dx = destination.x - currentPos.x;
  const dy = destination.y - currentPos.y;
  const distance = Math.hypot(dx, dy);

  if (distance < 8) {
    const calmYaw = computeInwardViewerYaw(currentPos, bounds);
    return {
      nextSelf: {
        ...self,
        x: currentPos.x,
        y: currentPos.y,
        targetX: currentPos.x,
        targetY: currentPos.y,
        facing: calmYaw >= 0 ? 'right' : 'left',
        targetYawRad: calmYaw,
        animation: isLuna ? 'gentle_floating' : 'idle_breathing',
        flightPhase: 'normal',
        flightCurve: null,
        moveDurationMs: 0,
        holdDurationMs: 2600 + Math.round(rand() * 1800),
        isInteractingWithPartner: false,
      },
    };
  }

  const baseSpeed = (isLuna ? 30 : 46) * profile.speedMultiplier;
  const moveDurationMs = Math.max(
    1400,
    Math.min(5800, Math.round((distance / Math.max(16, baseSpeed)) * 1000)),
  );
  const isVerticalHeavy = Math.abs(dy) > Math.abs(dx) * 0.9;
  const moveAnim: CompanionAnimationState =
    isVerticalHeavy || distance > 170
      ? isLuna
        ? 'gentle_floating'
        : 'flying'
      : 'walking';

  return {
    nextSelf: {
      ...self,
      x: currentPos.x,
      y: currentPos.y,
      targetX: destination.x,
      targetY: destination.y,
      facing: resolveFacing(currentPos.x, destination.x, self.facing),
      targetYawRad: computeYawForVector(dx, dy, computeInwardViewerYaw(destination, bounds)),
      animation: moveAnim,
      flightPhase: 'normal',
      flightCurve: null,
      speedPxPerSec: baseSpeed,
      moveDurationMs,
      holdDurationMs: moveDurationMs + 900 + Math.round(rand() * 1400),
      isInteractingWithPartner: false,
    },
  };
}

export function getAtmosphereSummary(atmosphere: ScreenAtmosphere): string {
  return atmosphere;
}

export function getCompanionName(id: CompanionId): string {
  return id === 'luna' ? 'Luna' : 'Sol';
}
