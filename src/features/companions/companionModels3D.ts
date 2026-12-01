import * as THREE from 'three';

import { shortestAngleDelta } from './companionEngine';
import type { CompanionAnimationState, CompanionFlightPhase, CompanionId } from './types';

export interface CompanionRig3D {
  readonly id: CompanionId;
  readonly root: THREE.Group;
  readonly bodyGroup: THREE.Group;
  readonly headGroup: THREE.Group;
  readonly leftWing: THREE.Group;
  readonly rightWing: THREE.Group;
  readonly leftEar: THREE.Group;
  readonly rightEar: THREE.Group;
  readonly tailPivot: THREE.Group;
  readonly leftFoot: THREE.Group;
  readonly rightFoot: THREE.Group;
  readonly openEyesGroup: THREE.Group;
  readonly happyEyesGroup: THREE.Group;
  readonly sleepEyesGroup: THREE.Group;
  readonly gentleSmileGroup: THREE.Group;
  readonly happyMouthGroup: THREE.Group;
  readonly surprisedMouthGroup: THREE.Group;
  currentYawRad: number;
  currentPitchRad: number;
  currentRollRad: number;
  currentHeadYawRad: number;
  currentHeadPitchRad: number;
  currentEyeScale: number;
  dispose: () => void;
}

interface TrailParticle {
  readonly mesh: THREE.Mesh;
  readonly material: THREE.MeshBasicMaterial;
  active: boolean;
  age: number;
  maxAge: number;
  vx: number;
  vy: number;
  vz: number;
  baseScale: number;
}

export interface ParticleTrail3D {
  readonly group: THREE.Group;
  spawn: (x: number, y: number, z: number) => void;
  update: (dt: number) => void;
  dispose: () => void;
}

/**
 * Animated-film-style four-point celestial lighting so both companions have plush volume,
 * luminous eyes, soft satin shading, and rim highlights from every 360-degree viewing angle.
 */
export function createCelestialLighting(scene: THREE.Scene): void {
  const hemi = new THREE.HemisphereLight(0xf6f0ff, 0x222a54, 1.35);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xfff9ee, 1.35);
  keyLight.position.set(130, 210, 280);
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0xb8e6ff, 1.05);
  rimLight.position.set(-190, 140, -170);
  scene.add(rimLight);

  const warmFill = new THREE.DirectionalLight(0xffdfb0, 0.55);
  warmFill.position.set(90, -110, 190);
  scene.add(warmFill);
}

/**
 * Create a smooth, tapered, gently curved 3D feather mesh using LatheGeometry
 * scaled into a sleek anatomical feather blade (no crude cones or blocks).
 */
function createFeatherGeometry(
  length: number,
  width: number,
  thickness: number,
): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, 0),
    new THREE.Vector2(width * 0.42, length * 0.14),
    new THREE.Vector2(width * 0.62, length * 0.38),
    new THREE.Vector2(width * 0.54, length * 0.68),
    new THREE.Vector2(width * 0.28, length * 0.89),
    new THREE.Vector2(0.001, length),
  ];
  const geo = new THREE.LatheGeometry(pts, 14);
  geo.scale(1, 1, thickness / Math.max(0.01, width));

  // Subtle organic backward camber along feather length
  const pos = geo.attributes.position;
  if (pos) {
    for (let i = 0; i < pos.count; i += 1) {
      const y = pos.getY(i);
      const t = y / Math.max(0.001, length);
      const bendZ = -Math.sin(t * Math.PI) * length * 0.09;
      const sweepX = t * t * length * 0.12;
      pos.setZ(i, pos.getZ(i) + bendZ);
      pos.setX(i, pos.getX(i) + sweepX);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
  }
  return geo;
}

/**
 * Create a smooth, plush tapered fur tuft / hair lock with organic curvature.
 */
function createPlushTuftGeometry(
  length: number,
  baseRadius: number,
  bendX: number,
  bendZ: number,
): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, 0),
    new THREE.Vector2(baseRadius * 0.82, length * 0.16),
    new THREE.Vector2(baseRadius, length * 0.36),
    new THREE.Vector2(baseRadius * 0.72, length * 0.66),
    new THREE.Vector2(baseRadius * 0.3, length * 0.88),
    new THREE.Vector2(0.001, length),
  ];
  const geo = new THREE.LatheGeometry(pts, 14);
  const pos = geo.attributes.position;
  if (pos) {
    for (let i = 0; i < pos.count; i += 1) {
      const t = pos.getY(i) / Math.max(0.001, length);
      pos.setX(i, pos.getX(i) + bendX * t * t);
      pos.setZ(i, pos.getZ(i) + bendZ * t * t);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
  }
  return geo;
}

/**
 * Build a sweeping multi-feather articulated 3D wing inspired by animated-film celestial sprites.
 */
function buildFeatheredWing(
  side: -1 | 1,
  outerMat: THREE.Material,
  innerGlowMat: THREE.Material,
): THREE.Group {
  const wingGroup = new THREE.Group();

  const specs = [
    { len: 0.96, w: 0.21, angleZ: -0.62, angleY: -0.18, ox: 0.08, oy: 0.16, oz: -0.02 },
    { len: 0.88, w: 0.2, angleZ: -0.92, angleY: -0.15, ox: 0.1, oy: 0.08, oz: -0.04 },
    { len: 0.74, w: 0.18, angleZ: -1.24, angleY: -0.12, ox: 0.1, oy: -0.02, oz: -0.05 },
    { len: 0.58, w: 0.16, angleZ: -1.56, angleY: -0.09, ox: 0.08, oy: -0.12, oz: -0.06 },
    { len: 0.44, w: 0.14, angleZ: -1.86, angleY: -0.06, ox: 0.05, oy: -0.2, oz: -0.06 },
  ];

  specs.forEach((f, idx) => {
    const featherGeo = createFeatherGeometry(f.len, f.w, 0.055);
    const mat = idx >= 2 ? innerGlowMat : outerMat;
    const mesh = new THREE.Mesh(featherGeo, mat);
    mesh.position.set(side * f.ox, f.oy, f.oz);
    mesh.rotation.z = side * f.angleZ;
    mesh.rotation.y = side * f.angleY;
    if (side === -1) {
      mesh.scale.x = -1;
    }
    wingGroup.add(mesh);
  });

  // Soft glowing wing-shoulder covert plume so the wing integrates seamlessly into the back
  const covert = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 14), innerGlowMat);
  covert.scale.set(1.1, 0.85, 0.5);
  covert.position.set(side * 0.12, 0.04, 0.01);
  wingGroup.add(covert);

  return wingGroup;
}

