import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AccessibilityInfo, StyleSheet, Text } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { colors, radius, spacing, typography } from '@/theme/tokens';

export interface LetterStarRewardToastEvent {
  readonly id: number;
  readonly stars: number;
}

interface LetterStarRewardToastProps {
  readonly event: LetterStarRewardToastEvent | null;
}

export function LetterStarRewardToast({ event }: LetterStarRewardToastProps) {
  const { t } = useTranslation();
  const [reduceMotion, setReduceMotion] = useState(false);
  const opacity = useSharedValue(0);
  const scale = useSharedValue(0.94);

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
    if (!event) {
      opacity.value = 0;
      scale.value = 0.94;
      return;
    }

    if (reduceMotion) {
      opacity.value = 1;
      scale.value = 1;
      return;
    }

    opacity.value = 0;
    scale.value = 0.94;
    opacity.value = withTiming(1, { duration: 240, easing: Easing.out(Easing.cubic) });
    scale.value = withSequence(
      withTiming(1.03, { duration: 220, easing: Easing.out(Easing.cubic) }),
      withTiming(1, { duration: 220, easing: Easing.inOut(Easing.cubic) }),
    );
  }, [event, opacity, reduceMotion, scale]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ scale: scale.value }],
  }));

  if (!event || event.stars <= 0) {
    return null;
  }

  return (
    <Animated.View
      style={[styles.pill, animatedStyle]}
      accessibilityLiveRegion="polite"
      accessibilityRole="text"
    >
      <Text style={styles.starIcon} aria-hidden>
        ★
      </Text>
      <Text style={styles.label}>
        {t('loveLetters.starReward.earned', { stars: event.stars })}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  pill: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
    paddingHorizontal: spacing.md + 2,
    paddingVertical: spacing.xs + 3,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(247, 208, 138, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(247, 208, 138, 0.55)',
  },
  starIcon: {
    fontSize: 13,
    color: colors.accent.starlight,
  },
  label: {
    ...typography.caption,
    color: colors.accent.starlight,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
});
