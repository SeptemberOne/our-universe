import { type ExpoWebGLRenderingContext, GLView } from 'expo-gl';
import { memo, useCallback, useEffect, useRef } from 'react';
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

const TARGET_FRAME_INTERVAL_MS = 33; // ~30fps for smooth mobile animation & battery efficiency

/**
 * Native iOS/Android Expo Go Three.js renderer using a single transparent expo-gl GLView
 * hosting both 3D Luna & Sol + 3D sparkle/comet particle trails.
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
  const glRef = useRef<ExpoWebGLRenderingContext | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const controllerRef = useRef<CompanionSceneController | null>(null);
  const rafRef = useRef<number>(0);

  const latestInputRef = useRef<CompanionSceneStateInput>({
    luna,
    sol,
    width,
    height,
    reduceMotion,
  });
  const isActiveRef = useRef(isActive);
  const onLivePositionsRef = useRef(onLivePositions);

  useEffect(() => {
    latestInputRef.current = { luna, sol, width, height, reduceMotion };
  }, [height, luna, reduceMotion, sol, width]);

  useEffect(() => {
    isActiveRef.current = isActive;
  }, [isActive]);

  useEffect(() => {
    onLivePositionsRef.current = onLivePositions;
  }, [onLivePositions]);

  const stopLoop = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
  }, []);

  const renderSingleFrame = useCallback(() => {
    const gl = glRef.current;
    const renderer = rendererRef.current;
    const controller = controllerRef.current;
    if (!gl || !renderer || !controller) {
      return;
    }
    controller.step(latestInputRef.current, 0);
    renderer.render(controller.scene, controller.camera);
    gl.endFrameEXP();
    onLivePositionsRef.current?.(controller.getLivePositions());
  }, []);

  const startLoop = useCallback(() => {
    stopLoop();
    const gl = glRef.current;
    const renderer = rendererRef.current;
    const controller = controllerRef.current;
    if (!gl || !renderer || !controller) {
      return;
    }

    if (!isActiveRef.current || latestInputRef.current.reduceMotion) {
      renderSingleFrame();
      return;
    }

    let lastTime = Date.now();
    let lastPosSync = lastTime;

    const tick = () => {
      rafRef.current = requestAnimationFrame(tick);
      if (!isActiveRef.current || latestInputRef.current.reduceMotion) {
        return;
      }
      const now = Date.now();
      const elapsedMs = now - lastTime;
      if (elapsedMs < TARGET_FRAME_INTERVAL_MS) {
        return;
      }
      lastTime = now;

      controller.step(latestInputRef.current, elapsedMs / 1000);
      renderer.render(controller.scene, controller.camera);
      gl.endFrameEXP();

      if (now - lastPosSync >= 180) {
        lastPosSync = now;
        onLivePositionsRef.current?.(controller.getLivePositions());
      }
    };

    rafRef.current = requestAnimationFrame(tick);
  }, [renderSingleFrame, stopLoop]);

  const handleContextCreate = useCallback(
    (gl: ExpoWebGLRenderingContext) => {
      glRef.current = gl;

      // Shim minimal canvas properties Three.js expects on Expo GL context.
      const mockCanvas = {
        width: gl.drawingBufferWidth,
        height: gl.drawingBufferHeight,
        style: {},
        addEventListener: () => {},
        removeEventListener: () => {},
        clientWidth: latestInputRef.current.width,
        clientHeight: latestInputRef.current.height,
      } as unknown as HTMLCanvasElement;

      const renderer = new THREE.WebGLRenderer({
        canvas: mockCanvas,
        context: gl as unknown as WebGLRenderingContext,
        alpha: true,
        antialias: false,
      });
      renderer.setSize(gl.drawingBufferWidth, gl.drawingBufferHeight, false);
      renderer.setClearColor(0x000000, 0);

      const controller = new CompanionSceneController(latestInputRef.current);
      rendererRef.current = renderer;
      controllerRef.current = controller;

      startLoop();
    },
    [startLoop],
  );

  useEffect(() => {
    const controller = controllerRef.current;
    if (!controller) {
      return;
    }
    controller.resize(width, height);
    renderSingleFrame();
  }, [height, renderSingleFrame, width]);

  useEffect(() => {
    if (isActive && !reduceMotion) {
      startLoop();
    } else {
      stopLoop();
      renderSingleFrame();
    }
  }, [isActive, reduceMotion, renderSingleFrame, startLoop, stopLoop]);

  useEffect(() => {
    return () => {
      stopLoop();
      controllerRef.current?.dispose();
      rendererRef.current?.dispose();
      controllerRef.current = null;
      rendererRef.current = null;
      glRef.current = null;
    };
  }, [stopLoop]);

  return (
    <View style={styles.container} pointerEvents="none" accessible={false}>
      <GLView
        style={StyleSheet.absoluteFill}
        onContextCreate={handleContextCreate}
        pointerEvents="none"
      />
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
