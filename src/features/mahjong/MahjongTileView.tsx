import { memo } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';

import type { MahjongBoardTile, MahjongTileKind } from './types';

export interface MahjongTileViewProps {
  readonly tile: MahjongBoardTile;
  readonly tileWidth: number;
  readonly tileHeight: number;
  readonly left: number;
  readonly top: number;
  readonly zIndex: number;
  readonly isFree: boolean;
  readonly isSelected: boolean;
  readonly isHinted: boolean;
  readonly isSpiritMatched: boolean;
  readonly isTutorialHighlighted?: boolean;
  readonly allowBlockedPress?: boolean;
  readonly disabled: boolean;
  readonly accessibilityLabel: string;
  readonly onPress: (tileId: string) => void;
}

const JADE = '#1C7C54';
const COBALT = '#1F4E8C';
const CRIMSON = '#B63234';
const INK = '#1F2A36';
const GOLD = '#B8893A';

const CIRCLE_POSITIONS: Readonly<Record<number, readonly [number, number, string][]>> = {
  1: [[50, 50, CRIMSON]],
  2: [
    [50, 28, JADE],
    [50, 72, COBALT],
  ],
  3: [
    [28, 26, COBALT],
    [50, 50, CRIMSON],
    [72, 74, JADE],
  ],
  4: [
    [30, 30, COBALT],
    [70, 30, JADE],
    [30, 70, JADE],
    [70, 70, COBALT],
  ],
  5: [
    [28, 28, COBALT],
    [72, 28, JADE],
    [50, 50, CRIMSON],
    [28, 72, JADE],
    [72, 72, COBALT],
  ],
  6: [
    [32, 24, JADE],
    [68, 24, JADE],
    [32, 50, CRIMSON],
    [68, 50, CRIMSON],
    [32, 76, CRIMSON],
    [68, 76, CRIMSON],
  ],
  7: [
    [28, 22, JADE],
    [50, 30, JADE],
    [72, 38, JADE],
    [32, 60, CRIMSON],
    [68, 60, CRIMSON],
    [32, 80, CRIMSON],
    [68, 80, CRIMSON],
  ],
  8: [
    [32, 20, COBALT],
    [68, 20, COBALT],
    [32, 40, COBALT],
    [68, 40, COBALT],
    [32, 60, COBALT],
    [68, 60, COBALT],
    [32, 80, COBALT],
    [68, 80, COBALT],
  ],
  9: [
    [26, 22, JADE],
    [50, 22, JADE],
    [74, 22, JADE],
    [26, 50, CRIMSON],
    [50, 50, CRIMSON],
    [74, 50, CRIMSON],
    [26, 78, COBALT],
    [50, 78, COBALT],
    [74, 78, COBALT],
  ],
};

const BAMBOO_POSITIONS: Readonly<Record<number, readonly [number, number, string][]>> = {
  2: [
    [50, 28, COBALT],
    [50, 72, JADE],
  ],
  3: [
    [50, 26, COBALT],
    [30, 72, JADE],
    [70, 72, JADE],
  ],
  4: [
    [32, 28, COBALT],
    [68, 28, JADE],
    [32, 72, JADE],
    [68, 72, COBALT],
  ],
  5: [
    [28, 28, JADE],
    [72, 28, COBALT],
    [50, 50, CRIMSON],
    [28, 72, COBALT],
    [72, 72, JADE],
  ],
  6: [
    [28, 28, JADE],
    [50, 28, JADE],
    [72, 28, JADE],
    [28, 72, COBALT],
    [50, 72, COBALT],
    [72, 72, COBALT],
  ],
  7: [
    [50, 20, CRIMSON],
    [28, 48, JADE],
    [50, 48, COBALT],
    [72, 48, JADE],
    [28, 78, JADE],
    [50, 78, COBALT],
    [72, 78, JADE],
  ],
  8: [
    [26, 26, JADE],
    [50, 26, JADE],
    [74, 26, JADE],
    [38, 50, CRIMSON],
    [62, 50, CRIMSON],
    [26, 76, COBALT],
    [50, 76, COBALT],
    [74, 76, COBALT],
  ],
  9: [
    [26, 22, CRIMSON],
    [50, 22, COBALT],
    [74, 22, JADE],
    [26, 50, CRIMSON],
    [50, 50, COBALT],
    [74, 50, JADE],
    [26, 78, CRIMSON],
    [50, 78, COBALT],
    [74, 78, JADE],
  ],
};

