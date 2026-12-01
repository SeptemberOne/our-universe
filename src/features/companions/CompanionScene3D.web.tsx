import { createElement, memo, useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import * as THREE from 'three';

import {
  CompanionSceneController,
  type CompanionSceneStateInput,
} from './companionSceneController';
import type { CompanionPoint, CompanionRuntimeState } from './types';

export interface CompanionScene3DProps {
  readonly luna: CompanionRuntimeState;
  readonly sol: CompanionRuntimeState;
  readonly width: number;
  readonly height: number;
  readonly isActive: boolean;
  readonly reduceMotion: boolean;
  readonly onLivePositions?: (positions: {
    readonly luna: CompanionPoint;
    readonly sol: CompanionPoint;
  }) => void;
}

const TARGET_FRAME_INTERVAL_MS = 33; // ~30fps for smooth motion & low battery use

/**
 * WebGL Three.js renderer hosting both 3D Luna & Sol + particle trails in a single
 * transparent full-screen canvas with pointer-events disabled.
 */
export const CompanionScene3D = memo(function CompanionScene3D({
  luna,
  sol,
  width,
  height,
  isActive,
  reduceMotion,
  onLivePositions,
}: CompanionScene3DProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const controllerRef = useRef<CompanionSceneController | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const latestInputRef = useRef<CompanionSceneStateInput>({
    luna,
    sol,
    width,
    height,
    reduceMotion,
  });
  const onLivePositionsRef = useRef(onLivePositions);

  useEffect(() => {
    latestInputRef.current = { luna, sol, width, height, reduceMotion };
  }, [height, luna, reduceMotion, sol, width]);

  useEffect(() => {
    onLivePositionsRef.current = onLivePositions;
  }, [onLivePositions]);

  // Initialize single shared WebGLRenderer + Three.js scene once on mount.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: true,
        powerPreference: 'low-power',
      });
    } catch {
      // Gracefully skip if WebGL is unavailable in the browser environment.
      return;
    }

    const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
    renderer.setPixelRatio(dpr);
    renderer.setSize(latestInputRef.current.width, latestInputRef.current.height, false);
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.22;

    let controller: CompanionSceneController | null = null;
    controller = new CompanionSceneController(latestInputRef.current, {
      enableGlbModels: true,
      onModelLoaded: () => {
        if (controller && rendererRef.current === renderer) {
          controller.step(latestInputRef.current, 0);
          renderer.render(controller.scene, controller.camera);
        }
      },
    });
    rendererRef.current = renderer;
    controllerRef.current = controller;

    // Render immediate first frame.
    renderer.render(controller.scene, controller.camera);

    return () => {
      controller.dispose();
      renderer.dispose();
      controllerRef.current = null;
      rendererRef.current = null;
    };
  }, []);

  // Update renderer/camera dimensions smoothly on resize.
  useEffect(() => {
    const renderer = rendererRef.current;
    const controller = controllerRef.current;
    if (!renderer || !controller) {
      return;
    }
    renderer.setSize(width, height, false);
    controller.resize(width, height);
    controller.step(latestInputRef.current, 0);
    renderer.render(controller.scene, controller.camera);
  }, [height, width]);

  // Capped 30fps RAF loop that pauses completely when inactive or reduced-motion.
  useEffect(() => {
    const renderer = rendererRef.current;
    const controller = controllerRef.current;
    if (!renderer || !controller) {
      return;
    }

    if (!isActive || reduceMotion) {
      controller.step(latestInputRef.current, 0);
      renderer.render(controller.scene, controller.camera);
      onLivePositionsRef.current?.(controller.getLivePositions());
      return;
    }

    let rafId = 0;
    let lastTime = performance.now();
    let lastPosSync = lastTime;

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      const elapsedMs = now - lastTime;
      if (elapsedMs < TARGET_FRAME_INTERVAL_MS) {
        return;
      }
      lastTime = now;
      controller.step(latestInputRef.current, elapsedMs / 1000);
      renderer.render(controller.scene, controller.camera);

      // Sync hitbox coordinates gently (~5x/sec) without triggering heavy React churn.
      if (now - lastPosSync >= 180) {
        lastPosSync = now;
        onLivePositionsRef.current?.(controller.getLivePositions());
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [isActive, reduceMotion]);

  return (
    <View
      style={[
        styles.container,
        {
          position: 'fixed',
          top: 0,
          left: 0,
          width: '100vw',
          height: '100dvh',
        } as unknown as Record<string, unknown>,
      ]}
      pointerEvents="none"
      accessible={false}
    >
      {createElement('canvas', {
        ref: canvasRef,
        'aria-hidden': true,
        style: {
          width: '100%',
          height: '100%',
          display: 'block',
          pointerEvents: 'none',
        },
      })}
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    overflow: 'hidden',
  },
});
