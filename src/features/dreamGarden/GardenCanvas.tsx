import { LinearGradient } from 'expo-linear-gradient';
import { memo, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AccessibilityInfo,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { colors, layout, radius, spacing, typography } from '@/theme/tokens';

import {
  GARDEN_GRID_COLS,
  GARDEN_GRID_ROWS,
} from './dreamGardenLogic';
import { GardenDecorationArtwork } from './GardenDecorationArtwork';
import type { GardenDecorationId, GardenPlacement } from './types';

const AMBIENT_FIREFLIES = [
  { leftPct: '12%', topPct: '18%', size: 5, color: '#F7D08A' },
  { leftPct: '34%', topPct: '11%', size: 4, color: '#B7A6FF' },
  { leftPct: '68%', topPct: '15%', size: 5, color: '#F7D08A' },
  { leftPct: '86%', topPct: '24%', size: 4, color: '#F2A7C6' },
  { leftPct: '22%', topPct: '66%', size: 4, color: '#72D6C9' },
  { leftPct: '79%', topPct: '72%', size: 5, color: '#F7D08A' },
] as const;

export interface GardenCanvasProps {
  readonly placements: readonly GardenPlacement[];
  readonly isEditing: boolean;
  readonly selectedDecorationId: GardenDecorationId | null;
  readonly onCellPress: (col: number, row: number) => void;
  readonly onSelectPlacedDecoration: (decorationId: GardenDecorationId) => void;
}

export const GardenCanvas = memo(function GardenCanvas({
  placements,
  isEditing,
  selectedDecorationId,
  onCellPress,
  onSelectPlacedDecoration,
}: GardenCanvasProps) {
  const { t } = useTranslation();
  const { width: windowWidth } = useWindowDimensions();
  const [reduceMotion, setReduceMotion] = useState(false);
  const fireflyOpacity = useSharedValue(0.85);

  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (active) {
          setReduceMotion(enabled);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (reduceMotion) {
      fireflyOpacity.value = 0.7;
      return;
    }
    fireflyOpacity.value = withRepeat(
      withSequence(
        withTiming(0.35, { duration: 1800, easing: Easing.inOut(Easing.sin) }),
        withTiming(0.95, { duration: 1800, easing: Easing.inOut(Easing.sin) }),
      ),
      -1,
      true,
    );
  }, [fireflyOpacity, reduceMotion]);

  const fireflyStyle = useAnimatedStyle(() => ({
    opacity: fireflyOpacity.value,
  }));

  const placementByCell = useMemo(() => {
    const map = new Map<string, GardenPlacement>();
    for (const p of placements) {
      map.set(`${p.gridCol}:${p.gridRow}`, p);
    }
    return map;
  }, [placements]);

  const canvasWidth = Math.max(
    288,
    Math.min(layout.maxContentWidth - spacing.lg * 2, windowWidth - spacing.lg * 2),
  );
  const cellSize = Math.floor((canvasWidth - 16) / GARDEN_GRID_COLS);
  const gridWidth = cellSize * GARDEN_GRID_COLS;
  const gridHeight = cellSize * GARDEN_GRID_ROWS;

  return (
    <View style={[styles.frame, { width: gridWidth + 16 }]}>
      <LinearGradient
        colors={['#0B1230', '#161F4D', '#162A42', '#102430']}
        locations={[0, 0.42, 0.78, 1]}
        style={[styles.skyCanvas, { width: gridWidth + 12, height: gridHeight + 48 }]}
      >
        {/* Moonlit sky header */}
        <View style={styles.skyBanner} pointerEvents="none">
          <View style={styles.moonGlow} />
          <Text style={styles.moonGlyph}>☾</Text>
          {AMBIENT_FIREFLIES.map((dot, idx) => (
            <Animated.View
              key={idx}
              style={[
                styles.firefly,
                fireflyStyle,
                {
                  left: dot.leftPct,
                  top: dot.topPct,
                  width: dot.size,
                  height: dot.size,
                  borderRadius: dot.size / 2,
                  backgroundColor: dot.color,
                },
              ]}
            />
          ))}
        </View>

        {/* 6x5 Celestial Meadow Grid */}
        <View style={[styles.grid, { width: gridWidth, height: gridHeight }]}>
          {Array.from({ length: GARDEN_GRID_ROWS * GARDEN_GRID_COLS }, (_, idx) => {
            const row = Math.floor(idx / GARDEN_GRID_COLS);
            const col = idx % GARDEN_GRID_COLS;
            const placement = placementByCell.get(`${col}:${row}`);
            const isSelected = Boolean(
              isEditing && placement && placement.decorationId === selectedDecorationId,
            );
            const canPlaceHere = Boolean(isEditing && selectedDecorationId && !placement);

            const decorationName = placement
              ? t(`dreamGarden.decorations.${placement.decorationId}`)
              : '';

            return (
              <Pressable
                key={`${col}-${row}`}
                disabled={!isEditing}
                onPress={() => {
                  if (!isEditing) {
                    return;
                  }
                  if (placement) {
                    onSelectPlacedDecoration(placement.decorationId);
                  } else {
                    onCellPress(col, row);
                  }
                }}
                accessibilityRole={isEditing ? 'button' : 'none'}
                accessibilityLabel={
                  placement
                    ? t('dreamGarden.canvas.occupiedCellLabel', {
                        name: decorationName,
                        row: row + 1,
                        col: col + 1,
                      })
                    : t('dreamGarden.canvas.emptyCellLabel', {
                        row: row + 1,
                        col: col + 1,
                      })
                }
                style={[
                  styles.cell,
                  { width: cellSize, height: cellSize },
                  isEditing && styles.cellEditing,
                  canPlaceHere && styles.cellTargetable,
                  isSelected && styles.cellSelected,
                ]}
              >
                {placement ? (
                  <GardenDecorationArtwork
                    decorationId={placement.decorationId}
                    size={Math.max(36, cellSize - 8)}
                  />
                ) : isEditing ? (
                  <Text style={styles.emptyDot} accessibilityElementsHidden>
                    ·
                  </Text>
                ) : null}
              </Pressable>
            );
          })}
        </View>

        {placements.length === 0 && !isEditing ? (
          <View style={styles.emptyOverlay} pointerEvents="none">
            <Text style={styles.emptyOverlayTitle}>{t('dreamGarden.emptyGarden.title')}</Text>
            <Text style={styles.emptyOverlayBody}>{t('dreamGarden.emptyGarden.body')}</Text>
          </View>
        ) : null}
      </LinearGradient>
    </View>
  );
});

