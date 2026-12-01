import * as Crypto from 'expo-crypto';
import { type ComponentRef, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AccessibilityInfo,
  Animated,
  type GestureResponderEvent,
  Image,
  PanResponder,
  type PanResponderGestureState,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';

import { CelestialButton } from '@/components/CelestialButton';
import { CelestialCard } from '@/components/CelestialCard';
import { OrbitBadge } from '@/components/OrbitBadge';
import { AmbientMusicButton } from '@/features/ambientMusic/AmbientMusicButton';
import { claimGameStarReward } from '@/features/dreamGarden/dreamGardenService';
import {
  StarRewardBanner,
  type StarRewardBannerState,
} from '@/features/dreamGarden/StarRewardBanner';
import type { PhotoLibraryItem } from '@/features/photos/types';
import { colors, layout, radius, spacing, typography } from '@/theme/tokens';

import { JigsawPieceTile } from './JigsawPieceTile';
import {
  attemptPlacePiece,
  computeDragOverlayTopLeft,
  createJigsawState,
  getGridSizeForDifficulty,
  getProgressPercent,
  getUnplacedPieces,
  normalizeTouchPointToWindow,
  resolveDropSlotIndex,
} from './photoJigsawLogic';
import type {
  BoardRect,
  JigsawDifficulty,
  JigsawGameState,
  JigsawPiece,
  Point,
} from './types';

function extractWindowPointFromEvent(
  evt: GestureResponderEvent,
  gesture?: PanResponderGestureState,
): Point | null {
  const nativeEvent = evt.nativeEvent as unknown as {
    pageX?: number;
    pageY?: number;
    clientX?: number;
    clientY?: number;
    changedTouches?: ArrayLike<{
      pageX?: number;
      pageY?: number;
      clientX?: number;
      clientY?: number;
    }>;
    touches?: ArrayLike<{
      pageX?: number;
      pageY?: number;
      clientX?: number;
      clientY?: number;
    }>;
  };

  const isWeb = Platform.OS === 'web';
  const scrollX = isWeb && typeof window !== 'undefined' ? window.scrollX : 0;
  const scrollY = isWeb && typeof window !== 'undefined' ? window.scrollY : 0;

  const activeTouch =
    (nativeEvent.touches && nativeEvent.touches.length > 0
      ? nativeEvent.touches[0]
      : undefined) ??
    (nativeEvent.changedTouches && nativeEvent.changedTouches.length > 0
      ? nativeEvent.changedTouches[0]
      : undefined);

  if (activeTouch) {
    const fromTouch = normalizeTouchPointToWindow({
      pageX: activeTouch.pageX,
      pageY: activeTouch.pageY,
      clientX: activeTouch.clientX,
      clientY: activeTouch.clientY,
      isWeb,
      scrollX,
      scrollY,
    });
    if (fromTouch) {
      return fromTouch;
    }
  }

  const fromEvent = normalizeTouchPointToWindow({
    pageX: nativeEvent.pageX,
    pageY: nativeEvent.pageY,
    clientX: nativeEvent.clientX,
    clientY: nativeEvent.clientY,
    isWeb,
    scrollX,
    scrollY,
  });
  if (fromEvent) {
    return fromEvent;
  }

  if (gesture && (gesture.moveX !== 0 || gesture.moveY !== 0)) {
    return normalizeTouchPointToWindow({
      pageX: gesture.moveX,
      pageY: gesture.moveY,
      isWeb,
      scrollX,
      scrollY,
    });
  }

  return null;
}

function readDomRectIfWeb(node: unknown): BoardRect | null {
  if (Platform.OS !== 'web' || !node || typeof node !== 'object') {
    return null;
  }
  const candidate = node as {
    getBoundingClientRect?: () => { left: number; top: number; width: number; height: number };
  };
  if (typeof candidate.getBoundingClientRect === 'function') {
    const rect = candidate.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      return { x: rect.left, y: rect.top, width: rect.width, height: rect.height };
    }
  }
  return null;
}

interface DraggableTrayPieceProps {
  readonly piece: JigsawPiece;
  readonly signedUrl: string;
  readonly gridSize: number;
  readonly tileSize: number;
  readonly isDraggingThis: boolean;
  readonly imageFailed: boolean;
  readonly errorLabel: string;
  readonly accessibilityLabel: string;
  readonly accessibilityHint: string;
  readonly onDragStart: (piece: JigsawPiece, point: Point | null) => void;
  readonly onDragMove: (piece: JigsawPiece, point: Point | null) => void;
  readonly onDragEnd: (piece: JigsawPiece, point: Point | null) => void;
  readonly onDragCancel: () => void;
  readonly onImageError: (failedUrl: string) => void;
}

