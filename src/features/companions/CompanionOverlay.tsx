import { usePathname } from 'expo-router';
import {
  Component,
  memo,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AccessibilityInfo,
  AppState,
  type AppStateStatus,
  type GestureResponderEvent,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useCompanionContext } from './CompanionContext';
import {
  clampCompanionPoint,
  COMPANION_SIZE,
  computeYawForVector,
  createInitialCompanions,
  getCompanionName,
  getScreenBehaviorProfile,
  pickSafeDestination,
  planNextCompanionStep,
  startTapFlyAway,
} from './companionEngine';
import { CompanionScene3D } from './CompanionScene3D';
import type {
  CompanionId,
  CompanionPoint,
  CompanionRuntimeState,
  ScreenBounds,
} from './types';

class CompanionSceneErrorBoundary extends Component<
  { readonly children: ReactNode },
  { readonly hasError: boolean }
> {
  override state = { hasError: false };

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  override componentDidCatch(): void {
    // Isolate 3D renderer errors so navigation and core screens keep working.
  }

  override render() {
    if (this.state.hasError) {
      return null;
    }
    return this.props.children;
  }
}

/**
 * Permanent root-level 3D overlay hosting Luna and Sol across the entire application.
 * Remains mounted across all route changes without reloading 3D models or resetting positions.
 */
