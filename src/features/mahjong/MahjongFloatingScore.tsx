import { memo, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { fonts, radius } from '@/theme/tokens';

import type { MahjongMoveScoreBreakdown } from './types';

export interface MahjongFloatingScoreProps {
  readonly eventId: number;
  readonly breakdown: MahjongMoveScoreBreakdown;
  readonly x?: number;
  readonly y?: number;
  readonly boardWidth?: number;
  readonly tone?: 'player' | 'spirit';
}

/**
 * Animated floating score popup (+100, +150, +175, etc.) that scales in,
 * rises smoothly, and fades out without blocking tile touches.
 */
export const MahjongFloatingScore = memo(function MahjongFloatingScore({
  eventId,
  breakdown,
  x,
  y,
  boardWidth,
  tone = 'player',
}: MahjongFloatingScoreProps) {
  const { t } = useTranslation();
  const reduceMotion = useReducedMotion() ?? false;

  const translateY = useSharedValue(0);
  const scale = useSharedValue(0.82);
  const opacity = useSharedValue(0);

  useEffect(() => {
    if (reduceMotion) {
      translateY.value = -8;
      scale.value = 1;
      opacity.value = withSequence(
        withTiming(1, { duration: 120 }),
        withTiming(1, { duration: 3100 }),
        withTiming(0, { duration: 220 }),
      );
      return;
    }

    translateY.value = 0;
    scale.value = 0.78;
    opacity.value = 0;

    scale.value = withSequence(
      withTiming(1.1, { duration: 170, easing: Easing.out(Easing.back(1.6)) }),
      withTiming(1, { duration: 150, easing: Easing.out(Easing.ease) }),
    );
    translateY.value = withTiming(-36, {
      duration: 3200,
      easing: Easing.out(Easing.cubic),
    });
    opacity.value = withSequence(
      withTiming(1, { duration: 160, easing: Easing.out(Easing.ease) }),
      withTiming(1, { duration: 2540 }),
      withTiming(0, { duration: 500, easing: Easing.in(Easing.ease) }),
    );
  }, [eventId, opacity, reduceMotion, scale, translateY]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: translateY.value }, { scale: scale.value }],
  }));

  const bonusParts: string[] = [];
  if (breakdown.revealBonus > 0) {
    bonusParts.push(t('mahjong.scoring.revealBonus', { pts: breakdown.revealBonus }));
  }
  if (breakdown.unlockBonus > 0) {
    bonusParts.push(t('mahjong.scoring.unlockBonus', { pts: breakdown.unlockBonus }));
  }
  if (breakdown.finalPairBonus > 0) {
    bonusParts.push(t('mahjong.scoring.finalBonus', { pts: breakdown.finalPairBonus }));
  }

  const hasBoardCoords = typeof x === 'number' && typeof y === 'number';
  const boardAlign =
    hasBoardCoords && typeof boardWidth === 'number' && boardWidth > 0
      ? x < boardWidth * 0.34
        ? 'flex-start'
        : x > boardWidth * 0.66
          ? 'flex-end'
          : 'center'
      : 'center';

  const pill = (
    <Animated.View
      pointerEvents="none"
      accessible={false}
      style={[
        styles.container,
        hasBoardCoords
          ? styles.boardPill
          : styles.spiritAnchor,
        tone === 'spirit' ? styles.spiritBg : styles.playerBg,
        animStyle,
      ]}
    >
      <Text style={[styles.totalText, tone === 'spirit' && styles.spiritTotalText]}>
        +{breakdown.total}
      </Text>
      {bonusParts.length > 0 ? (
        <Text style={styles.breakdownText} numberOfLines={2}>
          {bonusParts.join(' · ')}
        </Text>
      ) : null}
    </Animated.View>
  );

  if (hasBoardCoords) {
    return (
      <View
        pointerEvents="none"
        accessible={false}
        style={[
          styles.boardRow,
          { top: Math.max(4, y - 18), alignItems: boardAlign },
        ]}
      >
        {pill}
      </View>
    );
  }

  return pill;
});

const styles = StyleSheet.create({
  boardRow: {
    position: 'absolute',
    left: 8,
    right: 8,
    zIndex: 1200,
  },
  boardPill: {
    position: 'relative',
    maxWidth: '100%',
  },
  container: {
    position: 'absolute',
    zIndex: 1200,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
    borderWidth: 1.25,
    alignItems: 'center',
    shadowColor: '#02070F',
    shadowOpacity: 0.65,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 8,
  },
  playerBg: {
    backgroundColor: 'rgba(20, 26, 22, 0.94)',
    borderColor: '#F7D08A',
  },
  spiritBg: {
    backgroundColor: 'rgba(12, 34, 30, 0.94)',
    borderColor: '#7ADEC2',
  },
  spiritAnchor: {
    right: 10,
    top: -6,
  },
  totalText: {
    fontFamily: fonts.serif,
    fontSize: 16,
    fontWeight: '800',
    color: '#FBE0A3',
  },
  spiritTotalText: {
    color: '#9CF4DA',
  },
  breakdownText: {
    fontFamily: fonts.sans,
    fontSize: 9.5,
    fontWeight: '700',
    color: '#EAF7F0',
    textAlign: 'center',
  },
});