/**
 * Animated-film-quality large expressive eyes with sclera, luminous colored iris,
 * glossy dark pupil, curved upper lash rim, delicate eyebrows, and triple specular catchlights.
 */
function createFilmQualityEyes(options: {
  readonly irisHex: number;
  readonly irisEmissiveHex: number;
  readonly pupilHex: number;
  readonly lashHex: number;
  readonly catchSecondaryHex: number;
  readonly eyeY: number;
  readonly eyeSpacing: number;
  readonly eyeZ: number;
  readonly eyeRadius: number;
}): {
  readonly openEyesGroup: THREE.Group;
  readonly happyEyesGroup: THREE.Group;
  readonly sleepEyesGroup: THREE.Group;
} {
  const {
    irisHex,
    irisEmissiveHex,
    pupilHex,
    lashHex,
    catchSecondaryHex,
    eyeY,
    eyeSpacing,
    eyeZ,
    eyeRadius,
  } = options;

  const openEyesGroup = new THREE.Group();
  const happyEyesGroup = new THREE.Group();
  const sleepEyesGroup = new THREE.Group();

  const scleraGeo = new THREE.SphereGeometry(eyeRadius * 0.98, 22, 18);
  const scleraMat = new THREE.MeshStandardMaterial({
    color: 0xfffaff,
    emissive: 0xf4ecff,
    emissiveIntensity: 0.45,
    roughness: 0.14,
  });

  const irisGeo = new THREE.SphereGeometry(eyeRadius * 0.9, 22, 18);
  const irisMat = new THREE.MeshStandardMaterial({
    color: irisHex,
    emissive: irisEmissiveHex,
    emissiveIntensity: 0.72,
    roughness: 0.12,
    metalness: 0.08,
  });

  const pupilGeo = new THREE.SphereGeometry(eyeRadius * 0.68, 18, 14);
  const pupilMat = new THREE.MeshStandardMaterial({
    color: pupilHex,
    emissive: pupilHex,
    emissiveIntensity: 0.35,
    roughness: 0.08,
    metalness: 0.12,
  });

  const lashMat = new THREE.MeshStandardMaterial({
    color: lashHex,
    emissive: lashHex,
    emissiveIntensity: 0.25,
    roughness: 0.35,
  });

  const catchMainGeo = new THREE.SphereGeometry(eyeRadius * 0.3, 12, 10);
  const catchSubGeo = new THREE.SphereGeometry(eyeRadius * 0.17, 10, 8);
  const catchPinGeo = new THREE.SphereGeometry(eyeRadius * 0.1, 8, 8);
  const whiteMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const secondaryMat = new THREE.MeshBasicMaterial({ color: catchSecondaryHex });

  // Soft rounded upper lash rim hugging top edge without covering iris/pupil
  const lashGeo = new THREE.TorusGeometry(
    eyeRadius * 1.02,
    eyeRadius * 0.072,
    10,
    20,
    Math.PI * 0.72,
  );
  // Delicate gently curved eyebrow
  const browGeo = new THREE.TorusGeometry(
    eyeRadius * 0.68,
    eyeRadius * 0.042,
    8,
    16,
    Math.PI * 0.56,
  );

  for (const side of [-1, 1] as const) {
    const eyeRoot = new THREE.Group();
    eyeRoot.position.set(side * eyeSpacing, eyeY, eyeZ);
    eyeRoot.rotation.y = side * 0.18;

    const sclera = new THREE.Mesh(scleraGeo, scleraMat);
    sclera.scale.set(1.0, 1.08, 0.56);
    eyeRoot.add(sclera);

    const iris = new THREE.Mesh(irisGeo, irisMat);
    iris.scale.set(1.0, 1.06, 0.52);
    iris.position.set(0, -0.008, eyeRadius * 0.18);
    eyeRoot.add(iris);

    const pupil = new THREE.Mesh(pupilGeo, pupilMat);
    pupil.scale.set(1.0, 1.06, 0.5);
    pupil.position.set(0, 0.006, eyeRadius * 0.34);
    eyeRoot.add(pupil);

    // Triple anime/film-style catchlights
    const c1 = new THREE.Mesh(catchMainGeo, whiteMat);
    c1.position.set(-eyeRadius * 0.28, eyeRadius * 0.3, eyeRadius * 0.62);
    eyeRoot.add(c1);

    const c2 = new THREE.Mesh(catchSubGeo, secondaryMat);
    c2.position.set(eyeRadius * 0.26, -eyeRadius * 0.24, eyeRadius * 0.59);
    eyeRoot.add(c2);

    const c3 = new THREE.Mesh(catchPinGeo, whiteMat);
    c3.position.set(eyeRadius * 0.22, eyeRadius * 0.24, eyeRadius * 0.63);
    eyeRoot.add(c3);

    // Soft curved upper eyelash rim
    const lash = new THREE.Mesh(lashGeo, lashMat);
    lash.position.set(0, eyeRadius * 0.06, eyeRadius * 0.34);
    lash.rotation.z = Math.PI * 0.14;
    eyeRoot.add(lash);

    // Gentle sweet eyebrow above eye (never furrowed)
    const brow = new THREE.Mesh(browGeo, lashMat);
    brow.position.set(side * 0.02, eyeRadius * 1.04, eyeRadius * 0.22);
    brow.rotation.z = Math.PI * 0.22 - side * 0.06;
    eyeRoot.add(brow);

    openEyesGroup.add(eyeRoot);
  }

  // Happy arched smiling eyes & peaceful sleeping eyes
  const exprArcGeo = new THREE.TorusGeometry(eyeRadius * 0.72, eyeRadius * 0.12, 10, 18, Math.PI);
  for (const side of [-1, 1] as const) {
    const happyArc = new THREE.Mesh(exprArcGeo, lashMat);
    happyArc.position.set(side * eyeSpacing, eyeY - 0.02, eyeZ + eyeRadius * 0.36);
    happyArc.rotation.y = side * 0.18;
    happyEyesGroup.add(happyArc);

    const sleepArc = new THREE.Mesh(exprArcGeo, lashMat);
    sleepArc.position.set(side * eyeSpacing, eyeY + 0.06, eyeZ + eyeRadius * 0.36);
    sleepArc.rotation.y = side * 0.18;
    sleepArc.rotation.z = Math.PI;
    sleepEyesGroup.add(sleepArc);
  }

  happyEyesGroup.visible = false;
  sleepEyesGroup.visible = false;

  return { openEyesGroup, happyEyesGroup, sleepEyesGroup };
}

