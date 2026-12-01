import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Line, Path } from 'react-native-svg';

import { useAmbientMusic } from './AmbientMusicContext';
import { colors, fonts, radius, spacing } from '@/theme/tokens';

const PENDING_HINT_DURATION_MS = 2800;

export function AmbientMusicButton() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion() ?? false;
  const { assetStatus, visualState, toggleMusic } = useAmbientMusic();

  const [showMissingHint, setShowMissingHint] = useState(false);
  const missingHintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const pulseScale = useSharedValue(1);
  const pulseOpacity = useSharedValue(0.82);

  useEffect(() => {
    if (visualState !== 'playing' || reduceMotion) {
      pulseScale.value = 1;
      pulseOpacity.value = visualState === 'playing' ? 1 : 0.72;
      return;
    }

    pulseScale.value = withRepeat(
      withSequence(
        withTiming(1.06, { duration: 1500, easing: Easing.inOut(Easing.sin) }),
        withTiming(1, { duration: 1500, easing: Easing.inOut(Easing.sin) }),
      ),
      -1,
      true,
    );

    pulseOpacity.value = withRepeat(
      withSequence(
        withTiming(0.74, { duration: 1500, easing: Easing.inOut(Easing.sin) }),
        withTiming(1, { duration: 1500, easing: Easing.inOut(Easing.sin) }),
      ),
      -1,
      true,
    );
  }, [pulseOpacity, pulseScale, reduceMotion, visualState]);

  useEffect(() => {
    return () => {
      if (missingHintTimerRef.current !== null) {
        clearTimeout(missingHintTimerRef.current);
      }
    };
  }, []);

  const animatedHaloStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pulseScale.value }],
    opacity: pulseOpacity.value,
  }));

  const handlePress = useCallback(async () => {
    if (missingHintTimerRef.current !== null) {
      clearTimeout(missingHintTimerRef.current);
      missingHintTimerRef.current = null;
    }
    const nextStatus = await toggleMusic();
    if (nextStatus === 'missing') {
      setShowMissingHint(true);
      missingHintTimerRef.current = setTimeout(() => {
        setShowMissingHint(false);
      }, PENDING_HINT_DURATION_MS);
    } else {
      setShowMissingHint(false);
    }
  }, [toggleMusic]);

  const isActive = visualState === 'playing';
  const isPendingTap = visualState === 'pending_tap';

  const accessibilityLabel = isActive
    ? t('ambientMusic.disableLabel')
    : t('ambientMusic.enableLabel');

  const accessibilityHint = isActive
    ? t('ambientMusic.disableHint')
    : isPendingTap
      ? t('ambientMusic.resumeHint')
      : t('ambientMusic.enableHint');

  const noteStrokeColor = isActive
    ? '#F7E7C4'
    : isPendingTap
      ? '#E5DAF9'
      : '#A4A2BF';

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.wrapper,
        {
          top: Math.max(insets.top, 10) + 56,
          right: spacing.md,
        },
      ]}
    >
      <View style={styles.buttonAnchor}>
        {isActive || isPendingTap ? (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.activeHalo,
              isActive ? styles.activeHaloPlaying : styles.activeHaloPending,
              animatedHaloStyle,
            ]}
          />
        ) : null}

        <Pressable
          onPress={() => void handlePress()}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel}
          accessibilityHint={accessibilityHint}
          accessibilityState={{ selected: isActive || isPendingTap }}
          testID="ambient-music-toggle"
          style={({ pressed }) => [
            styles.button,
            isActive
              ? styles.buttonPlaying
              : isPendingTap
                ? styles.buttonPending
                : styles.buttonMuted,
            pressed && styles.buttonPressed,
          ]}
        >
          <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" aria-hidden>
            <Path
              d="M9.5 16.5V6.6C9.5 6.08 9.86 5.63 10.36 5.51L17.9 3.7C18.54 3.55 19.15 4.04 19.15 4.7V14.7"
              stroke={noteStrokeColor}
              strokeWidth={1.85}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <Path
              d="M9.5 9.1L19.15 6.8"
              stroke={noteStrokeColor}
              strokeWidth={1.65}
              strokeLinecap="round"
            />
            <Circle
              cx={7.2}
              cy={17.3}
              r={2.55}
              fill={isActive ? noteStrokeColor : 'none'}
              fillOpacity={isActive ? 0.28 : 0}
              stroke={noteStrokeColor}
              strokeWidth={1.85}
            />
            <Circle
              cx={16.85}
              cy={15.5}
              r={2.55}
              fill={isActive ? noteStrokeColor : 'none'}
              fillOpacity={isActive ? 0.28 : 0}
              stroke={noteStrokeColor}
              strokeWidth={1.85}
            />
            {!isActive ? (
              <Line
                x1={4.2}
                y1={4.4}
                x2={19.8}
                y2={20}
                stroke={isPendingTap ? colors.accent.starlight : '#C8C5DF'}
                strokeWidth={1.9}
                strokeLinecap="round"
              />
            ) : null}
          </Svg>

          <View
            style={[
              styles.stateDot,
              isActive
                ? styles.stateDotPlaying
                : isPendingTap
                  ? styles.stateDotPending
                  : styles.stateDotMuted,
            ]}
          />
        </Pressable>
      </View>

      {showMissingHint && assetStatus === 'missing' ? (
        <View style={styles.hintPill} pointerEvents="none">
          <Text style={styles.hintText}>{t('ambientMusic.assetPendingHint')}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    zIndex: 60,
    alignItems: 'flex-end',
    gap: 6,
  },
  buttonAnchor: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeHalo: {
    position: 'absolute',
    width: 42,
    height: 42,
    borderRadius: 21,
  },
  activeHaloPlaying: {
    backgroundColor: 'rgba(232, 214, 174, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(232, 214, 174, 0.34)',
  },
  activeHaloPending: {
    backgroundColor: 'rgba(185, 169, 242, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(232, 214, 174, 0.28)',
  },
  button: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    ...(Platform.OS === 'web'
      ? ({
          backdropFilter: 'blur(12px)',
          cursor: 'pointer',
          transitionProperty: 'transform, background-color, border-color, box-shadow',
          transitionDuration: '180ms',
        } as Record<string, unknown>)
      : null),
  },
  buttonPlaying: {
    backgroundColor: 'rgba(22, 28, 56, 0.82)',
    borderColor: 'rgba(232, 214, 174, 0.56)',
    shadowColor: '#E8D6AE',
    shadowOpacity: 0.28,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  buttonPending: {
    backgroundColor: 'rgba(18, 22, 46, 0.78)',
    borderColor: 'rgba(232, 214, 174, 0.4)',
  },
  buttonMuted: {
    backgroundColor: 'rgba(13, 17, 36, 0.68)',
    borderColor: 'rgba(185, 169, 242, 0.22)',
  },
  buttonPressed: {
    transform: [{ scale: 0.94 }],
    opacity: 0.88,
  },
  stateDot: {
    position: 'absolute',
    right: 3,
    bottom: 3,
    width: 6,
    height: 6,
    borderRadius: 3,
    borderWidth: 1,
    borderColor: 'rgba(9, 11, 24, 0.9)',
  },
  stateDotPlaying: {
    backgroundColor: '#F3D89B',
  },
  stateDotPending: {
    backgroundColor: 'rgba(232, 214, 174, 0.65)',
  },
  stateDotMuted: {
    backgroundColor: 'rgba(146, 148, 173, 0.55)',
  },
  hintPill: {
    maxWidth: 210,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 5,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(13, 16, 34, 0.9)',
    borderWidth: 1,
    borderColor: 'rgba(232, 214, 174, 0.3)',
  },
  hintText: {
    fontFamily: fonts.sans,
    fontSize: 11,
    lineHeight: 14,
    color: colors.text.accent,
    textAlign: 'right',
  },
});
