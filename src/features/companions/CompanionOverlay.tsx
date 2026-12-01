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

import {
  clampActorToMahjongZone,
  createMahjongAnchoredActor,
  planMahjongCompanionStep,
} from '../mahjong/mahjongCompanion';
import { MahjongCompanionBubble } from '../mahjong/MahjongCompanionBubble';
import { useCompanionContext } from './CompanionContext';
import {
  clampCompanionPoint,
  COMPANION_SIZE,
  computeInwardViewerYaw,
  createInitialCompanions,
  getCompanionName,
  getScreenBehaviorProfile,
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
  const { exclusionZones, mahjongAnchors, mahjongDialogue } = useCompanionContext();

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
  const mahjongAnchorsRef = useRef(mahjongAnchors);
  const mahjongDialogueRef = useRef(mahjongDialogue);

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
    mahjongAnchorsRef.current = mahjongAnchors;
  }, [mahjongAnchors]);

  useEffect(() => {
    mahjongDialogueRef.current = mahjongDialogue;
  }, [mahjongDialogue]);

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

  // Re-clamp and re-orient positions smoothly when viewport dimensions, orientation, or Mahjong anchors change.
  useEffect(() => {
    setCompanions((prev) => {
      if (profile.atmosphere === 'mahjong') {
        const nextLuna =
          prev.luna.flightPhase !== 'normal' ||
          Math.abs(prev.luna.y - prev.sol.y) < 80
            ? createMahjongAnchoredActor('luna', bounds, mahjongAnchors)
            : clampActorToMahjongZone(prev.luna, bounds, mahjongAnchors);
        const nextSol =
          prev.sol.flightPhase !== 'normal' ||
          Math.abs(prev.luna.y - prev.sol.y) < 80
            ? createMahjongAnchoredActor('sol', bounds, mahjongAnchors)
            : clampActorToMahjongZone(prev.sol, bounds, mahjongAnchors);
        if (nextLuna === prev.luna && nextSol === prev.sol) {
          return prev;
        }
        return { luna: nextLuna, sol: nextSol };
      }

      const clampActor = (actor: CompanionRuntimeState): CompanionRuntimeState => {
        if (actor.flightPhase !== 'normal') {
          return actor;
        }
        const clamped = clampCompanionPoint({ x: actor.targetX, y: actor.targetY }, bounds);
        if (clamped.x === actor.targetX && clamped.y === actor.targetY) {
          return actor;
        }
        const inwardYaw = computeInwardViewerYaw(clamped, bounds);
        return {
          ...actor,
          targetX: clamped.x,
          targetY: clamped.y,
          facing: inwardYaw >= 0 ? 'right' : 'left',
          targetYawRad: inwardYaw,
          moveDurationMs: 0,
        };
      };
      const nextLuna = clampActor(prev.luna);
      const nextSol = clampActor(prev.sol);
      if (nextLuna === prev.luna && nextSol === prev.sol) {
        return prev;
      }
      return { luna: nextLuna, sol: nextSol };
    });
  }, [bounds, mahjongAnchors, profile.atmosphere]);

  // Trigger subtle expressive reaction on the speaking companion when Mahjong dialogue changes.
  useEffect(() => {
    if (profile.atmosphere !== 'mahjong' || !mahjongDialogue) {
      return;
    }
    setCompanions((prev) => {
      const target = mahjongDialogue.speaker === 'luna' ? prev.luna : prev.sol;
      const updated: CompanionRuntimeState = {
        ...target,
        animation: mahjongDialogue.animation,
        moveDurationMs: 0,
      };
      return mahjongDialogue.speaker === 'luna'
        ? { ...prev, luna: updated }
        : { ...prev, sol: updated };
    });
  }, [mahjongDialogue, profile.atmosphere]);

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

      if (profileRef.current.atmosphere === 'mahjong') {
        const activeDialogue = mahjongDialogueRef.current;
        const nextSelf = planMahjongCompanionStep({
          self,
          bounds: boundsRef.current,
          anchors: mahjongAnchorsRef.current,
          activeSpeaker: activeDialogue?.speaker ?? null,
          speakerAnimation: activeDialogue?.animation ?? null,
        });
        setCompanions((prev) =>
          actorId === 'luna' ? { ...prev, luna: nextSelf } : { ...prev, sol: nextSelf },
        );
        scheduleActorStep(actorId, nextSelf.holdDurationMs);
        return;
      }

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

  const activeMahjongDialogue =
    profile.atmosphere === 'mahjong' ? mahjongDialogue : null;
  const activeActor = activeMahjongDialogue
    ? activeMahjongDialogue.speaker === 'luna'
      ? companions.luna
      : companions.sol
    : null;
  const liveSpeakerHit = activeMahjongDialogue
    ? activeMahjongDialogue.speaker === 'luna'
      ? hitPositions.luna
      : hitPositions.sol
    : null;
  const activeSpeakerPos =
    activeActor && liveSpeakerHit
      ? Math.abs(liveSpeakerHit.y - activeActor.y) <= 24
        ? liveSpeakerHit
        : { x: activeActor.targetX, y: activeActor.targetY }
      : null;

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

      {activeMahjongDialogue && activeSpeakerPos ? (
        <MahjongCompanionBubble
          dialogue={activeMahjongDialogue}
          speakerPos={activeSpeakerPos}
          bounds={bounds}
          anchors={mahjongAnchors}
        />
      ) : null}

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
