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

const CHINESE_GARDEN_BG = require('../../../assets/images/mahjong/chinese-garden-bg.jpg') as number;

interface LanternFirefly {
  readonly id: string;
  readonly leftPct: number;
  readonly topPct: number;
  readonly size: number;
  readonly delayMs: number;
  readonly durationMs: number;
  readonly color: string;
}

const GARDEN_FIREFLIES: readonly LanternFirefly[] = [
  { id: 'mj-ff-1', leftPct: 8, topPct: 24, size: 5, delayMs: 0, durationMs: 3800, color: '#FFD98E' },
  { id: 'mj-ff-2', leftPct: 90, topPct: 20, size: 6, delayMs: 600, durationMs: 4200, color: '#FFE59A' },
  { id: 'mj-ff-3', leftPct: 14, topPct: 76, size: 6, delayMs: 400, durationMs: 3500, color: '#A5F0D2' },
  { id: 'mj-ff-4', leftPct: 86, topPct: 74, size: 5, delayMs: 1100, durationMs: 4000, color: '#FFE194' },
  { id: 'mj-ff-5', leftPct: 26, topPct: 12, size: 4, delayMs: 850, durationMs: 3400, color: '#D3C2FF' },
  { id: 'mj-ff-6', leftPct: 74, topPct: 14, size: 5, delayMs: 250, durationMs: 3700, color: '#FFE194' },
];

const GardenFirefly = memo(function GardenFirefly({
  spec,
  reduceMotion,
}: {
  readonly spec: LanternFirefly;
  readonly reduceMotion: boolean;
}) {
  const pulse = useSharedValue(0.35);
  const driftY = useSharedValue(0);

  useEffect(() => {
    if (reduceMotion) {
      pulse.value = 0.5;
      driftY.value = 0;
      return;
    }

    pulse.value = withDelay(
      spec.delayMs,
      withRepeat(
        withSequence(
          withTiming(0.9, { duration: spec.durationMs * 0.5, easing: Easing.inOut(Easing.sin) }),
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
          withTiming(-8, { duration: spec.durationMs, easing: Easing.inOut(Easing.sin) }),
          withTiming(5, { duration: spec.durationMs, easing: Easing.inOut(Easing.sin) }),
        ),
        -1,
        true,
      ),
    );
  }, [driftY, pulse, reduceMotion, spec.delayMs, spec.durationMs]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: pulse.value,
    transform: [{ translateY: driftY.value }],
  }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.fireflyHalo,
        animStyle,
        {
          left: `${spec.leftPct}%`,
          top: `${spec.topPct}%`,
          width: spec.size * 2.4,
          height: spec.size * 2.4,
          borderRadius: spec.size * 1.2,
          backgroundColor: spec.color,
        },
      ]}
    >
      <View
        style={{
          width: spec.size,
          height: spec.size,
          borderRadius: spec.size / 2,
          backgroundColor: '#FFFDF5',
        }}
      />
    </Animated.View>
  );
});

/**
 * Twilight traditional Chinese garden backdrop for Enchanted Mahjong.
 */
export const MahjongGardenBackdrop = memo(function MahjongGardenBackdrop() {
  const reduceMotion = useReducedMotion() ?? false;

  return (
    <View style={styles.root} pointerEvents="none" accessible={false} accessibilityElementsHidden>
      <Image
        source={CHINESE_GARDEN_BG}
        resizeMode="cover"
        fadeDuration={0}
        style={StyleSheet.absoluteFill}
      />

      <LinearGradient
        colors={[
          'rgba(8, 15, 32, 0.52)',
          'rgba(10, 28, 30, 0.30)',
          'rgba(22, 16, 42, 0.38)',
          'rgba(6, 11, 22, 0.72)',
        ]}
        locations={[0, 0.35, 0.7, 1]}
        start={{ x: 0.15, y: 0 }}
        end={{ x: 0.85, y: 1 }}
        style={StyleSheet.absoluteFill}
      />

      {GARDEN_FIREFLIES.map((spec) => (
        <GardenFirefly key={spec.id} spec={spec} reduceMotion={reduceMotion} />
      ))}
    </View>
  );
});

const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#091222',
  },
  fireflyHalo: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#FFE59A',
    shadowOpacity: 0.85,
    shadowRadius: 7,
    shadowOffset: { width: 0, height: 0 },
  },
});