const CHINESE_NUMERALS = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'] as const;

function renderTileArtwork(kind: MahjongTileKind, faceSize: number) {
  if (kind.suit === 'circle') {
    const rank = kind.rank ?? 1;
    if (rank === 1) {
      return (
        <Svg width="100%" height="100%" viewBox="0 0 100 100">
          <Circle cx={50} cy={50} r={34} fill="none" stroke={JADE} strokeWidth={5} />
          <Circle cx={50} cy={50} r={24} fill="none" stroke={GOLD} strokeWidth={3} />
          <Circle cx={50} cy={50} r={14} fill={CRIMSON} />
          <Circle cx={50} cy={50} r={6} fill="#FCF6E6" />
        </Svg>
      );
    }
    const pips = CIRCLE_POSITIONS[rank] ?? [];
    const r = rank >= 7 ? 10 : rank >= 5 ? 11.5 : 14;
    return (
      <Svg width="100%" height="100%" viewBox="0 0 100 100">
        {pips.map(([cx, cy, color], i) => (
          <Circle key={i} cx={cx} cy={cy} r={r} fill="none" stroke={color} strokeWidth={4.5} />
        ))}
        {pips.map(([cx, cy, color], i) => (
          <Circle key={`in-${i}`} cx={cx} cy={cy} r={r * 0.4} fill={color} />
        ))}
      </Svg>
    );
  }

  if (kind.suit === 'bamboo') {
    const rank = kind.rank ?? 1;
    if (rank === 1) {
      return (
        <Svg width="100%" height="100%" viewBox="0 0 100 100">
          <Path
            d="M28 66 C34 40, 56 26, 74 32 C64 46, 56 54, 68 68 C50 64, 42 74, 28 66 Z"
            fill={JADE}
          />
          <Circle cx={62} cy={36} r={4} fill={CRIMSON} />
          <Path d="M40 76 L58 76" stroke={GOLD} strokeWidth={4} strokeLinecap="round" />
        </Svg>
      );
    }
    const stalks = BAMBOO_POSITIONS[rank] ?? [];
    const halfH = rank >= 7 ? 10 : 14;
    return (
      <Svg width="100%" height="100%" viewBox="0 0 100 100">
        {stalks.map(([cx, cy, color], i) => (
          <Line
            key={i}
            x1={cx}
            y1={cy - halfH}
            x2={cx}
            y2={cy + halfH}
            stroke={color}
            strokeWidth={6.5}
            strokeLinecap="round"
          />
        ))}
        {stalks.map(([cx, cy], i) => (
          <Line
            key={`n-${i}`}
            x1={cx - 4.5}
            y1={cy}
            x2={cx + 4.5}
            y2={cy}
            stroke="#FCF6E6"
            strokeWidth={2}
          />
        ))}
      </Svg>
    );
  }

  if (kind.suit === 'character') {
    const rank = kind.rank ?? 1;
    const topChar = CHINESE_NUMERALS[rank] ?? '一';
    const fontSize = Math.max(9, Math.round(faceSize * 0.36));
    return (
      <View style={styles.charContainer}>
        <Text style={[styles.charTop, { fontSize, lineHeight: fontSize * 1.05 }]}>{topChar}</Text>
        <Text style={[styles.charBottom, { fontSize: fontSize * 0.94, lineHeight: fontSize * 1.05 }]}>
          萬
        </Text>
      </View>
    );
  }

  if (kind.suit === 'wind') {
    const label =
      kind.wind === 'east'
        ? '東'
        : kind.wind === 'south'
          ? '南'
          : kind.wind === 'west'
            ? '西'
            : '北';
    const fontSize = Math.max(11, Math.round(faceSize * 0.56));
    return (
      <View style={styles.centerGlyphWrap}>
        <Text style={[styles.windGlyph, { fontSize, lineHeight: fontSize * 1.1 }]}>{label}</Text>
      </View>
    );
  }

  if (kind.suit === 'dragon') {
    if (kind.dragon === 'white') {
      return (
        <Svg width="100%" height="100%" viewBox="0 0 100 100">
          <Rect
            x={20}
            y={18}
            width={60}
            height={64}
            rx={6}
            fill="none"
            stroke={COBALT}
            strokeWidth={6}
          />
          <Rect
            x={30}
            y={28}
            width={40}
            height={44}
            rx={3}
            fill="none"
            stroke={JADE}
            strokeWidth={2.5}
          />
        </Svg>
      );
    }
    const isRed = kind.dragon === 'red';
    const fontSize = Math.max(11, Math.round(faceSize * 0.58));
    return (
      <View style={styles.centerGlyphWrap}>
        <Text
          style={[
            styles.dragonGlyph,
            { color: isRed ? CRIMSON : JADE, fontSize, lineHeight: fontSize * 1.1 },
          ]}
        >
          {isRed ? '中' : '發'}
        </Text>
      </View>
    );
  }

  // Flower & Season botanical tiles
  const isFlower = kind.suit === 'flower';
  const char =
    kind.flower === 'plum'
      ? '梅'
      : kind.flower === 'orchid'
        ? '蘭'
        : kind.flower === 'chrysanthemum'
          ? '菊'
          : kind.flower === 'bamboo_flower'
            ? '竹'
            : kind.season === 'spring'
              ? '春'
              : kind.season === 'summer'
                ? '夏'
                : kind.season === 'autumn'
                  ? '秋'
                  : '冬';
  const accent = isFlower ? '#B94A70' : '#2E7D64';
  const fontSize = Math.max(9, Math.round(faceSize * 0.38));

  return (
    <View style={styles.specialWrap}>
      <Svg width="64%" height="58%" viewBox="0 0 100 100">
        {isFlower ? (
          <>
            <Circle cx={50} cy={28} r={16} fill="#F29FB9" />
            <Circle cx={72} cy={46} r={16} fill="#F29FB9" />
            <Circle cx={63} cy={72} r={16} fill="#F29FB9" />
            <Circle cx={37} cy={72} r={16} fill="#F29FB9" />
            <Circle cx={28} cy={46} r={16} fill="#F29FB9" />
            <Circle cx={50} cy={52} r={11} fill={GOLD} />
          </>
        ) : (
          <>
            <Circle cx={50} cy={50} r={30} fill="none" stroke={accent} strokeWidth={6} />
            <Path d="M32 58 Q50 28 68 58 Q50 74 32 58 Z" fill="#8CD7B9" />
            <Circle cx={50} cy={36} r={7} fill={GOLD} />
          </>
        )}
      </Svg>
      <Text style={[styles.specialChar, { color: accent, fontSize, lineHeight: fontSize * 1.1 }]}>
        {char}
      </Text>
    </View>
  );
}

