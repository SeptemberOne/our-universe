import { memo, useMemo } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';

import { isTileFree } from './mahjongEngine';
import { MahjongFloatingScore } from './MahjongFloatingScore';
import { MahjongTileView } from './MahjongTileView';
import type { MahjongBoardTile, MahjongMoveScoreBreakdown } from './types';

export interface MahjongBoardFloatingScore {
  readonly id: number;
  readonly tileAId: string;
  readonly tileBId: string;
  readonly breakdown: MahjongMoveScoreBreakdown;
  readonly tone?: 'player' | 'spirit';
}

export interface MahjongBoardProps {
  readonly tiles: readonly MahjongBoardTile[];
  readonly selectedTileId: string | null;
  readonly aiSelectedTileIds?: readonly string[] | null;
  readonly hintPairIds: readonly [string, string] | null;
  readonly floatingScore?: MahjongBoardFloatingScore | null;
  readonly tutorialHighlightIds?: readonly string[] | null;
  readonly allowBlockedPress?: boolean;
  readonly gridColsHalf?: number;
  readonly gridRowsHalf?: number;
  readonly availableHeight?: number;
  readonly isPaused: boolean;
  readonly onSelectTile: (tileId: string) => void;
}

const TURTLE_COLS_HALF = 30; // 15 tile widths across (col2: 0..28 + width 2)
const TURTLE_ROWS_HALF = 16; // 8 tile heights tall (row2: 0..14 + height 2)

/**
 * 144-tile 4-layer Turtle Mahjong Solitaire board resting on a carved dark-jade
 * stone playing surface, sized responsively for iPhone portrait and desktop.
 */
