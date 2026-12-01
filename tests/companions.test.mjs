import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';

import {
  ALL_COMPANION_ANIMATION_STATES,
  COMPANION_SIZE,
  buildAwayWaitState,
  buildFlyAwayDeparture,
  buildReturnFlightState,
  clampCompanionPoint,
  computeInwardViewerYaw,
  computeYawForVector,
  createInitialCompanions,
  evaluateQuadraticBezier,
  evaluateQuadraticBezierTangent,
  getSafeMovementRect,
  getScreenBehaviorProfile,
  isPointInExclusionZone,
  isPointInSafeArea,
  pickSafeDestination,
  planNextCompanionStep,
  shortestAngleDelta,
  startTapFlyAway,
} from '../src/features/companions/companionEngine.ts';
import {
  adaptExpoWebGL2Context,
  createNativeCompanionRenderer,
  isGenuineWebGL2Context,
} from '../src/features/companions/nativeGl3DRenderer.ts';
import {
  COMPANION_PERSONALITIES,
  createInitialLocomotionState,
  stepCompanionLocomotion,
} from '../src/features/companions/companionLocomotion.ts';

const IPHONE_390 = { width: 390, height: 844, topInset: 47, bottomInset: 34 };
const IPHONE_360 = { width: 360, height: 844, topInset: 44, bottomInset: 34 };

test('all 12 companion animation states are defined', () => {
  assert.equal(ALL_COMPANION_ANIMATION_STATES.length, 12);
  for (const state of [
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
  ]) {
    assert.ok(ALL_COMPANION_ANIMATION_STATES.includes(state), `Missing state ${state}`);
  }
});

test('360-degree yaw math and quadratic Bezier flight curves interpolate smoothly without wrap snaps', () => {
  // Shortest delta across +/-PI takes the small arc instead of spinning 350 degrees.
  const wrapDelta = shortestAngleDelta(Math.PI - 0.1, -Math.PI + 0.1);
  assert.ok(Math.abs(wrapDelta - 0.2) < 1e-6);

  // Directional yaw covers front (0), right (+PI/2), left (-PI/2), and rear (+/-PI).
  assert.ok(Math.abs(computeYawForVector(0, 50, 0) - 0) < 0.01);
  assert.ok(Math.abs(computeYawForVector(50, 0, 0) - Math.PI / 2) < 0.01);
  assert.ok(Math.abs(computeYawForVector(-50, 0, 0) + Math.PI / 2) < 0.01);
  assert.ok(Math.abs(Math.abs(computeYawForVector(0, -50, 0)) - Math.PI) < 0.01);

  const curve = {
    p0: { x: 100, y: 400 },
    control: { x: 220, y: 180 },
    p2: { x: 460, y: 200 },
  };
  assert.deepEqual(evaluateQuadraticBezier(curve, 0), { x: 100, y: 400 });
  assert.deepEqual(evaluateQuadraticBezier(curve, 1), { x: 460, y: 200 });
  const mid = evaluateQuadraticBezier(curve, 0.5);
  assert.ok(mid.x > 100 && mid.x < 460);
  const tangent = evaluateQuadraticBezierTangent(curve, 0.5);
  assert.ok(tangent.x > 0);
});

test('screen behaviour profiles adapt cleanly to every route and disable companion touch on jigsaw/memory match', () => {
  const home = getScreenBehaviorProfile('/');
  assert.equal(home.atmosphere, 'home');
  assert.equal(home.edgeOnly, false);
  assert.equal(home.disableCompanionTouch, false);

  const jigsaw = getScreenBehaviorProfile('/play/photo-jigsaw');
  assert.equal(jigsaw.atmosphere, 'photo_jigsaw');
  assert.equal(jigsaw.edgeOnly, true);
  assert.equal(jigsaw.disableCompanionTouch, true);

  const memory = getScreenBehaviorProfile('/play/memory-match');
  assert.equal(memory.atmosphere, 'memory_match');
  assert.equal(memory.edgeOnly, true);
  assert.equal(memory.disableCompanionTouch, true);

  const letters = getScreenBehaviorProfile('/letters');
  assert.equal(letters.atmosphere, 'letters');
  assert.equal(letters.edgeOnly, true);
  assert.ok(letters.calmWeight >= 0.8);

  const garden = getScreenBehaviorProfile('/dream-garden');
  assert.equal(garden.atmosphere, 'dream_garden');
  assert.equal(garden.edgeOnly, true);
});