/**
 * Custom ivory-and-jade 3D beveled Mahjong tile face with zero emoji artwork.
 */
export const MahjongTileView = memo(function MahjongTileView({
  tile,
  tileWidth,
  tileHeight,
  left,
  top,
  zIndex,
  isFree,
  isSelected,
  isHinted,
  isSpiritMatched,
  isTutorialHighlighted = false,
  allowBlockedPress = false,
  disabled,
  accessibilityLabel,
  onPress,
}: MahjongTileViewProps) {
  const bevel = Math.max(2.5, Math.round(tileWidth * 0.11));
  const faceWidth = tileWidth - bevel;
  const faceHeight = tileHeight - bevel;
  const artScale = Math.round(Math.min(faceWidth * 1.18, faceHeight * 0.72));
  const isCompactFace = faceWidth < 28;
  const pressDisabled = disabled || (!isFree && !allowBlockedPress);

  return (
    <Pressable
      onPress={() => onPress(tile.id)}
      disabled={pressDisabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected: isSelected, disabled: disabled || !isFree }}
      style={({ pressed }) => [
        styles.tileRoot,
        {
          left,
          top: isSelected ? top - 3 : top,
          width: tileWidth,
          height: tileHeight,
          zIndex,
        },
        pressed && isFree && styles.tilePressed,
      ]}
    >
      {/* 3D Jade-Ivory Base Bevel */}
      <View
        style={[
          styles.tileBevel,
          {
            width: tileWidth,
            height: tileHeight,
            borderRadius: Math.max(4, Math.round(tileWidth * 0.16)),
          },
          isSelected && styles.tileBevelSelected,
          isHinted && styles.tileBevelHinted,
          isTutorialHighlighted && styles.tileBevelTutorial,
        ]}
      />

      {/* Warm Ivory Playing Surface */}
      <View
        style={[
          styles.tileFace,
          {
            width: faceWidth,
            height: faceHeight,
            borderRadius: Math.max(4, Math.round(tileWidth * 0.15)),
            padding: isCompactFace ? 1 : 2,
          },
          isSelected && styles.tileFaceSelected,
          isHinted && styles.tileFaceHinted,
          isSpiritMatched && styles.tileFaceSpirit,
          isTutorialHighlighted && styles.tileFaceTutorial,
        ]}
      >
        <View
          style={[styles.tileInnerHairline, isCompactFace && styles.tileInnerHairlineCompact]}
          pointerEvents="none"
        />
        <View style={styles.artArea}>{renderTileArtwork(tile.kind, artScale)}</View>

        {!isFree ? <View style={styles.blockedShade} pointerEvents="none" /> : null}
      </View>
    </Pressable>
  );
});

