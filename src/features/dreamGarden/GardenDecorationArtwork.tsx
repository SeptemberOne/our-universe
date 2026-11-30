import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { getDecorationById } from './dreamGardenLogic';
import type { GardenDecorationId } from './types';

export interface GardenDecorationArtworkProps {
  readonly decorationId: GardenDecorationId;
  readonly size?: number;
}

/**
 * Lightweight original celestial illustrations for all 13 Dream Garden decorations.
 */
export const GardenDecorationArtwork = memo(function GardenDecorationArtwork({
  decorationId,
  size = 44,
}: GardenDecorationArtworkProps) {
  const item = getDecorationById(decorationId);
  const accent = item?.accentColor ?? '#F7D08A';
  const glow = item?.glowColor ?? 'rgba(247, 208, 138, 0.25)';

  return (
    <View
      style={[
        styles.container,
        { width: size, height: size },
      ]}
      accessible={false}
      accessibilityElementsHidden
    >
      <View
        style={[
          styles.aura,
          {
            width: size * 0.92,
            height: size * 0.92,
            borderRadius: (size * 0.92) / 2,
            backgroundColor: glow,
          },
        ]}
      />

      {decorationId === 'small_flower' ? (
        <View style={styles.centered}>
          <View style={[styles.stem, { height: size * 0.28, bottom: size * 0.1 }]} />
          <Text style={[styles.glyph, { fontSize: size * 0.52, color: accent }]}>✿</Text>
        </View>
      ) : decorationId === 'glowing_flower' ? (
        <View style={styles.centered}>
          <View
            style={[
              styles.innerHalo,
              {
                width: size * 0.54,
                height: size * 0.54,
                borderRadius: size * 0.27,
                backgroundColor: 'rgba(247, 208, 138, 0.35)',
              },
            ]}
          />
          <Text style={[styles.glyph, { fontSize: size * 0.56, color: '#FFF2C6' }]}>❀</Text>
        </View>
      ) : decorationId === 'rose_bush' ? (
        <View style={styles.centered}>
          <View
            style={[
              styles.bushBase,
              {
                width: size * 0.72,
                height: size * 0.44,
                borderRadius: size * 0.22,
              },
            ]}
          />
          <Text style={[styles.glyph, { fontSize: size * 0.46, color: accent, marginTop: -4 }]}>
            ❁
          </Text>
        </View>
      ) : decorationId === 'cherry_blossom_tree' || decorationId === 'moonflower_tree' ? (
        <View style={styles.centered}>
          <View
            style={[
              styles.treeTrunk,
              {
                width: size * 0.14,
                height: size * 0.34,
                bottom: size * 0.08,
              },
            ]}
          />
          <View
            style={[
              styles.treeCanopy,
              {
                width: size * 0.72,
                height: size * 0.56,
                borderRadius: size * 0.28,
                backgroundColor:
                  decorationId === 'cherry_blossom_tree'
                    ? 'rgba(248, 187, 208, 0.42)'
                    : 'rgba(197, 184, 255, 0.42)',
                borderColor: accent,
                top: size * 0.08,
              },
            ]}
          >
            <Text style={[styles.glyph, { fontSize: size * 0.34, color: accent }]}>
              {decorationId === 'cherry_blossom_tree' ? '✿' : '✾'}
            </Text>
          </View>
        </View>
      ) : decorationId === 'small_pond' ? (
        <View style={styles.centered}>
          <View
            style={[
              styles.pondOval,
              {
                width: size * 0.82,
                height: size * 0.44,
                borderRadius: size * 0.22,
                borderColor: accent,
              },
            ]}
          >
            <Text style={[styles.glyph, { fontSize: size * 0.3, color: '#D6F6FF' }]}>≈</Text>
          </View>
        </View>
      ) : decorationId === 'moonlit_fountain' || decorationId === 'shooting_star_fountain' ? (
        <View style={styles.centered}>
          <View
            style={[
              styles.fountainBasin,
              {
                width: size * 0.74,
                height: size * 0.32,
                borderRadius: size * 0.16,
                borderColor: accent,
                bottom: size * 0.1,
              },
            ]}
          />
          <Text style={[styles.glyph, { fontSize: size * 0.46, color: accent, marginBottom: 6 }]}>
            {decorationId === 'shooting_star_fountain' ? '✵' : '◈'}
          </Text>
        </View>
      ) : decorationId === 'magical_archway' ? (
        <View style={styles.centered}>
          <View
            style={[
              styles.archFrame,
              {
                width: size * 0.7,
                height: size * 0.68,
                borderTopLeftRadius: size * 0.35,
                borderTopRightRadius: size * 0.35,
                borderColor: accent,
              },
            ]}
          >
            <Text style={[styles.glyph, { fontSize: size * 0.32, color: '#F7D08A' }]}>✦</Text>
          </View>
        </View>
      ) : decorationId === 'stone_pathway' ? (
        <View style={styles.pathRow}>
          <View style={[styles.stone, { width: size * 0.26, height: size * 0.2 }]} />
          <View
            style={[
              styles.stone,
              { width: size * 0.3, height: size * 0.22, marginTop: size * 0.14 },
            ]}
          />
          <View style={[styles.stone, { width: size * 0.24, height: size * 0.18 }]} />
        </View>
      ) : (
        <Text style={[styles.glyph, { fontSize: size * 0.56, color: accent }]}>
          {item?.symbol ?? '✦'}
        </Text>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  aura: {
    position: 'absolute',
  },
  centered: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  innerHalo: {
    position: 'absolute',
  },
  glyph: {
    textAlign: 'center',
    fontWeight: '600',
  },
  stem: {
    position: 'absolute',
    width: 2.5,
    borderRadius: 2,
    backgroundColor: '#63B896',
  },
  bushBase: {
    position: 'absolute',
    bottom: 5,
    backgroundColor: 'rgba(56, 132, 102, 0.58)',
    borderWidth: 1,
    borderColor: 'rgba(114, 214, 201, 0.45)',
  },
  treeTrunk: {
    position: 'absolute',
    borderRadius: 3,
    backgroundColor: '#7A5B56',
  },
  treeCanopy: {
    position: 'absolute',
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pondOval: {
    backgroundColor: 'rgba(66, 162, 208, 0.45)',
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fountainBasin: {
    position: 'absolute',
    backgroundColor: 'rgba(104, 152, 224, 0.35)',
    borderWidth: 1.5,
  },
  archFrame: {
    borderWidth: 2.5,
    borderBottomWidth: 0,
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingTop: 4,
    backgroundColor: 'rgba(183, 166, 255, 0.12)',
  },
  pathRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  stone: {
    borderRadius: 6,
    backgroundColor: 'rgba(184, 196, 232, 0.45)',
    borderWidth: 1,
    borderColor: 'rgba(230, 236, 255, 0.55)',
  },
});