test('safe bounds clamping and exclusion zones keep Luna and Sol inside visible non-blocking areas at 390px and 360px', () => {
  for (const bounds of [IPHONE_390, IPHONE_360]) {
    const safe = getSafeMovementRect(bounds);
    const { luna, sol } = createInitialCompanions(bounds);

    for (const actor of [luna, sol]) {
      assert.ok(actor.x >= safe.minX && actor.x <= safe.maxX);
      assert.ok(actor.y >= safe.minY && actor.y <= safe.maxY);
      assert.ok(actor.x + COMPANION_SIZE <= bounds.width);
      assert.ok(actor.y + COMPANION_SIZE <= bounds.height);
    }

    const clamped = clampCompanionPoint({ x: -200, y: 2000 }, bounds);
    assert.equal(clamped.x, safe.minX);
    assert.equal(clamped.y, safe.maxY);
  }

  const centerZone = { id: 'jigsaw-board', x: 50, y: 180, width: 290, height: 420 };
  assert.equal(isPointInExclusionZone({ x: 140, y: 300 }, [centerZone]), true);
  assert.equal(isPointInExclusionZone({ x: 8, y: 120 }, [centerZone]), false);

  const profile = getScreenBehaviorProfile('/play/photo-jigsaw');
  let seed = 0.11;
  const detRand = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };
  for (let i = 0; i < 15; i += 1) {
    const dest = pickSafeDestination({
      bounds: IPHONE_390,
      profile,
      exclusionZones: [centerZone],
      random: detRand,
    });
    assert.equal(isPointInExclusionZone(dest, [centerZone]), false);
  }
});

test('tap fly-away lifecycle flies tapped companion off-screen, waits 3-7s, returns from a different edge, and keeps partner independent', () => {
  const { luna, sol } = createInitialCompanions(IPHONE_390);
  const homeProfile = getScreenBehaviorProfile('/');

  // 1. Tap Luna -> brief surprised reaction; Sol untouched.
  const surprisedLuna = startTapFlyAway(luna, { x: 120, y: 380 });
  assert.equal(surprisedLuna.animation, 'surprised');
  assert.equal(surprisedLuna.flightPhase, 'surprised_takeoff');
  assert.equal(sol.flightPhase, 'normal');

  // 2. Departure -> curved Bezier trajectory beyond screen bounds.
  const departingLuna = buildFlyAwayDeparture({
    self: surprisedLuna,
    bounds: IPHONE_390,
    random: () => 0.1, // selects 'left' edge
  });
  assert.equal(departingLuna.flightPhase, 'flying_away');
  assert.equal(departingLuna.animation, 'flying');
  assert.ok(departingLuna.flightCurve !== null);
  assert.equal(departingLuna.lastExitEdge, 'left');
  assert.ok(departingLuna.targetX < 0);

  // 3. Away wait -> random 3,000 - 7,000 ms.
  const awayMin = buildAwayWaitState(departingLuna, () => 0);
  const awayMax = buildAwayWaitState(departingLuna, () => 1);
  assert.equal(awayMin.flightPhase, 'away');
  assert.equal(awayMin.holdDurationMs, 3000);
  assert.equal(awayMax.holdDurationMs, 7000);

  // 4. Return flight -> enters from a DIFFERENT edge than lastExitEdge ('left').
  const returningLuna = buildReturnFlightState({
    self: awayMin,
    bounds: IPHONE_390,
    profile: homeProfile,
    exclusionZones: [],
    random: () => 0.2,
  });
  assert.equal(returningLuna.flightPhase, 'returning');
  assert.ok(returningLuna.flightCurve !== null);
  assert.notEqual(returningLuna.flightCurve.exitEdge, departingLuna.lastExitEdge);

  // 5. After return finishes -> resumes normal behaviour.
  const settled = planNextCompanionStep({
    self: returningLuna,
    partner: sol,
    bounds: IPHONE_390,
    profile: homeProfile,
    exclusionZones: [],
    random: () => 0.4,
  });
  assert.equal(settled.nextSelf.flightPhase, 'normal');
  assert.equal(settled.nextSelf.flightCurve, null);
});

