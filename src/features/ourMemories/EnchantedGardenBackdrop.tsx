import { LinearGradient } from 'expo-linear-gradient';
import { memo, useEffect } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

const ENCHANTED_GARDEN_IMAGE = require('../../../assets/images/our-memories/enchanted-garden-bg.jpg') as number;

interface FireflySpec {
  readonly id: string;
  readonly leftPct: number;
  readonly topPct: number;
  readonly size: number;
  readonly delayMs: number;
  readonly durationMs: number;
  readonly color: string;
}

const FIREFLIES: readonly FireflySpec[] = [
  { id: 'ff-1', leftPct: 7, topPct: 18, size: 6, delayMs: 0, durationMs: 3600, color: '#FFE08A' },
  { id: 'ff-2', leftPct: 91, topPct: 22, size: 5, delayMs: 700, durationMs: 4200, color: '#D7F3FF' },
  { id: 'ff-3', leftPct: 12, topPct: 74, size: 7, delayMs: 400, durationMs: 3900, color: '#FFD875' },
  { id: 'ff-4', leftPct: 87, topPct: 78, size: 6, delayMs: 1100, durationMs: 4400, color: '#FFE69D' },
  { id: 'ff-5', leftPct: 22, topPct: 12, size: 4, delayMs: 900, durationMs: 3300, color: '#C8B8FF' },
  { id: 'ff-6', leftPct: 78, topPct: 11, size: 5, delayMs: 300, durationMs: 3800, color: '#FFE291' },
  { id: 'ff-7', leftPct: 5, topPct: 48, size: 5, delayMs: 1500, durationMs: 4100, color: '#B4F0DC' },
  { id: 'ff-8', leftPct: 94, topPct: 52, size: 6, delayMs: 600, durationMs: 3700, color: '#FFE08A' },
];

const GlowingFirefly = memo(function GlowingFirefly({
  spec,
  reduceMotion,
}: {
  readonly spec: FireflySpec;
  readonly reduceMotion: boolean;
}) {
  const pulse = useSharedValue(0.35);
  const driftY = useSharedValue(0);

  useEffect(() => {
    if (reduceMotion) {
      pulse.value = 0.55;
      driftY.value = 0;
      return;
    }

    pulse.value = withDelay(
      spec.delayMs,
      withRepeat(
        withSequence(
          withTiming(0.95, { duration: spec.durationMs * 0.5, easing: Easing.inOut(Easing.sin) }),
          withTiming(0.25, { duration: spec.durationMs * 0.5, easing: Easing.inOut(Easing.sin) }),
        ),
        -1,
        false,
      ),
    );

    driftY.value = withDelay(
      spec.delayMs,
      withRepeat(
        withSequence(
          withTiming(-9, { duration: spec.durationMs, easing: Easing.inOut(Easing.sin) }),
          withTiming(6, { duration: spec.durationMs, easing: Easing.inOut(Easing.sin) }),
        ),
        -1,
        true,
      ),
    );
  }, [driftY, pulse, reduceMotion, spec.delayMs, spec.durationMs]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: pulse.value,
    transform: [{ translateY: driftY.value }],
  }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.fireflyHalo,
        animatedStyle,
        {
          left: `${spec.leftPct}%`,
          top: `${spec.topPct}%`,
          width: spec.size * 2.6,
          height: spec.size * 2.6,
          borderRadius: spec.size * 1.3,
          backgroundColor: spec.color,
        },
      ]}
    >
      <View
        style={{
          width: spec.size,
          height: spec.size,
          borderRadius: spec.size / 2,
          backgroundColor: '#FFFDF2',
        }}
      />
    </Animated.View>
  );
});

/**
 * Enchanted twilight fairytale garden surrounding the open storybook.
 * Pairs hand-painted midnight/emerald/violet foliage artwork with soft moonlight
 * atmospheric depth and gentle glowing fireflies.
 */
export const EnchantedGardenBackdrop = memo(function EnchantedGardenBackdrop() {
  const reduceMotion = useReducedMotion() ?? false;

  return (
    <View style={styles.root} pointerEvents="none" accessible={false} accessibilityElementsHidden>
      <Image
        source={ENCHANTED_GARDEN_IMAGE}
        resizeMode="cover"
        fadeDuration={0}
        style={StyleSheet.absoluteFill}
      />

      {/* Deep midnight/emerald/violet twilight depth veil */}
      <LinearGradient
        colors={[
          'rgba(10, 16, 36, 0.54)',
          'rgba(12, 28, 34, 0.24)',
          'rgba(22, 16, 44, 0.32)',
          'rgba(7, 11, 24, 0.68)',
        ]}
        locations={[0, 0.34, 0.72, 1]}
        start={{ x: 0.15, y: 0 }}
        end={{ x: 0.85, y: 1 }}
        style={StyleSheet.absoluteFill}
      />

      {/* Soft moonlight shaft filtering gently from above */}
      <LinearGradient
        colors={['rgba(182, 206, 255, 0.14)', 'rgba(148, 178, 242, 0.04)', 'rgba(10, 14, 28, 0)']}
        locations={[0, 0.42, 1]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 0.78 }}
        style={StyleSheet.absoluteFill}
      />

      {FIREFLIES.map((spec) => (
        <GlowingFirefly key={spec.id} spec={spec} reduceMotion={reduceMotion} />
      ))}
    </View>
  );
});

const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#0B1120',
  },
  fireflyHalo: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#FFE59A',
    shadowOpacity: 0.85,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 0 },
  },
});
