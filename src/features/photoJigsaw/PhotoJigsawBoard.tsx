import { type ComponentRef, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AccessibilityInfo,
  Image,
  PanResponder,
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
import { claimGameStarReward } from '@/features/dreamGarden/dreamGardenService';
import {
  StarRewardBanner,
  type StarRewardBannerState,
} from '@/features/dreamGarden/StarRewardBanner';
import type { PhotoLibraryItem } from '@/features/photos/types';
import { triggerHaptic } from '@/lib/haptics';
import { colors, layout, radius, spacing, typography } from '@/theme/tokens';

import { JigsawPieceTile } from './JigsawPieceTile';
import {
  attemptPlacePiece,
  createJigsawState,
  getGridSizeForDifficulty,
  getProgressPercent,
  getUnplacedPieces,
  resolveDropSlotIndex,
} from './photoJigsawLogic';
import type {
  BoardRect,
  JigsawDifficulty,
  JigsawGameState,
  JigsawPiece,
} from './types';

interface DragSession {
  readonly piece: JigsawPiece;
  readonly localX: number;
  readonly localY: number;
  readonly hoveredSlot: number | null;
}

interface DraggableTrayPieceProps {
  readonly piece: JigsawPiece;
  readonly signedUrl: string;
  readonly gridSize: number;
  readonly tileSize: number;
  readonly isSelected: boolean;
  readonly isDraggingThis: boolean;
  readonly imageFailed: boolean;
  readonly errorLabel: string;
  readonly accessibilityLabel: string;
  readonly accessibilityHint: string;
  readonly onTapSelect: (pieceId: string) => void;
  readonly onDragStart: (piece: JigsawPiece, pageX: number, pageY: number) => void;
  readonly onDragMove: (piece: JigsawPiece, pageX: number, pageY: number) => void;
  readonly onDragEnd: (piece: JigsawPiece, pageX: number, pageY: number) => void;
  readonly onDragCancel: () => void;
  readonly onImageError: (failedUrl: string) => void;
}

const DRAG_ACTIVATION_PX = 6;

function createPiecePanResponder(input: {
  readonly piece: JigsawPiece;
  readonly onTapSelect: (pieceId: string) => void;
  readonly onDragStart: (piece: JigsawPiece, pageX: number, pageY: number) => void;
  readonly onDragMove: (piece: JigsawPiece, pageX: number, pageY: number) => void;
  readonly onDragEnd: (piece: JigsawPiece, pageX: number, pageY: number) => void;
  readonly onDragCancel: () => void;
}) {
  let didDrag = false;
  return PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: (_, gesture) =>
      Math.abs(gesture.dx) >= DRAG_ACTIVATION_PX ||
      Math.abs(gesture.dy) >= DRAG_ACTIVATION_PX,
    onPanResponderGrant: () => {
      didDrag = false;
    },
    onPanResponderMove: (evt, gesture) => {
      const movedEnough =
        Math.abs(gesture.dx) >= DRAG_ACTIVATION_PX ||
        Math.abs(gesture.dy) >= DRAG_ACTIVATION_PX;
      const pageX = evt.nativeEvent.pageX;
      const pageY = evt.nativeEvent.pageY;

      if (!didDrag && movedEnough) {
        didDrag = true;
        input.onDragStart(input.piece, pageX, pageY);
      } else if (didDrag) {
        input.onDragMove(input.piece, pageX, pageY);
      }
    },
    onPanResponderRelease: (evt) => {
      const pageX = evt.nativeEvent.pageX;
      const pageY = evt.nativeEvent.pageY;
      if (didDrag) {
        didDrag = false;
        input.onDragEnd(input.piece, pageX, pageY);
      } else {
        input.onTapSelect(input.piece.id);
      }
    },
    onPanResponderTerminate: () => {
      didDrag = false;
      input.onDragCancel();
    },
  });
}