export const CompanionOverlay = memo(function CompanionOverlay() {
  const pathname = usePathname();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { exclusionZones } = useCompanionContext();

  const [reduceMotion, setReduceMotion] = useState(false);
  const [isAppActive, setIsAppActive] = useState<boolean>(
    () => AppState.currentState === 'active',
  );

  const bounds = useMemo<ScreenBounds>(
    () => ({
      width: Math.max(320, width),
      height: Math.max(480, height),
      topInset: insets.top,
      bottomInset: insets.bottom,
    }),
    [height, insets.bottom, insets.top, width],
  );

  const profile = useMemo(() => getScreenBehaviorProfile(pathname), [pathname]);

  const [companions, setCompanions] = useState(() => createInitialCompanions(bounds));
  const [hitPositions, setHitPositions] = useState<{
    readonly luna: CompanionPoint;
    readonly sol: CompanionPoint;
  }>(() => ({
    luna: { x: companions.luna.x, y: companions.luna.y },
    sol: { x: companions.sol.x, y: companions.sol.y },
  }));

  const companionsRef = useRef(companions);
  const hitPositionsRef = useRef(hitPositions);
  const boundsRef = useRef(bounds);
  const profileRef = useRef(profile);
  const zonesRef = useRef(exclusionZones);

  useEffect(() => {
    companionsRef.current = companions;
  }, [companions]);

  useEffect(() => {
    hitPositionsRef.current = hitPositions;
  }, [hitPositions]);

  useEffect(() => {
    boundsRef.current = bounds;
  }, [bounds]);

  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);

  useEffect(() => {
    zonesRef.current = exclusionZones;
  }, [exclusionZones]);

  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (active) {
          setReduceMotion(enabled);
        }
      })
      .catch(() => {});

    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', (enabled) => {
      setReduceMotion(enabled);
    });

    return () => {
      active = false;
      sub?.remove?.();
    };
  }, []);

  useEffect(() => {
    const handleAppState = (next: AppStateStatus) => {
      setIsAppActive(next === 'active');
    };
    const sub = AppState.addEventListener('change', handleAppState);
    return () => {
      sub.remove();
    };
  }, []);

  // Re-clamp normal-phase positions smoothly when viewport dimensions change.
  useEffect(() => {
    setCompanions((prev) => {
      const clampActor = (actor: CompanionRuntimeState): CompanionRuntimeState => {
        if (actor.flightPhase !== 'normal') {
          return actor;
        }
        const clamped = clampCompanionPoint({ x: actor.targetX, y: actor.targetY }, bounds);
        if (clamped.x === actor.targetX && clamped.y === actor.targetY) {
          return actor;
        }
        return { ...actor, targetX: clamped.x, targetY: clamped.y, moveDurationMs: 0 };
      };
      const nextLuna = clampActor(prev.luna);
      const nextSol = clampActor(prev.sol);
      if (nextLuna === prev.luna && nextSol === prev.sol) {
        return prev;
      }
      return { luna: nextLuna, sol: nextSol };
    });
  }, [bounds]);

  // Gently glide companions out of central content when entering edge-only screens.
  useEffect(() => {
    if (!profile.edgeOnly || reduceMotion) {
      return;
    }
    setCompanions((prev) => {
      const safeSpan = bounds.width - COMPANION_SIZE;
      const centerMin = safeSpan * 0.2;
      const centerMax = safeSpan * 0.8;

      const adjustIfCentral = (actor: CompanionRuntimeState): CompanionRuntimeState => {
        if (actor.flightPhase !== 'normal') {
          return actor;
        }
        if (actor.targetX > centerMin && actor.targetX < centerMax) {
          const edgeDest = pickSafeDestination({
            bounds,
            profile,
            exclusionZones: zonesRef.current,
          });
          return {
            ...actor,
            x: actor.targetX,
            y: actor.targetY,
            targetX: edgeDest.x,
            targetY: edgeDest.y,
            facing: edgeDest.x >= actor.targetX ? 'right' : 'left',
            targetYawRad: computeYawForVector(
              edgeDest.x - actor.targetX,
              edgeDest.y - actor.targetY,
              actor.targetYawRad,
            ),
            animation: actor.id === 'luna' ? 'gentle_floating' : 'flying',
            moveDurationMs: 1600,
            holdDurationMs: 2800,
            isInteractingWithPartner: false,
          };
        }
        return actor;
      };

      const nextLuna = adjustIfCentral(prev.luna);
      const nextSol = adjustIfCentral(prev.sol);
      if (nextLuna === prev.luna && nextSol === prev.sol) {
        return prev;
      }
      return { luna: nextLuna, sol: nextSol };
    });
  }, [bounds, pathname, profile, reduceMotion]);

  const isRunning = isAppActive && !reduceMotion && pathname !== '/auth';

  const lunaTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const solTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const scheduleActorStep = useCallback((actorId: CompanionId, delayMs: number) => {
    const timerRef = actorId === 'luna' ? lunaTimerRef : solTimerRef;
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
    }

    timerRef.current = setTimeout(() => {
      const current = companionsRef.current;
      const self = actorId === 'luna' ? current.luna : current.sol;
      const partner = actorId === 'luna' ? current.sol : current.luna;

      const decision = planNextCompanionStep({
        self,
        partner,
        bounds: boundsRef.current,
        profile: profileRef.current,
        exclusionZones: zonesRef.current,
      });

      setCompanions((prev) => {
        const updatedPartner = decision.partnerReaction
          ? {
              ...(actorId === 'luna' ? prev.sol : prev.luna),
              animation: decision.partnerReaction.animation,
              facing: decision.partnerReaction.facing,
              targetYawRad: decision.partnerReaction.targetYawRad,
              isInteractingWithPartner: decision.partnerReaction.isInteractingWithPartner,
              moveDurationMs: 0,
            }
          : actorId === 'luna'
            ? prev.sol
            : prev.luna;

        return actorId === 'luna'
          ? { luna: decision.nextSelf, sol: updatedPartner }
          : { luna: updatedPartner, sol: decision.nextSelf };
      });

      scheduleActorStep(actorId, decision.nextSelf.holdDurationMs);
    }, delayMs);
  }, []);

  useEffect(() => {
    if (!isRunning) {
      if (lunaTimerRef.current !== null) clearTimeout(lunaTimerRef.current);
      if (solTimerRef.current !== null) clearTimeout(solTimerRef.current);
      lunaTimerRef.current = null;
      solTimerRef.current = null;
      return;
    }

    scheduleActorStep('luna', 1800);
    scheduleActorStep('sol', 2900);

    return () => {
      if (lunaTimerRef.current !== null) clearTimeout(lunaTimerRef.current);
      if (solTimerRef.current !== null) clearTimeout(solTimerRef.current);
      lunaTimerRef.current = null;
      solTimerRef.current = null;
    };
  }, [isRunning, scheduleActorStep]);

  const handleLivePositions = useCallback(
    (positions: { readonly luna: CompanionPoint; readonly sol: CompanionPoint }) => {
      setHitPositions((prev) => {
        if (
          Math.abs(prev.luna.x - positions.luna.x) < 2 &&
          Math.abs(prev.luna.y - positions.luna.y) < 2 &&
          Math.abs(prev.sol.x - positions.sol.x) < 2 &&
          Math.abs(prev.sol.y - positions.sol.y) < 2
        ) {
          return prev;
        }
        return positions;
      });
    },
    [],
  );

  // Tapping either companion triggers ONLY that companion's surprised -> curved fly-away -> return sequence,
  // flying directly away from the exact point where the user tapped.
  const handleTapCompanion = useCallback(
    (id: CompanionId, event?: GestureResponderEvent) => {
      if (reduceMotion) {
        return;
      }
      const current = companionsRef.current;
      const actor = id === 'luna' ? current.luna : current.sol;
      if (actor.flightPhase !== 'normal') {
        return;
      }

      const livePos = id === 'luna' ? hitPositionsRef.current.luna : hitPositionsRef.current.sol;
      const locX = event?.nativeEvent?.locationX;
      const locY = event?.nativeEvent?.locationY;
      const pageX = event?.nativeEvent?.pageX;
      const pageY = event?.nativeEvent?.pageY;

      let tapPoint: CompanionPoint | undefined;
      if (
        typeof locX === 'number' &&
        Number.isFinite(locX) &&
        typeof locY === 'number' &&
        Number.isFinite(locY)
      ) {
        tapPoint = { x: livePos.x + locX, y: livePos.y + locY };
      } else if (
        typeof pageX === 'number' &&
        Number.isFinite(pageX) &&
        typeof pageY === 'number' &&
        Number.isFinite(pageY)
      ) {
        tapPoint = { x: pageX, y: pageY };
      }

      const surprised = startTapFlyAway(actor, livePos, tapPoint);

      setCompanions((prev) =>
        id === 'luna' ? { ...prev, luna: surprised } : { ...prev, sol: surprised },
      );

      // Immediately schedule departure right after the brief surprised reaction.
      scheduleActorStep(id, surprised.holdDurationMs);
    },
    [reduceMotion, scheduleActorStep],
  );

  if (pathname === '/auth') {
    return null;
  }

  const canTapLuna =
    !profile.disableCompanionTouch && !reduceMotion && companions.luna.flightPhase === 'normal';
  const canTapSol =
    !profile.disableCompanionTouch && !reduceMotion && companions.sol.flightPhase === 'normal';

  return (
    <View style={styles.overlay} pointerEvents="box-none" accessible={false}>
      <CompanionSceneErrorBoundary>
        <CompanionScene3D
          luna={
            reduceMotion
              ? { ...companions.luna, animation: 'sitting', moveDurationMs: 0 }
              : companions.luna
          }
          sol={
            reduceMotion
              ? { ...companions.sol, animation: 'idle_breathing', moveDurationMs: 0 }
              : companions.sol
          }
          width={bounds.width}
          height={bounds.height}
          isActive={isRunning}
          reduceMotion={reduceMotion}
          onLivePositions={handleLivePositions}
        />
      </CompanionSceneErrorBoundary>

      {canTapLuna ? (
        <Pressable
          onPress={(event) => handleTapCompanion('luna', event)}
          accessibilityRole="imagebutton"
          accessibilityLabel={getCompanionName('luna')}
          style={[
            styles.hitBox,
            {
              left: hitPositions.luna.x,
              top: hitPositions.luna.y,
            },
          ]}
        />
      ) : null}

      {canTapSol ? (
        <Pressable
          onPress={(event) => handleTapCompanion('sol', event)}
          accessibilityRole="imagebutton"
          accessibilityLabel={getCompanionName('sol')}
          style={[
            styles.hitBox,
            {
              left: hitPositions.sol.x,
              top: hitPositions.sol.y,
            },
          ]}
        />
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 8,
    overflow: 'hidden',
  },
  hitBox: {
    position: 'absolute',
    width: COMPANION_SIZE,
    height: COMPANION_SIZE,
    borderRadius: COMPANION_SIZE / 2,
  },
});