export const MahjongBoard = memo(function MahjongBoard({
  tiles,
  selectedTileId,
  aiSelectedTileIds = null,
  hintPairIds,
  floatingScore = null,
  tutorialHighlightIds = null,
  allowBlockedPress = false,
  gridColsHalf = TURTLE_COLS_HALF,
  gridRowsHalf = TURTLE_ROWS_HALF,
  availableHeight,
  isPaused,
  onSelectTile,
}: MahjongBoardProps) {
  const { width: viewportWidth, height: viewportHeight } = useWindowDimensions();

  const layoutMetrics = useMemo(() => {
    const isNarrow = viewportWidth < 520;
    const isCompactBoard = gridColsHalf < TURTLE_COLS_HALF;
    const maxBoardW = isNarrow
      ? Math.max(304, Math.floor(viewportWidth - 2))
      : Math.min(920, Math.floor(viewportWidth * 0.92));
    const maxBoardH = isNarrow
      ? availableHeight && availableHeight > 260
        ? Math.max(260, Math.floor(availableHeight - (isCompactBoard ? 16 : 72)))
        : Math.max(260, Math.floor(viewportHeight * (isCompactBoard ? 0.46 : 0.64)))
      : Math.min(560, Math.floor(viewportHeight * (isCompactBoard ? 0.5 : 0.54)));

    const padX = isNarrow ? 1 : 16;
    const padY = isNarrow ? 3 : 16;
    const layerShiftX = isNarrow ? 0.8 : 2;
    const layerShiftY = isNarrow ? 1.6 : 3;
    const innerW = maxBoardW - padX * 2 - layerShiftX * 4;
    const innerH = maxBoardH - padY * 2 - layerShiftY * 4;

    // 1 tile = 2 half-units wide, 2 half-units tall; expand vertically to use available portrait height
    const tileAspect = isNarrow ? (isCompactBoard ? 1.42 : 2.35) : 1.28;
    const unitFromW = innerW / gridColsHalf;
    const unitFromH = innerH / (gridRowsHalf * tileAspect);
    const maxTileWidth = isCompactBoard ? 72 : 56;
    const rawTileWidth = isNarrow
      ? Math.min(maxTileWidth, unitFromW * 2)
      : Math.min(maxTileWidth, Math.min(unitFromW, unitFromH) * 2);
    const tileWidth = Math.max(
      19,
      isNarrow ? Math.floor(rawTileWidth * 10) / 10 : Math.floor(rawTileWidth),
    );
    const maxTileHeightFromStage = Math.floor(innerH / (gridRowsHalf / 2));
    const tileHeight = isNarrow
      ? Math.max(24, Math.min(maxTileHeightFromStage, Math.round(tileWidth * tileAspect)))
      : Math.round(tileWidth * tileAspect);
    const halfStepX = tileWidth / 2;
    const halfStepY = tileHeight / 2;

    const finalLayerShiftX = isNarrow ? 0.8 : Math.max(2, Math.round(tileWidth * 0.08));
    const finalLayerShiftY = isNarrow ? 1.6 : Math.max(2.5, Math.round(tileHeight * 0.09));

    const contentW = Math.ceil(gridColsHalf * halfStepX + finalLayerShiftX * 4);
    const contentH = Math.ceil(gridRowsHalf * halfStepY + finalLayerShiftY * 4);

    return {
      boardWidth: contentW + padX * 2,
      boardHeight: contentH + padY * 2,
      padX,
      padY,
      tileWidth,
      tileHeight,
      halfStepX,
      halfStepY,
      layerShiftX: finalLayerShiftX,
      layerShiftY: finalLayerShiftY,
    };
  }, [availableHeight, gridColsHalf, gridRowsHalf, viewportHeight, viewportWidth]);

  const { activeSorted, freeIds } = useMemo(() => {
    const active = tiles.filter((t) => !t.removed);
    const freeSet = new Set<string>();
    for (const tile of active) {
      if (isTileFree(tile, active)) {
        freeSet.add(tile.id);
      }
    }
    const sorted = [...active].sort((a, b) => {
      if (a.layer !== b.layer) {
        return a.layer - b.layer;
      }
      if (a.row2 !== b.row2) {
        return a.row2 - b.row2;
      }
      return a.col2 - b.col2;
    });
    return { activeSorted: sorted, freeIds: freeSet };
  }, [tiles]);

  const hintSet = useMemo(
    () => (hintPairIds ? new Set(hintPairIds) : null),
    [hintPairIds],
  );
  const aiSelectedSet = useMemo(
    () => (aiSelectedTileIds ? new Set(aiSelectedTileIds) : null),
    [aiSelectedTileIds],
  );
  const tutorialHighlightSet = useMemo(
    () => (tutorialHighlightIds ? new Set(tutorialHighlightIds) : null),
    [tutorialHighlightIds],
  );

  const floatingAnchor = useMemo(() => {
    if (!floatingScore) {
      return null;
    }
    const tileA = tiles.find((t) => t.id === floatingScore.tileAId);
    const tileB = tiles.find((t) => t.id === floatingScore.tileBId);
    if (!tileA || !tileB) {
      return null;
    }
    const toPoint = (t: MahjongBoardTile) => ({
      x:
        layoutMetrics.padX +
        t.col2 * layoutMetrics.halfStepX -
        t.layer * layoutMetrics.layerShiftX +
        layoutMetrics.layerShiftX * 3 +
        layoutMetrics.tileWidth / 2,
      y:
        layoutMetrics.padY +
        t.row2 * layoutMetrics.halfStepY -
        t.layer * layoutMetrics.layerShiftY +
        layoutMetrics.layerShiftY * 3,
    });
    const pA = toPoint(tileA);
    const pB = toPoint(tileB);
    return {
      x: Math.round((pA.x + pB.x) / 2),
      y: Math.round((pA.y + pB.y) / 2),
    };
  }, [floatingScore, layoutMetrics, tiles]);

  return (
    <View
      style={[
        styles.jadeBoardFrame,
        {
          width: layoutMetrics.boardWidth,
          height: layoutMetrics.boardHeight,
        },
      ]}
    >
      <View style={styles.jadeInlayBorder} pointerEvents="none" />

      {activeSorted.map((tile, index) => {
        const left =
          layoutMetrics.padX +
          tile.col2 * layoutMetrics.halfStepX -
          tile.layer * layoutMetrics.layerShiftX +
          layoutMetrics.layerShiftX * 3;
        const top =
          layoutMetrics.padY +
          tile.row2 * layoutMetrics.halfStepY -
          tile.layer * layoutMetrics.layerShiftY +
          layoutMetrics.layerShiftY * 3;

        return (
          <MahjongTileView
            key={tile.id}
            tile={tile}
            tileWidth={layoutMetrics.tileWidth}
            tileHeight={layoutMetrics.tileHeight}
            left={left}
            top={top}
            zIndex={tile.layer * 200 + index}
            isFree={freeIds.has(tile.id)}
            isSelected={selectedTileId === tile.id || Boolean(aiSelectedSet?.has(tile.id))}
            isHinted={Boolean(hintSet?.has(tile.id))}
            isSpiritMatched={false}
            isTutorialHighlighted={Boolean(tutorialHighlightSet?.has(tile.id))}
            allowBlockedPress={allowBlockedPress}
            disabled={isPaused}
            accessibilityLabel={`${tile.kind.suit} ${tile.kind.rank ?? tile.kind.wind ?? tile.kind.dragon ?? tile.kind.flower ?? tile.kind.season ?? ''}`}
            onPress={onSelectTile}
          />
        );
      })}

      {floatingScore && floatingAnchor ? (
        <MahjongFloatingScore
          eventId={floatingScore.id}
          breakdown={floatingScore.breakdown}
          x={floatingAnchor.x}
          y={floatingAnchor.y}
          boardWidth={layoutMetrics.boardWidth}
          tone={floatingScore.tone ?? 'player'}
        />
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  jadeBoardFrame: {
    position: 'relative',
    backgroundColor: 'rgba(10, 30, 26, 0.86)',
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: 'rgba(130, 198, 168, 0.34)',
    shadowColor: '#02070F',
    shadowOpacity: 0.68,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
    elevation: 12,
    overflow: 'visible',
  },
  jadeInlayBorder: {
    ...StyleSheet.absoluteFill,
    margin: 5,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(218, 186, 122, 0.2)',
  },
});
