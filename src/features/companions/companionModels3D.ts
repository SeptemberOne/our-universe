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
  readonly leftFoot: THREE.Mesh;
  readonly rightFoot: THREE.Mesh;
  readonly openEyesGroup: THREE.Group;
  readonly happyEyesGroup: THREE.Group;
  readonly sleepEyesGroup: THREE.Group;
  readonly haloGlow: THREE.Mesh;
  currentYawRad: number;
  currentPitchRad: number;
  currentRollRad: number;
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
 * Create soft three-point celestial lighting so both 3D companions have volume,
 * gentle shading, and rim glow from every 360-degree viewing angle.
 */
export function createCelestialLighting(scene: THREE.Scene): void {
  const hemi = new THREE.HemisphereLight(0xebe4ff, 0x1a2244, 1.15);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xfff6e5, 1.3);
  keyLight.position.set(140, 220, 260);
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0x9ed8ff, 0.9);
  rimLight.position.set(-180, 120, -180);
  scene.add(rimLight);

  const warmFill = new THREE.DirectionalLight(0xf7d08a, 0.45);
  warmFill.position.set(80, -140, 160);
  scene.add(warmFill);
}

function createExpressiveEyes(
  eyeColorHex: number,
  catchlightSecondaryHex: number,
): {
  readonly openEyesGroup: THREE.Group;
  readonly happyEyesGroup: THREE.Group;
  readonly sleepEyesGroup: THREE.Group;
} {
  const openEyesGroup = new THREE.Group();
  const happyEyesGroup = new THREE.Group();
  const sleepEyesGroup = new THREE.Group();

  const eyeGeo = new THREE.SphereGeometry(0.145, 14, 12);
  const eyeMat = new THREE.MeshStandardMaterial({
    color: eyeColorHex,
    roughness: 0.12,
    metalness: 0.15,
  });

  const catchGeo = new THREE.SphereGeometry(0.052, 8, 8);
  const catchMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const catch2Geo = new THREE.SphereGeometry(0.032, 8, 8);
  const catch2Mat = new THREE.MeshBasicMaterial({ color: catchlightSecondaryHex });

  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo, eyeMat);
    eye.position.set(side * 0.23, 0.04, 0.52);
    eye.scale.set(0.95, 1.12, 0.72);
    openEyesGroup.add(eye);

    const c1 = new THREE.Mesh(catchGeo, catchMat);
    c1.position.set(side * 0.23 + 0.04, 0.09, 0.61);
    openEyesGroup.add(c1);

    const c2 = new THREE.Mesh(catch2Geo, catch2Mat);
    c2.position.set(side * 0.23 - 0.04, -0.02, 0.6);
    openEyesGroup.add(c2);
  }

  // Happy arched eyes (3D torus arcs)
  const arcGeo = new THREE.TorusGeometry(0.11, 0.03, 8, 14, Math.PI);
  const arcMat = new THREE.MeshStandardMaterial({
    color: 0x1c1538,
    roughness: 0.4,
  });

  for (const side of [-1, 1]) {
    const happyArc = new THREE.Mesh(arcGeo, arcMat);
    happyArc.position.set(side * 0.23, 0.02, 0.57);
    happyEyesGroup.add(happyArc);

    const sleepArc = new THREE.Mesh(arcGeo, arcMat);
    sleepArc.position.set(side * 0.23, 0.07, 0.57);
    sleepArc.rotation.z = Math.PI;
    sleepEyesGroup.add(sleepArc);
  }

  happyEyesGroup.visible = false;
  sleepEyesGroup.visible = false;

  return { openEyesGroup, happyEyesGroup, sleepEyesGroup };
}

function disposeObjectTree(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose();
      if (Array.isArray(obj.material)) {
        for (const m of obj.material) m.dispose();
      } else {
        obj.material.dispose();
      }
    }
  });
}

/**
 * Build Luna: genuine 3D lavender-and-violet pear-shaped moon-sprite with
 * drooping ears, butterfly/moth 3D wings, crescent brow emblem, and glowing moon-wisp tail.
 */