const DraggableTrayPiece = memo(function DraggableTrayPiece({
  piece,
  signedUrl,
  gridSize,
  tileSize,
  isSelected,
  isDraggingThis,
  imageFailed,
  errorLabel,
  accessibilityLabel,
  accessibilityHint,
  onTapSelect,
  onDragStart,
  onDragMove,
  onDragEnd,
  onDragCancel,
  onImageError,
}: DraggableTrayPieceProps) {
  const panResponder = useMemo(
    () =>
      createPiecePanResponder({
        piece,
        onTapSelect,
        onDragStart,
        onDragMove,
        onDragEnd,
        onDragCancel,
      }),
    [onDragCancel, onDragEnd, onDragMove, onDragStart, onTapSelect, piece],
  );

  return (
    <View
      {...panResponder.panHandlers}
      accessible
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ selected: isSelected }}
      style={[
        styles.trayPieceWrapper,
        isDraggingThis && styles.trayPieceGhostHidden,
        Platform.OS === 'web'
          ? ({ touchAction: 'none', cursor: 'grab' } as Record<string, unknown>)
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
        selected={isSelected}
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
  readonly onReloadPhotos: () => void;
  readonly onDragStateChange: (isDragging: boolean) => void;
  readonly onBack: () => void;
}

export function PhotoJigsawBoard({
  playablePhotos,
  isReloadingPhotos,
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
  const [selectedPieceId, setSelectedPieceId] = useState<string | null>(null);
  const [dragSession, setDragSession] = useState<DragSession | null>(null);
  const [showGuide, setShowGuide] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{
    readonly kind: 'snapped' | 'incorrect' | 'completed';
    readonly slotIndex: number | null;
  } | null>(null);
  const [failedUrls, setFailedUrls] = useState<Readonly<Record<string, boolean>>>({});
  const [reduceMotion, setReduceMotion] = useState(false);
  const [rewardState, setRewardState] = useState<StarRewardBannerState>({ status: 'idle' });
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const rootRef = useRef<ComponentRef<typeof View> | null>(null);
  const boardRef = useRef<ComponentRef<typeof View> | null>(null);
  const rootOffsetRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const boardRectRef = useRef<BoardRect | null>(null);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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
    onDragStateChange(dragSession !== null);
  }, [dragSession, onDragStateChange]);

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

  const clearInteractionState = useCallback(() => {
    setSelectedPieceId(null);
    setDragSession(null);
    setFeedback(null);
    setRewardState({ status: 'idle' });
    if (feedbackTimerRef.current !== null) {
      clearTimeout(feedbackTimerRef.current);
      feedbackTimerRef.current = null;
    }
  }, []);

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
      setPhase('playing');
    },
    [clearInteractionState],
  );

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

  const measureGeometry = useCallback(() => {
    boardRef.current?.measureInWindow((x, y, width, height) => {
      if (width > 0 && height > 0) {
        boardRectRef.current = { x, y, width, height };
      }
    });
    rootRef.current?.measureInWindow((x, y) => {
      rootOffsetRef.current = { x, y };
    });
  }, []);

  const handlePlacementAttempt = useCallback(
    (pieceId: string, targetSlotIndex: number | null) => {
      setGame((prev) => {
        if (!prev) {
          return prev;
        }
        const result = attemptPlacePiece(prev, { pieceId, targetSlotIndex });
        if (result.outcome === 'snapped') {
          triggerHaptic('light');
          setSelectedPieceId(null);
          showTransientFeedback('snapped', result.targetIndex);
        } else if (result.outcome === 'completed') {
          triggerHaptic('success');
          setSelectedPieceId(null);
          showTransientFeedback('completed', result.targetIndex);
          setRewardState({ status: 'claiming' });
          void claimGameStarReward('photo_jigsaw').then((res) => {
            if (!mountedRef.current) {
              return;
            }
            if (res.ok) {
              setRewardState({ status: 'claimed', outcome: res.data });
            } else {
              setRewardState({ status: 'error', errorKey: res.errorKey });
            }
          });
        } else if (result.outcome === 'incorrect') {
          showTransientFeedback('incorrect', result.targetIndex);
        }
        return result.state;
      });
    },
    [showTransientFeedback],
  );

  const handleTapSelectPiece = useCallback((pieceId: string) => {
    setSelectedPieceId((prev) => (prev === pieceId ? null : pieceId));
  }, []);

  const handleSlotPress = useCallback(
    (slotIndex: number) => {
      if (!selectedPieceId) {
        return;
      }
      handlePlacementAttempt(selectedPieceId, slotIndex);
    },
    [handlePlacementAttempt, selectedPieceId],
  );

  const handleDragStart = useCallback(
    (piece: JigsawPiece, pageX: number, pageY: number) => {
      measureGeometry();
      setSelectedPieceId(piece.id);
      const boardRect = boardRectRef.current;
      const hoveredSlot =
        boardRect && game
          ? resolveDropSlotIndex({
              dropPoint: { x: pageX, y: pageY },
              boardRect,
              gridSize: game.gridSize,
            })
          : null;
      setDragSession({
        piece,
        localX: pageX - rootOffsetRef.current.x,
        localY: pageY - rootOffsetRef.current.y,
        hoveredSlot,
      });
    },
    [game, measureGeometry],
  );

  const handleDragMove = useCallback(
    (piece: JigsawPiece, pageX: number, pageY: number) => {
      const boardRect = boardRectRef.current;
      const hoveredSlot =
        boardRect && game
          ? resolveDropSlotIndex({
              dropPoint: { x: pageX, y: pageY },
              boardRect,
              gridSize: game.gridSize,
            })
          : null;
      setDragSession({
        piece,
        localX: pageX - rootOffsetRef.current.x,
        localY: pageY - rootOffsetRef.current.y,
        hoveredSlot,
      });
    },
    [game],
  );

  const handleDragEnd = useCallback(
    (piece: JigsawPiece, pageX: number, pageY: number) => {
      setDragSession(null);
      const boardRect = boardRectRef.current;
      if (!boardRect || !game) {
        return;
      }
      const slotIndex = resolveDropSlotIndex({
        dropPoint: { x: pageX, y: pageY },
        boardRect,
        gridSize: game.gridSize,
      });
      if (slotIndex !== null) {
        handlePlacementAttempt(piece.id, slotIndex);
      }
    },
    [game, handlePlacementAttempt],
  );

  const handleDragCancel = useCallback(() => {
    setDragSession(null);
  }, []);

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

  const boardSize = useMemo(() => {
    const available = Math.min(layout.maxContentWidth, windowWidth) - spacing.lg * 2 - 24;
    return Math.max(270, Math.min(360, Math.floor(available)));
  }, [windowWidth]);

  const activeGridSize = game?.gridSize ?? getGridSizeForDifficulty(difficulty);
  const slotSize = Math.floor(boardSize / activeGridSize);
  const exactBoardSize = slotSize * activeGridSize;
  const trayTileSize = activeGridSize >= 5 ? 56 : 64;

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

      <View style={styles.header}>
        <OrbitBadge label={t('photoJigsaw.badge')} tone="accent" />
        <Text style={styles.title} accessibilityRole="header">
          {t('photoJigsaw.title')}
        </Text>
        <Text style={styles.instruction}>
          {phase === 'setup'
            ? t('photoJigsaw.setupInstruction')
            : t('photoJigsaw.playInstruction')}
        </Text>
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
            <Text style={styles.sectionLabel} accessibilityRole="header">
              {t('photoJigsaw.setup.chooseDifficulty')}
            </Text>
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
                    onPress={() => setSelectedPhotoPath(photo.path)}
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
                    {isSelected ? (
                      <View style={styles.thumbSelectedBadge}>
                        <Text style={styles.thumbSelectedCheck}>✓</Text>
                      </View>
                    ) : null}
                  </Pressable>
                );
              })}
            </View>

            <CelestialButton
              label={t('photoJigsaw.setup.startButton')}
              onPress={() => {
                if (activePhoto) {
                  startNewPuzzle(activePhoto.path, difficulty);
                }
              }}
              disabled={!activePhoto}
              variant="primary"
            />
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
              <View style={styles.inlineDifficultyGroup}>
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
                        active && styles.miniPillActive,
                        pressed && styles.actionPillPressed,
                      ]}
                    >
                      <Text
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
              </View>

              <Pressable
                onPress={() => setShowGuide((prev) => !prev)}
                accessibilityRole="button"
                accessibilityState={{ selected: showGuide }}
                style={({ pressed }) => [
                  styles.miniPill,
                  showGuide && styles.miniPillActive,
                  pressed && styles.actionPillPressed,
                ]}
              >
                <Text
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
                  pressed && styles.actionPillPressed,
                ]}
              >
                <Text style={styles.miniPillText}>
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
                    const isHovered = dragSession?.hoveredSlot === slotIndex;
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
                      <Pressable
                        key={`slot-${slotIndex}`}
                        onPress={() => handleSlotPress(slotIndex)}
                        accessibilityRole="button"
                        accessibilityLabel={t('photoJigsaw.slot.emptyLabel', {
                          row,
                          col,
                        })}
                        accessibilityHint={
                          selectedPieceId
                            ? t('photoJigsaw.slot.placeSelectedHint')
                            : t('photoJigsaw.slot.selectFirstHint')
                        }
                        style={[
                          styles.boardSlot,
                          styles.emptySlot,
                          { width: slotSize, height: slotSize },
                          isHovered && styles.hoveredSlot,
                          selectedPieceId && !dragSession && styles.targetableSlot,
                          isIncorrectFlash && styles.incorrectSlot,
                        ]}
                      >
                        <Text style={styles.slotMarker} accessibilityElementsHidden>
                          ✦
                        </Text>
                      </Pressable>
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
              <Text style={styles.trayHint}>
                {selectedPieceId
                  ? t('photoJigsaw.tray.selectedHint')
                  : t('photoJigsaw.tray.dragOrTapHint')}
              </Text>

              <View style={styles.trayGrid}>
                {unplacedPieces.map((piece, idx) => (
                  <DraggableTrayPiece
                    key={piece.id}
                    piece={piece}
                    signedUrl={activeSignedUrl}
                    gridSize={game.gridSize}
                    tileSize={trayTileSize}
                    isSelected={selectedPieceId === piece.id}
                    isDraggingThis={dragSession?.piece.id === piece.id}
                    imageFailed={activePhotoFailed}
                    errorLabel={t('photoJigsaw.imageError.tileLabel')}
                    accessibilityLabel={t('photoJigsaw.tray.pieceLabel', {
                      number: idx + 1,
                    })}
                    accessibilityHint={t('photoJigsaw.tray.pieceHint')}
                    onTapSelect={handleTapSelectPiece}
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

      {dragSession && game ? (
        <View
          pointerEvents="none"
          style={[
            styles.dragOverlay,
            {
              left: dragSession.localX - slotSize / 2,
              top: dragSession.localY - slotSize / 2,
            },
          ]}
        >
          <JigsawPieceTile
            signedUrl={activeSignedUrl}
            row={dragSession.piece.correctRow}
            col={dragSession.piece.correctCol}
            gridSize={game.gridSize}
            tileSize={slotSize}
            variant="dragging"
            imageFailed={activePhotoFailed}
            errorLabel={t('photoJigsaw.imageError.tileLabel')}
          />
        </View>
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
  title: {
    ...typography.heroTitle,
    fontSize: 28,
    lineHeight: 34,
    color: colors.text.primary,
    textAlign: 'center',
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
  thumbSelectedBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.accent.starlight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbSelectedCheck: {
    color: colors.text.inverse,
    fontSize: 12,
    fontWeight: '700',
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
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  inlineDifficultyGroup: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  miniPill: {
    minHeight: 36,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: colors.surface.pill,
    borderWidth: 1,
    borderColor: colors.border.subtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniPillActive: {
    backgroundColor: colors.surface.pillActive,
    borderColor: colors.border.accent,
  },
  miniPillText: {
    ...typography.caption,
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
  targetableSlot: {
    borderColor: 'rgba(247, 208, 138, 0.32)',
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
  trayHint: {
    ...typography.caption,
    color: colors.text.secondary,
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
    zIndex: 50,
  },
});
