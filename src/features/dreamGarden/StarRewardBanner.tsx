import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { triggerHaptic } from '@/lib/haptics';
import { colors, radius, spacing, typography } from '@/theme/tokens';

import type { DreamGardenErrorKey, StarRewardClaimOutcome } from './types';

export type StarRewardBannerState =
  | { readonly status: 'idle' }
  | { readonly status: 'claiming' }
  | { readonly status: 'claimed'; readonly outcome: StarRewardClaimOutcome }
  | { readonly status: 'error'; readonly errorKey: DreamGardenErrorKey };

export interface StarRewardBannerProps {
  readonly state: StarRewardBannerState;
}

export function StarRewardBanner({ state }: StarRewardBannerProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const [reduceMotion, setReduceMotion] = useState(false);
  const pulse = useSharedValue(1);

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
    if (state.status === 'claimed' && state.outcome.awarded) {
      triggerHaptic('success');
      if (!reduceMotion) {
        pulse.value = withSequence(
          withTiming(1.05, { duration: 220 }),
          withTiming(1, { duration: 240 }),
        );
      }
    }
  }, [pulse, reduceMotion, state]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pulse.value }],
  }));

  if (state.status === 'idle') {
    return null;
  }

  if (state.status === 'claiming') {
    return (
      <View style={styles.pill} accessibilityLiveRegion="polite">
        <ActivityIndicator size="small" color={colors.accent.starlight} />
        <Text style={styles.subtleText}>{t('dreamGarden.rewards.claiming')}</Text>
      </View>
    );
  }

  if (state.status === 'error') {
    return (
      <View style={[styles.pill, styles.errorPill]} accessibilityLiveRegion="polite">
        <Text style={styles.errorText}>
          {t(`dreamGarden.errors.${state.errorKey}`)}
        </Text>
      </View>
    );
  }

  const { outcome } = state;

  return (
    <Animated.View
      style={[
        styles.banner,
        outcome.awarded ? styles.awardedBanner : styles.alreadyClaimedBanner,
        animatedStyle,
      ]}
      accessibilityLiveRegion="polite"
    >
      <View style={styles.textBlock}>
        <Text style={outcome.awarded ? styles.awardedTitle : styles.alreadyTitle}>
          {outcome.awarded
            ? t('dreamGarden.rewards.earnedTitle', { stars: outcome.starsAwarded })
            : t('dreamGarden.rewards.alreadyClaimedTitle')}
        </Text>
        <Text style={styles.balanceNote}>
          {t('dreamGarden.rewards.sharedBalance', { balance: outcome.starBalance })}
        </Text>
      </View>

      <Pressable
        onPress={() => router.push('/dream-garden')}
        accessibilityRole="button"
        style={({ pressed }) => [styles.gardenLink, pressed && styles.pressed]}
      >
        <Text style={styles.gardenLinkText}>{t('dreamGarden.rewards.openGarden')}</Text>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  pill: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surface.pill,
    borderWidth: 1,
    borderColor: colors.border.subtle,
  },
  errorPill: {
    borderColor: 'rgba(242, 167, 198, 0.35)',
  },
  subtleText: {
    ...typography.caption,
    color: colors.text.secondary,
  },
  errorText: {
    ...typography.caption,
    color: colors.accent.rose,
    textAlign: 'center',
  },
  banner: {
    width: '100%',
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    gap: spacing.sm,
    alignItems: 'center',
  },
  awardedBanner: {
    backgroundColor: 'rgba(247, 208, 138, 0.14)',
    borderColor: colors.border.accent,
  },
  alreadyClaimedBanner: {
    backgroundColor: colors.surface.pill,
    borderColor: colors.border.subtle,
  },
  textBlock: {
    alignItems: 'center',
    gap: 2,
  },
  awardedTitle: {
    ...typography.cardTitle,
    fontSize: 16,
    color: colors.accent.starlight,
    textAlign: 'center',
  },
  alreadyTitle: {
    ...typography.caption,
    color: colors.text.primary,
    fontWeight: '600',
    textAlign: 'center',
  },
  balanceNote: {
    ...typography.caption,
    color: colors.text.secondary,
    textAlign: 'center',
  },
  gardenLink: {
    minHeight: 36,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: colors.surface.pillActive,
    borderWidth: 1,
    borderColor: colors.border.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gardenLinkText: {
    ...typography.caption,
    color: colors.text.accent,
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.78,
  },
});
