import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, {
  Easing,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import type { PhotoLibraryItem } from '@/features/photos/types';
import { fonts, radius, spacing } from '@/theme/tokens';

import { clampSpreadIndex, type ScrapbookSpread } from './albumLayout';
import { ScrapbookPage } from './ScrapbookPage';

interface ScrapbookBookProps {
  readonly spreads: readonly ScrapbookSpread[];
  readonly currentSpreadIndex: number;
  readonly onChangeSpread: (nextIndex: number) => void;
  readonly onPressPhoto: (photo: PhotoLibraryItem) => void;
  readonly onRequestUrlRefresh: () => void;
}

const SWIPE_TRIGGER_DX = 42;
const TURN_ANIMATION_MS = 460;

/**
 * Open two-page handmade scrapbook with embossed linen/leather cover edges,
 * stitched center spine, swipe/mouse gesture handling, and physical 3D page-turn curl.
 */
export function ScrapbookBook({
  spreads,
  currentSpreadIndex,
  onChangeSpread,
  onPressPhoto,
  onRequestUrlRefresh,
}: ScrapbookBookProps) {
  const { t } = useTranslation();
  const { width: viewportWidth, height: viewportHeight } = useWindowDimensions();
  const reduceMotion = useReducedMotion() ?? false;

  const totalSpreads = spreads.length;
  const activeSpreadIndex = clampSpreadIndex(currentSpreadIndex, totalSpreads);
  const currentSpread = spreads[activeSpreadIndex] ?? null;

  const [turningDirection, setTurningDirection] = useState<'next' | 'prev' | null>(null);
  const [targetSpreadIndex, setTargetSpreadIndex] = useState<number | null>(null);

  const flipProgress = useSharedValue(0);
  const isTurning = turningDirection !== null;

  // Compute responsive two-page spread dimensions fitting mobile phones and desktop cleanly.
  const dimensions = useMemo(() => {
    const horizontalPadding = viewportWidth < 400 ? 20 : 36;
    const maxBookWidth = Math.min(680, Math.max(300, viewportWidth - horizontalPadding));
    const maxBookHeight = Math.min(480, Math.max(255, viewportHeight * 0.56));

    // Preserve classic open-book aspect (~1.38 width:height for a full 2-page spread)
    const idealHeightFromWidth = maxBookWidth / 1.32;
    const spreadHeight = Math.min(maxBookHeight, idealHeightFromWidth);
    const spreadWidth = Math.min(maxBookWidth, spreadHeight * 1.38);

    const coverPadX = 9;
    const coverPadY = 8;
    const spineGap = 2;
    const pageWidth = Math.floor((spreadWidth - coverPadX * 2 - spineGap) / 2);
    const pageHeight = Math.floor(spreadHeight - coverPadY * 2);

    return {
      bookWidth: pageWidth * 2 + spineGap + coverPadX * 2,
      bookHeight: pageHeight + coverPadY * 2,
      pageWidth,
      pageHeight,
      spineGap,
      coverPadX,
      coverPadY,
    };
  }, [viewportHeight, viewportWidth]);

  const finishTurn = useCallback(
    (nextIdx: number) => {
      onChangeSpread(nextIdx);
      setTurningDirection(null);
      setTargetSpreadIndex(null);
    },
    [onChangeSpread],
  );

  useEffect(() => {
    if (!turningDirection || targetSpreadIndex === null) {
      flipProgress.value = 0;
      return;
    }

    flipProgress.value = 0;
    flipProgress.value = withTiming(
      1,
      {
        duration: TURN_ANIMATION_MS,
        easing: Easing.bezier(0.32, 0.08, 0.24, 1),
      },
      (finished) => {
        if (finished) {
          runOnJS(finishTurn)(targetSpreadIndex);
        }
      },
    );
  }, [finishTurn, flipProgress, targetSpreadIndex, turningDirection]);

  const triggerPageTurn = useCallback(
    (direction: 'next' | 'prev') => {
      if (isTurning || totalSpreads <= 1) {
        return;
      }

      const nextIdx =
        direction === 'next'
          ? Math.min(totalSpreads - 1, activeSpreadIndex + 1)
          : Math.max(0, activeSpreadIndex - 1);

      if (nextIdx === activeSpreadIndex) {
        return;
      }

      if (reduceMotion) {
        onChangeSpread(nextIdx);
        return;
      }

      setTurningDirection(direction);
      setTargetSpreadIndex(nextIdx);
    },
    [activeSpreadIndex, isTurning, onChangeSpread, reduceMotion, totalSpreads],
  );

  // Only claim clear horizontal swipes so Polaroid taps always pass cleanly through to Pressable.
  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_evt, gesture) =>
          !isTurning &&
          Math.abs(gesture.dx) > 14 &&
          Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.25,
        onPanResponderMove: (_evt, gesture) => {
          if (isTurning) {
            return;
          }
          // Subtle interactive corner lift feedback during drag.
          const preview = Math.min(0.18, Math.abs(gesture.dx) / (dimensions.pageWidth * 2));
          if (gesture.dx < -8 && activeSpreadIndex < totalSpreads - 1) {
            flipProgress.set(preview);
          } else if (gesture.dx > 8 && activeSpreadIndex > 0) {
            flipProgress.set(preview);
          }
        },
        onPanResponderRelease: (_evt, gesture) => {
          if (isTurning) {
            return;
          }
          if (gesture.dx <= -SWIPE_TRIGGER_DX && activeSpreadIndex < totalSpreads - 1) {
            triggerPageTurn('next');
          } else if (gesture.dx >= SWIPE_TRIGGER_DX && activeSpreadIndex > 0) {
            triggerPageTurn('prev');
          } else {
            flipProgress.set(withTiming(0, { duration: 150 }));
          }
        },
        onPanResponderTerminate: () => {
          if (!isTurning) {
            flipProgress.set(withTiming(0, { duration: 150 }));
          }
        },
      }),
    [activeSpreadIndex, dimensions.pageWidth, flipProgress, isTurning, totalSpreads, triggerPageTurn],
  );

  const targetSpread =
    targetSpreadIndex !== null ? (spreads[targetSpreadIndex] ?? null) : null;

  // Front half-leaf flips away from 0 -> 90deg; back half-leaf lands from 90deg -> 0.
  const nextFrontAnimatedStyle = useAnimatedStyle(() => {
    const deg = interpolate(flipProgress.value, [0, 0.5, 1], [0, -90, -90]);
    const opacity = flipProgress.value <= 0.5 ? 1 : 0;
    return {
      opacity,
      transform: [
        { perspective: 1100 },
        { translateX: -dimensions.pageWidth / 2 },
        { rotateY: `${deg}deg` },
        { translateX: dimensions.pageWidth / 2 },
      ],
    };
  });

  const nextBackAnimatedStyle = useAnimatedStyle(() => {
    const deg = interpolate(flipProgress.value, [0, 0.5, 1], [90, 90, 0]);
    const opacity = flipProgress.value > 0.5 ? 1 : 0;
    return {
      opacity,
      transform: [
        { perspective: 1100 },
        { translateX: dimensions.pageWidth / 2 },
        { rotateY: `${deg}deg` },
        { translateX: -dimensions.pageWidth / 2 },
      ],
    };
  });

  const prevFrontAnimatedStyle = useAnimatedStyle(() => {
    const deg = interpolate(flipProgress.value, [0, 0.5, 1], [0, 90, 90]);
    const opacity = flipProgress.value <= 0.5 ? 1 : 0;
    return {
      opacity,
      transform: [
        { perspective: 1100 },
        { translateX: dimensions.pageWidth / 2 },
        { rotateY: `${deg}deg` },
        { translateX: -dimensions.pageWidth / 2 },
      ],
    };
  });

  const prevBackAnimatedStyle = useAnimatedStyle(() => {
    const deg = interpolate(flipProgress.value, [0, 0.5, 1], [-90, -90, 0]);
    const opacity = flipProgress.value > 0.5 ? 1 : 0;
    return {
      opacity,
      transform: [
        { perspective: 1100 },
        { translateX: -dimensions.pageWidth / 2 },
        { rotateY: `${deg}deg` },
        { translateX: dimensions.pageWidth / 2 },
      ],
    };
  });

  const curlShadeAnimatedStyle = useAnimatedStyle(() => {
    const opacity = interpolate(flipProgress.value, [0, 0.5, 1], [0, 0.24, 0]);
    return { opacity };
  });

  if (!currentSpread) {
    return null;
  }

  const leftUnderlying =
    turningDirection === 'prev' && targetSpread ? targetSpread : currentSpread;
  const rightUnderlying =
    turningDirection === 'next' && targetSpread ? targetSpread : currentSpread;

  const canGoPrev = activeSpreadIndex > 0 && !turningDirection;
  const canGoNext = activeSpreadIndex < totalSpreads - 1 && !turningDirection;

  return (
    <View style={styles.outer}>
      {/* Open Book Surface with Drop Shadow & Linen Cover */}
      <View
        {...panResponder.panHandlers}
        style={[
          styles.bookCover,
          {
            width: dimensions.bookWidth,
            height: dimensions.bookHeight,
            paddingHorizontal: dimensions.coverPadX,
            paddingVertical: dimensions.coverPadY,
          },
        ]}
      >
        {/* Subtle stacked page-edge layers on outer sides */}
        <View style={styles.stackedPagesRow}>
          <View
            style={[
              styles.pageSideSlot,
              { width: dimensions.pageWidth, height: dimensions.pageHeight },
            ]}
          >
            <ScrapbookPage
              side="left"
              pageNumber={leftUnderlying.leftPageNumber}
              stainSeed={leftUnderlying.stainSeed}
              slots={leftUnderlying.leftSlots}
              decorations={leftUnderlying.leftDecorations}
              pageWidth={dimensions.pageWidth}
              pageHeight={dimensions.pageHeight}
              onPressPhoto={onPressPhoto}
              onRequestUrlRefresh={onRequestUrlRefresh}
            />
          </View>

          {/* Stitched central leather spine & velvet bookmark ribbon */}
          <View style={[styles.centerBinding, { width: dimensions.spineGap }]}>
            <View style={styles.spineThread} />
          </View>

          <View
            style={[
              styles.pageSideSlot,
              { width: dimensions.pageWidth, height: dimensions.pageHeight },
            ]}
          >
            <ScrapbookPage
              side="right"
              pageNumber={rightUnderlying.rightPageNumber}
              stainSeed={rightUnderlying.stainSeed}
              slots={rightUnderlying.rightSlots}
              decorations={rightUnderlying.rightDecorations}
              pageWidth={dimensions.pageWidth}
              pageHeight={dimensions.pageHeight}
              onPressPhoto={onPressPhoto}
              onRequestUrlRefresh={onRequestUrlRefresh}
            />
          </View>
        </View>

        {/* Physical 3D Page-Turn Overlays */}
        {turningDirection === 'next' && targetSpread ? (
          <View
            pointerEvents="none"
            style={[
              styles.flipLayerHost,
              {
                top: dimensions.coverPadY,
                left: dimensions.coverPadX,
                width: dimensions.pageWidth * 2 + dimensions.spineGap,
                height: dimensions.pageHeight,
              },
            ]}
          >
            <Animated.View
              style={[
                styles.curlBackdropShade,
                curlShadeAnimatedStyle,
                { width: dimensions.pageWidth * 2 + dimensions.spineGap, height: dimensions.pageHeight },
              ]}
            />
            <Animated.View
              style={[
                styles.flipHalfLeaf,
                {
                  left: dimensions.pageWidth + dimensions.spineGap,
                  width: dimensions.pageWidth,
                  height: dimensions.pageHeight,
                },
                nextFrontAnimatedStyle,
              ]}
            >
              <ScrapbookPage
                side="right"
                pageNumber={currentSpread.rightPageNumber}
                stainSeed={currentSpread.stainSeed}
                slots={currentSpread.rightSlots}
                decorations={currentSpread.rightDecorations}
                pageWidth={dimensions.pageWidth}
                pageHeight={dimensions.pageHeight}
                onPressPhoto={onPressPhoto}
                onRequestUrlRefresh={onRequestUrlRefresh}
              />
            </Animated.View>
            <Animated.View
              style={[
                styles.flipHalfLeaf,
                {
                  left: 0,
                  width: dimensions.pageWidth,
                  height: dimensions.pageHeight,
                },
                nextBackAnimatedStyle,
              ]}
            >
              <ScrapbookPage
                side="left"
                pageNumber={targetSpread.leftPageNumber}
                stainSeed={targetSpread.stainSeed}
                slots={targetSpread.leftSlots}
                decorations={targetSpread.leftDecorations}
                pageWidth={dimensions.pageWidth}
                pageHeight={dimensions.pageHeight}
                onPressPhoto={onPressPhoto}
                onRequestUrlRefresh={onRequestUrlRefresh}
              />
            </Animated.View>
          </View>
        ) : null}

        {turningDirection === 'prev' && targetSpread ? (
          <View
            pointerEvents="none"
            style={[
              styles.flipLayerHost,
              {
                top: dimensions.coverPadY,
                left: dimensions.coverPadX,
                width: dimensions.pageWidth * 2 + dimensions.spineGap,
                height: dimensions.pageHeight,
              },
            ]}
          >
            <Animated.View
              style={[
                styles.curlBackdropShade,
                curlShadeAnimatedStyle,
                { width: dimensions.pageWidth * 2 + dimensions.spineGap, height: dimensions.pageHeight },
              ]}
            />
            <Animated.View
              style={[
                styles.flipHalfLeaf,
                {
                  left: 0,
                  width: dimensions.pageWidth,
                  height: dimensions.pageHeight,
                },
                prevFrontAnimatedStyle,
              ]}
            >
              <ScrapbookPage
                side="left"
                pageNumber={currentSpread.leftPageNumber}
                stainSeed={currentSpread.stainSeed}
                slots={currentSpread.leftSlots}
                decorations={currentSpread.leftDecorations}
                pageWidth={dimensions.pageWidth}
                pageHeight={dimensions.pageHeight}
                onPressPhoto={onPressPhoto}
                onRequestUrlRefresh={onRequestUrlRefresh}
              />
            </Animated.View>
            <Animated.View
              style={[
                styles.flipHalfLeaf,
                {
                  left: dimensions.pageWidth + dimensions.spineGap,
                  width: dimensions.pageWidth,
                  height: dimensions.pageHeight,
                },
                prevBackAnimatedStyle,
              ]}
            >
              <ScrapbookPage
                side="right"
                pageNumber={targetSpread.rightPageNumber}
                stainSeed={targetSpread.stainSeed}
                slots={targetSpread.rightSlots}
                decorations={targetSpread.rightDecorations}
                pageWidth={dimensions.pageWidth}
                pageHeight={dimensions.pageHeight}
                onPressPhoto={onPressPhoto}
                onRequestUrlRefresh={onRequestUrlRefresh}
              />
            </Animated.View>
          </View>
        ) : null}

        {/* Subtle ribbon bookmark peeking gently below center spine */}
        <View style={styles.bookmarkRibbon} pointerEvents="none">
          <View style={styles.bookmarkTailLeft} />
          <View style={styles.bookmarkTailRight} />
        </View>
      </View>

      {/* Handcrafted subtle page navigation footer */}
      <View style={styles.footerControls}>
        <Pressable
          onPress={() => triggerPageTurn('prev')}
          disabled={!canGoPrev}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={t('ourMemories.prevPageAccessibility')}
          testID="memories-prev-page"
          style={({ pressed }) => [
            styles.turnButton,
            !canGoPrev && styles.turnButtonDisabled,
            pressed && canGoPrev && styles.turnButtonPressed,
          ]}
        >
          <Text style={[styles.turnButtonText, !canGoPrev && styles.turnButtonTextDisabled]}>
            ‹ {t('ourMemories.prevLabel')}
          </Text>
        </Pressable>

        <View style={styles.pageIndicator} accessible accessibilityRole="text">
          <Text style={styles.pageIndicatorText}>
            {t('ourMemories.pageSpreadLabel', {
              left: currentSpread.leftPageNumber,
              right: currentSpread.rightPageNumber,
              total: totalSpreads * 2,
            })}
          </Text>
          <Text style={styles.swipeHintText}>{t('ourMemories.swipeHint')}</Text>
        </View>

        <Pressable
          onPress={() => triggerPageTurn('next')}
          disabled={!canGoNext}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={t('ourMemories.nextPageAccessibility')}
          testID="memories-next-page"
          style={({ pressed }) => [
            styles.turnButton,
            !canGoNext && styles.turnButtonDisabled,
            pressed && canGoNext && styles.turnButtonPressed,
          ]}
        >
          <Text style={[styles.turnButtonText, !canGoNext && styles.turnButtonTextDisabled]}>
            {t('ourMemories.nextLabel')} ›
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  outer: {
    alignItems: 'center',
    gap: spacing.md,
  },
  bookCover: {
    position: 'relative',
    backgroundColor: '#4A2B1D',
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#69412C',
    shadowColor: '#0A0401',
    shadowOpacity: 0.62,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
    elevation: 14,
  },
  stackedPagesRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    flex: 1,
    backgroundColor: '#3A2116',
    borderRadius: 6,
  },
  pageSideSlot: {
    position: 'relative',
  },
  centerBinding: {
    backgroundColor: '#2E190F',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 12,
  },
  spineThread: {
    width: 1,
    height: '92%',
    backgroundColor: 'rgba(218, 190, 146, 0.35)',
  },
  flipLayerHost: {
    position: 'absolute',
    zIndex: 20,
    overflow: 'visible',
  },
  curlBackdropShade: {
    position: 'absolute',
    top: 0,
    left: 0,
    backgroundColor: '#1B0E07',
    borderRadius: 6,
  },
  flipHalfLeaf: {
    position: 'absolute',
    top: 0,
    shadowColor: '#1A0C04',
    shadowOpacity: 0.38,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
  },
  bookmarkRibbon: {
    position: 'absolute',
    bottom: -10,
    alignSelf: 'center',
    width: 14,
    height: 16,
    backgroundColor: '#8B3E44',
    borderBottomLeftRadius: 2,
    borderBottomRightRadius: 2,
    zIndex: 15,
    flexDirection: 'row',
    justifyContent: 'space-between',
    overflow: 'hidden',
  },
  bookmarkTailLeft: {
    width: 0,
    height: 0,
  },
  bookmarkTailRight: {
    width: 0,
    height: 0,
  },
  footerControls: {
    width: '100%',
    maxWidth: 460,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingHorizontal: spacing.xs,
  },
  turnButton: {
    minHeight: 40,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(54, 34, 22, 0.85)',
    borderWidth: 1,
    borderColor: 'rgba(222, 195, 149, 0.35)',
    justifyContent: 'center',
    alignItems: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as Record<string, unknown>) : null),
  },
  turnButtonDisabled: {
    opacity: 0.38,
  },
  turnButtonPressed: {
    transform: [{ scale: 0.96 }],
    opacity: 0.85,
  },
  turnButtonText: {
    fontFamily: fonts.serif,
    fontSize: 13,
    color: '#F3E4C8',
    fontWeight: '600',
  },
  turnButtonTextDisabled: {
    color: '#A8947A',
  },
  pageIndicator: {
    alignItems: 'center',
    gap: 2,
  },
  pageIndicatorText: {
    fontFamily: fonts.serif,
    fontSize: 13,
    color: '#F2E4CA',
    fontWeight: '600',
  },
  swipeHintText: {
    fontFamily: fonts.sans,
    fontSize: 11,
    color: 'rgba(228, 210, 178, 0.72)',
  },
});