const styles = StyleSheet.create({
  frame: {
    alignSelf: 'center',
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: colors.border.accent,
    backgroundColor: colors.background.midnight,
    padding: 2,
    overflow: 'hidden',
  },
  skyCanvas: {
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingBottom: 6,
    position: 'relative',
    overflow: 'hidden',
  },
  skyBanner: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  moonGlow: {
    position: 'absolute',
    top: 6,
    right: 14,
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: 'rgba(247, 208, 138, 0.16)',
  },
  moonGlyph: {
    position: 'absolute',
    top: 12,
    right: 24,
    fontSize: 22,
    color: '#FDE6A8',
  },
  firefly: {
    position: 'absolute',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  cell: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
  },
  cellEditing: {
    borderWidth: 0.75,
    borderColor: 'rgba(214, 224, 255, 0.18)',
    backgroundColor: 'rgba(14, 21, 48, 0.25)',
  },
  cellTargetable: {
    borderColor: 'rgba(247, 208, 138, 0.42)',
    backgroundColor: 'rgba(247, 208, 138, 0.08)',
  },
  cellSelected: {
    borderWidth: 2,
    borderColor: colors.accent.starlight,
    backgroundColor: 'rgba(247, 208, 138, 0.22)',
  },
  emptyDot: {
    fontSize: 16,
    color: 'rgba(214, 224, 255, 0.3)',
  },
  emptyOverlay: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    top: '36%',
    alignItems: 'center',
    backgroundColor: 'rgba(7, 11, 26, 0.68)',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border.subtle,
    padding: spacing.md,
    gap: spacing.xs,
  },
  emptyOverlayTitle: {
    ...typography.cardTitle,
    fontSize: 16,
    color: colors.text.primary,
    textAlign: 'center',
  },
  emptyOverlayBody: {
    ...typography.caption,
    color: colors.text.secondary,
    textAlign: 'center',
  },
});
