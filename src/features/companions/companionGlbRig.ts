import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

import {
  createInitialLocomotionState,
  type LocomotionRuntimeState,
  stepCompanionLocomotion,
} from './companionLocomotion';
import type { CompanionAnimationState, CompanionFlightPhase, CompanionId } from './types';

export const COMPANION_GLB_URLS: Record<CompanionId, string> = {
  luna: '/models/luna.glb',
  sol: '/models/sol.glb',
};

const TARGET_NORMALIZED_HEIGHT = 2.75;

interface BoneRestPose {
  readonly bone: THREE.Bone;
  readonly restQuaternion: THREE.Quaternion;
}

export interface GlbCompanionRig {
  readonly id: CompanionId;
  readonly root: THREE.Group;
  readonly modelPivot: THREE.Group;
  readonly modelScene: THREE.Group;
  readonly bones: ReadonlyMap<string, BoneRestPose>;
  readonly baseScale: number;
  readonly locomotion: LocomotionRuntimeState;
  currentYawRad: number;
  currentPitchRad: number;
  currentRollRad: number;
  dispose: () => void;
}

const sharedLoader = new GLTFLoader();

// Pre-allocated scratch math objects avoid per-frame GC churn on mobile GPUs/CPUs.
const scratchEuler = new THREE.Euler();
const scratchQuat = new THREE.Quaternion();

function normalizeBoneName(name: string): string {
  return name.trim();
}

function disposeObjectSubtree(root: THREE.Object3D): void {
  const seenGeometries = new Set<THREE.BufferGeometry>();
  const seenMaterials = new Set<THREE.Material>();
  const seenTextures = new Set<THREE.Texture>();

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry && !seenGeometries.has(mesh.geometry)) {
      seenGeometries.add(mesh.geometry);
      mesh.geometry.dispose();
    }

    const rawMaterial = mesh.material;
    const materials = Array.isArray(rawMaterial) ? rawMaterial : rawMaterial ? [rawMaterial] : [];
    for (const mat of materials) {
      if (seenMaterials.has(mat)) {
        continue;
      }
      seenMaterials.add(mat);

      const record = mat as unknown as Record<string, unknown>;
      for (const value of Object.values(record)) {
        if (value instanceof THREE.Texture && !seenTextures.has(value)) {
          seenTextures.add(value);
          value.dispose();
        }
      }
      mat.dispose();
    }
  });
}

function applyBoneQuatDelta(
  bones: ReadonlyMap<string, BoneRestPose>,
  name: string,
  rx: number,
  ry: number,
  rz: number,
): void {
  const entry = bones.get(name);
  if (!entry) {
    return;
  }
  scratchEuler.set(rx, ry, rz, 'XYZ');
  scratchQuat.setFromEuler(scratchEuler);
  entry.bone.quaternion.copy(entry.restQuaternion).multiply(scratchQuat);
}

/**
 * Normalizes a parsed GLTF scene into a centered, scaled, bone-indexed companion rig.
 * Shared identically between web and native iOS/Android GLB loaders.
 */
export function buildGlbCompanionRigFromScene(
  id: CompanionId,
  modelScene: THREE.Group,
): GlbCompanionRig {
  const root = new THREE.Group();
  const modelPivot = new THREE.Group();
  const boneMap = new Map<string, BoneRestPose>();

  modelScene.updateMatrixWorld(true);
  const rawBox = new THREE.Box3().setFromObject(modelScene);
  const rawSize = new THREE.Vector3();
  const rawCenter = new THREE.Vector3();
  rawBox.getSize(rawSize);
  rawBox.getCenter(rawCenter);

  const safeHeight = rawSize.y > 0.01 ? rawSize.y : 1.7;
  const baseScale = TARGET_NORMALIZED_HEIGHT / safeHeight;

  modelScene.scale.setScalar(baseScale);
  modelScene.position.set(
    -rawCenter.x * baseScale,
    -rawCenter.y * baseScale,
    -rawCenter.z * baseScale,
  );

  modelScene.traverse((obj) => {
    if (obj instanceof THREE.Bone) {
      const key = normalizeBoneName(obj.name);
      if (key && !boneMap.has(key)) {
        boneMap.set(key, {
          bone: obj,
          restQuaternion: obj.quaternion.clone(),
        });
      }
    }

    if (obj instanceof THREE.SkinnedMesh || obj instanceof THREE.Mesh) {
      obj.frustumCulled = false;
      obj.castShadow = false;
      obj.receiveShadow = false;
    }
  });

  modelPivot.add(modelScene);
  root.add(modelPivot);

  return {
    id,
    root,
    modelPivot,
    modelScene,
    bones: boneMap,
    baseScale,
    locomotion: createInitialLocomotionState(id, 0),
    currentYawRad: 0,
    currentPitchRad: 0,
    currentRollRad: 0,
    dispose: () => {
      disposeObjectSubtree(modelScene);
    },
  };
}

/**
 * Loads an optimized rigged GLB companion model via Three.js GLTFLoader,
 * centers and scales it to match the scene unit height, and indexes bones
 * relative to their Blender rest quaternions for smooth skeletal animation.
 */
