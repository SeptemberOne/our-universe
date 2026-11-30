import { LinearGradient } from 'expo-linear-gradient';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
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

import { colors } from '@/theme/tokens';

interface StarSpec {
  readonly id: string;
  readonly topPercent: `${number}%`;
  readonly leftPercent: `${number}%`;
  readonly size: number;
  readonly baseOpacity: number;
  readonly durationMs: number;
  readonly delayMs: number;
  readonly tint: string;
}

const STARS: readonly StarSpec[] = [
  { id: 's1', topPercent: '6%', leftPercent: '12%', size: 2.5, baseOpacity: 0.72, durationMs: 3200, delayMs: 0, tint: colors.text.primary },
  { id: 's2', topPercent: '9%', leftPercent: '82%', size: 3, baseOpacity: 0.85, durationMs: 3800, delayMs: 400, tint: colors.accent.starlight },
  { id: 's3', topPercent: '14%', leftPercent: '46%', size: 2, baseOpacity: 0.52, durationMs: 2900, delayMs: 900, tint: colors.accent.lavender },
  { id: 's4', topPercent: '19%', leftPercent: '90%', size: 2, baseOpacity: 0.5, durationMs: 3400, delayMs: 300, tint: colors.text.primary },
  { id: 's5', topPercent: '25%', leftPercent: '20%', size: 2.5, baseOpacity: 0.75, durationMs: 4100, delayMs: 650, tint: colors.accent.rose },
  { id: 's6', topPercent: '31%', leftPercent: '69%', size: 2, baseOpacity: 0.6, durationMs: 3100, delayMs: 1100, tint: colors.text.primary },
  { id: 's7', topPercent: '39%', leftPercent: '8%', size: 2.5, baseOpacity: 0.48, durationMs: 3700, delayMs: 200, tint: colors.accent.lavender },
  { id: 's8', topPercent: '46%', leftPercent: '92%', size: 2.5, baseOpacity: 0.68, durationMs: 3500, delayMs: 800, tint: colors.accent.starlight },
  { id: 's9', topPercent: '56%', leftPercent: '16%', size: 2, baseOpacity: 0.44, durationMs: 4300, delayMs: 500, tint: colors.text.primary },
  { id: 's10', topPercent: '66%', leftPercent: '85%', size: 2.5, baseOpacity: 0.54, durationMs: 3600, delayMs: 1200, tint: colors.accent.sky },
  { id: 's11', topPercent: '76%', leftPercent: '26%', size: 2, baseOpacity: 0.5, durationMs: 3900, delayMs: 700, tint: colors.accent.starlight },
  { id: 's12', topPercent: '86%', leftPercent: '74%', size: 2.5, baseOpacity: 0.58, durationMs: 4000, delayMs: 150, tint: colors.text.primary },
  { id: 's13', topPercent: '12%', leftPercent: '28%', size: 1.5, baseOpacity: 0.45, durationMs: 3300, delayMs: 1400, tint: colors.accent.starlight },
  { id: 's14', topPercent: '42%', leftPercent: '54%', size: 1.5, baseOpacity: 0.35, durationMs: 4400, delayMs: 600, tint: colors.accent.lavender },
] as const;

function TwinklingStar({ star, reduceMotion }: { readonly star: StarSpec; readonly reduceMotion: boolean }) {
  const opacity = useSharedValue(star.baseOpacity);

  useEffect(() => {
    if (reduceMotion) {
      opacity.value = star.baseOpacity;
      return;
    }

    opacity.value = withDelay(
      star.delayMs,
      withRepeat(
        withSequence(
          withTiming(star.baseOpacity * 0.25, {
            duration: star.durationMs,
            easing: Easing.inOut(Easing.sin),
          }),
          withTiming(star.baseOpacity, {
            duration: star.durationMs,
            easing: Easing.inOut(Easing.sin),
          }),
        ),
        -1,
        false,
      ),
    );
  }, [opacity, reduceMotion, star.baseOpacity, star.delayMs, star.durationMs]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  return (
    <Animated.View
      style={[
        styles.star,
        {
          top: star.topPercent,
          left: star.leftPercent,
          width: star.size,
          height: star.size,
          borderRadius: star.size / 2,
          backgroundColor: star.tint,
        },
        animatedStyle,
      ]}
    />
  );
}

export function CelestialBackdrop() {
  const reduceMotion = useReducedMotion() ?? false;

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} accessibilityElementsHidden>
      <LinearGradient
        colors={[
          colors.background.deepSpace,
          colors.background.midnight,
          '#151936',
          colors.background.deepSpace,
        ]}
        locations={[0, 0.32, 0.68, 1]}
        style={StyleSheet.absoluteFill}
      />
      <View style={[styles.nebulaOrb, styles.violetNebula]} />
      <View style={[styles.nebulaOrb, styles.roseNebula]} />
      <View style={[styles.nebulaOrb, styles.goldNebula]} />
      <View style={styles.celestialArc} />
      {STARS.map((star) => (
        <TwinklingStar key={star.id} star={star} reduceMotion={reduceMotion} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  nebulaOrb: {
    position: 'absolute',
    borderRadius: 999,
  },
  violetNebula: {
    width: 340,
    height: 340,
    top: -110,
    right: -100,
    backgroundColor: colors.nebula.violetGlow,
  },
  roseNebula: {
    width: 260,
    height: 260,
    top: 220,
    left: -120,
    backgroundColor: colors.nebula.roseGlow,
  },
  goldNebula: {
    width: 280,
    height: 280,
    bottom: -110,
    right: -80,
    backgroundColor: colors.nebula.goldGlow,
  },
  celestialArc: {
    position: 'absolute',
    top: -180,
    alignSelf: 'center',
    width: 420,
    height: 420,
    borderRadius: 210,
    borderWidth: 1,
    borderColor: 'rgba(185, 169, 242, 0.07)',
  },
  star: {
    position: 'absolute',
  },
});