/**
 * Delicate button nose, sweet permanent rosy cheeks, and smooth expression-switched mouths
 * (tiny upturned gentle smile for idle/curious/flying, joyful open smile for happy, tiny "o" for surprised).
 */
function addCharmingFaceDetails(
  headGroup: THREE.Group,
  options: {
    readonly noseY: number;
    readonly noseZ: number;
    readonly cheekHex: number;
    readonly cheekEmissiveHex: number;
  },
): {
  readonly gentleSmileGroup: THREE.Group;
  readonly happyMouthGroup: THREE.Group;
  readonly surprisedMouthGroup: THREE.Group;
} {
  const { noseY, noseZ, cheekHex, cheekEmissiveHex } = options;

  // Tiny rose-pink button nose
  const noseMat = new THREE.MeshStandardMaterial({
    color: 0xf48fb1,
    emissive: 0xc95882,
    emissiveIntensity: 0.28,
    roughness: 0.35,
  });
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.052, 14, 12), noseMat);
  nose.scale.set(1.25, 0.82, 0.75);
  nose.position.set(0, noseY, noseZ);
  headGroup.add(nose);

  // Soft permanent rosy cheeks
  const cheekMat = new THREE.MeshStandardMaterial({
    color: cheekHex,
    emissive: cheekEmissiveHex,
    emissiveIntensity: 0.38,
    roughness: 0.65,
  });
  for (const side of [-1, 1] as const) {
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 12), cheekMat);
    cheek.scale.set(1.3, 0.72, 0.42);
    cheek.position.set(side * 0.4, noseY - 0.07, noseZ - 0.1);
    cheek.rotation.y = side * 0.35;
    headGroup.add(cheek);
  }

  // 1. Default adorable naturally upturned ":3" gentle smile (visible during idle & calm states)
  const gentleSmileGroup = new THREE.Group();
  const smileArcMat = new THREE.MeshStandardMaterial({
    color: 0x6b3256,
    emissive: 0x4a1e3c,
    emissiveIntensity: 0.3,
    roughness: 0.35,
  });
  const smileArcGeo = new THREE.TorusGeometry(0.052, 0.017, 10, 14, Math.PI * 0.82);
  for (const side of [-1, 1] as const) {
    const smileArc = new THREE.Mesh(smileArcGeo, smileArcMat);
    smileArc.position.set(side * 0.042, noseY - 0.062, noseZ - 0.012);
    smileArc.rotation.z = Math.PI + 0.28;
    gentleSmileGroup.add(smileArc);
  }
  headGroup.add(gentleSmileGroup);

  // 2. Joyful open-mouth smile with warm rose-berry interior + soft pink tongue
  const happyMouthGroup = new THREE.Group();
  const happyMouthMat = new THREE.MeshStandardMaterial({
    color: 0x7a3054,
    emissive: 0x4a1834,
    emissiveIntensity: 0.35,
    roughness: 0.38,
  });
  const tongueMat = new THREE.MeshStandardMaterial({
    color: 0xffa6ca,
    emissive: 0xe26a96,
    emissiveIntensity: 0.24,
    roughness: 0.35,
  });

  const happyMouth = new THREE.Mesh(new THREE.SphereGeometry(0.088, 16, 12), happyMouthMat);
  happyMouth.scale.set(1.12, 1.02, 0.45);
  happyMouth.position.set(0, noseY - 0.11, noseZ - 0.02);
  happyMouthGroup.add(happyMouth);

  const tongue = new THREE.Mesh(new THREE.SphereGeometry(0.064, 14, 10), tongueMat);
  tongue.scale.set(1.1, 0.78, 0.48);
  tongue.position.set(0, noseY - 0.14, noseZ + 0.005);
  happyMouthGroup.add(tongue);
  happyMouthGroup.visible = false;
  headGroup.add(happyMouthGroup);

  // 3. Adorable tiny rounded soft-rose "o" mouth for surprised reactions
  const surprisedMouthGroup = new THREE.Group();
  const surprisedOuterMat = new THREE.MeshStandardMaterial({
    color: 0x8a3860,
    emissive: 0x521d38,
    emissiveIntensity: 0.3,
    roughness: 0.35,
  });
  const surprisedInnerMat = new THREE.MeshStandardMaterial({
    color: 0xffa8cc,
    emissive: 0xe26a96,
    emissiveIntensity: 0.22,
    roughness: 0.35,
  });
  const surprisedOuter = new THREE.Mesh(
    new THREE.SphereGeometry(0.052, 14, 12),
    surprisedOuterMat,
  );
  surprisedOuter.scale.set(0.95, 1.1, 0.45);
  surprisedOuter.position.set(0, noseY - 0.1, noseZ - 0.015);
  surprisedMouthGroup.add(surprisedOuter);

  const surprisedInner = new THREE.Mesh(
    new THREE.SphereGeometry(0.032, 12, 10),
    surprisedInnerMat,
  );
  surprisedInner.scale.set(0.95, 1.0, 0.48);
  surprisedInner.position.set(0, noseY - 0.105, noseZ - 0.002);
  surprisedMouthGroup.add(surprisedInner);
  surprisedMouthGroup.visible = false;
  headGroup.add(surprisedMouthGroup);

  return { gentleSmileGroup, happyMouthGroup, surprisedMouthGroup };
}

function createPlushPaw(mat: THREE.Material, padMat: THREE.Material, radius = 0.13): THREE.Group {
  const paw = new THREE.Group();
  const main = new THREE.Mesh(new THREE.SphereGeometry(radius, 16, 12), mat);
  main.scale.set(1.05, 0.78, 1.2);
  paw.add(main);

  // Three cute little sculpted toe bumps
  const toeGeo = new THREE.SphereGeometry(radius * 0.36, 10, 8);
  for (const offset of [-0.55, 0, 0.55]) {
    const toe = new THREE.Mesh(toeGeo, padMat);
    toe.position.set(offset * radius, -radius * 0.12, radius * 0.88);
    paw.add(toe);
  }
  return paw;
}

function disposeObjectTree(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();

  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      geometries.add(obj.geometry);
      if (Array.isArray(obj.material)) {
        for (const m of obj.material) materials.add(m);
      } else {
        materials.add(obj.material);
      }
    }
  });

  for (const g of geometries) g.dispose();
  for (const m of materials) m.dispose();
}

/**
 * Build Luna: original high-craft lavender-and-violet celestial feline-angel companion.
 * Features swept lavender-rose hair crest, large plush pointed ears, huge amethyst eyes,
 * scalloped pearlescent chest ruff with golden crescent moon pendant, multi-feather
 * articulated wings, plush paws, and a lush curling fluffy tail. Zero enclosing bubble.
 */