const DraggableTrayPiece = memo(function DraggableTrayPiece({
  piece,
  signedUrl,
  gridSize,
  tileSize,
  isDraggingThis,
  imageFailed,
  errorLabel,
  accessibilityLabel,
  accessibilityHint,
  onDragStart,
  onDragMove,
  onDragEnd,
  onDragCancel,
  onImageError,
}: DraggableTrayPieceProps) {
  // Callbacks are stable refs from PhotoJigsawBoard, so PanResponder stays intact across renders.
  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onStartShouldSetPanResponderCapture: () => true,
        onMoveShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponderCapture: () => true,
        onPanResponderTerminationRequest: () => false,
        onShouldBlockNativeResponder: () => true,
        onPanResponderGrant: (evt, gesture) => {
          const point = extractWindowPointFromEvent(evt, gesture);
          onDragStart(piece, point);
        },
        onPanResponderMove: (evt, gesture) => {
          const point = extractWindowPointFromEvent(evt, gesture);
          onDragMove(piece, point);
        },
        onPanResponderRelease: (evt, gesture) => {
          const point = extractWindowPointFromEvent(evt, gesture);
          onDragEnd(piece, point);
        },
        onPanResponderTerminate: () => {
          onDragCancel();
        },
      }),
    [onDragCancel, onDragEnd, onDragMove, onDragStart, piece],
  );

  return (
    <View
      {...panResponder.panHandlers}
      accessible
      accessibilityRole="imagebutton"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      style={[
        styles.trayPieceWrapper,
        isDraggingThis && styles.trayPieceGhostHidden,
        Platform.OS === 'web'
          ? ({
              touchAction: 'none',
              userSelect: 'none',
              cursor: isDraggingThis ? 'grabbing' : 'grab',
            } as Record<string, unknown>)
          : null,
      ]}
    >
      <JigsawPieceTile
        signedUrl={signedUrl}
        row={piece.correctRow}
        col={piece.correctCol}
        gridSize={gridSize}
        tileSize={tileSize}
        variant="tray"
        imageFailed={imageFailed}
        errorLabel={errorLabel}
        onImageError={onImageError}
      />
    </View>
  );
});

export interface PhotoJigsawBoardProps {
  readonly playablePhotos: readonly PhotoLibraryItem[];
  readonly isReloadingPhotos: boolean;
  readonly scrollSignal?: number;
  readonly onReloadPhotos: () => void;
  readonly onDragStateChange: (isDragging: boolean) => void;
  readonly onBack: () => void;
}

