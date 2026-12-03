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
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';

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
 * Computes generous 1.5x-2x display footprints for the 4x3 Chinese Moonlit Courtyard
 * so architectural, floral, and festival ornaments show rich detail without overlap.
 */
function getDecorationDisplaySize(
  decorationId: GardenDecorationId,
  cellSize: number,
): number {
  switch (decorationId) {
    case 'magical_archway':
    case 'moonlit_fountain':
    case 'cherry_blossom_tree':
    case 'moonflower_tree':
      return Math.max(82, Math.round(cellSize * 1.12));
    case 'small_pond':
    case 'shooting_star_fountain':
    case 'star_lantern':
    case 'crescent_moon_ornament':
    case 'floating_constellation':
    case 'rose_bush':
    case 'stone_pathway':
      return Math.max(76, Math.round(cellSize * 1.04));
    default:
      return Math.max(70, Math.round(cellSize * 0.96));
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
    300,
    Math.min(layout.maxContentWidth - spacing.md * 2, windowWidth - spacing.md * 2),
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
      {/* Traditional Chinese Courtyard Eave Accent */}
      <View style={styles.courtyardRoofBar} pointerEvents="none">
        <View style={styles.courtyardRoofDot} />
        <View style={styles.courtyardRoofLine} />
        <Text style={styles.courtyardSeal}>月庭</Text>
        <View style={styles.courtyardRoofLine} />
        <View style={styles.courtyardRoofDot} />
      </View>

      <LinearGradient
        colors={
          isEditing
            ? [
                'rgba(10, 26, 28, 0.44)',
                'rgba(14, 34, 32, 0.38)',
                'rgba(10, 20, 26, 0.52)',
              ]
            : [
                'rgba(10, 24, 28, 0.24)',
                'rgba(14, 32, 30, 0.20)',
                'rgba(10, 20, 24, 0.36)',
              ]
        }
        locations={[0, 0.5, 1]}
        style={[styles.courtyardCanvas, { width: gridWidth + 12, minHeight: gridHeight + 36 }]}
      >
        {/* Subtle Courtyard Flagstone Paving & Corner Bamboo Backdrop */}
        <View
          style={[styles.courtyardFloorDecor, { width: gridWidth, height: gridHeight }]}
          pointerEvents="none"
        >
          <Svg width={gridWidth} height={gridHeight} viewBox={`0 0 ${gridWidth} ${gridHeight}`}>
            {/* Soft stone flagstone joints */}
            <Line
              x1={8}
              y1={Math.round(gridHeight * 0.34)}
              x2={gridWidth - 8}
              y2={Math.round(gridHeight * 0.34)}
              stroke="rgba(232, 214, 174, 0.10)"
              strokeWidth={1}
              strokeDasharray="8 6"
            />
            <Line
              x1={8}
              y1={Math.round(gridHeight * 0.68)}
              x2={gridWidth - 8}
              y2={Math.round(gridHeight * 0.68)}
              stroke="rgba(232, 214, 174, 0.10)"
              strokeWidth={1}
              strokeDasharray="8 6"
            />
            {/* Corner classical fretwork accents */}
            <Path
              d="M6 18 L6 6 L18 6"
              fill="none"
              stroke="rgba(247, 208, 138, 0.28)"
              strokeWidth={1.4}
            />
            <Path
              d={`M${gridWidth - 18} 6 L${gridWidth - 6} 6 L${gridWidth - 6} 18`}
              fill="none"
              stroke="rgba(247, 208, 138, 0.28)"
              strokeWidth={1.4}
            />
            <Path
              d={`M6 ${gridHeight - 18} L6 ${gridHeight - 6} L18 ${gridHeight - 6}`}
              fill="none"
              stroke="rgba(247, 208, 138, 0.28)"
              strokeWidth={1.4}
            />
            <Path
              d={`M${gridWidth - 18} ${gridHeight - 6} L${gridWidth - 6} ${gridHeight - 6} L${gridWidth - 6} ${gridHeight - 18}`}
              fill="none"
              stroke="rgba(247, 208, 138, 0.28)"
              strokeWidth={1.4}
            />
            <Circle
              cx={Math.round(gridWidth / 2)}
              cy={Math.round(gridHeight / 2)}
              r={Math.round(Math.min(gridWidth, gridHeight) * 0.34)}
              fill="none"
              stroke="rgba(116, 198, 157, 0.08)"
              strokeWidth={1.2}
            />
          </Svg>
        </View>

        {/* 4x3 Chinese Moonlit Courtyard Grid */}
        <View style={[styles.grid, { width: gridWidth, height: gridHeight }]}>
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
                  fill="rgba(10, 24, 24, 0.24)"
                  stroke="rgba(247, 208, 138, 0.65)"
                  strokeWidth={1.4}
                />
                {Array.from({ length: GARDEN_GRID_COLS - 1 }, (_, i) => {
                  const x = (i + 1) * cellSize;
                  return (
                    <Line
                      key={`v-${x}`}
                      x1={x}
                      y1={2}
                      x2={x}
                      y2={gridHeight - 2}
                      stroke="rgba(247, 208, 138, 0.45)"
                      strokeWidth={1}
                    />
                  );
                })}
                {Array.from({ length: GARDEN_GRID_ROWS - 1 }, (_, i) => {
                  const y = (i + 1) * cellSize;
                  return (
                    <Line
                      key={`h-${y}`}
                      x1={2}
                      y1={y}
                      x2={gridWidth - 2}
                      y2={y}
                      stroke="rgba(247, 208, 138, 0.45)"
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
                          { width: Math.round(cellSize * 0.74) },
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
    borderWidth: 1.5,
    borderColor: 'rgba(217, 159, 89, 0.36)',
    backgroundColor: 'rgba(14, 24, 24, 0.42)',
    padding: 2,
    overflow: 'visible',
  },
  frameEditing: {
    borderColor: 'rgba(247, 208, 138, 0.62)',
  },
  courtyardRoofBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingTop: 5,
    paddingBottom: 3,
    paddingHorizontal: 14,
  },
  courtyardRoofLine: {
    flex: 1,
    height: 1,
    backgroundColor: 'rgba(247, 208, 138, 0.28)',
  },
  courtyardRoofDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: '#C92A2A',
    borderWidth: 1,
    borderColor: 'rgba(247, 208, 138, 0.65)',
  },
  courtyardSeal: {
    fontSize: 11,
    fontWeight: '700',
    color: '#F7D08A',
    letterSpacing: 2,
  },
  courtyardCanvas: {
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 18,
    paddingBottom: 16,
    position: 'relative',
    overflow: 'visible',
  },
  courtyardFloorDecor: {
    position: 'absolute',
    zIndex: 0,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    position: 'relative',
    overflow: 'visible',
  },
  gridSvgOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    zIndex: 1,
  },
  cellSlot: {
    padding: 2,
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
    backgroundColor: 'rgba(82, 196, 138, 0.06)',
  },
  cellOccupiedEditing: {
    backgroundColor: 'rgba(247, 208, 138, 0.10)',
  },
  cellTargetable: {
    borderWidth: 1,
    borderColor: 'rgba(247, 208, 138, 0.78)',
    backgroundColor: 'rgba(247, 208, 138, 0.16)',
  },
  cellSelected: {
    borderWidth: 1.5,
    borderColor: colors.accent.starlight,
    backgroundColor: 'rgba(247, 208, 138, 0.24)',
  },
  cellRecentlyPlaced: {
    borderWidth: 1.5,
    borderColor: '#52C48A',
    backgroundColor: 'rgba(82, 196, 138, 0.22)',
  },
  decorationWrapper: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    overflow: 'visible',
  },
  groundAura: {
    position: 'absolute',
    bottom: 2,
    height: 11,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(247, 208, 138, 0.16)',
  },
  groundMarker: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: 'rgba(247, 208, 138, 0.28)',
    borderWidth: 1,
    borderColor: 'rgba(247, 208, 138, 0.45)',
  },
  groundMarkerTargetable: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: 'rgba(247, 208, 138, 0.55)',
  },
  emptyOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
  },
  emptyOverlayTitle: {
    ...typography.cardTitle,
    fontSize: 17,
    color: colors.text.primary,
    textAlign: 'center',
    marginBottom: 4,
    textShadowColor: 'rgba(6, 10, 26, 0.85)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 6,
  },
  emptyOverlayBody: {
    ...typography.caption,
    color: colors.text.secondary,
    textAlign: 'center',
    maxWidth: 260,
    textShadowColor: 'rgba(6, 10, 26, 0.85)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 6,
  },
});