export function buildLuna3D(): CompanionRig3D {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  const headGroup = new THREE.Group();
  root.add(bodyGroup);

  const furPrimaryMat = new THREE.MeshStandardMaterial({
    color: 0xc7b3ff,
    emissive: 0x452d8a,
    emissiveIntensity: 0.3,
    roughness: 0.52,
    metalness: 0.04,
  });
  const furSoftWhiteMat = new THREE.MeshStandardMaterial({
    color: 0xf4edff,
    emissive: 0x6b56a8,
    emissiveIntensity: 0.2,
    roughness: 0.55,
  });
  const hairRoseMat = new THREE.MeshStandardMaterial({
    color: 0xe6a8ff,
    emissive: 0x7c3eb0,
    emissiveIntensity: 0.32,
    roughness: 0.44,
  });
  const innerEarMat = new THREE.MeshStandardMaterial({
    color: 0xffcfe4,
    emissive: 0xb85c8a,
    emissiveIntensity: 0.22,
    roughness: 0.58,
  });
  const wingOuterMat = new THREE.MeshStandardMaterial({
    color: 0xe3ccff,
    emissive: 0x7a4ed4,
    emissiveIntensity: 0.42,
    roughness: 0.28,
    transparent: true,
    opacity: 0.9,
    side: THREE.DoubleSide,
  });
  const wingGlowMat = new THREE.MeshStandardMaterial({
    color: 0xf8e2ff,
    emissive: 0xc97eff,
    emissiveIntensity: 0.5,
    roughness: 0.25,
    transparent: true,
    opacity: 0.88,
    side: THREE.DoubleSide,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xffe09c,
    emissive: 0xd99b38,
    emissiveIntensity: 0.45,
    roughness: 0.22,
    metalness: 0.45,
  });
  const collarMat = new THREE.MeshStandardMaterial({
    color: 0x7856c2,
    roughness: 0.45,
  });

  // Soft plush rounded torso
  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.54, 28, 22), furPrimaryMat);
  torso.scale.set(1.0, 0.96, 0.92);
  torso.position.set(0, -0.34, -0.02);
  bodyGroup.add(torso);

  // Scalloped plush lavender-white chest ruff (layered sculpted tufts around neck)
  const ruffGroup = new THREE.Group();
  ruffGroup.position.set(0, -0.08, 0.04);
  const ruffAngles = [-1.1, -0.68, -0.3, 0, 0.3, 0.68, 1.1];
  ruffAngles.forEach((ang, idx) => {
    const isCenter = idx === 3;
    const tuftGeo = createPlushTuftGeometry(
      isCenter ? 0.42 : 0.34,
      isCenter ? 0.16 : 0.13,
      Math.sin(ang) * 0.08,
      0.08,
    );
    const tuft = new THREE.Mesh(tuftGeo, furSoftWhiteMat);
    tuft.position.set(Math.sin(ang) * 0.34, 0.06, Math.cos(ang) * 0.34);
    tuft.rotation.x = Math.PI - 0.28;
    tuft.rotation.z = -ang * 0.38;
    ruffGroup.add(tuft);
  });
  bodyGroup.add(ruffGroup);

  // Delicate collar + signature golden crescent moon pendant
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.035, 10, 24), collarMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 0.03, 0.04);
  bodyGroup.add(collar);

  const moonPendant = new THREE.Mesh(
    new THREE.TorusGeometry(0.11, 0.036, 12, 20, Math.PI * 1.42),
    goldMat,
  );
  moonPendant.position.set(0, -0.1, 0.46);
  moonPendant.rotation.z = 0.72;
  bodyGroup.add(moonPendant);

  // Cute plush front paws + seated hind paws
  const leftFoot = createPlushPaw(furSoftWhiteMat, furPrimaryMat, 0.15);
  leftFoot.position.set(-0.22, -0.8, 0.16);
  const rightFoot = createPlushPaw(furSoftWhiteMat, furPrimaryMat, 0.15);
  rightFoot.position.set(0.22, -0.8, 0.16);
  bodyGroup.add(leftFoot, rightFoot);

  // Sculpted plush head with soft rounded cheeks
  headGroup.position.set(0, 0.42, 0.05);
  bodyGroup.add(headGroup);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.62, 30, 24), furSoftWhiteMat);
  head.scale.set(1.12, 0.96, 0.96);
  headGroup.add(head);

  // Soft cheek-fluff tufts on both sides of the face
  for (const side of [-1, 1] as const) {
    const cheekFluff = new THREE.Mesh(
      createPlushTuftGeometry(0.28, 0.12, side * 0.08, -0.04),
      furPrimaryMat,
    );
    cheekFluff.position.set(side * 0.56, -0.06, 0.12);
    cheekFluff.rotation.z = side * -1.35;
    headGroup.add(cheekFluff);
  }

  // Swept layered lavender-and-rose hair crest across crown & forehead
  const hairSpecs = [
    {
      len: 0.56,
      r: 0.18,
      bx: -0.22,
      bz: 0.12,
      px: 0.06,
      py: 0.52,
      pz: 0.08,
      rz: 0.25,
      rx: 0.18,
      mat: hairRoseMat,
    },
    {
      len: 0.48,
      r: 0.16,
      bx: 0.18,
      bz: 0.14,
      px: -0.16,
      py: 0.46,
      pz: 0.14,
      rz: -0.35,
      rx: 0.24,
      mat: furPrimaryMat,
    },
    {
      len: 0.44,
      r: 0.15,
      bx: -0.16,
      bz: 0.1,
      px: 0.22,
      py: 0.44,
      pz: 0.1,
      rz: 0.42,
      rx: 0.15,
      mat: furPrimaryMat,
    },
    {
      len: 0.4,
      r: 0.14,
      bx: -0.12,
      bz: 0.22,
      px: -0.02,
      py: 0.36,
      pz: 0.36,
      rz: 0.55,
      rx: 0.72,
      mat: hairRoseMat,
    },
    {
      len: 0.38,
      r: 0.14,
      bx: 0.1,
      bz: -0.14,
      px: 0,
      py: 0.44,
      pz: -0.24,
      rz: -0.1,
      rx: -0.38,
      mat: furPrimaryMat,
    },
  ];
  for (const h of hairSpecs) {
    const lock = new THREE.Mesh(createPlushTuftGeometry(h.len, h.r, h.bx, h.bz), h.mat);
    lock.position.set(h.px, h.py, h.pz);
    lock.rotation.set(h.rx, 0, h.rz);
    headGroup.add(lock);
  }

  // Huge luminous amethyst-violet animated-film eyes
  const { openEyesGroup, happyEyesGroup, sleepEyesGroup } = createFilmQualityEyes({
    irisHex: 0x9b5cf6,
    irisEmissiveHex: 0x6c2bd9,
    pupilHex: 0x24124a,
    lashHex: 0x2e1a58,
    catchSecondaryHex: 0xf2d9ff,
    eyeY: 0.02,
    eyeSpacing: 0.27,
    eyeZ: 0.47,
    eyeRadius: 0.205,
  });
  headGroup.add(openEyesGroup, happyEyesGroup, sleepEyesGroup);

  const { gentleSmileGroup, happyMouthGroup, surprisedMouthGroup } = addCharmingFaceDetails(
    headGroup,
    {
      noseY: -0.1,
      noseZ: 0.6,
      cheekHex: 0xffa8cc,
      cheekEmissiveHex: 0xd9689a,
    },
  );

  // Large plush pointed feline-celestial ears with soft blush-pink inner hollows
  const leftEar = new THREE.Group();
  leftEar.position.set(-0.4, 0.38, -0.02);
  const rightEar = new THREE.Group();
  rightEar.position.set(0.4, 0.38, -0.02);

  for (const [earGroup, side] of [
    [leftEar, -1],
    [rightEar, 1],
  ] as const) {
    const outerEar = new THREE.Mesh(
      createPlushTuftGeometry(0.68, 0.24, side * 0.12, -0.04),
      furPrimaryMat,
    );
    outerEar.scale.set(1.0, 1.0, 0.62);
    outerEar.rotation.z = side * -0.44;
    earGroup.add(outerEar);

    const innerEar = new THREE.Mesh(
      createPlushTuftGeometry(0.48, 0.145, side * 0.08, 0),
      innerEarMat,
    );
    innerEar.scale.set(0.95, 1.0, 0.42);
    innerEar.position.set(side * 0.03, 0.06, 0.075);
    innerEar.rotation.z = side * -0.44;
    earGroup.add(innerEar);

    headGroup.add(earGroup);
  }

  // Sweeping multi-feather articulated pearlescent-lavender wings
  const leftWing = buildFeatheredWing(-1, wingOuterMat, wingGlowMat);
  leftWing.position.set(-0.42, -0.1, -0.34);
  const rightWing = buildFeatheredWing(1, wingOuterMat, wingGlowMat);
  rightWing.position.set(0.42, -0.1, -0.34);
  bodyGroup.add(leftWing, rightWing);

  // Lush curling fluffy lavender tail (makes side & rear 360-degree views charming)
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, -0.48, -0.44);
  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(-0.18, -0.06, -0.26),
    new THREE.Vector3(-0.34, 0.12, -0.42),
    new THREE.Vector3(-0.22, 0.34, -0.36),
  ]);
  const tailTube = new THREE.Mesh(
    new THREE.TubeGeometry(tailCurve, 18, 0.14, 12, false),
    furPrimaryMat,
  );
  tailPivot.add(tailTube);

  const tailPlume = new THREE.Mesh(createPlushTuftGeometry(0.36, 0.16, 0.06, 0.08), hairRoseMat);
  tailPlume.position.set(-0.22, 0.34, -0.36);
  tailPlume.rotation.z = -0.6;
  tailPivot.add(tailPlume);
  bodyGroup.add(tailPivot);

  return {
    id: 'luna',
    root,
    bodyGroup,
    headGroup,
    leftWing,
    rightWing,
    leftEar,
    rightEar,
    tailPivot,
    leftFoot,
    rightFoot,
    openEyesGroup,
    happyEyesGroup,
    sleepEyesGroup,
    gentleSmileGroup,
    happyMouthGroup,
    surprisedMouthGroup,
    currentYawRad: 0.34,
    currentPitchRad: 0,
    currentRollRad: 0,
    currentHeadYawRad: 0,
    currentHeadPitchRad: 0,
    currentEyeScale: 1,
    dispose: () => disposeObjectTree(root),
  };
}