export const MahjongTilePreview = memo(function MahjongTilePreview({
  kind,
  width = 38,
  isSelected = false,
}: {
  readonly kind: MahjongTileKind;
  readonly width?: number;
  readonly isSelected?: boolean;
}) {
  const height = Math.round(width * 1.28);
  const bevel = Math.max(3, Math.round(width * 0.13));
  const faceWidth = width - bevel;
  const faceHeight = height - bevel;

  return (
    <View style={{ width, height, position: 'relative', transform: isSelected ? [{ translateY: -2 }] : undefined }}>
      <View
        style={[
          styles.tileBevel,
          {
            width,
            height,
            borderRadius: Math.max(4, Math.round(width * 0.16)),
          },
          isSelected && styles.tileBevelSelected,
        ]}
      />
      <View
        style={[
          styles.tileFace,
          {
            width: faceWidth,
            height: faceHeight,
            borderRadius: Math.max(4, Math.round(width * 0.15)),
          },
          isSelected && styles.tileFaceSelected,
        ]}
      >
        <View style={styles.tileInnerHairline} pointerEvents="none" />
        <View style={styles.artArea}>{renderTileArtwork(kind, faceWidth)}</View>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  tileRoot: {
    position: 'absolute',
    ...(Platform.OS === 'web'
      ? ({
          cursor: 'pointer',
          userSelect: 'none',
        } as Record<string, unknown>)
      : null),
  },
  tilePressed: {
    transform: [{ scale: 0.96 }],
  },
  tileBevel: {
    position: 'absolute',
    top: 0,
    left: 0,
    backgroundColor: '#7EA58D',
    borderWidth: 1,
    borderColor: '#486C58',
    shadowColor: '#030812',
    shadowOpacity: 0.55,
    shadowRadius: 4,
    shadowOffset: { width: 2, height: 3 },
    elevation: 4,
  },
  tileBevelSelected: {
    backgroundColor: '#D6A54B',
    borderColor: '#F5D689',
  },
  tileBevelHinted: {
    backgroundColor: '#4BA886',
    borderColor: '#98F5D0',
  },
  tileBevelTutorial: {
    backgroundColor: '#D89E36',
    borderColor: '#FFE8A3',
  },
  tileFace: {
    position: 'absolute',
    top: 0,
    left: 0,
    backgroundColor: '#FCF6E6',
    borderWidth: 1,
    borderColor: '#C9D6C4',
    padding: 2,
    overflow: 'hidden',
  },
  tileFaceSelected: {
    backgroundColor: '#FFFDF5',
    borderColor: '#F2C15A',
    borderWidth: 1.5,
  },
  tileFaceHinted: {
    backgroundColor: '#F3FFF9',
    borderColor: '#6BE4B8',
    borderWidth: 1.5,
  },
  tileFaceSpirit: {
    borderColor: '#7ADEC2',
  },
  tileFaceTutorial: {
    backgroundColor: '#FFFDF2',
    borderColor: '#F7D08A',
    borderWidth: 2,
  },
  tileInnerHairline: {
    ...StyleSheet.absoluteFill,
    margin: 2,
    borderRadius: 3,
    borderWidth: 0.75,
    borderColor: 'rgba(28, 124, 84, 0.22)',
  },
  tileInnerHairlineCompact: {
    margin: 1,
  },
  artArea: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  blockedShade: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(13, 28, 25, 0.22)',
  },
  charContainer: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  charTop: {
    fontWeight: '700',
    color: INK,
  },
  charBottom: {
    fontWeight: '800',
    color: CRIMSON,
  },
  centerGlyphWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  windGlyph: {
    fontWeight: '800',
    color: COBALT,
  },
  dragonGlyph: {
    fontWeight: '800',
  },
  specialWrap: {
    flex: 1,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  specialChar: {
    fontWeight: '700',
    marginTop: -2,
  },
});
