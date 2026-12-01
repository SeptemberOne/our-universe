import * as THREE from 'three';

import {
  COMPANION_HALF,
  computeYawForVector,
  evaluateQuadraticBezier,
  evaluateQuadraticBezierTangent,
} from './companionEngine';
import {
  buildLuna3D,
  buildSol3D,
  createCelestialLighting,
  createParticleTrail3D,
  type CompanionRig3D,
  type ParticleTrail3D,
  updateCompanionRig3D,
} from './companionModels3D';
import type { CompanionId, CompanionPoint, CompanionRuntimeState } from './types';

export interface CompanionSceneStateInput {
  readonly luna: CompanionRuntimeState;
  readonly sol: CompanionRuntimeState;
  readonly width: number;
  readonly height: number;
  readonly reduceMotion: boolean;
}

interface ActorMotionTrack {
  lastStateRef: CompanionRuntimeState | null;
  startX: number;
  startY: number;
  currentX: number;
  currentY: number;
  elapsedMs: number;
  trailAccumSec: number;
}

const MODEL_WORLD_SCALE = 23.5;

function easeInOutSine(t: number): number {
  return -(Math.cos(Math.PI * t) - 1) / 2;
}

function easeInQuad(t: number): number {
  return t * t;
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

/**
 * Shared Three.js scene controller used identically by both WebGL <canvas> (web)
 * and expo-gl <GLView> (native iOS/Android Expo Go).
 */
export class CompanionSceneController {
  readonly scene: THREE.Scene;
  readonly camera: THREE.OrthographicCamera;
  readonly lunaRig: CompanionRig3D;
  readonly solRig: CompanionRig3D;
  readonly lunaTrail: ParticleTrail3D;
  readonly solTrail: ParticleTrail3D;

  private elapsedSec = 0;
  private readonly tracks: Record<CompanionId, ActorMotionTrack>;

  constructor(initial: CompanionSceneStateInput) {
    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(
      0,
      Math.max(1, initial.width),
      0,
      -Math.max(1, initial.height),
      -400,
      400,
    );
    this.camera.position.set(0, 0, 220);

    createCelestialLighting(this.scene);

    this.lunaRig = buildLuna3D();
    this.lunaRig.root.scale.setScalar(MODEL_WORLD_SCALE);
    this.scene.add(this.lunaRig.root);

    this.solRig = buildSol3D();
    this.solRig.root.scale.setScalar(MODEL_WORLD_SCALE);
    this.scene.add(this.solRig.root);

    this.lunaTrail = createParticleTrail3D('luna', 28);
    this.solTrail = createParticleTrail3D('sol', 28);
    this.scene.add(this.lunaTrail.group, this.solTrail.group);

    this.tracks = {
      luna: {
        lastStateRef: initial.luna,
        startX: initial.luna.x,
        startY: initial.luna.y,
        currentX: initial.luna.x,
        currentY: initial.luna.y,
        elapsedMs: 0,
        trailAccumSec: 0,
      },
      sol: {
        lastStateRef: initial.sol,
        startX: initial.sol.x,
        startY: initial.sol.y,
        currentX: initial.sol.x,
        currentY: initial.sol.y,
        elapsedMs: 0,
        trailAccumSec: 0,
      },
    };

    this.step(initial, 0);
  }

  resize(width: number, height: number): void {
    this.camera.left = 0;
    this.camera.right = Math.max(1, width);
    this.camera.top = 0;
    this.camera.bottom = -Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  getLivePositions(): { readonly luna: CompanionPoint; readonly sol: CompanionPoint } {
    return {
      luna: { x: this.tracks.luna.currentX, y: this.tracks.luna.currentY },
      sol: { x: this.tracks.sol.currentX, y: this.tracks.sol.currentY },
    };
  }

  step(input: CompanionSceneStateInput, dtSec: number): void {
    const safeDt = Math.min(0.08, Math.max(0, dtSec));
    this.elapsedSec += safeDt;

    this.updateOne('luna', this.lunaRig, this.lunaTrail, input.luna, safeDt, input.reduceMotion);
    this.updateOne('sol', this.solRig, this.solTrail, input.sol, safeDt, input.reduceMotion);

    this.lunaTrail.update(safeDt);
    this.solTrail.update(safeDt);
  }

  private updateOne(
    id: CompanionId,
    rig: CompanionRig3D,
    trail: ParticleTrail3D,
    state: CompanionRuntimeState,
    dtSec: number,
    reduceMotion: boolean,
  ): void {
    const track = this.tracks[id];

    if (track.lastStateRef !== state) {
      track.lastStateRef = state;
      track.elapsedMs = 0;
      if (state.flightPhase === 'returning' && state.flightCurve) {
        track.startX = state.flightCurve.p0.x;
        track.startY = state.flightCurve.p0.y;
        track.currentX = state.flightCurve.p0.x;
        track.currentY = state.flightCurve.p0.y;
      } else {
        track.startX = track.currentX;
        track.startY = track.currentY;
      }
    }

    if (state.flightPhase === 'away') {
      rig.root.visible = false;
      track.currentX = state.targetX;
      track.currentY = state.targetY;
      return;
    }

    rig.root.visible = true;
    track.elapsedMs += dtSec * 1000;

    let dynamicYaw = state.targetYawRad;

    if (reduceMotion || state.moveDurationMs <= 0) {
      track.currentX = state.targetX;
      track.currentY = state.targetY;
    } else {
      const rawT = Math.min(1, track.elapsedMs / Math.max(1, state.moveDurationMs));

      if (state.flightCurve) {
        // Accelerating take-off for fly-away; smooth decelerating glide for return.
        const easedT =
          state.flightPhase === 'flying_away' ? easeInQuad(rawT) : easeOutCubic(rawT);
        const pos = evaluateQuadraticBezier(state.flightCurve, easedT);
        track.currentX = pos.x;
        track.currentY = pos.y;

        const tangent = evaluateQuadraticBezierTangent(state.flightCurve, easedT);
        dynamicYaw = computeYawForVector(tangent.x, tangent.y, rig.currentYawRad);

        // Emit subtle magical particle trail during flight.
        track.trailAccumSec += dtSec;
        const spawnInterval = id === 'sol' ? 0.042 : 0.055;
        if (track.trailAccumSec >= spawnInterval && rawT < 0.96) {
          track.trailAccumSec = 0;
          trail.spawn(track.currentX + COMPANION_HALF, -(track.currentY + COMPANION_HALF), 0);
        }
      } else {
        const easedT = easeInOutSine(rawT);
        track.currentX = track.startX + (state.targetX - track.startX) * easedT;
        track.currentY = track.startY + (state.targetY - track.startY) * easedT;
      }
    }

    rig.root.position.set(
      track.currentX + COMPANION_HALF,
      -(track.currentY + COMPANION_HALF),
      id === 'luna' ? 10 : 0,
    );

    updateCompanionRig3D({
      rig,
      animation: state.animation,
      flightPhase: state.flightPhase,
      targetYawRad: dynamicYaw,
      dt: dtSec,
      elapsed: this.elapsedSec + (id === 'sol' ? 1.4 : 0),
      reduceMotion,
    });
  }

  dispose(): void {
    this.lunaRig.dispose();
    this.solRig.dispose();
    this.lunaTrail.dispose();
    this.solTrail.dispose();
  }
}
