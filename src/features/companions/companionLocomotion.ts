import type { CompanionAnimationState, CompanionFlightPhase, CompanionId } from './types';

function shortestAngleDelta(fromRad: number, toRad: number): number {
  let diff = (toRad - fromRad) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

export interface CompanionPersonalityProfile {
  readonly id: CompanionId;
  readonly turnSpeed: number;
  readonly strideLengthPx: number;
  readonly baseWalkStrideAmp: number;
  readonly runSpeedThresholdPx: number;
  readonly hopProbabilityRate: number;
  readonly hopHeight: number;
  readonly wingIdleSpeed: number;
  readonly wingIdleAmp: number;
  readonly wingFlySpeed: number;
  readonly wingFlyAmp: number;
  readonly tailBaseSpeed: number;
  readonly tailBaseAmp: number;
  readonly earCuriousAmp: number;
  readonly bankFactor: number;
  readonly settleSensitivity: number;
}

export const COMPANION_PERSONALITIES: Record<CompanionId, CompanionPersonalityProfile> = {
  luna: {
    id: 'luna',
    turnSpeed: 5.5, // Graceful, unhurried turns
    strideLengthPx: 54,
    baseWalkStrideAmp: 0.34, // Soft, measured steps
    runSpeedThresholdPx: 68,
    hopProbabilityRate: 0, // Serene glide, no abrupt hops
    hopHeight: 0,
    wingIdleSpeed: 2.3,
    wingIdleAmp: 0.14, // Delicate breathing wing gesture
    wingFlySpeed: 8.6,
    wingFlyAmp: 0.36,
    tailBaseSpeed: 2.1,
    tailBaseAmp: 0.12,
    earCuriousAmp: 0.045,
    bankFactor: 0.38,
    settleSensitivity: 0.75,
  },
  sol: {
    id: 'sol',
    turnSpeed: 9.8, // Quick, attentive turns
    strideLengthPx: 42,
    baseWalkStrideAmp: 0.44, // Bouncy, energetic steps
    runSpeedThresholdPx: 56,
    hopProbabilityRate: 0.42, // Occasional joyful hops during playful/walking movement
    hopHeight: 0.18,
    wingIdleSpeed: 3.1,
    wingIdleAmp: 0.17,
    wingFlySpeed: 10.8,
    wingFlyAmp: 0.42,
    tailBaseSpeed: 4.2,
    tailBaseAmp: 0.24, // Expressive tail wag
    earCuriousAmp: 0.11, // Perky, curious ear flicks
    bankFactor: 0.56,
    settleSensitivity: 1.0,
  },
};

export interface LocomotionRuntimeState {
  readonly id: CompanionId;
  stridePhase: number;
  wingPhaseLeft: number;
  wingPhaseRight: number;
  tailPhase: number;
  earPhase: number;
  hopPhase: number;
  hopCooldownSec: number;
  isHopping: boolean;
  walkWeight: number;
  runWeight: number;
  flyWeight: number;
  idleWeight: number;
  anticipation: number;
  settleEnergy: number;
  settlePhase: number;
  wasMoving: boolean;
  prevSpeedPxPerSec: number;
  prevYawRad: number;
}

export interface LocomotionStepInput {
  readonly dt: number;
  readonly elapsed: number;
  readonly animation: CompanionAnimationState;
  readonly flightPhase: CompanionFlightPhase;
  readonly speedPxPerSec: number;
  readonly accelerationPxPerSec2: number;
  readonly targetYawRad: number;
  readonly reduceMotion: boolean;
}

export interface LocomotionPoseOutput {
  readonly yawRad: number;
  readonly pitchRad: number;
  readonly bankRollRad: number;
  readonly bodyBob: number;
  readonly hopOffset: number;
  readonly settleOffset: number;
  readonly anticipation: number;
  readonly squashY: number;
  readonly hipSway: number;
  readonly hipRoll: number;
  readonly spineFlex: number;
  readonly leftLegSwing: number;
  readonly rightLegSwing: number;
  readonly leftKneeBend: number;
  readonly rightKneeBend: number;
  readonly leftArmSwing: number;
  readonly rightArmSwing: number;
  readonly headYaw: number;
  readonly headPitch: number;
  readonly headTilt: number;
  readonly leftWingFlap: number;
  readonly leftWingTipLag: number;
  readonly rightWingFlap: number;
  readonly rightWingTipLag: number;
  readonly tailWaveBase: number;
  readonly tailWaveMid: number;
  readonly tailWaveTip: number;
  readonly leftEarFlick: number;
  readonly rightEarFlick: number;
  readonly walkWeight: number;
  readonly runWeight: number;
  readonly flyWeight: number;
  readonly idleWeight: number;
}

export function createInitialLocomotionState(
  id: CompanionId,
  initialYawRad = 0,
): LocomotionRuntimeState {
  const phaseSeed = id === 'sol' ? 1.15 : 0;
  return {
    id,
    stridePhase: 0,
    wingPhaseLeft: phaseSeed,
    wingPhaseRight: phaseSeed + 0.14,
    tailPhase: phaseSeed * 0.7,
    earPhase: phaseSeed * 1.4,
    hopPhase: 0,
    hopCooldownSec: id === 'sol' ? 1.4 : 99,
    isHopping: false,
    walkWeight: 0,
    runWeight: 0,
    flyWeight: 0,
    idleWeight: 1,
    anticipation: 0,
    settleEnergy: 0,
    settlePhase: 0,
    wasMoving: false,
    prevSpeedPxPerSec: 0,
    prevYawRad: initialYawRad,
  };
}

function dampAlpha(rate: number, dt: number): number {
  if (dt <= 0) {
    return 0;
  }
  return 1 - Math.exp(-rate * dt);
}

/**
 * Advances skeletal locomotion phases and gait blend weights with zero allocations,
 * synchronizing foot placement to ground velocity so feet never slide.
 */
export function stepCompanionLocomotion(
  state: LocomotionRuntimeState,
  input: LocomotionStepInput,
): LocomotionPoseOutput {
  const profile = COMPANION_PERSONALITIES[state.id];
  const dt = Math.min(0.08, Math.max(0, input.dt));

  if (input.reduceMotion) {
    const yawDelta = shortestAngleDelta(state.prevYawRad, input.targetYawRad);
    state.prevYawRad += yawDelta;
    state.walkWeight = 0;
    state.runWeight = 0;
    state.flyWeight = 0;
    state.idleWeight = 1;
    state.anticipation = 0;
    state.settleEnergy = 0;
    state.isHopping = false;
    state.wasMoving = false;
    state.prevSpeedPxPerSec = 0;

    return {
      yawRad: state.prevYawRad,
      pitchRad: 0,
      bankRollRad: 0,
      bodyBob: 0,
      hopOffset: 0,
      settleOffset: 0,
      anticipation: 0,
      squashY: 1,
      hipSway: 0,
      hipRoll: 0,
      spineFlex: 0,
      leftLegSwing: 0,
      rightLegSwing: 0,
      leftKneeBend: 0,
      rightKneeBend: 0,
      leftArmSwing: 0,
      rightArmSwing: 0,
      headYaw: 0,
      headPitch: 0,
      headTilt: 0,
      leftWingFlap: 0,
      leftWingTipLag: 0,
      rightWingFlap: 0,
      rightWingTipLag: 0,
      tailWaveBase: 0,
      tailWaveMid: 0,
      tailWaveTip: 0,
      leftEarFlick: 0,
      rightEarFlick: 0,
      walkWeight: 0,
      runWeight: 0,
      flyWeight: 0,
      idleWeight: 1,
    };
  }

  const speed = Math.max(0, input.speedPxPerSec);
  const isFlightMode =
    input.flightPhase === 'flying_away' ||
    input.flightPhase === 'returning' ||
    input.animation === 'flying';

  const isGroundMoving = !isFlightMode && speed > 4.5;
  const isMoving = isFlightMode || isGroundMoving;

  // Trigger landing settle when transitioning from motion to a calm stop.
  if (state.wasMoving && !isMoving) {
    const stopImpulse = Math.min(1, Math.max(0.25, state.prevSpeedPxPerSec / 65));
    state.settleEnergy = Math.max(state.settleEnergy, stopImpulse * profile.settleSensitivity);
    state.settlePhase = 0;
  }
  state.wasMoving = isMoving;
  state.prevSpeedPxPerSec = speed;

  // Target gait blend weights.
  const targetFly = isFlightMode ? 1 : input.animation === 'gentle_floating' && speed > 6 ? 0.55 : 0;
  const runRatio = Math.max(
    0,
    Math.min(1, (speed - profile.runSpeedThresholdPx * 0.72) / 36),
  );
  const targetWalk = isGroundMoving ? (1 - runRatio * 0.65) * (1 - targetFly) : 0;
  const targetRun = isGroundMoving ? runRatio * (1 - targetFly) : 0;
  const targetIdle = Math.max(0, 1 - Math.min(1, targetWalk + targetRun + targetFly));

  const blend = dampAlpha(8.5, dt);
  state.walkWeight += (targetWalk - state.walkWeight) * blend;
  state.runWeight += (targetRun - state.runWeight) * blend;
  state.flyWeight += (targetFly - state.flyWeight) * blend;
  state.idleWeight += (targetIdle - state.idleWeight) * blend;

  // Anticipation crouch during surprised takeoff reaction.
  const targetAnticipation = input.flightPhase === 'surprised_takeoff' ? 1 : 0;
  state.anticipation += (targetAnticipation - state.anticipation) * dampAlpha(16, dt);

  // Damped settle bounce decay.
  if (state.settleEnergy > 0.002) {
    state.settlePhase += dt * 15;
    state.settleEnergy *= Math.exp(-5.8 * dt);
    if (state.settleEnergy < 0.002) {
      state.settleEnergy = 0;
    }
  }
  const settleOffset = -Math.sin(state.settlePhase) * state.settleEnergy * 0.095;

  // Personality-weighted smooth yaw turn + turn-rate banking.
  const turnAlpha = dampAlpha(
    profile.turnSpeed * (input.flightPhase === 'flying_away' ? 1.5 : 1),
    dt,
  );
  const yawDelta = shortestAngleDelta(state.prevYawRad, input.targetYawRad);
  state.prevYawRad += yawDelta * turnAlpha;

  // Stride phase strictly follows true ground speed (frozen when speed == 0 -> no foot sliding!).
  const groundStrideWeight = state.walkWeight + state.runWeight * 1.3;
  if (isGroundMoving && dt > 0) {
    const cyclesPerSec = speed / Math.max(20, profile.strideLengthPx);
    state.stridePhase += dt * cyclesPerSec * Math.PI * 2;
  }

  // Sol's occasional playful hops (walking, playful, happy).
  const canHop =
    profile.hopProbabilityRate > 0 &&
    !isFlightMode &&
    input.flightPhase === 'normal' &&
    (isGroundMoving || input.animation === 'playful' || input.animation === 'happy');

  if (!state.isHopping) {
    state.hopCooldownSec = Math.max(0, state.hopCooldownSec - dt);
    if (canHop && state.hopCooldownSec <= 0) {
      // Deterministic-friendly trigger cadence driven smoothly by elapsed phase.
      state.isHopping = true;
      state.hopPhase = 0;
      state.hopCooldownSec = 2.6 + (Math.sin(input.elapsed * 1.7) * 0.5 + 0.5) * 2.2;
    }
  }

  let hopOffset = 0;
  let hopSquash = 0;
  if (state.isHopping) {
    state.hopPhase += dt * 3.1;
    if (state.hopPhase >= Math.PI) {
      state.isHopping = false;
      state.hopPhase = 0;
      state.settleEnergy = Math.max(state.settleEnergy, 0.35);
      state.settlePhase = 0;
    } else {
      const arc = Math.sin(state.hopPhase);
      hopOffset = arc * profile.hopHeight;
      hopSquash = arc * 0.08 - (1 - arc) * 0.04;
    }
  }

  // Independent left/right wing oscillators (slight organic asymmetry in phase).
  let targetWingSpeed = profile.wingIdleSpeed;
  let targetWingAmp = profile.wingIdleAmp;
  if (input.animation === 'sleeping') {
    targetWingSpeed = 1.25;
    targetWingAmp = 0.045;
  } else if (input.animation === 'sitting') {
    targetWingSpeed = 1.65;
    targetWingAmp = 0.08;
  } else if (input.animation === 'happy' || input.animation === 'playful') {
    targetWingSpeed = profile.wingFlySpeed * 0.78;
    targetWingAmp = profile.wingFlyAmp * 0.74;
  } else if (input.flightPhase === 'flying_away') {
    targetWingSpeed = profile.wingFlySpeed * 1.38;
    targetWingAmp = profile.wingFlyAmp * 1.18;
  } else if (isFlightMode) {
    targetWingSpeed = profile.wingFlySpeed;
    targetWingAmp = profile.wingFlyAmp;
  } else if (isGroundMoving) {
    targetWingSpeed = profile.wingIdleSpeed + 2.2;
    targetWingAmp = profile.wingIdleAmp * 1.25;
  }

  state.wingPhaseLeft += dt * targetWingSpeed;
  state.wingPhaseRight += dt * (targetWingSpeed * 1.03);

  const leftWingFlap =
    Math.sin(state.wingPhaseLeft) * targetWingAmp - state.anticipation * 0.22;
  const leftWingTipLag = Math.sin(state.wingPhaseLeft - 0.68) * (targetWingAmp * 0.78);
  const rightWingFlap =
    Math.sin(state.wingPhaseRight) * targetWingAmp - state.anticipation * 0.22;
  const rightWingTipLag = Math.sin(state.wingPhaseRight - 0.68) * (targetWingAmp * 0.78);

  // Expressive tail wave with traveling follow-through phase offsets.
  const tailSpeed =
    profile.tailBaseSpeed *
    (input.animation === 'happy' || input.animation === 'playful'
      ? 1.8
      : isFlightMode
        ? 1.45
        : isGroundMoving
          ? 1.25
          : input.animation === 'sleeping'
            ? 0.45
            : 1);
  const tailAmp =
    profile.tailBaseAmp *
    (input.animation === 'happy' || input.animation === 'playful'
      ? 1.55
      : input.animation === 'sleeping'
        ? 0.35
        : 1);

  state.tailPhase += dt * tailSpeed;
  const tailWaveBase = Math.sin(state.tailPhase) * tailAmp;
  const tailWaveMid = Math.sin(state.tailPhase - 0.65) * tailAmp * 1.15;
  const tailWaveTip = Math.sin(state.tailPhase - 1.3) * tailAmp * 1.25;

  // Independent subtle ear movements (curious asymmetric micro-twitches).
  state.earPhase += dt * (state.id === 'sol' ? 2.4 : 1.5);
  const earBoost =
    input.animation === 'looking_around' ||
    input.animation === 'looking_at_partner' ||
    input.animation === 'surprised'
      ? 1.6
      : 1;
  const leftEarFlick =
    Math.sin(state.earPhase) * profile.earCuriousAmp * earBoost +
    Math.sin(state.earPhase * 2.7) * (profile.earCuriousAmp * 0.35);
  const rightEarFlick =
    Math.sin(state.earPhase * 0.92 + 1.05) * profile.earCuriousAmp * earBoost;

  // Bipedal/quadruped alternating leg & counter-swinging arm gait + foot-plant arc.
  const gaitScale = Math.min(1, groundStrideWeight) * (1 - state.flyWeight * 0.75);
  const strideSin = Math.sin(state.stridePhase);
  const strideOppSin = Math.sin(state.stridePhase + Math.PI);
  const legAmp = profile.baseWalkStrideAmp * gaitScale;

  const flightTuck = state.flyWeight * 0.24;
  const leftLegSwing = strideSin * legAmp + flightTuck;
  const rightLegSwing = strideOppSin * legAmp + flightTuck;

  // Lift knee cleanly during swing-forward phase, plant smoothly on stance phase.
  const leftKneeBend = Math.max(0, Math.cos(state.stridePhase)) * (legAmp * 0.95) + state.flyWeight * 0.28;
  const rightKneeBend =
    Math.max(0, Math.cos(state.stridePhase + Math.PI)) * (legAmp * 0.95) + state.flyWeight * 0.28;

  // Counter-swinging arms + subtle happy gesture wave.
  const gestureArm =
    input.animation === 'happy' || input.animation === 'playful' || input.animation === 'interacting'
      ? Math.sin(input.elapsed * 4.8) * 0.18
      : 0;
  const leftArmSwing = strideOppSin * (legAmp * 0.7) + gestureArm - state.anticipation * 0.14;
  const rightArmSwing = strideSin * (legAmp * 0.7) - gestureArm * 0.85 - state.anticipation * 0.14;

  // Double-frequency vertical step bob + side-to-side hip weight shift during stance.
  const walkBob = Math.abs(strideSin) * (state.id === 'sol' ? 0.065 : 0.042) * gaitScale;
  const hoverBob =
    Math.sin(input.elapsed * (state.id === 'sol' ? 2.5 : 1.9)) *
    (0.032 + state.flyWeight * 0.06) *
    (input.animation === 'sleeping' ? 0.35 : 1);
  const crouchDrop = -state.anticipation * 0.085;
  const bodyBob = walkBob + hoverBob + crouchDrop;

  const hipSway = strideSin * (state.id === 'sol' ? 0.075 : 0.06) * gaitScale;
  const hipRoll = Math.cos(state.stridePhase) * 0.055 * gaitScale;
  const spineFlex =
    Math.sin(input.elapsed * 1.9) * 0.025 +
    (state.flyWeight * -0.14) -
    state.anticipation * 0.16;

  // Pitch from forward acceleration / flight + banking roll into turns.
  const accelPitch = Math.max(-0.18, Math.min(0.18, -input.accelerationPxPerSec2 * 0.0008));
  const flightPitch =
    input.flightPhase === 'flying_away'
      ? -0.26
      : input.flightPhase === 'returning'
        ? -0.09
        : state.flyWeight * -0.14;
  const pitchRad = flightPitch + accelPitch + state.anticipation * 0.16;
  const bankRollRad = Math.max(-0.34, Math.min(0.34, -yawDelta * profile.bankFactor));

  // Natural head look & counter-stabilization during walks.
  let headYaw = Math.sin(input.elapsed * 0.72) * 0.075 - hipSway * 0.45;
  let headPitch = input.animation === 'sleeping' ? 0.16 : input.animation === 'surprised' ? -0.14 : -pitchRad * 0.35;
  let headTilt = -hipRoll * 0.55;

  if (input.animation === 'looking_around') {
    headYaw = Math.sin(input.elapsed * 1.45) * 0.32;
    headTilt += Math.cos(input.elapsed * 1.05) * 0.11;
  } else if (input.animation === 'looking_at_partner' || input.animation === 'interacting') {
    headTilt += 0.13;
    headYaw = Math.sin(input.elapsed * 0.95) * 0.1;
  } else if (input.animation === 'playful') {
    headTilt += Math.sin(input.elapsed * 2.8) * 0.12;
  }

  // Volume-preserving breathing & crouch/hop squash-stretch.
  const sitSquash = input.animation === 'sitting' ? -0.05 : input.animation === 'sleeping' ? -0.06 : 0;
  const breathPulse = Math.sin(input.elapsed * (state.id === 'sol' ? 2.6 : 1.9)) * 0.02;
  const squashY = Math.max(
    0.84,
    Math.min(1.14, 1 + breathPulse + sitSquash - state.anticipation * 0.11 + hopSquash + settleOffset * 0.8),
  );

  return {
    yawRad: state.prevYawRad,
    pitchRad,
    bankRollRad,
    bodyBob,
    hopOffset,
    settleOffset,
    anticipation: state.anticipation,
    squashY,
    hipSway,
    hipRoll,
    spineFlex,
    leftLegSwing,
    rightLegSwing,
    leftKneeBend,
    rightKneeBend,
    leftArmSwing,
    rightArmSwing,
    headYaw,
    headPitch,
    headTilt,
    leftWingFlap,
    leftWingTipLag,
    rightWingFlap,
    rightWingTipLag,
    tailWaveBase,
    tailWaveMid,
    tailWaveTip,
    leftEarFlick,
    rightEarFlick,
    walkWeight: state.walkWeight,
    runWeight: state.runWeight,
    flyWeight: state.flyWeight,
    idleWeight: state.idleWeight,
  };
}
