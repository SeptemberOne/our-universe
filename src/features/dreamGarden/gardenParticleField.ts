export const GARDEN_PARTICLE_COLORS = [
  '#ffd97d', // warm golden
  '#f7e2b0', // champagne
  '#fff9f0', // soft white
  '#cbb9ff', // lavender
  '#9eeeff', // pale cyan
  '#f7b8d8', // subtle pink
] as const;

export type GardenParticleDepth = 'far' | 'mid' | 'near';
export type GardenParticleMotionMode = 'rise' | 'wander';

export interface GardenParticle {
  readonly x: number; // normalized [0, 1]
  readonly y: number; // normalized [0, 1]
  readonly depth: GardenParticleDepth;
  readonly radius: number;
  readonly glowRadius: number;
  readonly color: string;
  readonly baseAlpha: number;
  readonly vx: number; // normalized screen width per sec
  readonly vy: number; // normalized screen height per sec (negative = upward)
  readonly swayAmp: number; // pixels
  readonly swayFreq: number; // rad/sec
  readonly phase: number;
  readonly pulseSpeed: number;
  readonly twinkleSpeed: number;
  readonly twinklePhase: number;
  readonly motionMode: GardenParticleMotionMode;
}

function wrapUnit(value: number): number {
  const m = value % 1;
  return m < 0 ? m + 1 : m;
}

/**
 * Deterministic PRNG so the enchanted garden particle distribution is harmonious across renders.
 */
function createPrng(seed = 20261201): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

/**
 * Generate ~116 glowing firefly and stardust particles across 3 apparent depth layers
 * (~3–4x baseline garden particles) without forming large blooms or heavy downward snowfall.
 */
export function createGardenParticles(count = 116): readonly GardenParticle[] {
  const rand = createPrng();
  const particles: GardenParticle[] = [];

  for (let i = 0; i < count; i += 1) {
    const layerRoll = i / count;
    const depth: GardenParticleDepth =
      layerRoll < 0.48 ? 'far' : layerRoll < 0.83 ? 'mid' : 'near';

    const motionMode: GardenParticleMotionMode = rand() < 0.55 ? 'rise' : 'wander';
    const color = GARDEN_PARTICLE_COLORS[i % GARDEN_PARTICLE_COLORS.length] ?? '#ffd97d';

    let radius: number;
    let glowRadius: number;
    let baseAlpha: number;
    let speedScale: number;

    if (depth === 'far') {
      radius = 0.85 + rand() * 0.65; // 0.85 - 1.5
      glowRadius = radius * (2.6 + rand() * 0.7);
      baseAlpha = 0.24 + rand() * 0.26; // 0.24 - 0.50
      speedScale = 0.55;
    } else if (depth === 'mid') {
      radius = 1.5 + rand() * 1.0; // 1.5 - 2.5
      glowRadius = radius * (2.8 + rand() * 0.8);
      baseAlpha = 0.4 + rand() * 0.34; // 0.40 - 0.74
      speedScale = 0.88;
    } else {
      radius = 2.5 + rand() * 1.1; // 2.5 - 3.6 (never huge distracting circles)
      glowRadius = radius * (3.0 + rand() * 0.7);
      baseAlpha = 0.5 + rand() * 0.34; // 0.50 - 0.84
      speedScale = 1.15;
    }

    const vx =
      motionMode === 'rise'
        ? (rand() - 0.5) * 0.008 * speedScale
        : (rand() < 0.5 ? -1 : 1) * (0.005 + rand() * 0.008) * speedScale;

    // Gentle upward float for fireflies; subtle gentle wave for horizontal wanderers (never snowfall)
    const vy =
      motionMode === 'rise'
        ? -(0.005 + rand() * 0.009) * speedScale
        : (rand() - 0.5) * 0.004 * speedScale;

    particles.push({
      x: rand(),
      y: rand(),
      depth,
      radius,
      glowRadius,
      color,
      baseAlpha,
      vx,
      vy,
      swayAmp: (depth === 'far' ? 4 : depth === 'mid' ? 9 : 14) + rand() * 6,
      swayFreq: 0.45 + rand() * 0.65,
      phase: rand() * Math.PI * 2,
      pulseSpeed: 0.9 + rand() * 1.3,
      twinkleSpeed: 1.6 + rand() * 2.1,
      twinklePhase: rand() * Math.PI * 2,
      motionMode,
    });
  }

  return particles;
}

export interface EvaluatedGardenParticle {
  readonly x: number;
  readonly y: number;
  readonly alpha: number;
  readonly radius: number;
  readonly glowRadius: number;
}

/**
 * Compute particle screen position & brightness at elapsedSec with seamless wraparound,
 * gentle breathing pulse, and occasional subtle twinkling.
 */
export function evaluateGardenParticle(
  particle: GardenParticle,
  elapsedSec: number,
  width: number,
  height: number,
): EvaluatedGardenParticle {
  const safeW = Math.max(1, width);
  const safeH = Math.max(1, height);

  const normX = wrapUnit(particle.x + particle.vx * elapsedSec);
  const normY = wrapUnit(particle.y + particle.vy * elapsedSec);

  const sway = Math.sin(elapsedSec * particle.swayFreq + particle.phase) * particle.swayAmp;
  const x =
    particle.motionMode === 'rise'
      ? normX * safeW + sway
      : normX * safeW;
  const y =
    particle.motionMode === 'wander'
      ? normY * safeH + sway * 0.65
      : normY * safeH;

  const pulse = 0.72 + 0.28 * Math.sin(elapsedSec * particle.pulseSpeed + particle.phase);
  const twinkle = 0.24 * Math.pow(Math.max(0, Math.sin(elapsedSec * particle.twinkleSpeed + particle.twinklePhase)), 6);
  const alpha = Math.min(0.95, Math.max(0.08, particle.baseAlpha * pulse + twinkle));

  return {
    x,
    y,
    alpha,
    radius: particle.radius,
    glowRadius: particle.glowRadius,
  };
}