/**
 * Build Sol: original high-craft midnight-blue, cyan & champagne-gold celestial puff-sprite.
 * Features fluffy ice-cyan crown with curling top cowlick, cute rounded sprite ears, huge
 * luminous turquoise-cyan eyes, layered cyan feathery chest ruff, iridescent pearl-cyan &
 * champagne-gold feathered wings, plush stubby arms & paws, and fluffy star-tipped tail.
 * Zero enclosing bubble.
 */
export function buildSol3D(): CompanionRig3D {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  const headGroup = new THREE.Group();
  root.add(bodyGroup);

  const facePearlMat = new THREE.MeshStandardMaterial({
    color: 0xeaf6ff,
    emissive: 0x3b6a9c,
    emissiveIntensity: 0.22,
    roughness: 0.52,
  });
  const bodyMidnightMat = new THREE.MeshStandardMaterial({
    color: 0x2a569e,
    emissive: 0x122b5c,
    emissiveIntensity: 0.36,
    roughness: 0.46,
    metalness: 0.06,
  });
  const cyanFluffMat = new THREE.MeshStandardMaterial({
    color: 0x76e0f5,
    emissive: 0x1d8aa8,
    emissiveIntensity: 0.32,
    roughness: 0.46,
  });
  const champagneMat = new THREE.MeshStandardMaterial({
    color: 0xffdfa0,
    emissive: 0xe6a84c,
    emissiveIntensity: 0.42,
    roughness: 0.28,
    metalness: 0.22,
  });
  const wingOuterMat = new THREE.MeshStandardMaterial({
    color: 0xdff7ff,
    emissive: 0x4fb8db,
    emissiveIntensity: 0.36,
    roughness: 0.24,
    transparent: true,
    opacity: 0.92,
    side: THREE.DoubleSide,
  });
  const wingGoldGlowMat = new THREE.MeshStandardMaterial({
    color: 0xfff0cc,
    emissive: 0xf7c56e,
    emissiveIntensity: 0.45,
    roughness: 0.26,
    transparent: true,
    opacity: 0.88,
    side: THREE.DoubleSide,
  });
  const earInnerMat = new THREE.MeshStandardMaterial({
    color: 0xffd2e2,
    emissive: 0xc27092,
    emissiveIntensity: 0.22,
    roughness: 0.55,
  });

  // Compact chubby midnight-blue sprite body
  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.52, 28, 22), bodyMidnightMat);
  torso.scale.set(0.98, 0.96, 0.9);
  torso.position.set(0, -0.35, -0.02);
  bodyGroup.add(torso);

  // Soft pearl-blue tummy highlight
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.36, 20, 16), facePearlMat);
  belly.scale.set(0.9, 0.88, 0.55);
  belly.position.set(0, -0.44, 0.28);
  bodyGroup.add(belly);

  // Layered cyan feathery neck ruff
  const ruffGroup = new THREE.Group();
  ruffGroup.position.set(0, -0.06, 0.04);
  const ruffAngles = [-1.15, -0.72, -0.32, 0, 0.32, 0.72, 1.15];
  ruffAngles.forEach((ang, idx) => {
    const isCenter = idx === 3;
    const tuftGeo = createPlushTuftGeometry(
      isCenter ? 0.4 : 0.33,
      isCenter ? 0.14 : 0.12,
      Math.sin(ang) * 0.06,
      0.07,
    );
    const tuft = new THREE.Mesh(tuftGeo, cyanFluffMat);
    tuft.position.set(Math.sin(ang) * 0.32, 0.05, Math.cos(ang) * 0.32);
    tuft.rotation.x = Math.PI - 0.26;
    tuft.rotation.z = -ang * 0.35;
    ruffGroup.add(tuft);
  });
  bodyGroup.add(ruffGroup);

  // Cute stubby plush front arms resting gently forward
  for (const side of [-1, 1] as const) {
    const arm = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 12), facePearlMat);
    arm.scale.set(0.82, 1.28, 0.86);
    arm.position.set(side * 0.36, -0.36, 0.24);
    arm.rotation.z = side * 0.28;
    arm.rotation.x = -0.25;
    bodyGroup.add(arm);
  }

  // Cute plush feet
  const leftFoot = createPlushPaw(facePearlMat, cyanFluffMat, 0.14);
  leftFoot.position.set(-0.2, -0.8, 0.14);
  const rightFoot = createPlushPaw(facePearlMat, cyanFluffMat, 0.14);
  rightFoot.position.set(0.2, -0.8, 0.14);
  bodyGroup.add(leftFoot, rightFoot);

  // Big adorable plush puff-head
  headGroup.position.set(0, 0.42, 0.05);
  bodyGroup.add(headGroup);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.62, 30, 24), facePearlMat);
  head.scale.set(1.1, 0.96, 0.96);
  headGroup.add(head);

  // Playful layered ice-cyan crown fluff tufts
  const crownSpecs = [
    { len: 0.42, r: 0.16, bx: -0.14, bz: 0.12, px: 0, py: 0.48, pz: 0.16, rz: 0.1, rx: 0.42 },
    { len: 0.4, r: 0.15, bx: -0.18, bz: 0.08, px: -0.22, py: 0.46, pz: 0.12, rz: 0.45, rx: 0.32 },
    { len: 0.4, r: 0.15, bx: 0.18, bz: 0.08, px: 0.22, py: 0.46, pz: 0.12, rz: -0.45, rx: 0.32 },
    { len: 0.38, r: 0.15, bx: -0.14, bz: -0.1, px: -0.16, py: 0.48, pz: -0.18, rz: 0.35, rx: -0.35 },
    { len: 0.38, r: 0.15, bx: 0.14, bz: -0.1, px: 0.16, py: 0.48, pz: -0.18, rz: -0.35, rx: -0.35 },
  ];
  for (const c of crownSpecs) {
    const tuft = new THREE.Mesh(createPlushTuftGeometry(c.len, c.r, c.bx, c.bz), cyanFluffMat);
    tuft.position.set(c.px, c.py, c.pz);
    tuft.rotation.set(c.rx, 0, c.rz);
    headGroup.add(tuft);
  }

  // Signature playful curling top cowlick swirl
  const swirlCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.56, 0.04),
    new THREE.Vector3(0.05, 0.78, 0.08),
    new THREE.Vector3(-0.02, 0.96, 0.06),
    new THREE.Vector3(-0.18, 0.98, 0.02),
  ]);
  const swirlMesh = new THREE.Mesh(
    new THREE.TubeGeometry(swirlCurve, 16, 0.052, 10, false),
    cyanFluffMat,
  );
  headGroup.add(swirlMesh);

  // Tiny champagne-gold star spark tucked near crown
  const crownStar = new THREE.Mesh(new THREE.OctahedronGeometry(0.08, 0), champagneMat);
  crownStar.position.set(0.18, 0.56, 0.36);
  headGroup.add(crownStar);

  // Huge luminous turquoise-cyan animated-film eyes
  const { openEyesGroup, happyEyesGroup, sleepEyesGroup } = createFilmQualityEyes({
    irisHex: 0x2ed8d8,
    irisEmissiveHex: 0x0f8fa8,
    pupilHex: 0x10224a,
    lashHex: 0x1a2d58,
    catchSecondaryHex: 0xb8fbff,
    eyeY: 0.02,
    eyeSpacing: 0.27,
    eyeZ: 0.47,
    eyeRadius: 0.205,
  });
  headGroup.add(openEyesGroup, happyEyesGroup, sleepEyesGroup);

  const { gentleSmileGroup, happyMouthGroup, surprisedMouthGroup } = addCharmingFaceDetails(
    headGroup,
    {
      noseY: -0.1,
      noseZ: 0.6,
      cheekHex: 0xffb3d1,
      cheekEmissiveHex: 0xd9739c,
    },
  );

  // Cute rounded plush sprite ears peeking from crown fluff
  const leftEar = new THREE.Group();
  leftEar.position.set(-0.46, 0.36, -0.02);
  const rightEar = new THREE.Group();
  rightEar.position.set(0.46, 0.36, -0.02);

  for (const [earGroup, side] of [
    [leftEar, -1],
    [rightEar, 1],
  ] as const) {
    const outer = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 12), facePearlMat);
    outer.scale.set(1.05, 0.92, 0.65);
    outer.position.set(side * 0.08, 0.06, 0);
    earGroup.add(outer);

    const inner = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 10), earInnerMat);
    inner.scale.set(1.0, 0.85, 0.45);
    inner.position.set(side * 0.09, 0.05, 0.065);
    earGroup.add(inner);

    headGroup.add(earGroup);
  }

  // Sweeping multi-feather iridescent pearl-cyan & champagne-gold wings
  const leftWing = buildFeatheredWing(-1, wingOuterMat, wingGoldGlowMat);
  leftWing.position.set(-0.42, -0.08, -0.32);
  const rightWing = buildFeatheredWing(1, wingOuterMat, wingGoldGlowMat);
  rightWing.position.set(0.42, -0.08, -0.32);
  bodyGroup.add(leftWing, rightWing);

  // Fluffy curving cyan-and-champagne tail with starlight orb tip
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, -0.44, -0.42);
  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.14, 0.02, -0.24),
    new THREE.Vector3(0.22, 0.18, -0.42),
  ]);
  const tailStem = new THREE.Mesh(
    new THREE.TubeGeometry(tailCurve, 14, 0.11, 10, false),
    cyanFluffMat,
  );
  tailPivot.add(tailStem);

  const tailTip = new THREE.Mesh(new THREE.SphereGeometry(0.14, 16, 12), champagneMat);
  tailTip.position.set(0.22, 0.22, -0.46);
  tailPivot.add(tailTip);
  bodyGroup.add(tailPivot);

  return {
    id: 'sol',
    root,
    bodyGroup,
    headGroup,
    leftWing,
    rightWing,
    leftEar,
    rightEar,
    tailPivot,
    leftFoot,
    rightFoot,
    openEyesGroup,
    happyEyesGroup,
    sleepEyesGroup,
    gentleSmileGroup,
    happyMouthGroup,
    surprisedMouthGroup,
    currentYawRad: -0.36,
    currentPitchRad: 0,
    currentRollRad: 0,
    currentHeadYawRad: 0,
    currentHeadPitchRad: 0,
    currentEyeScale: 1,
    dispose: () => disposeObjectTree(root),
  };
}

