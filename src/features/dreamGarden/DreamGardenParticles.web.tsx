import { createElement, memo, useEffect, useMemo, useRef } from 'react';

import { createGardenParticles, evaluateGardenParticle } from './gardenParticleField';

export interface DreamGardenParticlesProps {
  readonly width?: number;
  readonly height?: number;
  readonly isActive: boolean;
  readonly reduceMotion: boolean;
}

const TARGET_FRAME_INTERVAL_MS = 33; // ~30fps for smooth firefly drift & low CPU use

/**
 * Lightweight single-canvas Web particle system rendering ~116 glowing fireflies and stardust
 * orbs across 3 depth layers without individual DOM elements or per-frame allocations.
 */
export const DreamGardenParticles = memo(function DreamGardenParticles({
  isActive,
  reduceMotion,
}: DreamGardenParticlesProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const particles = useMemo(() => createGardenParticles(116), []);
  const elapsedRef = useRef(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return;
    }

    let cssWidth = Math.max(1, window.innerWidth || 390);
    let cssHeight = Math.max(1, window.innerHeight || 844);

    const syncCanvasSize = () => {
      cssWidth = Math.max(1, window.innerWidth || 390);
      cssHeight = Math.max(1, window.innerHeight || 844);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(cssWidth * dpr);
      canvas.height = Math.round(cssHeight * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const drawFrame = (elapsedSec: number) => {
      ctx.clearRect(0, 0, cssWidth, cssHeight);

      for (let i = 0; i < particles.length; i += 1) {
        const p = particles[i];
        if (!p) continue;
        const evaled = evaluateGardenParticle(p, elapsedSec, cssWidth, cssHeight);

        // Soft outer halo
        ctx.fillStyle = p.color;
        ctx.globalAlpha = evaled.alpha * 0.22;
        ctx.beginPath();
        ctx.arc(evaled.x, evaled.y, evaled.glowRadius, 0, Math.PI * 2);
        ctx.fill();

        // Warm inner glow
        ctx.globalAlpha = evaled.alpha * 0.48;
        ctx.beginPath();
        ctx.arc(evaled.x, evaled.y, evaled.radius * 1.6, 0, Math.PI * 2);
        ctx.fill();

        // Crisp luminous core
        ctx.globalAlpha = evaled.alpha;
        ctx.beginPath();
        ctx.arc(evaled.x, evaled.y, evaled.radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };

    syncCanvasSize();
    drawFrame(elapsedRef.current);

    if (reduceMotion || !isActive) {
      return;
    }

    let rafId = 0;
    let lastTime = performance.now();

    const handleResize = () => {
      syncCanvasSize();
      drawFrame(elapsedRef.current);
    };
    window.addEventListener('resize', handleResize);

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      if (typeof document !== 'undefined' && document.hidden) {
        lastTime = now;
        return;
      }

      const elapsedMs = now - lastTime;
      if (elapsedMs < TARGET_FRAME_INTERVAL_MS) {
        return;
      }
      lastTime = now;
      elapsedRef.current += Math.min(0.08, elapsedMs / 1000);
      drawFrame(elapsedRef.current);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
    };
  }, [isActive, particles, reduceMotion]);

  return createElement('canvas', {
    ref: canvasRef,
    'aria-hidden': true,
    style: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      width: '100%',
      height: '100%',
      pointerEvents: 'none',
    },
  });
});