export function PhotoJigsawBoard({
  playablePhotos,
  isReloadingPhotos,
  scrollSignal = 0,
  onReloadPhotos,
  onDragStateChange,
  onBack,
}: PhotoJigsawBoardProps) {
  const { t } = useTranslation();
  const { width: windowWidth } = useWindowDimensions();

  const [selectedPhotoPath, setSelectedPhotoPath] = useState<string>(
    () => playablePhotos[0]?.path ?? '',
  );
  const [difficulty, setDifficulty] = useState<JigsawDifficulty>('easy');
  const [phase, setPhase] = useState<'setup' | 'playing'>('setup');
  const [game, setGame] = useState<JigsawGameState | null>(null);
  const [activeDragPiece, setActiveDragPiece] = useState<JigsawPiece | null>(null);
  const [hoveredSlot, setHoveredSlot] = useState<number | null>(null);
  const [showGuide, setShowGuide] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{
    readonly kind: 'snapped' | 'incorrect' | 'completed';
    readonly slotIndex: number | null;
  } | null>(null);
  const [failedUrls, setFailedUrls] = useState<Readonly<Record<string, boolean>>>({});
  const [reduceMotion, setReduceMotion] = useState(false);
  const [rewardState, setRewardState] = useState<StarRewardBannerState>({ status: 'idle' });
  const [roundGeneration, setRoundGeneration] = useState(0);
  const [roundCompletionId, setRoundCompletionId] = useState<string>(() => Crypto.randomUUID());
  const claimedRoundRef = useRef<number | null>(null);

  const rootRef = useRef<ComponentRef<typeof View> | null>(null);
  const boardRef = useRef<ComponentRef<typeof View> | null>(null);
  const rootOffsetRef = useRef<Point>({ x: 0, y: 0 });
  const boardRectRef = useRef<BoardRect | null>(null);
  const lastWindowPointRef = useRef<Point | null>(null);
  const hoveredSlotRef = useRef<number | null>(null);
  const [dragTranslate] = useState(() => new Animated.ValueXY({ x: 0, y: 0 }));
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const gameRef = useRef<JigsawGameState | null>(null);

  useEffect(() => {
    gameRef.current = game;
  }, [game]);

  const boardSize = useMemo(() => {
    const available = Math.min(layout.maxContentWidth, windowWidth) - spacing.lg * 2 - 24;
    return Math.max(270, Math.min(360, Math.floor(available)));
  }, [windowWidth]);

  const activeGridSize = game?.gridSize ?? getGridSizeForDifficulty(difficulty);
  const slotSize = Math.floor(boardSize / activeGridSize);
  const exactBoardSize = slotSize * activeGridSize;
  const trayTileSize = activeGridSize >= 5 ? 56 : 64;
  const slotSizeRef = useRef(slotSize);

  useEffect(() => {
    slotSizeRef.current = slotSize;
  }, [slotSize]);

  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (active) {
          setReduceMotion(enabled);
        }
      })
      .catch(() => {
        // Ignore on platforms without reduced motion query support.
      });

    const subscription = AccessibilityInfo.addEventListener?.(
      'reduceMotionChanged',
      (enabled) => {
        setReduceMotion(enabled);
      },
    );

    return () => {
      active = false;
      subscription?.remove?.();
    };
  }, []);

  useEffect(() => {
    return () => {
      onDragStateChange(false);
      if (feedbackTimerRef.current !== null) {
        clearTimeout(feedbackTimerRef.current);
      }
    };
  }, [onDragStateChange]);

  const activePhoto = useMemo(() => {
    const found = playablePhotos.find((item) => item.path === selectedPhotoPath);
    return found ?? playablePhotos[0] ?? null;
  }, [playablePhotos, selectedPhotoPath]);

  const activeSignedUrl = activePhoto?.signedUrl ?? '';
  const activePhotoFailed = Boolean(activeSignedUrl && failedUrls[activeSignedUrl]);

  const syncOverlayToPoint = useCallback(
    (windowPoint: Point) => {
      const topLeft = computeDragOverlayTopLeft({
        windowPoint,
        rootOffset: rootOffsetRef.current,
        pieceSize: slotSizeRef.current,
      });
      dragTranslate.setValue(topLeft);
    },
    [dragTranslate],
  );

  const measureGeometry = useCallback(() => {
    const webBoardRect = readDomRectIfWeb(boardRef.current);
    const webRootRect = readDomRectIfWeb(rootRef.current);

    if (webBoardRect) {
      boardRectRef.current = webBoardRect;
    } else {
      boardRef.current?.measureInWindow((x, y, width, height) => {
        if (width > 0 && height > 0) {
          boardRectRef.current = { x, y, width, height };
        }
      });
    }

    if (webRootRect) {
      rootOffsetRef.current = { x: webRootRect.x, y: webRootRect.y };
    } else {
      rootRef.current?.measureInWindow((x, y) => {
        rootOffsetRef.current = { x, y };
        if (lastWindowPointRef.current) {
          syncOverlayToPoint(lastWindowPointRef.current);
        }
      });
    }
  }, [syncOverlayToPoint]);

  useEffect(() => {
    if (phase === 'playing') {
      measureGeometry();
    }
  }, [measureGeometry, phase, scrollSignal]);

  const clearInteractionState = useCallback(() => {
    setActiveDragPiece(null);
    hoveredSlotRef.current = null;
    setHoveredSlot(null);
    lastWindowPointRef.current = null;
    setFeedback(null);
    setRewardState({ status: 'idle' });
    onDragStateChange(false);
    if (feedbackTimerRef.current !== null) {
      clearTimeout(feedbackTimerRef.current);
      feedbackTimerRef.current = null;
    }
  }, [onDragStateChange]);

  const startNewPuzzle = useCallback(
    (photoPath: string, nextDifficulty: JigsawDifficulty) => {
      const created = createJigsawState({ photoPath, difficulty: nextDifficulty });
      if (!created.ok) {
        return;
      }
      clearInteractionState();
      setSelectedPhotoPath(photoPath);
      setDifficulty(nextDifficulty);
      setGame(created.state);
      setRoundGeneration((prev) => prev + 1);
      setRoundCompletionId(Crypto.randomUUID());
      setPhase('playing');
    },
    [clearInteractionState],
  );

  useEffect(() => {
    if (
      !game ||
      game.status !== 'completed' ||
      claimedRoundRef.current === roundGeneration
    ) {
      return;
    }

    claimedRoundRef.current = roundGeneration;
    let active = true;

    void (async () => {
      setRewardState({ status: 'claiming' });
      const res = await claimGameStarReward('photo_jigsaw', roundCompletionId);
      if (!active) {
        return;
      }
      if (res.ok) {
        setRewardState({ status: 'claimed', outcome: res.data });
      } else {
        setRewardState({ status: 'error', errorKey: res.errorKey });
      }
    })();

    return () => {
      active = false;
    };
  }, [game, roundCompletionId, roundGeneration]);

  const showTransientFeedback = useCallback(
    (kind: 'snapped' | 'incorrect' | 'completed', slotIndex: number | null) => {
      if (feedbackTimerRef.current !== null) {
        clearTimeout(feedbackTimerRef.current);
      }
      setFeedback({ kind, slotIndex });
      if (kind !== 'completed') {
        feedbackTimerRef.current = setTimeout(() => {
          setFeedback(null);
          feedbackTimerRef.current = null;
        }, reduceMotion ? 900 : 1300);
      }
    },
    [reduceMotion],
  );

  const handlePlacementAttempt = useCallback(
    (pieceId: string, targetSlotIndex: number | null) => {
      setGame((prev) => {
        if (!prev) {
          return prev;
        }
        const result = attemptPlacePiece(prev, { pieceId, targetSlotIndex });
        if (result.outcome === 'snapped') {
          showTransientFeedback('snapped', result.targetIndex);
        } else if (result.outcome === 'completed') {
          showTransientFeedback('completed', result.targetIndex);
        } else if (result.outcome === 'incorrect') {
          showTransientFeedback('incorrect', result.targetIndex);
        }
        return result.state;
      });
    },
    [showTransientFeedback],
  );

  const updateHoveredSlot = useCallback((windowPoint: Point | null) => {
    const currentGame = gameRef.current;
    const boardRect = boardRectRef.current;
    const nextSlot =
      windowPoint && boardRect && currentGame
        ? resolveDropSlotIndex({
            dropPoint: windowPoint,
            boardRect,
            gridSize: currentGame.gridSize,
          })
        : null;

    if (hoveredSlotRef.current !== nextSlot) {
      hoveredSlotRef.current = nextSlot;
      setHoveredSlot(nextSlot);
    }
  }, []);

  const handleDragStart = useCallback(
    (piece: JigsawPiece, point: Point | null) => {
      onDragStateChange(true);
      measureGeometry();
      setActiveDragPiece(piece);
      if (point) {
        lastWindowPointRef.current = point;
        syncOverlayToPoint(point);
        updateHoveredSlot(point);
      }
    },
    [measureGeometry, onDragStateChange, syncOverlayToPoint, updateHoveredSlot],
  );

  const handleDragMove = useCallback(
    (_piece: JigsawPiece, point: Point | null) => {
      if (!point) {
        return;
      }
      lastWindowPointRef.current = point;
      syncOverlayToPoint(point);
      updateHoveredSlot(point);
    },
    [syncOverlayToPoint, updateHoveredSlot],
  );

  const handleDragEnd = useCallback(
    (piece: JigsawPiece, point: Point | null) => {
      measureGeometry();
      const releasePoint = point ?? lastWindowPointRef.current;
      const currentGame = gameRef.current;
      const boardRect = boardRectRef.current;

      setActiveDragPiece(null);
      hoveredSlotRef.current = null;
      setHoveredSlot(null);
      lastWindowPointRef.current = null;
      onDragStateChange(false);

      if (!releasePoint || !boardRect || !currentGame) {
        return;
      }

      const slotIndex = resolveDropSlotIndex({
        dropPoint: releasePoint,
        boardRect,
        gridSize: currentGame.gridSize,
      });

      if (slotIndex !== null) {
        handlePlacementAttempt(piece.id, slotIndex);
      }
    },
    [handlePlacementAttempt, measureGeometry, onDragStateChange],
  );

  const handleDragCancel = useCallback(() => {
    setActiveDragPiece(null);
    hoveredSlotRef.current = null;
    setHoveredSlot(null);
    lastWindowPointRef.current = null;
    onDragStateChange(false);
  }, [onDragStateChange]);

  const handleImageError = useCallback((failedUrl: string) => {
    setFailedUrls((prev) => (prev[failedUrl] ? prev : { ...prev, [failedUrl]: true }));
  }, []);

  const handleRestart = useCallback(() => {
    if (!activePhoto) {
      return;
    }
    startNewPuzzle(activePhoto.path, difficulty);
  }, [activePhoto, difficulty, startNewPuzzle]);

  const handleChangeDifficulty = useCallback(
    (nextDifficulty: JigsawDifficulty) => {
      setDifficulty(nextDifficulty);
      if (phase === 'playing' && activePhoto) {
        startNewPuzzle(activePhoto.path, nextDifficulty);
      }
    },
    [activePhoto, phase, startNewPuzzle],
  );

  const handleChooseAnotherPhoto = useCallback(() => {
    clearInteractionState();
    setPhase('setup');
  }, [clearInteractionState]);

  const unplacedPieces = useMemo(
    () => (game ? getUnplacedPieces(game) : []),
    [game],
  );

  const placedPieceByIndex = useMemo(() => {
    const map = new Map<number, JigsawPiece>();
    if (game) {
      for (const piece of game.pieces) {
        if (piece.placed) {
          map.set(piece.correctIndex, piece);
        }
      }
    }
    return map;
  }, [game]);

  const progressPercent = game ? getProgressPercent(game) : 0;
  const isCompleted = game?.status === 'completed';

  return (
    <View
      ref={rootRef}
      style={styles.innerColumn}
      onLayout={() => {
        measureGeometry();
      }}
    >
      <View style={styles.topBar}>
        <Pressable
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel={t('photoJigsaw.backAccessibility')}
          style={({ pressed }) => [
            styles.actionPill,
            pressed && styles.actionPillPressed,
          ]}
        >
          <Text style={styles.actionPillText}>← {t('photoJigsaw.backLabel')}</Text>
        </Pressable>

        <View style={styles.topBarRight}>
          <AmbientMusicButton />
          {phase === 'playing' ? (
            <Pressable
              onPress={handleRestart}
              accessibilityRole="button"
              accessibilityLabel={t('photoJigsaw.restartAccessibility')}
              style={({ pressed }) => [
                styles.actionPill,
                styles.resetPill,
                pressed && styles.actionPillPressed,
              ]}
            >
              <Text style={styles.resetPillText}>↻ {t('photoJigsaw.restartLabel')}</Text>
            </Pressable>
          ) : null}
        </View>
      </View>

      {activePhotoFailed ? (
        <CelestialCard style={styles.imageErrorBanner}>
          <Text style={styles.errorBannerText}>{t('photoJigsaw.imageError.bannerText')}</Text>
          <CelestialButton
            label={t('photoJigsaw.imageError.reloadLabel')}
            onPress={onReloadPhotos}
            loading={isReloadingPhotos}
            variant="secondary"
          />
        </CelestialCard>
      ) : null}

      {phase === 'setup' ? (
        <View style={styles.setupStack}>
          <CelestialCard style={styles.sectionCard}>
            <View style={styles.difficultyRow}>
              {(['easy', 'medium'] as const).map((level) => {
                const active = difficulty === level;
                return (
                  <Pressable
                    key={level}
                    onPress={() => handleChangeDifficulty(level)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    style={({ pressed }) => [
                      styles.difficultyOption,
                      active && styles.difficultyOptionActive,
                      pressed && styles.actionPillPressed,
                    ]}
                  >
                    <Text
                      style={[
                        styles.difficultyTitle,
                        active && styles.difficultyTitleActive,
                      ]}
                    >
                      {t(`photoJigsaw.difficulty.${level}.label`)}
                    </Text>
                    <Text style={styles.difficultySubtitle}>
                      {t(`photoJigsaw.difficulty.${level}.detail`)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </CelestialCard>

          <CelestialCard style={styles.sectionCard}>
            <View style={styles.photoPickerHeader}>
              <Text style={styles.sectionLabel} accessibilityRole="header">
                {t('photoJigsaw.setup.choosePhoto')}
              </Text>
              <Text style={styles.photoCountText}>
                {t('photoJigsaw.setup.photoCount', { count: playablePhotos.length })}
              </Text>
            </View>

            <View style={styles.photoGrid}>
              {playablePhotos.map((photo, index) => {
                const isSelected = photo.path === activePhoto?.path;
                const isThumbFailed = Boolean(failedUrls[photo.signedUrl]);
                return (
                  <Pressable
                    key={photo.path}
                    onPress={() => startNewPuzzle(photo.path, difficulty)}
                    accessibilityRole="button"
                    accessibilityLabel={t('photoJigsaw.setup.photoOptionLabel', {
                      number: index + 1,
                    })}
                    accessibilityState={{ selected: isSelected }}
                    style={({ pressed }) => [
                      styles.photoThumbButton,
                      isSelected && styles.photoThumbSelected,
                      pressed && styles.actionPillPressed,
                    ]}
                  >
                    {isThumbFailed ? (
                      <View style={styles.thumbFallback}>
                        <Text style={styles.thumbFallbackText}>✦</Text>
                      </View>
                    ) : (
                      <Image
                        source={{ uri: photo.signedUrl }}
                        resizeMode="cover"
                        onError={() => handleImageError(photo.signedUrl)}
                        style={styles.photoThumbImage}
                      />
                    )}
                  </Pressable>
                );
              })}
            </View>
          </CelestialCard>
        </View>
      ) : game && activePhoto ? (
        <View style={styles.playStack}>
          <CelestialCard style={styles.statsCard}>
            <View style={styles.statsRow}>
              <View style={styles.statItem}>
                <Text style={styles.statLabel}>{t('photoJigsaw.stats.placed')}</Text>
                <Text style={styles.statValue}>
                  {game.placedCount}/{game.totalPieces}
                </Text>
              </View>
              <View style={styles.statDivider} />
              <View style={styles.statItem}>
                <Text style={styles.statLabel}>{t('photoJigsaw.stats.progress')}</Text>
                <Text style={styles.statValue}>{progressPercent}%</Text>
              </View>
              <View style={styles.statDivider} />
              <View style={styles.statItem}>
                <Text style={styles.statLabel}>{t('photoJigsaw.stats.moves')}</Text>
                <Text style={styles.statValue}>{game.attempts}</Text>
              </View>
            </View>

            <View style={styles.progressTrack} accessibilityElementsHidden>
              <View
                style={[styles.progressFill, { width: `${progressPercent}%` }]}
              />
            </View>

            <View style={styles.controlsRow}>
              {(['easy', 'medium'] as const).map((level) => {
                const active = difficulty === level;
                return (
                  <Pressable
                    key={level}
                    onPress={() => handleChangeDifficulty(level)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    style={({ pressed }) => [
                      styles.miniPill,
                      styles.miniPillCompact,
                      active && styles.miniPillActive,
                      pressed && styles.actionPillPressed,
                    ]}
                  >
                    <Text
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.85}
                      style={[
                        styles.miniPillText,
                        active && styles.miniPillTextActive,
                      ]}
                    >
                      {t(`photoJigsaw.difficulty.${level}.short`)}
                    </Text>
                  </Pressable>
                );
              })}

              <Pressable
                onPress={() => setShowGuide((prev) => !prev)}
                accessibilityRole="button"
                accessibilityState={{ selected: showGuide }}
                style={({ pressed }) => [
                  styles.miniPill,
                  styles.miniPillFlex,
                  showGuide && styles.miniPillActive,
                  pressed && styles.actionPillPressed,
                ]}
              >
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.82}
                  style={[
                    styles.miniPillText,
                    showGuide && styles.miniPillTextActive,
                  ]}
                >
                  {showGuide
                    ? t('photoJigsaw.controls.hideGuide')
                    : t('photoJigsaw.controls.showGuide')}
                </Text>
              </Pressable>

              <Pressable
                onPress={handleChooseAnotherPhoto}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.miniPill,
                  styles.miniPillFlex,
                  pressed && styles.actionPillPressed,
                ]}
              >
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.82}
                  style={styles.miniPillText}
                >
                  {t('photoJigsaw.controls.changePhoto')}
                </Text>
              </Pressable>
            </View>
          </CelestialCard>

          {isCompleted ? (
            <CelestialCard highlighted style={styles.completionCard}>
              <OrbitBadge label={t('photoJigsaw.completion.badge')} tone="accent" />
              <Text style={styles.completionTitle} accessibilityRole="header">
                {t('photoJigsaw.completion.title')}
              </Text>
              <Text style={styles.completionSubtitle}>
                {t('photoJigsaw.completion.subtitle', {
                  pieces: game.totalPieces,
                  moves: game.attempts,
                })}
              </Text>
              <StarRewardBanner state={rewardState} />
              <View style={styles.completionActions}>
                <CelestialButton
                  label={t('photoJigsaw.completion.playAgain')}
                  onPress={handleRestart}
                  variant="primary"
                />
                <CelestialButton
                  label={t('photoJigsaw.completion.chooseAnother')}
                  onPress={handleChooseAnotherPhoto}
                  variant="secondary"
                />
                <CelestialButton
                  label={t('photoJigsaw.completion.backHome')}
                  onPress={onBack}
                  variant="secondary"
                />
              </View>
            </CelestialCard>
          ) : null}

          <View style={styles.boardSection}>
            <View
              ref={boardRef}
              onLayout={() => {
                measureGeometry();
              }}
              style={[
                styles.boardFrame,
                {
                  width: exactBoardSize + 4,
                  height: exactBoardSize + 4,
                },
                isCompleted && styles.boardFrameCompleted,
              ]}
            >
              {isCompleted ? (
                <Image
                  source={{ uri: activeSignedUrl }}
                  resizeMode="cover"
                  onError={() => handleImageError(activeSignedUrl)}
                  accessibilityLabel={t('photoJigsaw.completion.revealedPhotoLabel')}
                  style={{
                    width: exactBoardSize,
                    height: exactBoardSize,
                    borderRadius: radius.sm,
                  }}
                />
              ) : (
                <View
                  style={[
                    styles.boardGrid,
                    { width: exactBoardSize, height: exactBoardSize },
                  ]}
                >
                  {showGuide && !activePhotoFailed ? (
                    <Image
                      source={{ uri: activeSignedUrl }}
                      resizeMode="cover"
                      style={[
                        styles.guideOverlay,
                        { width: exactBoardSize, height: exactBoardSize },
                      ]}
                    />
                  ) : null}

                  {Array.from({ length: game.totalPieces }, (_, slotIndex) => {
                    const placedPiece = placedPieceByIndex.get(slotIndex);
                    const isHovered = hoveredSlot === slotIndex;
                    const isIncorrectFlash =
                      feedback?.kind === 'incorrect' && feedback.slotIndex === slotIndex;
                    const isSnappedFlash =
                      feedback?.kind === 'snapped' && feedback.slotIndex === slotIndex;
                    const row = Math.floor(slotIndex / game.gridSize) + 1;
                    const col = (slotIndex % game.gridSize) + 1;

                    if (placedPiece) {
                      return (
                        <View
                          key={`slot-${slotIndex}`}
                          style={[
                            styles.boardSlot,
                            { width: slotSize, height: slotSize },
                            isSnappedFlash && !reduceMotion && styles.snappedSlotGlow,
                          ]}
                        >
                          <JigsawPieceTile
                            signedUrl={activeSignedUrl}
                            row={placedPiece.correctRow}
                            col={placedPiece.correctCol}
                            gridSize={game.gridSize}
                            tileSize={slotSize}
                            variant="placed"
                            completed={false}
                            imageFailed={activePhotoFailed}
                            errorLabel={t('photoJigsaw.imageError.tileLabel')}
                            onImageError={handleImageError}
                          />
                        </View>
                      );
                    }

                    return (
                      <View
                        key={`slot-${slotIndex}`}
                        accessible
                        accessibilityLabel={t('photoJigsaw.slot.emptyLabel', {
                          row,
                          col,
                        })}
                        style={[
                          styles.boardSlot,
                          styles.emptySlot,
                          { width: slotSize, height: slotSize },
                          isHovered && styles.hoveredSlot,
                          isIncorrectFlash && styles.incorrectSlot,
                        ]}
                      >
                        <Text style={styles.slotMarker} accessibilityElementsHidden>
                          ✦
                        </Text>
                      </View>
                    );
                  })}
                </View>
              )}
            </View>

            {feedback && feedback.kind !== 'completed' ? (
              <View
                accessibilityLiveRegion="polite"
                style={[
                  styles.feedbackPill,
                  feedback.kind === 'snapped'
                    ? styles.feedbackSnapped
                    : styles.feedbackIncorrect,
                ]}
              >
                <Text style={styles.feedbackText}>
                  {feedback.kind === 'snapped'
                    ? t('photoJigsaw.feedback.snapped')
                    : t('photoJigsaw.feedback.incorrect')}
                </Text>
              </View>
            ) : null}
          </View>

          {!isCompleted ? (
            <CelestialCard style={styles.trayCard}>
              <View style={styles.trayHeader}>
                <Text style={styles.sectionLabel} accessibilityRole="header">
                  {t('photoJigsaw.tray.title')}
                </Text>
                <Text style={styles.photoCountText}>
                  {t('photoJigsaw.tray.remaining', { count: unplacedPieces.length })}
                </Text>
              </View>

              <View style={styles.trayGrid}>
                {unplacedPieces.map((piece, idx) => (
                  <DraggableTrayPiece
                    key={piece.id}
                    piece={piece}
                    signedUrl={activeSignedUrl}
                    gridSize={game.gridSize}
                    tileSize={trayTileSize}
                    isDraggingThis={activeDragPiece?.id === piece.id}
                    imageFailed={activePhotoFailed}
                    errorLabel={t('photoJigsaw.imageError.tileLabel')}
                    accessibilityLabel={t('photoJigsaw.tray.pieceLabel', {
                      number: idx + 1,
                    })}
                    accessibilityHint={t('photoJigsaw.tray.pieceHint')}
                    onDragStart={handleDragStart}
                    onDragMove={handleDragMove}
                    onDragEnd={handleDragEnd}
                    onDragCancel={handleDragCancel}
                    onImageError={handleImageError}
                  />
                ))}
              </View>
            </CelestialCard>
          ) : null}
        </View>
      ) : null}

      {activeDragPiece && game ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.dragOverlay,
            {
              transform: [
                { translateX: dragTranslate.x },
                { translateY: dragTranslate.y },
              ],
            },
          ]}
        >
          <JigsawPieceTile
            signedUrl={activeSignedUrl}
            row={activeDragPiece.correctRow}
            col={activeDragPiece.correctCol}
            gridSize={game.gridSize}
            tileSize={slotSize}
            variant="dragging"
            imageFailed={activePhotoFailed}
            errorLabel={t('photoJigsaw.imageError.tileLabel')}
          />
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  innerColumn: {
    width: '100%',
    maxWidth: layout.maxContentWidth,
    position: 'relative',
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.lg,
    gap: spacing.md,
  },
  topBarRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flexShrink: 0,
  },
  actionPill: {
    minHeight: layout.minTouchTarget,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    backgroundColor: colors.surface.pill,
    borderWidth: 1,
    borderColor: colors.border.subtle,
    justifyContent: 'center',
    alignItems: 'center',
  },
  resetPill: {
    backgroundColor: colors.surface.pillActive,
    borderColor: colors.border.accent,
  },
  actionPillPressed: {
    opacity: 0.78,
  },
  actionPillText: {
    ...typography.caption,
    color: colors.text.primary,
    fontWeight: '600',
  },
  resetPillText: {
    ...typography.caption,
    color: colors.text.accent,
    fontWeight: '600',
  },
  header: {
    alignItems: 'center',
    marginBottom: spacing.lg,
    gap: spacing.sm,
  },
  instruction: {
    ...typography.body,
    color: colors.text.secondary,
    textAlign: 'center',
    maxWidth: 360,
  },
  imageErrorBanner: {
    marginBottom: spacing.md,
    gap: spacing.sm,
  },
  errorBannerText: {
    ...typography.caption,
    color: colors.accent.rose,
    textAlign: 'center',
  },
  setupStack: {
    gap: spacing.lg,
  },
  playStack: {
    gap: spacing.lg,
  },
  sectionCard: {
    gap: spacing.md,
  },
  sectionLabel: {
    ...typography.cardTitle,
    fontSize: 16,
    color: colors.text.primary,
  },
  difficultyRow: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  difficultyOption: {
    flex: 1,
    minHeight: 68,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface.pill,
    borderWidth: 1,
    borderColor: colors.border.subtle,
    justifyContent: 'center',
    gap: 2,
  },
  difficultyOptionActive: {
    backgroundColor: colors.surface.pillActive,
    borderColor: colors.border.accent,
  },
  difficultyTitle: {
    ...typography.cardTitle,
    fontSize: 16,
    color: colors.text.primary,
  },
  difficultyTitleActive: {
    color: colors.text.accent,
  },
  difficultySubtitle: {
    ...typography.caption,
    color: colors.text.secondary,
  },
  photoPickerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  photoCountText: {
    ...typography.caption,
    color: colors.text.muted,
  },
  photoGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  photoThumbButton: {
    width: '31%',
    aspectRatio: 1,
    borderRadius: radius.sm,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: colors.border.subtle,
    backgroundColor: colors.background.midnight,
  },
  photoThumbSelected: {
    borderColor: colors.accent.starlight,
  },
  photoThumbImage: {
    width: '100%',
    height: '100%',
  },
  thumbFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbFallbackText: {
    color: colors.text.muted,
    fontSize: 18,
  },
  statsCard: {
    gap: spacing.md,
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  statItem: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  statLabel: {
    ...typography.caption,
    color: colors.text.muted,
  },
  statValue: {
    ...typography.cardTitle,
    color: colors.text.primary,
  },
  statDivider: {
    width: 1,
    height: 28,
    backgroundColor: colors.border.subtle,
  },
  progressTrack: {
    height: 6,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: radius.pill,
    backgroundColor: colors.accent.starlight,
  },
  controlsRow: {
    flexDirection: 'row',
    flexWrap: 'nowrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    width: '100%',
  },
  miniPill: {
    height: 34,
    paddingHorizontal: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.surface.pill,
    borderWidth: 1,
    borderColor: colors.border.subtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniPillCompact: {
    paddingHorizontal: 9,
    flexShrink: 0,
  },
  miniPillFlex: {
    flex: 1,
    minWidth: 0,
  },
  miniPillActive: {
    backgroundColor: colors.surface.pillActive,
    borderColor: colors.border.accent,
  },
  miniPillText: {
    ...typography.caption,
    fontSize: 12,
    lineHeight: 15,
    color: colors.text.secondary,
    fontWeight: '600',
  },
  miniPillTextActive: {
    color: colors.text.accent,
  },
  completionCard: {
    alignItems: 'center',
    gap: spacing.md,
  },
  completionTitle: {
    ...typography.cardTitle,
    fontSize: 22,
    color: colors.text.primary,
    textAlign: 'center',
  },
  completionSubtitle: {
    ...typography.body,
    color: colors.text.secondary,
    textAlign: 'center',
  },
  completionActions: {
    width: '100%',
    gap: spacing.sm,
  },
  boardSection: {
    alignItems: 'center',
    gap: spacing.sm,
  },
  boardFrame: {
    borderRadius: radius.md,
    borderWidth: 2,
    borderColor: colors.border.accent,
    backgroundColor: 'rgba(10, 16, 38, 0.85)',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  boardFrameCompleted: {
    borderColor: colors.accent.starlight,
    shadowColor: colors.accent.starlight,
    shadowOpacity: 0.35,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 0 },
  },
  boardGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    position: 'relative',
  },
  guideOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    opacity: 0.18,
  },
  boardSlot: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptySlot: {
    borderWidth: 0.5,
    borderColor: 'rgba(214, 224, 255, 0.18)',
    backgroundColor: 'rgba(14, 21, 48, 0.45)',
  },
  hoveredSlot: {
    borderWidth: 2,
    borderColor: colors.accent.starlight,
    backgroundColor: 'rgba(247, 208, 138, 0.18)',
  },
  incorrectSlot: {
    borderWidth: 2,
    borderColor: colors.accent.rose,
    backgroundColor: 'rgba(242, 167, 198, 0.18)',
  },
  snappedSlotGlow: {
    borderWidth: 1.5,
    borderColor: colors.accent.starlight,
  },
  slotMarker: {
    fontSize: 12,
    color: 'rgba(214, 224, 255, 0.22)',
  },
  feedbackPill: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  feedbackSnapped: {
    backgroundColor: 'rgba(247, 208, 138, 0.16)',
    borderColor: colors.border.accent,
  },
  feedbackIncorrect: {
    backgroundColor: 'rgba(242, 167, 198, 0.14)',
    borderColor: 'rgba(242, 167, 198, 0.4)',
  },
  feedbackText: {
    ...typography.caption,
    color: colors.text.primary,
    textAlign: 'center',
  },
  trayCard: {
    gap: spacing.sm,
  },
  trayHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  trayGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingTop: spacing.xs,
  },
  trayPieceWrapper: {
    borderRadius: radius.sm,
  },
  trayPieceGhostHidden: {
    opacity: 0.25,
  },
  dragOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    zIndex: 100,
    elevation: 20,
  },
});