/**
 * Pooled 3D magical sparkle/comet particle trail (zero GC allocations during flight).
 */
export function createParticleTrail3D(id: CompanionId, poolSize = 28): ParticleTrail3D {
  const group = new THREE.Group();
  const palette =
    id === 'luna'
      ? [0xe3ccff, 0xc7a3ff, 0xffe8b3] // lavender, violet, starlight
      : [0x76e0f5, 0xffdfa0, 0xd4f7ff]; // cyan, champagne gold, ice blue

  const sharedGeo = new THREE.OctahedronGeometry(1, 0);
  const particles: TrailParticle[] = [];

  for (let i = 0; i < poolSize; i += 1) {
    const material = new THREE.MeshBasicMaterial({
      color: palette[i % palette.length],
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(sharedGeo, material);
    mesh.visible = false;
    group.add(mesh);
    particles.push({
      mesh,
      material,
      active: false,
      age: 0,
      maxAge: 0.7,
      vx: 0,
      vy: 0,
      vz: 0,
      baseScale: 3.5,
    });
  }

  let cursor = 0;

  return {
    group,
    spawn(x: number, y: number, z: number) {
      const p = particles[cursor];
      cursor = (cursor + 1) % particles.length;
      if (!p) return;
      p.active = true;
      p.age = 0;
      p.maxAge = id === 'sol' ? 0.55 + Math.random() * 0.25 : 0.72 + Math.random() * 0.3;
      p.baseScale = id === 'sol' ? 3.2 + Math.random() * 2.4 : 2.6 + Math.random() * 2.2;
      p.vx = (Math.random() - 0.5) * 18;
      p.vy = (Math.random() - 0.5) * 18 - 6;
      p.vz = (Math.random() - 0.5) * 12;
      p.mesh.position.set(
        x + (Math.random() - 0.5) * 14,
        y + (Math.random() - 0.5) * 14,
        z - 6,
      );
      p.mesh.scale.setScalar(p.baseScale);
      p.material.opacity = 0.88;
      p.mesh.visible = true;
    },
    update(dt: number) {
      for (const p of particles) {
        if (!p.active) continue;
        p.age += dt;
        if (p.age >= p.maxAge) {
          p.active = false;
          p.mesh.visible = false;
          continue;
        }
        const life = p.age / p.maxAge;
        p.mesh.position.x += p.vx * dt;
        p.mesh.position.y += p.vy * dt;
        p.mesh.position.z += p.vz * dt;
        p.mesh.rotation.z += dt * 3.5;
        p.mesh.rotation.y += dt * 2.8;
        p.mesh.scale.setScalar(p.baseScale * (1 - life * 0.7));
        p.material.opacity = (1 - life) * 0.85;
      }
    },
    dispose() {
      sharedGeo.dispose();
      for (const p of particles) {
        p.material.dispose();
      }
    },
  };
}

/**
 * Animate a 3D companion rig with smooth 360-degree yaw interpolation and
 * expressive per-part 3D motion for all 12 animation states + fly-away bursts.
 */
export function updateCompanionRig3D(input: {
  readonly rig: CompanionRig3D;
  readonly animation: CompanionAnimationState;
  readonly flightPhase: CompanionFlightPhase;
  readonly targetYawRad: number;
  readonly dt: number;
  readonly elapsed: number;
  readonly reduceMotion: boolean;
}): void {
  const { rig, animation, flightPhase, targetYawRad, dt, elapsed, reduceMotion } = input;
  const isSol = rig.id === 'sol';

  // Smooth shortest-arc 360-degree yaw rotation
  const turnSpeed = flightPhase === 'flying_away' || flightPhase === 'returning' ? 9.5 : 4.2;
  const yawDelta = shortestAngleDelta(rig.currentYawRad, targetYawRad);
  rig.currentYawRad += yawDelta * Math.min(1, dt * turnSpeed);
  rig.root.rotation.y = rig.currentYawRad;

  // Expressive eye & mouth switching — friendly and warm in every state
  const isSleeping = animation === 'sleeping';
  const isHappyEyes =
    animation === 'happy' || animation === 'interacting' || flightPhase === 'returning';
  const isHappyMouth =
    isHappyEyes || animation === 'playful';
  const isSurprised =
    animation === 'surprised' || flightPhase === 'surprised_takeoff';

  rig.openEyesGroup.visible = !isSleeping && !isHappyEyes;
  rig.happyEyesGroup.visible = isHappyEyes;
  rig.sleepEyesGroup.visible = isSleeping;

  rig.gentleSmileGroup.visible = !isHappyMouth && !isSurprised;
  rig.happyMouthGroup.visible = isHappyMouth && !isSurprised;
  rig.surprisedMouthGroup.visible = isSurprised;

  const targetEyeScale = isSurprised ? 1.12 : animation === 'looking_around' ? 1.05 : 1.0;
  const smoothFacialBlend = reduceMotion ? 1 : Math.min(1, dt * 8);
  rig.currentEyeScale += (targetEyeScale - rig.currentEyeScale) * smoothFacialBlend;
  rig.openEyesGroup.scale.setScalar(rig.currentEyeScale);

  if (reduceMotion) {
    rig.currentPitchRad = 0;
    rig.currentRollRad = 0;
    rig.currentHeadYawRad = 0;
    rig.currentHeadPitchRad = 0;
    rig.bodyGroup.position.y = 0;
    rig.bodyGroup.scale.set(1, 1, 1);
    rig.bodyGroup.rotation.set(0, 0, 0);
    rig.headGroup.rotation.set(0, 0, 0);
    rig.leftWing.rotation.set(0, 0.22, 0);
    rig.rightWing.rotation.set(0, -0.22, 0);
    rig.tailPivot.rotation.set(0, 0, 0);
    return;
  }

  let bodyY = 0;
  let scaleX = 1;
  let scaleY = 1;
  let pitch = 0;
  let roll = 0;
  let headYaw = 0;
  let headPitch = 0;
  let wingAngle = 0.22 + Math.sin(elapsed * 2.2) * 0.14;
  let earBounce = Math.sin(elapsed * 2.0) * 0.05;
  let tailWag = Math.sin(elapsed * (isSol ? 4.2 : 2.2)) * 0.22;
  let footSwing = 0;

  if (flightPhase === 'surprised_takeoff') {
    bodyY = 0.18 + Math.sin(elapsed * 22) * 0.05;
    scaleX = 1.06;
    scaleY = 1.08;
    wingAngle = -0.38;
    earBounce = 0.22;
  } else if (flightPhase === 'flying_away' || flightPhase === 'returning') {
    const flapSpeed = isSol ? 20 : 15;
    wingAngle = Math.sin(elapsed * flapSpeed) * 0.72;
    bodyY = Math.sin(elapsed * 8) * 0.12;
    pitch = 0.3;
    roll = Math.sin(elapsed * 5) * 0.14;
    tailWag = Math.sin(elapsed * 12) * 0.35;
  } else {
    switch (animation) {
      case 'idle_breathing': {
        scaleY = 1 + Math.sin(elapsed * 2.1) * 0.035;
        scaleX = 1 - Math.sin(elapsed * 2.1) * 0.02;
        wingAngle = 0.2 + Math.sin(elapsed * 2.1) * 0.1;
        break;
      }
      case 'gentle_floating': {
        bodyY = Math.sin(elapsed * 2.3) * 0.16;
        roll = Math.sin(elapsed * 1.6) * 0.07;
        wingAngle = Math.sin(elapsed * 6.5) * 0.42;
        break;
      }
      case 'walking': {
        const step = elapsed * (isSol ? 9.5 : 7.5);
        bodyY = Math.abs(Math.sin(step)) * 0.15;
        roll = Math.sin(step) * 0.09;
        pitch = 0.1;
        footSwing = Math.sin(step) * 0.11;
        wingAngle = 0.24 + Math.sin(step) * 0.18;
        break;
      }
      case 'flying': {
        const flap = elapsed * (isSol ? 14 : 11);
        bodyY = 0.14 + Math.sin(elapsed * 4.5) * 0.12;
        pitch = 0.22;
        wingAngle = Math.sin(flap) * 0.62;
        break;
      }
      case 'looking_around': {
        headYaw = Math.sin(elapsed * 1.9) * 0.46;
        headPitch = Math.sin(elapsed * 1.1) * 0.09;
        roll = Math.sin(elapsed * 1.4) * 0.11;
        earBounce = Math.sin(elapsed * 3.8) * 0.12;
        break;
      }
      case 'looking_at_partner': {
        headYaw = 0.18;
        headPitch = -0.06;
        bodyY = Math.sin(elapsed * 2.8) * 0.06;
        wingAngle = 0.14 + Math.sin(elapsed * 4.2) * 0.2;
        break;
      }
      case 'sitting': {
        bodyY = -0.15;
        scaleY = 0.93 + Math.sin(elapsed * 1.8) * 0.022;
        scaleX = 1.05;
        wingAngle = 0.5;
        break;
      }
      case 'sleeping': {
        bodyY = -0.2;
        scaleY = 0.89 + Math.sin(elapsed * 1.3) * 0.028;
        scaleX = 1.07;
        headPitch = 0.2;
        roll = -0.07;
        wingAngle = 0.58;
        tailWag = Math.sin(elapsed * 1.2) * 0.06;
        break;
      }
      case 'happy': {
        bodyY = Math.abs(Math.sin(elapsed * 8.5)) * 0.22;
        roll = Math.sin(elapsed * 8.5) * 0.11;
        wingAngle = Math.sin(elapsed * 12) * 0.52;
        tailWag = Math.sin(elapsed * 10) * 0.42;
        break;
      }
      case 'surprised': {
        bodyY = 0.16;
        scaleX = 1.06;
        scaleY = 1.08;
        wingAngle = -0.32;
        earBounce = 0.22;
        break;
      }
      case 'playful': {
        bodyY = Math.abs(Math.sin(elapsed * 7.2)) * 0.2;
        roll = Math.sin(elapsed * 6.4) * 0.18;
        headYaw = Math.sin(elapsed * 5.2) * 0.24;
        wingAngle = Math.sin(elapsed * 13) * 0.56;
        tailWag = Math.sin(elapsed * 11) * 0.48;
        break;
      }
      case 'interacting': {
        bodyY = Math.abs(Math.sin(elapsed * 5.6)) * 0.15;
        headPitch = -0.08;
        roll = Math.sin(elapsed * 4.5) * 0.09;
        wingAngle = Math.sin(elapsed * 9) * 0.44;
        tailWag = Math.sin(elapsed * 8) * 0.34;
        break;
      }
    }
  }

  const bodyBlend = Math.min(1, dt * 6);
  const headBlend = Math.min(1, dt * 8);

  rig.currentPitchRad += (pitch - rig.currentPitchRad) * bodyBlend;
  rig.currentRollRad += (roll - rig.currentRollRad) * bodyBlend;
  rig.currentHeadYawRad += (headYaw - rig.currentHeadYawRad) * headBlend;
  rig.currentHeadPitchRad += (headPitch - rig.currentHeadPitchRad) * headBlend;

  rig.bodyGroup.position.y = bodyY;
  rig.bodyGroup.scale.set(scaleX, scaleY, scaleX);
  rig.bodyGroup.rotation.x = rig.currentPitchRad;
  rig.bodyGroup.rotation.z = rig.currentRollRad;

  rig.headGroup.rotation.y = rig.currentHeadYawRad;
  rig.headGroup.rotation.x = rig.currentHeadPitchRad;

  rig.leftWing.rotation.y = wingAngle;
  rig.rightWing.rotation.y = -wingAngle;

  rig.leftEar.rotation.z = earBounce;
  rig.rightEar.rotation.z = -earBounce;

  rig.tailPivot.rotation.y = tailWag;
  rig.leftFoot.position.z = 0.15 + footSwing;
  rig.rightFoot.position.z = 0.15 - footSwing;
}