export function buildLuna3D(): CompanionRig3D {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  const headGroup = new THREE.Group();
  root.add(bodyGroup);

  const primaryMat = new THREE.MeshStandardMaterial({
    color: 0xb69ef5,
    emissive: 0x3b2678,
    emissiveIntensity: 0.35,
    roughness: 0.42,
    metalness: 0.06,
  });
  const bellyMat = new THREE.MeshStandardMaterial({
    color: 0xf4eeff,
    emissive: 0x5c4a9e,
    emissiveIntensity: 0.18,
    roughness: 0.5,
  });
  const earTipMat = new THREE.MeshStandardMaterial({
    color: 0xfff2cc,
    emissive: 0xf7d08a,
    emissiveIntensity: 0.35,
    roughness: 0.35,
  });
  const wingMat = new THREE.MeshStandardMaterial({
    color: 0xd5c4ff,
    emissive: 0x7b5ee0,
    emissiveIntensity: 0.4,
    roughness: 0.25,
    transparent: true,
    opacity: 0.8,
    side: THREE.DoubleSide,
  });
  const cheekMat = new THREE.MeshStandardMaterial({
    color: 0xf8a8cc,
    emissive: 0xd46a9c,
    emissiveIntensity: 0.25,
    roughness: 0.5,
  });
  const pawMat = new THREE.MeshStandardMaterial({
    color: 0x866cd9,
    roughness: 0.45,
  });

  // Soft 3D ambient halo behind Luna
  const haloGlow = new THREE.Mesh(
    new THREE.SphereGeometry(1.18, 14, 12),
    new THREE.MeshBasicMaterial({
      color: 0xcbb9ff,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
    }),
  );
  haloGlow.position.set(0, 0.15, -0.2);
  bodyGroup.add(haloGlow);

  // Pear-shaped 3D torso
  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.62, 18, 16), primaryMat);
  torso.scale.set(0.92, 1.08, 0.88);
  torso.position.set(0, -0.24, 0);
  bodyGroup.add(torso);

  // Pearl-cream belly
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.42, 14, 12), bellyMat);
  belly.scale.set(0.88, 0.98, 0.6);
  belly.position.set(0, -0.28, 0.34);
  bodyGroup.add(belly);

  // Cute rear lavender starlight spot (makes rear 3/4 & back views charming)
  const backMark = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 10), earTipMat);
  backMark.scale.set(1, 1, 0.4);
  backMark.position.set(0, -0.18, -0.52);
  bodyGroup.add(backMark);

  // Sculpted 3D Head
  headGroup.position.set(0, 0.44, 0.04);
  bodyGroup.add(headGroup);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.58, 18, 16), primaryMat);
  head.scale.set(1.04, 0.96, 0.96);
  headGroup.add(head);

  // Golden 3D crescent emblem on brow
  const crescent = new THREE.Mesh(
    new THREE.TorusGeometry(0.11, 0.032, 8, 14, Math.PI * 1.35),
    earTipMat,
  );
  crescent.position.set(0, 0.28, 0.5);
  crescent.rotation.z = 0.6;
  headGroup.add(crescent);

  // Rosy 3D cheeks
  for (const side of [-1, 1]) {
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), cheekMat);
    cheek.scale.set(1.25, 0.72, 0.5);
    cheek.position.set(side * 0.35, -0.1, 0.44);
    headGroup.add(cheek);
  }

  // Expressive 3D eyes
  const { openEyesGroup, happyEyesGroup, sleepEyesGroup } = createExpressiveEyes(
    0x201548,
    0xe5d8ff,
  );
  headGroup.add(openEyesGroup, happyEyesGroup, sleepEyesGroup);

  // Articulated 3D drooping moon-sprite ears
  const leftEar = new THREE.Group();
  leftEar.position.set(-0.36, 0.36, -0.02);
  const rightEar = new THREE.Group();
  rightEar.position.set(0.36, 0.36, -0.02);

  for (const [earGroup, side] of [
    [leftEar, -1],
    [rightEar, 1],
  ] as const) {
    const earMesh = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), primaryMat);
    earMesh.scale.set(0.58, 1.65, 0.55);
    earMesh.position.set(side * 0.18, 0.16, -0.04);
    earMesh.rotation.z = side * -0.52;
    earGroup.add(earMesh);

    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), earTipMat);
    tip.position.set(side * 0.34, 0.44, -0.04);
    earGroup.add(tip);
    headGroup.add(earGroup);
  }

  // Articulated 3D translucent butterfly/moth wings
  const leftWing = new THREE.Group();
  leftWing.position.set(-0.42, 0.04, -0.34);
  const rightWing = new THREE.Group();
  rightWing.position.set(0.42, 0.04, -0.34);

  const upperWingGeo = new THREE.SphereGeometry(0.42, 12, 10);
  const lowerWingGeo = new THREE.SphereGeometry(0.28, 10, 8);

  for (const [wingGroup, side] of [
    [leftWing, -1],
    [rightWing, 1],
  ] as const) {
    const upper = new THREE.Mesh(upperWingGeo, wingMat);
    upper.scale.set(1.25, 0.82, 0.12);
    upper.position.set(side * 0.42, 0.18, -0.08);
    upper.rotation.z = side * 0.35;
    upper.rotation.y = side * -0.25;
    wingGroup.add(upper);

    const lower = new THREE.Mesh(lowerWingGeo, wingMat);
    lower.scale.set(1.05, 0.78, 0.12);
    lower.position.set(side * 0.3, -0.18, -0.08);
    lower.rotation.z = side * -0.22;
    wingGroup.add(lower);

    const spot = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 8), earTipMat);
    spot.position.set(side * 0.56, 0.24, -0.04);
    wingGroup.add(spot);

    bodyGroup.add(wingGroup);
  }

  // Little 3D paws
  const footGeo = new THREE.SphereGeometry(0.14, 10, 8);
  const leftFoot = new THREE.Mesh(footGeo, pawMat);
  leftFoot.scale.set(1.0, 0.72, 1.25);
  leftFoot.position.set(-0.24, -0.84, 0.12);
  const rightFoot = new THREE.Mesh(footGeo, pawMat);
  rightFoot.scale.set(1.0, 0.72, 1.25);
  rightFoot.position.set(0.24, -0.84, 0.12);
  bodyGroup.add(leftFoot, rightFoot);

  // Delicate floating moon-wisp tail orb
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, -0.45, -0.5);
  const tailOrb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), earTipMat);
  tailOrb.position.set(0, 0.04, -0.18);
  tailPivot.add(tailOrb);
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
    haloGlow,
    currentYawRad: 0.38,
    currentPitchRad: 0,
    currentRollRad: 0,
    dispose: () => disposeObjectTree(root),
  };
}