function createMockExpoGLContext({ supportsWebGL2 = false, failShaderCompile = false } = {}) {
  const stats = {
    drawElementsCalls: 0,
    drawArraysCalls: 0,
    createdBuffers: 0,
    deletedBuffers: 0,
    deletedPrograms: 0,
    deletedShaders: 0,
  };

  const gl = {
    drawingBufferWidth: 780,
    drawingBufferHeight: 1688,
    supportsWebGL2,
    VERTEX_SHADER: 0x8b31,
    FRAGMENT_SHADER: 0x8b30,
    COMPILE_STATUS: 0x8b81,
    LINK_STATUS: 0x8b82,
    ARRAY_BUFFER: 0x8892,
    ELEMENT_ARRAY_BUFFER: 0x8893,
    STATIC_DRAW: 0x88e4,
    COLOR_BUFFER_BIT: 0x4000,
    DEPTH_BUFFER_BIT: 0x0100,
    DEPTH_TEST: 0x0b71,
    LEQUAL: 0x0203,
    CULL_FACE: 0x0b44,
    BLEND: 0x0be2,
    SRC_ALPHA: 0x0302,
    ONE_MINUS_SRC_ALPHA: 0x0303,
    FLOAT: 0x1406,
    TRIANGLES: 0x0004,
    UNSIGNED_SHORT: 0x1403,
    ...(supportsWebGL2
      ? {
          createVertexArray: () => ({}),
          bindVertexArray: () => {},
          drawBuffers: () => {},
        }
      : {}),
    createShader: () => (failShaderCompile ? null : {}),
    shaderSource: () => {},
    compileShader: () => {},
    getShaderParameter: () => !failShaderCompile,
    getShaderInfoLog: () => (failShaderCompile ? 'mock_compile_error' : ''),
    deleteShader: () => {
      stats.deletedShaders += 1;
    },
    createProgram: () => ({}),
    attachShader: () => {},
    linkProgram: () => {},
    getProgramParameter: () => true,
    getProgramInfoLog: () => '',
    deleteProgram: () => {
      stats.deletedPrograms += 1;
    },
    getAttribLocation: (_p, name) => (name === 'aPosition' ? 0 : 1),
    getUniformLocation: (_p, name) => ({ name }),
    createBuffer: () => {
      stats.createdBuffers += 1;
      return {};
    },
    deleteBuffer: () => {
      stats.deletedBuffers += 1;
    },
    bindBuffer: () => {},
    bufferData: () => {},
    viewport: () => {},
    clearColor: () => {},
    depthMask: () => {},
    clear: () => {},
    enable: () => {},
    disable: () => {},
    depthFunc: () => {},
    blendFunc: () => {},
    useProgram: () => {},
    uniformMatrix4fv: () => {},
    uniformMatrix3fv: () => {},
    uniform3f: () => {},
    uniform1f: () => {},
    enableVertexAttribArray: () => {},
    vertexAttribPointer: () => {},
    drawElements: () => {
      stats.drawElementsCalls += 1;
    },
    drawArrays: () => {
      stats.drawArraysCalls += 1;
    },
    endFrameEXP: () => {},
  };

  return { gl, stats };
}

