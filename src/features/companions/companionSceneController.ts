import * as THREE from 'three';

import {
  COMPANION_HALF,
  computeInwardViewerYaw,
  computeYawForVector,
  evaluateQuadraticBezier,
  evaluateQuadraticBezierTangent,
  shortestAngleDelta,
} from './companionEngine';
import {
  COMPANION_GLB_URLS,
  type GlbCompanionRig,
  loadCompanionGlbRig,
  updateGlbCompanionRig,
} from './companionGlbRig';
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

export interface CompanionSceneControllerOptions {
  readonly enableGlbModels?: boolean;
  readonly loadGlbModel?: (id: CompanionId) => Promise<GlbCompanionRig>;
  readonly onModelLoaded?: () => void;
}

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
  prevX: number;
  prevY: number;
  prevSpeedPxPerSec: number;
  elapsedMs: number;
  trailAccumSec: number;
}

const MODEL_WORLD_SCALE = 25.5;

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function easeInCubic(t: number): number {
  return t * t * t;
}

function easeOutQuint(t: number): number {
  return 1 - Math.pow(1 - t, 5);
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
  private isDisposed = false;
  private glbLunaRig: GlbCompanionRig | null = null;
  private glbSolRig: GlbCompanionRig | null = null;
  private glbLoadFailed: Record<CompanionId, boolean> = { luna: false, sol: false };
  private readonly enableGlbModels: boolean;
  private readonly tracks: Record<CompanionId, ActorMotionTrack>;

  constructor(initial: CompanionSceneStateInput, options?: CompanionSceneControllerOptions) {
    this.enableGlbModels = Boolean(options?.enableGlbModels);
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
    if (this.enableGlbModels) {
      // Soft neutral fill keeps baked PBR GLB textures clear against deep-space backdrops.
      const pbrFill = new THREE.AmbientLight(0xffffff, 0.55);
      this.scene.add(pbrFill);
    }

    this.lunaRig = buildLuna3D();
    this.lunaRig.root.scale.setScalar(MODEL_WORLD_SCALE);
    this.lunaRig.root.visible = !this.enableGlbModels;
    this.scene.add(this.lunaRig.root);

    this.solRig = buildSol3D();
    this.solRig.root.scale.setScalar(MODEL_WORLD_SCALE);
    this.solRig.root.visible = !this.enableGlbModels;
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
        prevX: initial.luna.x,
        prevY: initial.luna.y,
        prevSpeedPxPerSec: 0,
        elapsedMs: 0,
        trailAccumSec: 0,
      },
      sol: {
        lastStateRef: initial.sol,
        startX: initial.sol.x,
        startY: initial.sol.y,
        currentX: initial.sol.x,
        currentY: initial.sol.y,
        prevX: initial.sol.x,
        prevY: initial.sol.y,
        prevSpeedPxPerSec: 0,
        elapsedMs: 0,
        trailAccumSec: 0,
      },
    };

    this.step(initial, 0);

    if (this.enableGlbModels) {
      void this.loadGlbCompanion('luna', options?.loadGlbModel, options?.onModelLoaded);
      void this.loadGlbCompanion('sol', options?.loadGlbModel, options?.onModelLoaded);
    }
  }

  private async loadGlbCompanion(
    id: CompanionId,
    customLoader?: (id: CompanionId) => Promise<GlbCompanionRig>,
    onModelLoaded?: () => void,
  ): Promise<void> {
    try {
      const rig = customLoader
        ? await customLoader(id)
        : await loadCompanionGlbRig(id, COMPANION_GLB_URLS[id]);
      if (this.isDisposed) {
        rig.dispose();
        return;
      }

      const proceduralRig = id === 'luna' ? this.lunaRig : this.solRig;
      rig.currentYawRad = proceduralRig.currentYawRad;
      rig.root.scale.setScalar(MODEL_WORLD_SCALE);
      rig.root.position.copy(proceduralRig.root.position);
      rig.root.visible = proceduralRig.root.visible;

      this.scene.remove(proceduralRig.root);
      proceduralRig.dispose();

      if (id === 'luna') {
        this.glbLunaRig = rig;
      } else {
        this.glbSolRig = rig;
      }
      this.scene.add(rig.root);
      onModelLoaded?.();
    } catch {
      if (this.isDisposed) {
        return;
      }
      this.glbLoadFailed[id] = true;
      const proceduralRig = id === 'luna' ? this.lunaRig : this.solRig;
      proceduralRig.root.visible = true;
      onModelLoaded?.();
    }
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

    this.updateOne(
      'luna',
      this.lunaRig,
      this.glbLunaRig,
      this.lunaTrail,
      input.luna,
      safeDt,
      input.width,
      input.reduceMotion,
    );
    this.updateOne(
      'sol',
      this.solRig,
      this.glbSolRig,
      this.solTrail,
      input.sol,
      safeDt,
      input.width,
      input.reduceMotion,
    );

    this.lunaTrail.update(safeDt);
    this.solTrail.update(safeDt);
  }

  private updateOne(
    id: CompanionId,
    proceduralRig: CompanionRig3D,
    glbRig: GlbCompanionRig | null,
    trail: ParticleTrail3D,
    state: CompanionRuntimeState,
    dtSec: number,
    viewportWidth: number,
    reduceMotion: boolean,
  ): void {
    const track = this.tracks[id];
    const activeRig = glbRig ?? proceduralRig;
    const isVisible =
      state.flightPhase !== 'away' &&
      (!this.enableGlbModels || Boolean(glbRig) || this.glbLoadFailed[id]);

    if (track.lastStateRef !== state) {
      track.lastStateRef = state;
      track.elapsedMs = 0;
      if (state.flightPhase === 'returning' && state.flightCurve) {
        track.startX = state.flightCurve.p0.x;
        track.startY = state.flightCurve.p0.y;
        track.currentX = state.flightCurve.p0.x;
        track.currentY = state.flightCurve.p0.y;
        track.prevX = state.flightCurve.p0.x;
        track.prevY = state.flightCurve.p0.y;
      } else {
        track.startX = track.currentX;
        track.startY = track.currentY;
      }
    }

    if (state.flightPhase === 'away') {
      activeRig.root.visible = false;
      track.currentX = state.targetX;
      track.currentY = state.targetY;
      track.prevX = state.targetX;
      track.prevY = state.targetY;
      track.prevSpeedPxPerSec = 0;
      return;
    }

    activeRig.root.visible = isVisible;
    track.elapsedMs += dtSec * 1000;
    track.prevX = track.currentX;
    track.prevY = track.currentY;

    let dynamicYaw = state.targetYawRad;

    if (reduceMotion || state.moveDurationMs <= 0) {
      track.currentX = state.targetX;
      track.currentY = state.targetY;
      if (state.flightPhase === 'normal' && state.animation !== 'interacting' && state.animation !== 'looking_at_partner') {
        const inwardYaw = computeInwardViewerYaw(
          { x: track.currentX, y: track.currentY },
          { width: viewportWidth },
        );
        // Respect gentle front-inward curiosity turns without ever turning out toward a screen boundary.
        const actorCenterX = track.currentX + COMPANION_HALF;
        const isOutward =
          (actorCenterX < viewportWidth * 0.45 && state.targetYawRad < -0.05) ||
          (actorCenterX > viewportWidth * 0.55 && state.targetYawRad > 0.05);
        if (isOutward) {
          dynamicYaw = inwardYaw;
        }
      }
    } else {
      const rawT = Math.min(1, track.elapsedMs / Math.max(1, state.moveDurationMs));

      if (state.flightCurve) {
        // Accelerating take-off for fly-away; feathered decelerating glide for return landing.
        const easedT =
          state.flightPhase === 'flying_away' ? easeInCubic(rawT) : easeOutQuint(rawT);
        const pos = evaluateQuadraticBezier(state.flightCurve, easedT);
        track.currentX = pos.x;
        track.currentY = pos.y;

        const tangent = evaluateQuadraticBezierTangent(state.flightCurve, easedT);
        const flightYaw = computeYawForVector(tangent.x, tangent.y, activeRig.currentYawRad);
        if (state.flightPhase === 'returning' && rawT > 0.78) {
          const settleBlend = (rawT - 0.78) / 0.22;
          const inwardYaw = computeInwardViewerYaw(
            { x: track.currentX, y: track.currentY },
            { width: viewportWidth },
          );
          dynamicYaw = flightYaw + shortestAngleDelta(flightYaw, inwardYaw) * settleBlend;
        } else {
          dynamicYaw = flightYaw;
        }

        // Emit subtle magical particle trail during flight.
        track.trailAccumSec += dtSec;
        const spawnInterval = id === 'sol' ? 0.042 : 0.055;
        if (track.trailAccumSec >= spawnInterval && rawT < 0.96) {
          track.trailAccumSec = 0;
          trail.spawn(track.currentX + COMPANION_HALF, -(track.currentY + COMPANION_HALF), 0);
        }
      } else {
        const easedT = easeInOutCubic(rawT);
        track.currentX = track.startX + (state.targetX - track.startX) * easedT;
        track.currentY = track.startY + (state.targetY - track.startY) * easedT;

        if (rawT > 0.8) {
          // Turn naturally inward toward the screen center & viewer while decelerating to a stop.
          const settleBlend = (rawT - 0.8) / 0.2;
          const inwardYaw = computeInwardViewerYaw(
            { x: track.currentX, y: track.currentY },
            { width: viewportWidth },
          );
          dynamicYaw =
            state.targetYawRad +
            shortestAngleDelta(state.targetYawRad, inwardYaw) * settleBlend;
        }
      }
    }

    const instantSpeed =
      dtSec > 0.001
        ? Math.hypot(track.currentX - track.prevX, track.currentY - track.prevY) / dtSec
        : 0;
    const acceleration =
      dtSec > 0.001 ? (instantSpeed - track.prevSpeedPxPerSec) / dtSec : 0;
    track.prevSpeedPxPerSec = instantSpeed;

    activeRig.root.position.set(
      track.currentX + COMPANION_HALF,
      -(track.currentY + COMPANION_HALF),
      id === 'luna' ? 10 : 0,
    );

    if (glbRig) {
      updateGlbCompanionRig({
        rig: glbRig,
        animation: state.animation,
        flightPhase: state.flightPhase,
        targetYawRad: dynamicYaw,
        speedPxPerSec: instantSpeed,
        accelerationPxPerSec2: acceleration,
        dt: dtSec,
        elapsed: this.elapsedSec + (id === 'sol' ? 1.4 : 0),
        reduceMotion,
      });
    } else {
      updateCompanionRig3D({
        rig: proceduralRig,
        animation: state.animation,
        flightPhase: state.flightPhase,
        targetYawRad: dynamicYaw,
        dt: dtSec,
        elapsed: this.elapsedSec + (id === 'sol' ? 1.4 : 0),
        reduceMotion,
      });
    }
  }

  dispose(): void {
    this.isDisposed = true;
    this.glbLunaRig?.dispose();
    this.glbSolRig?.dispose();
    this.lunaRig.dispose();
    this.solRig.dispose();
    this.lunaTrail.dispose();
    this.solTrail.dispose();
  }
}