export function loadCompanionGlbRig(id: CompanionId, url: string): Promise<GlbCompanionRig> {
  return new Promise((resolve, reject) => {
    sharedLoader.load(
      url,
      (gltf) => {
        resolve(buildGlbCompanionRigFromScene(id, gltf.scene));
      },
      undefined,
      (err) => {
        reject(err instanceof Error ? err : new Error(String(err)));
      },
    );
  });
}

export function updateGlbCompanionRig(params: {
  readonly rig: GlbCompanionRig;
  readonly animation: CompanionAnimationState;
  readonly flightPhase: CompanionFlightPhase;
  readonly targetYawRad: number;
  readonly speedPxPerSec?: number;
  readonly accelerationPxPerSec2?: number;
  readonly dt: number;
  readonly elapsed: number;
  readonly reduceMotion: boolean;
}): void {
  const { rig, animation, flightPhase, targetYawRad, dt, elapsed, reduceMotion } = params;
  rig.locomotion.prevYawRad = rig.currentYawRad;

  const pose = stepCompanionLocomotion(rig.locomotion, {
    dt,
    elapsed,
    animation,
    flightPhase,
    speedPxPerSec: params.speedPxPerSec ?? 0,
    accelerationPxPerSec2: params.accelerationPxPerSec2 ?? 0,
    targetYawRad,
    reduceMotion,
  });

  rig.currentYawRad = pose.yawRad;
  rig.currentPitchRad = pose.pitchRad;
  rig.currentRollRad = pose.bankRollRad;

  const totalY = pose.bodyBob + pose.hopOffset + pose.settleOffset;
  const invSq = 1 + (1 - pose.squashY) * 0.36;

  rig.modelPivot.position.set(0, totalY, 0);
  rig.modelPivot.rotation.set(pose.pitchRad, pose.yawRad, pose.bankRollRad);
  rig.modelPivot.scale.set(invSq, pose.squashY, invSq);

  if (rig.id === 'luna') {
    // Pelvis / spine weight shift & subtle serpentine grace
    applyBoneQuatDelta(rig.bones, 'Bone_000', pose.spineFlex * 0.35, pose.hipSway * 0.3, pose.hipRoll);
    applyBoneQuatDelta(rig.bones, 'Bone_001', pose.spineFlex * 0.45, pose.hipSway * 0.35, -pose.hipRoll * 0.5);
    applyBoneQuatDelta(rig.bones, 'Bone_003', pose.headPitch * 0.2, pose.headYaw * 0.25, pose.headTilt * 0.25);

    // Stabilized, affectionate head & crest feather motion
    applyBoneQuatDelta(rig.bones, 'Bone_012', pose.headPitch * 0.78, pose.headYaw * 0.75, pose.headTilt * 0.75);
    applyBoneQuatDelta(rig.bones, 'Bone_023', pose.leftEarFlick * 0.65, 0, pose.leftEarFlick * 0.5);

    // Alternating left & right legs with knee articulation (synced to ground speed)
    applyBoneQuatDelta(rig.bones, 'Bone_007', pose.leftLegSwing, 0, pose.hipRoll * 0.35);
    applyBoneQuatDelta(rig.bones, 'Bone_006', -pose.leftKneeBend * 0.72, 0, 0);
    applyBoneQuatDelta(rig.bones, 'Bone_005', pose.leftKneeBend * 0.4, 0, 0);

    applyBoneQuatDelta(rig.bones, 'Bone_011', pose.rightLegSwing, 0, pose.hipRoll * 0.35);
    applyBoneQuatDelta(rig.bones, 'Bone_010', -pose.rightKneeBend * 0.72, 0, 0);
    applyBoneQuatDelta(rig.bones, 'Bone_009', pose.rightKneeBend * 0.4, 0, 0);

    // Delicate counter-swinging front arms / wing tips
    applyBoneQuatDelta(rig.bones, 'Bone_021', pose.leftArmSwing, 0, -pose.leftArmSwing * 0.25);
    applyBoneQuatDelta(rig.bones, 'Bone_020', -pose.leftArmSwing * 0.35, 0, 0);
    applyBoneQuatDelta(rig.bones, 'Bone_017', pose.rightArmSwing, 0, pose.rightArmSwing * 0.25);
    applyBoneQuatDelta(rig.bones, 'Bone_016', -pose.rightArmSwing * 0.35, 0, 0);

    // Independent 3-segment left/right feathered wings with secondary tip lag
    applyBoneQuatDelta(rig.bones, 'Bone_030', 0, -pose.leftWingFlap * 0.65, pose.leftWingFlap);
    applyBoneQuatDelta(rig.bones, 'Bone_029', 0, -pose.leftWingTipLag * 0.4, pose.leftWingTipLag * 0.75);
    applyBoneQuatDelta(rig.bones, 'Bone_028', 0, 0, pose.leftWingTipLag * 0.45);

    applyBoneQuatDelta(rig.bones, 'Bone_033', 0, pose.rightWingFlap * 0.65, -pose.rightWingFlap);
    applyBoneQuatDelta(rig.bones, 'Bone_032', 0, pose.rightWingTipLag * 0.4, -pose.rightWingTipLag * 0.75);
    applyBoneQuatDelta(rig.bones, 'Bone_031', 0, 0, -pose.rightWingTipLag * 0.45);

    // Graceful flowing tail follow-through
    applyBoneQuatDelta(rig.bones, 'Bone_027', pose.tailWaveBase * 0.45, pose.tailWaveBase, 0);
    applyBoneQuatDelta(rig.bones, 'Bone_026', pose.tailWaveTip * 0.35, pose.tailWaveMid, 0);
  } else {
    // Playful spine weight shift & hop absorption
    applyBoneQuatDelta(rig.bones, 'Bone_000', pose.spineFlex * 0.45, pose.hipSway * 0.4, pose.hipRoll);
    applyBoneQuatDelta(rig.bones, 'Bone_001', pose.spineFlex * 0.35, pose.hipSway * 0.3, -pose.hipRoll * 0.55);
    applyBoneQuatDelta(rig.bones, 'Bone_003', pose.headPitch * 0.2, pose.headYaw * 0.22, pose.headTilt * 0.22);

    // Curious, expressive head & top tuft
    applyBoneQuatDelta(rig.bones, 'Bone_022', pose.headPitch * 0.35, pose.headYaw * 0.35, pose.headTilt * 0.35);
    applyBoneQuatDelta(rig.bones, 'Bone_023', pose.headPitch * 0.55, pose.headYaw * 0.55, pose.headTilt * 0.55);
    applyBoneQuatDelta(rig.bones, 'Bone_031', pose.tailWaveBase * 0.2, 0, pose.headTilt * 0.25);

    // Independent curious ear flicks (left Bone_037->036, right Bone_034->033)
    applyBoneQuatDelta(rig.bones, 'Bone_037', 0, 0, pose.leftEarFlick);
    applyBoneQuatDelta(rig.bones, 'Bone_036', 0, 0, pose.leftEarFlick * 0.6);
    applyBoneQuatDelta(rig.bones, 'Bone_034', 0, 0, -pose.rightEarFlick);
    applyBoneQuatDelta(rig.bones, 'Bone_033', 0, 0, -pose.rightEarFlick * 0.6);

    // Energetic alternating paws / front legs with springy wrist bend
    applyBoneQuatDelta(rig.bones, 'Bone_016', pose.leftLegSwing, 0, pose.hipRoll * 0.3);
    applyBoneQuatDelta(rig.bones, 'Bone_015', -pose.leftKneeBend * 0.65, 0, 0);
    applyBoneQuatDelta(rig.bones, 'Bone_014', pose.leftArmSwing * 0.35, 0, 0);

    applyBoneQuatDelta(rig.bones, 'Bone_021', pose.rightLegSwing, 0, pose.hipRoll * 0.3);
    applyBoneQuatDelta(rig.bones, 'Bone_020', -pose.rightKneeBend * 0.65, 0, 0);
    applyBoneQuatDelta(rig.bones, 'Bone_019', pose.rightArmSwing * 0.35, 0, 0);

    // Independent 5-segment wings with cascade whip lag
    applyBoneQuatDelta(rig.bones, 'Bone_047', 0, -pose.leftWingFlap * 0.62, pose.leftWingFlap);
    applyBoneQuatDelta(rig.bones, 'Bone_046', 0, -pose.leftWingTipLag * 0.45, pose.leftWingTipLag * 0.72);
    applyBoneQuatDelta(rig.bones, 'Bone_045', 0, 0, pose.leftWingTipLag * 0.5);
    applyBoneQuatDelta(rig.bones, 'Bone_044', 0, 0, pose.leftWingTipLag * 0.32);

    applyBoneQuatDelta(rig.bones, 'Bone_042', 0, pose.rightWingFlap * 0.62, -pose.rightWingFlap);
    applyBoneQuatDelta(rig.bones, 'Bone_041', 0, pose.rightWingTipLag * 0.45, -pose.rightWingTipLag * 0.72);
    applyBoneQuatDelta(rig.bones, 'Bone_040', 0, 0, -pose.rightWingTipLag * 0.5);
    applyBoneQuatDelta(rig.bones, 'Bone_039', 0, 0, -pose.rightWingTipLag * 0.32);

    // Traveling 6-segment tail wave (base -> mid -> tip cascade follow-through)
    applyBoneQuatDelta(rig.bones, 'Bone_009', pose.tailWaveBase * 0.3, pose.tailWaveBase * 0.85, 0);
    applyBoneQuatDelta(rig.bones, 'Bone_008', pose.tailWaveMid * 0.25, pose.tailWaveMid * 0.9, 0);
    applyBoneQuatDelta(rig.bones, 'Bone_007', pose.tailWaveMid * 0.2, pose.tailWaveTip * 0.8, 0);
    applyBoneQuatDelta(rig.bones, 'Bone_006', 0, pose.tailWaveTip * 0.65, 0);
  }
}