test('native 3D companion renderer falls back to genuine OpenGL ES 2.0 3D on WebGL 1 and never crashes on GL failure', () => {
  // Build a genuine Three.js 3D scene matching CompanionSceneController's geometry & material mix
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(0, IPHONE_390.width, 0, -IPHONE_390.height, -400, 400);
  camera.position.set(0, 0, 220);

  const bodyMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.62, 12, 10),
    new THREE.MeshStandardMaterial({ color: 0xb69ef5, emissive: 0x3b2678, emissiveIntensity: 0.35 }),
  );
  const wingMesh = new THREE.Mesh(
    new THREE.ConeGeometry(0.24, 0.82, 10),
    new THREE.MeshStandardMaterial({ color: 0x6be2f5, transparent: true, opacity: 0.8 }),
  );
  const crestMesh = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.13, 0),
    new THREE.MeshStandardMaterial({ color: 0xf7d08a }),
  );
  const haloMesh = new THREE.Mesh(
    new THREE.SphereGeometry(1.18, 10, 8),
    new THREE.MeshBasicMaterial({ color: 0xcbb9ff, transparent: true, opacity: 0.14, depthWrite: false }),
  );
  scene.add(bodyMesh, wingMesh, crestMesh, haloMesh);
  const controller = { scene, camera };

  // 1. WebGL 1 context (supportsWebGL2 === false): skips Three.js WebGL2, renders genuine 3D via native-gles2
  const webgl1 = createMockExpoGLContext({ supportsWebGL2: false });
  assert.equal(isGenuineWebGL2Context(webgl1.gl), false);

  const webgl1Result = createNativeCompanionRenderer({
    gl: webgl1.gl,
    controller,
    viewportWidth: IPHONE_390.width,
    viewportHeight: IPHONE_390.height,
    createThreeRenderer: () => {
      throw new Error('THREE.WebGLRenderer: WebGL 1 is not supported since r163.');
    },
  });
  assert.equal(webgl1Result.ok, true);
  if (!webgl1Result.ok) return;
  assert.equal(webgl1Result.handle.backend, 'native-gles2');
  assert.equal(webgl1.stats.drawElementsCalls, 3, 'Expected indexed 3D sphere/cone mesh draw calls');
  assert.equal(webgl1.stats.drawArraysCalls, 1, 'Expected non-indexed 3D octahedron draw call');

  // Verify clean disposal releases every allocated GPU buffer & shader
  webgl1Result.handle.dispose();
  assert.equal(webgl1.stats.deletedBuffers, webgl1.stats.createdBuffers);
  assert.equal(webgl1.stats.deletedPrograms, 1);
  assert.equal(webgl1.stats.deletedShaders, 2);

  // 2. WebGL 2 context where Three.js WebGLRenderer throws -> gracefully falls back to native-gles2
  const webgl2 = createMockExpoGLContext({ supportsWebGL2: true });
  assert.equal(isGenuineWebGL2Context(webgl2.gl), true);
  const adapted = adaptExpoWebGL2Context(webgl2.gl);
  assert.equal(typeof adapted.getContextAttributes, 'function');

  const webgl2Fallback = createNativeCompanionRenderer({
    gl: webgl2.gl,
    controller,
    viewportWidth: IPHONE_390.width,
    viewportHeight: IPHONE_390.height,
    createThreeRenderer: () => {
      throw new Error('THREE.WebGLRenderer: WebGL 1 is not supported since r163.');
    },
  });
  assert.equal(webgl2Fallback.ok, true);
  if (!webgl2Fallback.ok) return;
  assert.equal(webgl2Fallback.handle.backend, 'native-gles2');
  webgl2Fallback.handle.dispose();

  // 3. Broken GL context (shader creation fails) -> returns { ok: false } without throwing
  const broken = createMockExpoGLContext({ supportsWebGL2: false, failShaderCompile: true });
  const brokenResult = createNativeCompanionRenderer({
    gl: broken.gl,
    controller,
    viewportWidth: IPHONE_390.width,
    viewportHeight: IPHONE_390.height,
  });
  assert.equal(brokenResult.ok, false);

  for (const m of [bodyMesh, wingMesh, crestMesh, haloMesh]) {
    m.geometry.dispose();
    m.material.dispose();
  }
});

test('3D companion models have friendly expression groups and no enclosing bubble/haloGlow shell', () => {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const modelsSrc = fs.readFileSync(
    path.join(repoRoot, 'src/features/companions/companionModels3D.ts'),
    'utf8',
  );
  assert.doesNotMatch(modelsSrc, /haloGlow/);
  assert.match(modelsSrc, /gentleSmileGroup/);
  assert.match(modelsSrc, /happyMouthGroup/);
  assert.match(modelsSrc, /surprisedMouthGroup/);
});

