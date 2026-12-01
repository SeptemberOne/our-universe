import assert from 'node:assert/strict';
import test from 'node:test';

import {
  ALL_COMPANION_ANIMATION_STATES,
  COMPANION_SIZE,
  buildAwayWaitState,
  buildFlyAwayDeparture,
  buildReturnFlightState,
  clampCompanionPoint,
  computeYawForVector,
  createInitialCompanions,
  evaluateQuadraticBezier,
  evaluateQuadraticBezierTangent,
  getSafeMovementRect,
  getScreenBehaviorProfile,
  isPointInExclusionZone,
  pickSafeDestination,
  planNextCompanionStep,
  shortestAngleDelta,
  startTapFlyAway,
} from '../src/features/companions/companionEngine.ts';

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
