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
                      <View style={styles.groundAura} pointerEvents="none" />
                      <GardenDecorationArtwork
                        decorationId={placement.decorationId}
                        size={Math.max(42, cellSize - 6)}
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
  },
  cellSlot: {
    padding: 2.5,
  },
  cellInner: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
  },
  cellEditing: {
    borderWidth: 1,
    borderColor: 'rgba(247, 208, 138, 0.42)',
    backgroundColor: 'rgba(12, 18, 40, 0.24)',
  },
  cellOccupiedEditing: {
    borderColor: 'rgba(203, 185, 255, 0.46)',
    backgroundColor: 'rgba(18, 22, 48, 0.22)',
  },
  cellTargetable: {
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
  },
  groundAura: {
    position: 'absolute',
    bottom: 2,
    width: 32,
    height: 10,
    borderRadius: 16,
    backgroundColor: 'rgba(6, 12, 24, 0.36)',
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