test('tap-directed flight launches companion directly away from exact tap coordinates without affecting partner', () => {
  const { luna } = createInitialCompanions(IPHONE_390);
  const pos = { x: 160, y: 380 }; // center is (189, 409)

  // Tap on left side -> awayVector points strictly right (+x)
  const tapLeft = startTapFlyAway(luna, pos, { x: 164, y: 409 });
  assert.ok(tapLeft.tapAwayVector);
  assert.ok(tapLeft.tapAwayVector.x > 0.95);
  const departRight = buildFlyAwayDeparture({
    self: tapLeft,
    bounds: IPHONE_390,
    random: () => 0.3,
  });
  assert.equal(departRight.lastExitEdge, 'right');
  const tangentRight = evaluateQuadraticBezierTangent(departRight.flightCurve, 0);
  assert.ok(tangentRight.x > 0);
  assert.ok(departRight.targetX > IPHONE_390.width);

  // Tap bottom-right of center -> awayVector points up-left (-x, -y)
  const tapBottomRight = startTapFlyAway(luna, pos, { x: 210, y: 430 });
  assert.ok(tapBottomRight.tapAwayVector);
  assert.ok(tapBottomRight.tapAwayVector.x < 0);
  assert.ok(tapBottomRight.tapAwayVector.y < 0);
  const departUpLeft = buildFlyAwayDeparture({
    self: tapBottomRight,
    bounds: IPHONE_390,
    random: () => 0.5,
  });
  const tangentUpLeft = evaluateQuadraticBezierTangent(departUpLeft.flightCurve, 0);
  assert.ok(tangentUpLeft.x < 0 && tangentUpLeft.y < 0);
});

test('optimized web GLB models preserve rigged skeletons under 25 MiB while leaving originals untouched', () => {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

  const originals = [
    { file: 'assets/models/Luna.glb', expectedBytes: 51292200 },
    { file: 'assets/models/Sol.glb', expectedBytes: 48736264 },
  ];
  for (const item of originals) {
    const stat = fs.statSync(path.join(repoRoot, item.file));
    assert.equal(stat.size, item.expectedBytes, `${item.file} must stay unmodified`);
  }

  const optimized = [
    { file: 'public/models/luna.glb', expectedJoints: 34 },
    { file: 'public/models/sol.glb', expectedJoints: 48 },
  ];
  for (const item of optimized) {
    const fullPath = path.join(repoRoot, item.file);
    const stat = fs.statSync(fullPath);
    assert.ok(stat.size > 0 && stat.size < 25 * 1024 * 1024, `${item.file} must be < 25 MiB`);

    const buf = fs.readFileSync(fullPath);
    assert.equal(buf.subarray(0, 4).toString('utf8'), 'glTF', `${item.file} must be valid GLB`);
    const jsonLen = buf.readUInt32LE(12);
    const gltfJson = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
    assert.equal(gltfJson.skins?.length, 1);
    assert.equal(gltfJson.skins[0].joints.length, item.expectedJoints);
  }

  const controllerSrc = fs.readFileSync(
    path.join(repoRoot, 'src/features/companions/companionSceneController.ts'),
    'utf8',
  );
  assert.match(controllerSrc, /loadCompanionGlbRig/);
  assert.match(controllerSrc, /updateGlbCompanionRig/);

  const glbRigSrc = fs.readFileSync(
    path.join(repoRoot, 'src/features/companions/companionGlbRig.ts'),
    'utf8',
  );
  assert.match(glbRigSrc, /GLTFLoader/);
  assert.match(glbRigSrc, /\/models\/luna\.glb/);
  assert.match(glbRigSrc, /\/models\/sol\.glb/);
});