/**
 * Build Sol: genuine 3D midnight-blue & cyan celestial fox/star-wisp with perky
 * pointed ears, golden star crest, feathered 3D wings, and curving 3D comet tail.
 */
export function buildSol3D(): CompanionRig3D {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  const headGroup = new THREE.Group();
  root.add(bodyGroup);

  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x26529c,
    emissive: 0x102858,
    emissiveIntensity: 0.4,
    roughness: 0.38,
    metalness: 0.1,
  });
  const cyanMat = new THREE.MeshStandardMaterial({
    color: 0x5cd8f0,
    emissive: 0x1e88a8,
    emissiveIntensity: 0.35,
    roughness: 0.34,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xf7d08a,
    emissive: 0xe6a84c,
    emissiveIntensity: 0.45,
    roughness: 0.28,
    metalness: 0.2,
  });
  const wingMat = new THREE.MeshStandardMaterial({
    color: 0x6be2f5,
    emissive: 0x2a8fb8,
    emissiveIntensity: 0.38,
    roughness: 0.25,
    transparent: true,
    opacity: 0.82,
    side: THREE.DoubleSide,
  });
  const footMat = new THREE.MeshStandardMaterial({
    color: 0x1a336b,
    roughness: 0.45,
  });

  // Soft 3D cyan-gold halo
  const haloGlow = new THREE.Mesh(
    new THREE.SphereGeometry(1.16, 14, 12),
    new THREE.MeshBasicMaterial({
      color: 0x66def2,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
    }),
  );
  haloGlow.position.set(0, 0.15, -0.2);
  bodyGroup.add(haloGlow);

  // Compact sprightly 3D body
  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.58, 18, 16), bodyMat);
  torso.scale.set(0.95, 1.0, 0.9);
  torso.position.set(0, -0.24, 0);
  bodyGroup.add(torso);

  // Cyan-champagne chest tuft
  const chest = new THREE.Mesh(new THREE.SphereGeometry(0.36, 14, 12), cyanMat);
  chest.scale.set(0.86, 0.92, 0.56);
  chest.position.set(0, -0.26, 0.34);
  bodyGroup.add(chest);

  // Sculpted 3D Head
  headGroup.position.set(0, 0.42, 0.05);
  bodyGroup.add(headGroup);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.55, 18, 16), bodyMat);
  head.scale.set(1.06, 0.94, 0.96);
  headGroup.add(head);

  // Golden 3D star crest on forehead
  const starCrest = new THREE.Mesh(new THREE.OctahedronGeometry(0.13, 0), goldMat);
  starCrest.scale.set(1.0, 1.25, 0.5);
  starCrest.position.set(0, 0.27, 0.48);
  headGroup.add(starCrest);

  // Warm champagne cheeks
  for (const side of [-1, 1]) {
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), goldMat);
    cheek.scale.set(1.2, 0.68, 0.48);
    cheek.position.set(side * 0.34, -0.09, 0.43);
    headGroup.add(cheek);
  }

  // Expressive 3D eyes
  const { openEyesGroup, happyEyesGroup, sleepEyesGroup } = createExpressiveEyes(
    0x0c1636,
    0x8cf2ff,
  );
  headGroup.add(openEyesGroup, happyEyesGroup, sleepEyesGroup);

  // Perky pointed 3D fox ears with golden inner cones
  const leftEar = new THREE.Group();
  leftEar.position.set(-0.34, 0.38, 0);
  const rightEar = new THREE.Group();
  rightEar.position.set(0.34, 0.38, 0);

  for (const [earGroup, side] of [
    [leftEar, -1],
    [rightEar, 1],
  ] as const) {
    const outerCone = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.56, 12), cyanMat);
    outerCone.position.set(side * 0.08, 0.24, -0.02);
    outerCone.rotation.z = side * -0.26;
    earGroup.add(outerCone);

    const innerCone = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.34, 10), goldMat);
    innerCone.position.set(side * 0.08, 0.22, 0.06);
    innerCone.rotation.z = side * -0.26;
    earGroup.add(innerCone);

    headGroup.add(earGroup);
  }

  // Feathered 3D cyan-and-champagne wings
  const leftWing = new THREE.Group();
  leftWing.position.set(-0.4, 0.04, -0.32);
  const rightWing = new THREE.Group();
  rightWing.position.set(0.4, 0.04, -0.32);

  for (const [wingGroup, side] of [
    [leftWing, -1],
    [rightWing, 1],
  ] as const) {
    const mainFeather = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.82, 10), wingMat);
    mainFeather.scale.set(1.0, 1.0, 0.28);
    mainFeather.position.set(side * 0.4, 0.12, -0.08);
    mainFeather.rotation.z = side * -1.2;
    wingGroup.add(mainFeather);

    const accentTip = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.52, 8), goldMat);
    accentTip.scale.set(1.0, 1.0, 0.25);
    accentTip.position.set(side * 0.34, -0.1, -0.08);
    accentTip.rotation.z = side * -1.55;
    wingGroup.add(accentTip);

    bodyGroup.add(wingGroup);
  }

  // Little 3D feet
  const footGeo = new THREE.SphereGeometry(0.135, 10, 8);
  const leftFoot = new THREE.Mesh(footGeo, footMat);
  leftFoot.scale.set(1.0, 0.72, 1.28);
  leftFoot.position.set(-0.22, -0.8, 0.12);
  const rightFoot = new THREE.Mesh(footGeo, footMat);
  rightFoot.scale.set(1.0, 0.72, 1.28);
  rightFoot.position.set(0.22, -0.8, 0.12);
  bodyGroup.add(leftFoot, rightFoot);

  // Articulated curving 3D comet tail tipped with glowing champagne orb
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, -0.38, -0.46);

  const seg1 = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), cyanMat);
  seg1.scale.set(0.85, 0.85, 1.35);
  seg1.position.set(0, 0.02, -0.18);
  tailPivot.add(seg1);

  const seg2 = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 10), cyanMat);
  seg2.scale.set(0.8, 0.8, 1.3);
  seg2.position.set(0, 0.16, -0.42);
  tailPivot.add(seg2);

  const cometTip = new THREE.Mesh(new THREE.OctahedronGeometry(0.15, 0), goldMat);
  cometTip.position.set(0, 0.28, -0.62);
  tailPivot.add(cometTip);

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
    haloGlow,
    currentYawRad: -0.42,
    currentPitchRad: 0,
    currentRollRad: 0,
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
      ? [0xd5c4ff, 0xa88ef5, 0xfff2cc] // lavender, violet, starlight
      : [0x66def2, 0xf7d08a, 0xb8eeff]; // cyan, champagne gold, ice blue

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

  // Expressive eye state switching
  const isSleeping = animation === 'sleeping';
  const isHappy = animation === 'happy' || animation === 'interacting';
  rig.openEyesGroup.visible = !isSleeping && !isHappy;
  rig.happyEyesGroup.visible = isHappy;
  rig.sleepEyesGroup.visible = isSleeping;

  const eyeScale = animation === 'surprised' ? 1.24 : 1.0;
  rig.openEyesGroup.scale.setScalar(eyeScale);

  if (reduceMotion) {
    rig.bodyGroup.position.y = 0;
    rig.bodyGroup.scale.set(1, 1, 1);
    rig.bodyGroup.rotation.set(0, 0, 0);
    rig.headGroup.rotation.set(0, 0, 0);
    rig.leftWing.rotation.set(0, 0.25, 0);
    rig.rightWing.rotation.set(0, -0.25, 0);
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
  let wingAngle = 0.25 + Math.sin(elapsed * 2.2) * 0.14;
  let earBounce = Math.sin(elapsed * 2.0) * 0.06;
  let tailWag = Math.sin(elapsed * (isSol ? 4.2 : 2.2)) * 0.22;
  let footSwing = 0;

  if (flightPhase === 'surprised_takeoff') {
    bodyY = 0.18 + Math.sin(elapsed * 22) * 0.05;
    scaleX = 1.08;
    scaleY = 1.1;
    wingAngle = -0.35; // wings spread wide for takeoff!
    earBounce = 0.25;
  } else if (flightPhase === 'flying_away' || flightPhase === 'returning') {
    const flapSpeed = isSol ? 20 : 15;
    wingAngle = Math.sin(elapsed * flapSpeed) * 0.72;
    bodyY = Math.sin(elapsed * 8) * 0.12;
    pitch = 0.32; // leans forward into flight direction
    roll = Math.sin(elapsed * 5) * 0.14;
    tailWag = Math.sin(elapsed * 12) * 0.35;
  } else {
    switch (animation) {
      case 'idle_breathing': {
        scaleY = 1 + Math.sin(elapsed * 2.1) * 0.04;
        scaleX = 1 - Math.sin(elapsed * 2.1) * 0.02;
        wingAngle = 0.22 + Math.sin(elapsed * 2.1) * 0.1;
        break;
      }
      case 'gentle_floating': {
        bodyY = Math.sin(elapsed * 2.3) * 0.16;
        roll = Math.sin(elapsed * 1.6) * 0.08;
        wingAngle = Math.sin(elapsed * 6.5) * 0.42;
        break;
      }
      case 'walking': {
        const step = elapsed * (isSol ? 9.5 : 7.5);
        bodyY = Math.abs(Math.sin(step)) * 0.16;
        roll = Math.sin(step) * 0.1;
        pitch = 0.12;
        footSwing = Math.sin(step) * 0.12;
        wingAngle = 0.28 + Math.sin(step) * 0.18;
        break;
      }
      case 'flying': {
        const flap = elapsed * (isSol ? 14 : 11);
        bodyY = 0.14 + Math.sin(elapsed * 4.5) * 0.12;
        pitch = 0.24;
        wingAngle = Math.sin(flap) * 0.62;
        break;
      }
      case 'looking_around': {
        headYaw = Math.sin(elapsed * 1.9) * 0.48;
        headPitch = Math.sin(elapsed * 1.1) * 0.1;
        earBounce = Math.sin(elapsed * 3.8) * 0.14;
        break;
      }
      case 'looking_at_partner': {
        headYaw = 0.18;
        headPitch = -0.06;
        bodyY = Math.sin(elapsed * 2.8) * 0.06;
        wingAngle = 0.15 + Math.sin(elapsed * 4.2) * 0.2;
        break;
      }
      case 'sitting': {
        bodyY = -0.16;
        scaleY = 0.92 + Math.sin(elapsed * 1.8) * 0.025;
        scaleX = 1.06;
        wingAngle = 0.55; // folded softly back
        break;
      }
      case 'sleeping': {
        bodyY = -0.22;
        scaleY = 0.88 + Math.sin(elapsed * 1.3) * 0.03;
        scaleX = 1.08;
        headPitch = 0.22;
        roll = -0.08;
        wingAngle = 0.65;
        tailWag = Math.sin(elapsed * 1.2) * 0.06;
        break;
      }
      case 'happy': {
        bodyY = Math.abs(Math.sin(elapsed * 8.5)) * 0.24;
        roll = Math.sin(elapsed * 8.5) * 0.12;
        wingAngle = Math.sin(elapsed * 12) * 0.52;
        tailWag = Math.sin(elapsed * 10) * 0.42;
        break;
      }
      case 'surprised': {
        bodyY = 0.16;
        scaleX = 1.08;
        scaleY = 1.1;
        wingAngle = -0.3;
        earBounce = 0.24;
        break;
      }
      case 'playful': {
        bodyY = Math.abs(Math.sin(elapsed * 7.2)) * 0.22;
        roll = Math.sin(elapsed * 6.4) * 0.2;
        headYaw = Math.sin(elapsed * 5.2) * 0.25;
        wingAngle = Math.sin(elapsed * 13) * 0.58;
        tailWag = Math.sin(elapsed * 11) * 0.5;
        break;
      }
      case 'interacting': {
        bodyY = Math.abs(Math.sin(elapsed * 5.6)) * 0.16;
        headPitch = -0.08;
        roll = Math.sin(elapsed * 4.5) * 0.1;
        wingAngle = Math.sin(elapsed * 9) * 0.45;
        tailWag = Math.sin(elapsed * 8) * 0.36;
        break;
      }
    }
  }

  rig.currentPitchRad += (pitch - rig.currentPitchRad) * Math.min(1, dt * 6);
  rig.currentRollRad += (roll - rig.currentRollRad) * Math.min(1, dt * 6);

  rig.bodyGroup.position.y = bodyY;
  rig.bodyGroup.scale.set(scaleX, scaleY, scaleX);
  rig.bodyGroup.rotation.x = rig.currentPitchRad;
  rig.bodyGroup.rotation.z = rig.currentRollRad;

  rig.headGroup.rotation.y = headYaw;
  rig.headGroup.rotation.x = headPitch;

  rig.leftWing.rotation.y = wingAngle;
  rig.rightWing.rotation.y = -wingAngle;

  rig.leftEar.rotation.z = earBounce;
  rig.rightEar.rotation.z = -earBounce;

  rig.tailPivot.rotation.y = tailWag;
  rig.leftFoot.position.z = 0.12 + footSwing;
  rig.rightFoot.position.z = 0.12 - footSwing;

  const haloMat = rig.haloGlow.material;
  if (haloMat instanceof THREE.MeshBasicMaterial) {
    haloMat.opacity =
      animation === 'happy' || animation === 'interacting' || flightPhase === 'flying_away'
        ? 0.24
        : 0.13 + Math.sin(elapsed * 2.2) * 0.03;
  }
}
