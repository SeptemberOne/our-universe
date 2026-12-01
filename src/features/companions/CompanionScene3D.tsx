import { type ExpoWebGLRenderingContext, GLView } from 'expo-gl';
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { loadNativeCompanionGlbRig } from './companionGlbNative';
import {
  CompanionSceneController,
  type CompanionSceneStateInput,
} from './companionSceneController';
import {
  createNativeCompanionRenderer,
  isGenuineWebGL2Context,
  type NativeGLContextLike,
  type NativeSceneRendererHandle,
} from './nativeGl3DRenderer';
import type { CompanionId, CompanionPoint, CompanionRuntimeState } from './types';

const NATIVE_GLB_MODULES: Record<CompanionId, number> = {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  luna: require('../../../assets/models-native/luna.glb') as number,
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  sol: require('../../../assets/models-native/sol.glb') as number,
};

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
 * Native iOS/Android Expo Go 3D renderer using a single transparent expo-gl GLView
 * hosting both 3D Luna & Sol + 3D sparkle/comet particle trails.
 * Uses Three.js WebGL2 when supported, automatically falls back to NativeGLES2SceneRenderer
 * (OpenGL ES 2.0 / WebGL 1 3D GPU shader renderer), and isolates all GL errors so the app
 * can never crash if a device's GL context fails.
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
  const rendererRef = useRef<NativeSceneRendererHandle | null>(null);
  const controllerRef = useRef<CompanionSceneController | null>(null);
  const rafRef = useRef<number>(0);
  const hasFailedRef = useRef<boolean>(false);
  const [rendererDisabled, setRendererDisabled] = useState(false);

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

  const disposeResources = useCallback(() => {
    stopLoop();
    try {
      rendererRef.current?.dispose();
    } catch {
      // Ignore cleanup errors if context is already lost.
    }
    try {
      controllerRef.current?.dispose();
    } catch {
      // Ignore cleanup errors.
    }
    rendererRef.current = null;
    controllerRef.current = null;
    glRef.current = null;
  }, [stopLoop]);

  const disableAfterFailure = useCallback(() => {
    hasFailedRef.current = true;
    disposeResources();
    setRendererDisabled(true);
  }, [disposeResources]);

  const renderSingleFrame = useCallback(() => {
    if (hasFailedRef.current) {
      return;
    }
    const gl = glRef.current;
    const renderer = rendererRef.current;
    const controller = controllerRef.current;
    if (!gl || !renderer || !controller) {
      return;
    }
    try {
      controller.step(latestInputRef.current, 0);
      renderer.render(controller.scene, controller.camera);
      gl.endFrameEXP();
      onLivePositionsRef.current?.(controller.getLivePositions());
    } catch {
      disableAfterFailure();
    }
  }, [disableAfterFailure]);

  const startLoop = useCallback(() => {
    stopLoop();
    if (hasFailedRef.current) {
      return;
    }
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
      if (hasFailedRef.current) {
        rafRef.current = 0;
        return;
      }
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

      try {
        controller.step(latestInputRef.current, elapsedMs / 1000);
        renderer.render(controller.scene, controller.camera);
        gl.endFrameEXP();

        if (now - lastPosSync >= 180) {
          lastPosSync = now;
          onLivePositionsRef.current?.(controller.getLivePositions());
        }
      } catch {
        disableAfterFailure();
      }
    };

    rafRef.current = requestAnimationFrame(tick);
  }, [disableAfterFailure, renderSingleFrame, stopLoop]);

  const handleContextCreate = useCallback(
    (gl: ExpoWebGLRenderingContext) => {
      if (hasFailedRef.current) {
        return;
      }

      // Clean up any previous surface resources before initializing a new one.
      disposeResources();
      glRef.current = gl;

      const useGlbModels = isGenuineWebGL2Context(gl);
      let controller: CompanionSceneController;
      try {
        controller = new CompanionSceneController(latestInputRef.current, {
          enableGlbModels: useGlbModels,
          loadGlbModel: (id) => loadNativeCompanionGlbRig(id, NATIVE_GLB_MODULES[id]),
          onModelLoaded: () => {
            if (!hasFailedRef.current && controllerRef.current === controller) {
              renderSingleFrame();
            }
          },
        });
      } catch {
        disableAfterFailure();
        return;
      }

      const initResult = createNativeCompanionRenderer({
        gl: gl as unknown as NativeGLContextLike,
        controller,
        viewportWidth: latestInputRef.current.width,
        viewportHeight: latestInputRef.current.height,
      });

      if (!initResult.ok) {
        try {
          controller.dispose();
        } catch {
          // Ignore cleanup errors.
        }
        disableAfterFailure();
        return;
      }

      rendererRef.current = initResult.handle;
      controllerRef.current = controller;

      try {
        gl.endFrameEXP();
      } catch {
        disableAfterFailure();
        return;
      }

      startLoop();
    },
    [disableAfterFailure, disposeResources, renderSingleFrame, startLoop],
  );

  useEffect(() => {
    const controller = controllerRef.current;
    const renderer = rendererRef.current;
    const gl = glRef.current;
    if (!controller || !renderer || !gl || hasFailedRef.current) {
      return;
    }
    renderer.setViewport(
      gl.drawingBufferWidth || width,
      gl.drawingBufferHeight || height,
    );
    controller.resize(width, height);
    renderSingleFrame();
  }, [height, renderSingleFrame, width]);

  useEffect(() => {
    if (hasFailedRef.current) {
      return;
    }
    if (isActive && !reduceMotion) {
      startLoop();
    } else {
      stopLoop();
      renderSingleFrame();
    }
  }, [isActive, reduceMotion, renderSingleFrame, startLoop, stopLoop]);

  useEffect(() => {
    return () => {
      disposeResources();
    };
  }, [disposeResources]);

  if (rendererDisabled) {
    return null;
  }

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