test('skeletal locomotion prevents foot sliding, blends gaits, adds anticipation/settle, and differentiates Luna & Sol personalities', () => {
  const luna = createInitialLocomotionState('luna', 0);
  const sol = createInitialLocomotionState('sol', 0);

  // Personality differentiation: Luna turns gracefully with zero hops; Sol turns quicker with energetic tail/hops
  assert.ok(COMPANION_PERSONALITIES.luna.turnSpeed < COMPANION_PERSONALITIES.sol.turnSpeed);
  assert.equal(COMPANION_PERSONALITIES.luna.hopProbabilityRate, 0);
  assert.ok(COMPANION_PERSONALITIES.sol.hopProbabilityRate > 0);
  assert.ok(COMPANION_PERSONALITIES.sol.tailBaseAmp > COMPANION_PERSONALITIES.luna.tailBaseAmp);

  // Stationary idle keeps stridePhase frozen (no foot sliding)
  const initialLunaStride = luna.stridePhase;
  const idlePose = stepCompanionLocomotion(luna, {
    dt: 0.033,
    elapsed: 1.0,
    animation: 'idle_breathing',
    flightPhase: 'normal',
    speedPxPerSec: 0,
    accelerationPxPerSec2: 0,
    targetYawRad: 0.2,
    reduceMotion: false,
  });
  assert.equal(luna.stridePhase, initialLunaStride);
  assert.ok(idlePose.idleWeight > 0.8);

  // Walking advances stridePhase proportionally to ground speed and alternates left/right legs & arms
  const walkPose = stepCompanionLocomotion(luna, {
    dt: 0.05,
    elapsed: 1.05,
    animation: 'walking',
    flightPhase: 'normal',
    speedPxPerSec: 40,
    accelerationPxPerSec2: 25,
    targetYawRad: 0.5,
    reduceMotion: false,
  });
  assert.ok(luna.stridePhase > initialLunaStride);
  assert.ok(Math.abs(walkPose.leftLegSwing) > 0);
  assert.ok(walkPose.leftLegSwing * walkPose.rightLegSwing <= 0);
  assert.ok(walkPose.leftArmSwing * walkPose.leftLegSwing <= 0);

  // Stopping after walking triggers settling bounce energy
  for (let i = 0; i < 4; i += 1) {
    stepCompanionLocomotion(luna, {
      dt: 0.033,
      elapsed: 1.2 + i * 0.033,
      animation: 'walking',
      flightPhase: 'normal',
      speedPxPerSec: 45,
      accelerationPxPerSec2: 0,
      targetYawRad: 0.5,
      reduceMotion: false,
    });
  }
  const stopPose = stepCompanionLocomotion(luna, {
    dt: 0.033,
    elapsed: 1.4,
    animation: 'idle_breathing',
    flightPhase: 'normal',
    speedPxPerSec: 0,
    accelerationPxPerSec2: -100,
    targetYawRad: 0.5,
    reduceMotion: false,
  });
  assert.ok(luna.settleEnergy > 0.1);
  assert.ok(Math.abs(stopPose.settleOffset) >= 0);

  // Surprised takeoff builds anticipation crouch; flying amplifies wings
  const anticPose = stepCompanionLocomotion(sol, {
    dt: 0.05,
    elapsed: 2.0,
    animation: 'surprised',
    flightPhase: 'surprised_takeoff',
    speedPxPerSec: 0,
    accelerationPxPerSec2: 0,
    targetYawRad: 0,
    reduceMotion: false,
  });
  assert.ok(anticPose.anticipation > 0.3);

  const flyPose = stepCompanionLocomotion(sol, {
    dt: 0.05,
    elapsed: 2.1,
    animation: 'flying',
    flightPhase: 'flying_away',
    speedPxPerSec: 180,
    accelerationPxPerSec2: 140,
    targetYawRad: 1.2,
    reduceMotion: false,
  });
  assert.ok(flyPose.flyWeight > 0.2);
  assert.ok(flyPose.pitchRad < 0);

  // Reduced motion freezes secondary motion cleanly
  const rmPose = stepCompanionLocomotion(sol, {
    dt: 0.05,
    elapsed: 2.2,
    animation: 'happy',
    flightPhase: 'normal',
    speedPxPerSec: 50,
    accelerationPxPerSec2: 0,
    targetYawRad: 0.8,
    reduceMotion: true,
  });
  assert.equal(rmPose.bodyBob, 0);
  assert.equal(rmPose.leftLegSwing, 0);
  assert.equal(rmPose.leftWingFlap, 0);
  assert.equal(rmPose.tailWaveBase, 0);
});

