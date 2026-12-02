import { LinearGradient } from 'expo-linear-gradient';
import { memo, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import Svg, { Line, Rect } from 'react-native-svg';

import { colors, layout, radius, spacing, typography } from '@/theme/tokens';

import {
  GARDEN_GRID_COLS,
  GARDEN_GRID_ROWS,
} from './dreamGardenLogic';
import { GardenDecorationArtwork } from './GardenDecorationArtwork';
import type { GardenDecorationId, GardenPlacement } from './types';

export interface GardenCanvasProps {
  readonly placements: readonly GardenPlacement[];
  readonly isEditing: boolean;
  readonly isScreenFocused?: boolean;
  readonly selectedDecorationId: GardenDecorationId | null;
  readonly recentlyPlacedCell?: { readonly col: number; readonly row: number } | null;
  readonly onCellPress: (col: number, row: number) => void;
  readonly onSelectPlacedDecoration: (decorationId: GardenDecorationId) => void;
}

/**
 * Translucent 6×5 enchanted garden clearing blended seamlessly into the looping
 * fairy-tale video background. Near-invisible in viewing mode; reveals delicate,
 * organic ground markers and gentle selection/placement glows while editing.
 */
function getDecorationDisplaySize(
  decorationId: GardenDecorationId,
  cellSize: number,
): number {
  switch (decorationId) {
    case 'cherry_blossom_tree':
    case 'moonflower_tree':
    case 'magical_archway':
      return Math.max(54, Math.round(cellSize * 1.18));
    case 'shooting_star_fountain':
    case 'moonlit_fountain':
    case 'small_pond':
      return Math.max(50, Math.round(cellSize * 1.1));
    case 'star_lantern':
    case 'crescent_moon_ornament':
    case 'floating_constellation':
    case 'rose_bush':
      return Math.max(48, Math.round(cellSize * 1.06));
    default:
      return Math.max(44, Math.round(cellSize * 0.98));
  }
}

export const GardenCanvas = memo(function GardenCanvas({
  placements,
  isEditing,
  isScreenFocused = true,
  selectedDecorationId,
  recentlyPlacedCell = null,
  onCellPress,
  onSelectPlacedDecoration,
}: GardenCanvasProps) {
  const { t } = useTranslation();
  const { width: windowWidth } = useWindowDimensions();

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
    <View
      style={[
        styles.frame,
        isEditing && styles.frameEditing,
        { width: gridWidth + 16 },
      ]}
    >
      <LinearGradient
        colors={
          isEditing
            ? [
                'rgba(10, 15, 34, 0.22)',
                'rgba(12, 18, 38, 0.18)',
                'rgba(10, 18, 32, 0.28)',
              ]
            : [
                'rgba(10, 16, 36, 0.05)',
                'rgba(12, 22, 36, 0.03)',
                'rgba(10, 22, 30, 0.16)',
              ]
        }
        locations={[0, 0.5, 1]}
        style={[styles.clearingCanvas, { width: gridWidth + 12, height: gridHeight + 24 }]}
      >
        {/* 6x5 Enchanted Garden Clearing */}
        <View style={[styles.grid, { width: gridWidth, height: gridHeight }]}>
          {/* Dedicated 6x5 SVG grid overlay: 5 vertical lines, 4 horizontal lines, subtle outer frame */}
          {isEditing ? (
            <View
              style={[styles.gridSvgOverlay, { width: gridWidth, height: gridHeight }]}
              pointerEvents="none"
            >
              <Svg width={gridWidth} height={gridHeight} viewBox={`0 0 ${gridWidth} ${gridHeight}`}>
                <Rect
                  x={0.75}
                  y={0.75}
                  width={gridWidth - 1.5}
                  height={gridHeight - 1.5}
                  rx={12}
                  ry={12}
                  fill="rgba(10, 16, 38, 0.24)"
                  stroke="rgba(247, 208, 138, 0.62)"
                  strokeWidth={1.25}
                />
                {Array.from({ length: GARDEN_GRID_COLS - 1 }, (_, i) => {
                  const x = (i + 1) * cellSize;
                  return (
                    <Line
                      key={`v-${x}`}
                      x1={x}
                      y1={1}
                      x2={x}
                      y2={gridHeight - 1}
                      stroke="rgba(247, 208, 138, 0.48)"
                      strokeWidth={1}
                    />
                  );
                })}
                {Array.from({ length: GARDEN_GRID_ROWS - 1 }, (_, i) => {
                  const y = (i + 1) * cellSize;
                  return (
                    <Line
                      key={`h-${y}`}
                      x1={1}
                      y1={y}
                      x2={gridWidth - 1}
                      y2={y}
                      stroke="rgba(247, 208, 138, 0.48)"
                      strokeWidth={1}
                    />
                  );
                })}
              </Svg>
            </View>
          ) : null}

          {Array.from({ length: GARDEN_GRID_ROWS * GARDEN_GRID_COLS }, (_, idx) => {
            const row = Math.floor(idx / GARDEN_GRID_COLS);
            const col = idx % GARDEN_GRID_COLS;
            const placement = placementByCell.get(`${col}:${row}`);
            const isSelected = Boolean(
              isEditing && placement && placement.decorationId === selectedDecorationId,
            );
            const canPlaceHere = Boolean(isEditing && selectedDecorationId && !placement);
            const isRecentlyPlaced = Boolean(
              recentlyPlacedCell &&
                recentlyPlacedCell.col === col &&
                recentlyPlacedCell.row === row,
            );

            const decorationName = placement
              ? t(`dreamGarden.decorations.${placement.decorationId}`)
              : '';

            return (
              <View
                key={`${col}-${row}`}
                style={[styles.cellSlot, { width: cellSize, height: cellSize }]}
              >
                <Pressable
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
                    styles.cellInner,
                    isEditing && styles.cellEditing,
                    isEditing && Boolean(placement) && styles.cellOccupiedEditing,
                    canPlaceHere && styles.cellTargetable,
                    isSelected && styles.cellSelected,
                    isRecentlyPlaced && styles.cellRecentlyPlaced,
                  ]}
                >
                  {placement ? (
                    <View style={styles.decorationWrapper}>
                      <View
                        style={[
                          styles.groundAura,
                          { width: Math.round(cellSize * 0.72) },
                        ]}
                        pointerEvents="none"
                      />
                      <GardenDecorationArtwork
                        decorationId={placement.decorationId}
                        size={getDecorationDisplaySize(placement.decorationId, cellSize)}
                        isActive={isScreenFocused}
                      />
                    </View>
                  ) : isEditing ? (
                    <View
                      style={[
                        styles.groundMarker,
                        canPlaceHere && styles.groundMarkerTargetable,
                      ]}
                      pointerEvents="none"
                    />
                  ) : null}
                </Pressable>
              </View>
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
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: 'rgba(232, 214, 174, 0.2)',
    backgroundColor: 'transparent',
    padding: 2,
    overflow: 'hidden',
  },
  frameEditing: {
    borderColor: 'rgba(247, 208, 138, 0.42)',
  },
  clearingCanvas: {
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    position: 'relative',
    overflow: 'hidden',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    position: 'relative',
  },
  gridSvgOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    zIndex: 1,
  },
  cellSlot: {
    padding: 1,
    zIndex: 2,
    overflow: 'visible',
  },
  cellInner: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
    overflow: 'visible',
  },
  cellEditing: {
    backgroundColor: 'rgba(203, 185, 255, 0.05)',
  },
  cellOccupiedEditing: {
    backgroundColor: 'rgba(203, 185, 255, 0.12)',
  },
  cellTargetable: {
    borderWidth: 1,
    borderColor: 'rgba(247, 208, 138, 0.72)',
    backgroundColor: 'rgba(247, 208, 138, 0.14)',
  },
  cellSelected: {
    borderWidth: 1.5,
    borderColor: colors.accent.starlight,
    backgroundColor: 'rgba(247, 208, 138, 0.24)',
  },
  cellRecentlyPlaced: {
    borderWidth: 1.5,
    borderColor: 'rgba(247, 208, 138, 0.8)',
    backgroundColor: 'rgba(247, 208, 138, 0.2)',
  },
  decorationWrapper: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    zIndex: 2,
    overflow: 'visible',
  },
  groundAura: {
    position: 'absolute',
    bottom: -1,
    width: 38,
    height: 12,
    borderRadius: 19,
    backgroundColor: 'rgba(6, 12, 24, 0.44)',
  },
  groundMarker: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(247, 208, 138, 0.48)',
  },
  groundMarkerTargetable: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(247, 208, 138, 0.88)',
  },
  emptyOverlay: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    top: '36%',
    alignItems: 'center',
    backgroundColor: 'rgba(9, 13, 28, 0.56)',
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: 'rgba(232, 214, 174, 0.26)',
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
