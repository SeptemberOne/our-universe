import { memo, useMemo } from 'react';
import { Image, Platform, StyleSheet, Text, View } from 'react-native';

import { colors, radius, typography } from '@/theme/tokens';

import { getPieceCropTransform } from './photoJigsawLogic';

export interface JigsawPieceTileProps {
  readonly signedUrl: string;
  readonly row: number;
  readonly col: number;
  readonly gridSize: number;
  readonly tileSize: number;
  readonly variant: 'tray' | 'placed' | 'dragging';
  readonly selected?: boolean;
  readonly completed?: boolean;
  readonly imageFailed?: boolean;
  readonly errorLabel?: string;
  readonly onImageError?: (failedUrl: string) => void;
}

export const JigsawPieceTile = memo(function JigsawPieceTile({
  signedUrl,
  row,
  col,
  gridSize,
  tileSize,
  variant,
  selected = false,
  completed = false,
  imageFailed = false,
  errorLabel = '✦',
  onImageError,
}: JigsawPieceTileProps) {
  const crop = useMemo(
    () => getPieceCropTransform({ row, col, gridSize, tileSize }),
    [col, gridSize, row, tileSize],
  );

  const borderRadius =
    variant === 'placed' ? (completed ? 0 : 2) : radius.sm;

  return (
    <View
      style={[
        styles.tile,
        {
          width: tileSize,
          height: tileSize,
          borderRadius,
        },
        variant === 'tray' && styles.trayTile,
        variant === 'tray' && selected && styles.selectedTile,
        variant === 'placed' && !completed && styles.placedTile,
        variant === 'dragging' && styles.draggingTile,
      ]}
    >
      {imageFailed || !signedUrl ? (
        <View style={styles.fallback}>
          <Text style={styles.fallbackText} numberOfLines={2}>
            {errorLabel}
          </Text>
        </View>
      ) : (
        <Image
          source={{ uri: signedUrl }}
          resizeMode="cover"
          fadeDuration={0}
          onError={() => onImageError?.(signedUrl)}
          style={[
            styles.image,
            {
              width: crop.imageWidth,
              height: crop.imageHeight,
              transform: [
                { translateX: crop.offsetX },
                { translateY: crop.offsetY },
              ],
            },
          ]}
        />
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  tile: {
    overflow: 'hidden',
    backgroundColor: colors.background.midnight,
    ...(Platform.OS === 'web' ? ({ userSelect: 'none' } as Record<string, unknown>) : null),
  },
  trayTile: {
    borderWidth: 1.5,
    borderColor: colors.border.subtle,
  },
  selectedTile: {
    borderWidth: 2,
    borderColor: colors.accent.starlight,
  },
  placedTile: {
    borderWidth: 0.5,
    borderColor: 'rgba(247, 208, 138, 0.22)',
  },
  draggingTile: {
    borderWidth: 2,
    borderColor: colors.accent.starlight,
    shadowColor: '#000000',
    shadowOpacity: 0.45,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 6 },
    elevation: 10,
  },
  image: {
    position: 'absolute',
    top: 0,
    left: 0,
    ...(Platform.OS === 'web'
      ? ({ pointerEvents: 'none', draggable: false } as Record<string, unknown>)
      : null),
  },
  fallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 4,
    backgroundColor: colors.surface.cardElevated,
  },
  fallbackText: {
    ...typography.caption,
    fontSize: 11,
    color: colors.text.muted,
    textAlign: 'center',
  },
});