test('interior safe roaming bounds keep companions away from screen edges and orient them inward when stopping', () => {
  const LANDSCAPE_844 = { width: 844, height: 390, topInset: 0, bottomInset: 21 };

  for (const bounds of [IPHONE_390, IPHONE_360, LANDSCAPE_844]) {
    const safe = getSafeMovementRect(bounds);
    assert.ok(safe.minX >= 36, `Left margin must stay clear of edge (${safe.minX})`);
    assert.ok(
      safe.maxX <= bounds.width - COMPANION_SIZE - 36,
      `Right margin must stay clear of edge (${safe.maxX})`,
    );
    assert.ok(safe.minY >= 76, `Top margin must stay clear (${safe.minY})`);

    const profile = getScreenBehaviorProfile('/');
    let seed = 0.27;
    const detRand = () => {
      seed = (seed * 9301 + 49297) % 233280;
      return seed / 233280;
    };

    for (let i = 0; i < 20; i += 1) {
      const dest = pickSafeDestination({
        bounds,
        profile,
        exclusionZones: [],
        currentPos: { x: safe.minX + (safe.maxX - safe.minX) * 0.5, y: safe.minY + 40 },
        random: detRand,
      });
      assert.equal(isPointInSafeArea(dest, bounds), true);
    }
  }

  // When all space is covered by an exclusion zone, stays at currentPos inside safe interior rather than escaping to edge
  const safe390 = getSafeMovementRect(IPHONE_390);
  const fullBlocker = { id: 'full', x: 0, y: 0, width: 390, height: 844 };
  const currentInterior = { x: 165, y: 340 };
  const held = pickSafeDestination({
    bounds: IPHONE_390,
    profile: getScreenBehaviorProfile('/'),
    exclusionZones: [fullBlocker],
    currentPos: currentInterior,
    random: () => 0.4,
  });
  assert.deepEqual(held, clampCompanionPoint(currentInterior, IPHONE_390));
  assert.ok(held.x >= safe390.minX && held.x <= safe390.maxX);

  // Stopping orientation always faces inward toward screen center and viewer
  const leftYaw = computeInwardViewerYaw({ x: safe390.minX, y: 320 }, IPHONE_390);
  const rightYaw = computeInwardViewerYaw({ x: safe390.maxX, y: 320 }, IPHONE_390);
  assert.ok(leftYaw > 0, `Left-side companion should orient inward-right, got ${leftYaw}`);
  assert.ok(rightYaw < 0, `Right-side companion should orient inward-left, got ${rightYaw}`);
  assert.ok(Math.abs(leftYaw) < 0.7 && Math.abs(rightYaw) < 0.7);
});

test('native iOS GLB companion assets use PNG/JPEG textures and preserve skeletons without modifying originals', () => {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

  const metroCfg = fs.readFileSync(path.join(repoRoot, 'metro.config.js'), 'utf8');
  assert.match(metroCfg, /assetExts/);
  assert.match(metroCfg, /'glb'/);

  const nativeSceneSrc = fs.readFileSync(
    path.join(repoRoot, 'src/features/companions/CompanionScene3D.tsx'),
    'utf8',
  );
  assert.match(nativeSceneSrc, /loadNativeCompanionGlbRig/);
  assert.match(nativeSceneSrc, /enableGlbModels:\s*useGlbModels/);

  const nativeModels = [
    { file: 'assets/models-native/luna.glb', expectedJoints: 34 },
    { file: 'assets/models-native/sol.glb', expectedJoints: 48 },
  ];
  for (const item of nativeModels) {
    const fullPath = path.join(repoRoot, item.file);
    const stat = fs.statSync(fullPath);
    assert.ok(stat.size > 0 && stat.size < 25 * 1024 * 1024, `${item.file} must be < 25 MiB`);

    const buf = fs.readFileSync(fullPath);
    assert.equal(buf.subarray(0, 4).toString('utf8'), 'glTF', `${item.file} must be valid GLB`);
    const jsonLen = buf.readUInt32LE(12);
    const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
    assert.equal(gltf.skins?.[0]?.joints?.length, item.expectedJoints);
    assert.ok(!gltf.extensionsUsed?.includes('EXT_texture_webp'), `${item.file} must not require WebP on expo-gl`);
    for (const img of gltf.images ?? []) {
      assert.ok(
        img.mimeType === 'image/png' || img.mimeType === 'image/jpeg',
        `${item.file} image ${img.name} must be PNG or JPEG for expo-gl stbi_load`,
      );
    }
  }
});
