import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

import { shortestAngleDelta } from './companionEngine';
import type { CompanionAnimationState, CompanionFlightPhase, CompanionId } from './types';

export const COMPANION_GLB_URLS: Record<CompanionId, string> = {
  luna: '/models/luna.glb',
  sol: '/models/sol.glb',
};

const TARGET_NORMALIZED_HEIGHT = 2.75;

interface BoneRestPose {
  readonly bone: THREE.Bone;
  readonly restRotation: THREE.Euler;
}

export interface GlbCompanionRig {
  readonly id: CompanionId;
  readonly root: THREE.Group;
  readonly modelPivot: THREE.Group;
  readonly modelScene: THREE.Group;
  readonly bones: ReadonlyMap<string, BoneRestPose>;
  readonly baseScale: number;
  currentYawRad: number;
  currentPitchRad: number;
  currentRollRad: number;
  dispose: () => void;
}

const sharedLoader = new GLTFLoader();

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

function setBoneDelta(
  bones: ReadonlyMap<string, BoneRestPose>,
  name: string,
  dx: number,
  dy: number,
  dz: number,
): void {
  const entry = bones.get(name);
  if (!entry) {
    return;
  }
  entry.bone.rotation.set(
    entry.restRotation.x + dx,
    entry.restRotation.y + dy,
    entry.restRotation.z + dz,
    entry.restRotation.order,
  );
}

/**
 * Loads an optimized rigged GLB companion model via Three.js GLTFLoader,
 * centers and scales it to match the scene unit height, and indexes bones
 * relative to their Blender rest poses for non-drifting skeletal animation.
 */
export function loadCompanionGlbRig(id: CompanionId, url: string): Promise<GlbCompanionRig> {
  return new Promise((resolve, reject) => {
    sharedLoader.load(
      url,
      (gltf) => {
        const root = new THREE.Group();
        const modelPivot = new THREE.Group();
        const modelScene = gltf.scene;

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
                restRotation: obj.rotation.clone(),
              });
            }
          }

          if (obj instanceof THREE.SkinnedMesh || obj instanceof THREE.Mesh) {
            // Skinned vertex animation can move limbs past static bounds; prevent edge culling.
            obj.frustumCulled = false;
            obj.castShadow = false;
            obj.receiveShadow = false;
          }
        });

        modelPivot.add(modelScene);
        root.add(modelPivot);

        resolve({
          id,
          root,
          modelPivot,
          modelScene,
          bones: boneMap,
          baseScale,
          currentYawRad: 0,
          currentPitchRad: 0,
          currentRollRad: 0,
          dispose: () => {
            disposeObjectSubtree(modelScene);
          },
        });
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
  readonly dt: number;
  readonly elapsed: number;
  readonly reduceMotion: boolean;
}): void {
  const { rig, animation, flightPhase, targetYawRad, dt, elapsed, reduceMotion } = params;
  const smooth = reduceMotion ? 1 : Math.min(1, dt * 8);

  const yawDelta = shortestAngleDelta(rig.currentYawRad, targetYawRad);
  rig.currentYawRad += yawDelta * smooth;

  let wingSpeed = 3.2;
  let wingAmp = 0.18;
  let bobAmp = 0.065;
  let bobFreq = 2.0;
  let headTiltZ = 0;
  let headTurnY = Math.sin(elapsed * 0.75) * 0.08;
  let headPitchX = 0;
  let pitchTarget = 0;
  let rollTarget = Math.max(-0.26, Math.min(0.26, -yawDelta * 0.45));
  let tailSpeed = 2.8;
  let tailAmp = 0.16;
  let armWave = 0;
  let squashY = 1;

  switch (animation) {
    case 'idle_breathing':
      wingSpeed = 2.6;
      wingAmp = 0.13;
      bobAmp = 0.045;
      squashY = 1 + Math.sin(elapsed * 2.1) * 0.02;
      break;
    case 'gentle_floating':
      wingSpeed = 3.8;
      wingAmp = 0.22;
      bobAmp = 0.095;
      bobFreq = 2.4;
      break;
    case 'walking':
      wingSpeed = 4.6;
      wingAmp = 0.16;
      bobAmp = 0.055;
      bobFreq = 6.2;
      headPitchX = 0.04;
      break;
    case 'flying':
      wingSpeed = 9.5;
      wingAmp = 0.36;
      bobAmp = 0.08;
      bobFreq = 4.2;
      pitchTarget = -0.14;
      tailSpeed = 5.0;
      break;
    case 'looking_around':
      headTurnY = Math.sin(elapsed * 1.45) * 0.32;
      headTiltZ = Math.cos(elapsed * 1.1) * 0.1;
      break;
    case 'looking_at_partner':
      headTiltZ = 0.12;
      headTurnY = Math.sin(elapsed * 0.9) * 0.12;
      break;
    case 'sitting':
      wingSpeed = 1.8;
      wingAmp = 0.08;
      bobAmp = 0.02;
      squashY = 0.95;
      break;
    case 'sleeping':
      wingSpeed = 1.2;
      wingAmp = 0.04;
      bobAmp = 0.015;
      headPitchX = 0.14;
      tailAmp = 0.05;
      squashY = 0.94 + Math.sin(elapsed * 1.2) * 0.025;
      break;
    case 'happy':
      wingSpeed = 8.4;
      wingAmp = 0.32;
      bobAmp = 0.11;
      bobFreq = 5.4;
      tailSpeed = 6.5;
      tailAmp = 0.28;
      armWave = 0.24;
      break;
    case 'surprised':
      wingSpeed = 10.2;
      wingAmp = 0.34;
      bobAmp = 0.07;
      headPitchX = -0.12;
      armWave = 0.28;
      break;
    case 'playful':
      wingSpeed = 7.2;
      wingAmp = 0.28;
      bobAmp = 0.1;
      bobFreq = 4.6;
      headTiltZ = Math.sin(elapsed * 3.1) * 0.14;
      tailSpeed = 6.0;
      tailAmp = 0.26;
      armWave = 0.2;
      break;
    case 'interacting':
      wingSpeed = 6.2;
      wingAmp = 0.24;
      bobAmp = 0.08;
      headTiltZ = 0.14;
      armWave = 0.18;
      break;
  }

  if (flightPhase === 'flying_away') {
    wingSpeed = 13.0;
    wingAmp = 0.42;
    pitchTarget = -0.24;
    rollTarget *= 1.3;
    tailSpeed = 7.5;
  } else if (flightPhase === 'returning') {
    wingSpeed = 9.0;
    wingAmp = 0.32;
    pitchTarget = -0.08;
  }

  rig.currentPitchRad += (pitchTarget - rig.currentPitchRad) * smooth;
  rig.currentRollRad += (rollTarget - rig.currentRollRad) * smooth;

  const hoverY = reduceMotion ? 0 : Math.sin(elapsed * bobFreq) * bobAmp;
  const flap = reduceMotion ? 0 : Math.sin(elapsed * wingSpeed) * wingAmp;
  const secondaryFlap = reduceMotion ? 0 : Math.sin(elapsed * wingSpeed - 0.55) * (wingAmp * 0.7);
  const tailSway = reduceMotion ? 0 : Math.sin(elapsed * tailSpeed) * tailAmp;
  const earWiggle = reduceMotion ? 0 : Math.sin(elapsed * 2.2) * 0.06;
  const breath = reduceMotion ? 1 : squashY;
  const armDelta = reduceMotion ? 0 : Math.sin(elapsed * 5.2) * armWave;

  rig.modelPivot.position.set(0, hoverY, 0);
  rig.modelPivot.rotation.set(rig.currentPitchRad, rig.currentYawRad, rig.currentRollRad);
  rig.modelPivot.scale.set(1 + (1 - breath) * 0.35, breath, 1 + (1 - breath) * 0.35);

  if (rig.id === 'luna') {
    // Spine / head
    setBoneDelta(rig.bones, 'Bone_003', headPitchX * 0.25, headTurnY * 0.25, headTiltZ * 0.25);
    setBoneDelta(rig.bones, 'Bone_012', headPitchX * 0.75, headTurnY * 0.75, headTiltZ * 0.75);
    // Feathered wings (left Bone_030->029->028, right Bone_033->032->031)
    setBoneDelta(rig.bones, 'Bone_030', 0, -flap * 0.65, flap);
    setBoneDelta(rig.bones, 'Bone_029', 0, -secondaryFlap * 0.45, secondaryFlap * 0.75);
    setBoneDelta(rig.bones, 'Bone_033', 0, flap * 0.65, -flap);
    setBoneDelta(rig.bones, 'Bone_032', 0, secondaryFlap * 0.45, -secondaryFlap * 0.75);
    // Tail & ears
    setBoneDelta(rig.bones, 'Bone_027', tailSway * 0.45, tailSway, 0);
    setBoneDelta(rig.bones, 'Bone_023', earWiggle, 0, earWiggle * 0.5);
    // Gentle arm motion
    setBoneDelta(rig.bones, 'Bone_017', -armDelta, 0, armDelta * 0.45);
    setBoneDelta(rig.bones, 'Bone_021', -armDelta, 0, -armDelta * 0.45);
  } else {
    // Spine / head
    setBoneDelta(rig.bones, 'Bone_003', headPitchX * 0.22, headTurnY * 0.22, headTiltZ * 0.22);
    setBoneDelta(rig.bones, 'Bone_022', headPitchX * 0.35, headTurnY * 0.35, headTiltZ * 0.35);
    setBoneDelta(rig.bones, 'Bone_023', headPitchX * 0.5, headTurnY * 0.5, headTiltZ * 0.5);
    // Wings (left Bone_047->046, right Bone_042->041)
    setBoneDelta(rig.bones, 'Bone_047', 0, -flap * 0.65, flap);
    setBoneDelta(rig.bones, 'Bone_046', 0, -secondaryFlap * 0.45, secondaryFlap * 0.7);
    setBoneDelta(rig.bones, 'Bone_042', 0, flap * 0.65, -flap);
    setBoneDelta(rig.bones, 'Bone_041', 0, secondaryFlap * 0.45, -secondaryFlap * 0.7);
    // Tail chain (Bone_009->008->007)
    setBoneDelta(rig.bones, 'Bone_009', tailSway * 0.3, tailSway * 0.8, 0);
    setBoneDelta(rig.bones, 'Bone_008', tailSway * 0.25, tailSway * 0.9, 0);
    setBoneDelta(rig.bones, 'Bone_007', 0, tailSway * 0.65, 0);
    // Ears & paws
    setBoneDelta(rig.bones, 'Bone_034', 0, 0, -earWiggle);
    setBoneDelta(rig.bones, 'Bone_037', 0, 0, earWiggle);
    setBoneDelta(rig.bones, 'Bone_016', -armDelta, 0, -armDelta * 0.45);
    setBoneDelta(rig.bones, 'Bone_021', -armDelta, 0, armDelta * 0.45);
  }
}
