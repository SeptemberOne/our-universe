import { memo, useEffect, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';

import { createGardenParticles, type GardenParticle } from './gardenParticleField';

export interface DreamGardenParticlesProps {
  readonly width?: number;
  readonly height?: number;
  readonly isActive: boolean;
  readonly reduceMotion: boolean;
}

interface GroupedParticleSvgProps {
  readonly particles: readonly GardenParticle[];
  readonly width: number;
  readonly height: number;
}

function GroupedParticleSvg({ particles, width, height }: GroupedParticleSvgProps) {
  return (
    <Svg width={width} height={height} style={StyleSheet.absoluteFill} pointerEvents="none">
      {particles.map((p, index) => {
        const cx = p.x * width;
        const cy = p.y * height;
        return (
          <Circle
            key={index}
            cx={cx}
            cy={cy}
            r={p.glowRadius}
            fill={p.color}
            fillOpacity={p.baseAlpha * 0.24}
          />
        );
      })}
      {particles.map((p, index) => {
        const cx = p.x * width;
        const cy = p.y * height;
        return (
          <Circle
            key={`c-${index}`}
            cx={cx}
            cy={cy}
            r={p.radius}
            fill={p.color}
            fillOpacity={p.baseAlpha}
          />
        );
      })}
    </Svg>
  );
}

/**
 * Lightweight native Expo Go particle field using only 4 grouped UI-thread Animated layers
 * (~108 fireflies and stardust particles across 3 depth layers) instead of per-particle views.
 */
export const DreamGardenParticles = memo(function DreamGardenParticles({
  width = 0,
  height = 0,
  isActive,
  reduceMotion,
}: DreamGardenParticlesProps) {
  const groups = useMemo(() => {
    const all = createGardenParticles(108);
    return {
      farRise: all.filter((p) => p.depth === 'far'),
      midRise: all.filter((p) => p.depth === 'mid' && p.motionMode === 'rise'),
      midWander: all.filter((p) => p.depth === 'mid' && p.motionMode === 'wander'),
      nearWander: all.filter((p) => p.depth === 'near'),
    };
  }, []);

  const farY = useSharedValue(0);
  const farAlpha = useSharedValue(0.85);
  const midRiseY = useSharedValue(0);
  const midRiseX = useSharedValue(0);
  const midWanderX = useSharedValue(0);
  const midWanderAlpha = useSharedValue(0.9);
  const nearX = useSharedValue(0);
  const nearY = useSharedValue(0);

  useEffect(() => {
    if (reduceMotion || !isActive) {
      farY.value = 0;
      farAlpha.value = 0.85;
      midRiseY.value = 0;
      midRiseX.value = 0;
      midWanderX.value = 0;
      midWanderAlpha.value = 0.9;
      nearX.value = 0;
      nearY.value = 0;
      return;
    }

    farY.value = withRepeat(
      withSequence(
        withTiming(-16, { duration: 6800, easing: Easing.inOut(Easing.sin) }),
        withTiming(6, { duration: 6800, easing: Easing.inOut(Easing.sin) }),
      ),
      -1,
      true,
    );
    farAlpha.value = withRepeat(
      withSequence(
        withTiming(0.65, { duration: 3600, easing: Easing.inOut(Easing.sin) }),
        withTiming(1, { duration: 3600, easing: Easing.inOut(Easing.sin) }),
      ),
      -1,
      true,
    );
    midRiseY.value = withRepeat(
      withSequence(
        withTiming(-24, { duration: 5400, easing: Easing.inOut(Easing.sin) }),
        withTiming(8, { duration: 5400, easing: Easing.inOut(Easing.sin) }),
      ),
      -1,
      true,
    );
    midRiseX.value = withRepeat(
      withSequence(
        withTiming(10, { duration: 4800, easing: Easing.inOut(Easing.sin) }),
        withTiming(-10, { duration: 4800, easing: Easing.inOut(Easing.sin) }),
      ),
      -1,
      true,
    );
    midWanderX.value = withRepeat(
      withSequence(
        withTiming(-18, { duration: 6000, easing: Easing.inOut(Easing.sin) }),
        withTiming(18, { duration: 6000, easing: Easing.inOut(Easing.sin) }),
      ),
      -1,
      true,
    );
    midWanderAlpha.value = withRepeat(
      withSequence(
        withTiming(0.7, { duration: 3100, easing: Easing.inOut(Easing.sin) }),
        withTiming(1, { duration: 3100, easing: Easing.inOut(Easing.sin) }),
      ),
      -1,
      true,
    );
    nearX.value = withRepeat(
      withSequence(
        withTiming(22, { duration: 5200, easing: Easing.inOut(Easing.sin) }),
        withTiming(-16, { duration: 5200, easing: Easing.inOut(Easing.sin) }),
      ),
      -1,
      true,
    );
    nearY.value = withRepeat(
      withSequence(
        withTiming(-18, { duration: 4600, easing: Easing.inOut(Easing.sin) }),
        withTiming(12, { duration: 4600, easing: Easing.inOut(Easing.sin) }),
      ),
      -1,
      true,
    );
  }, [
    farAlpha,
    farY,
    isActive,
    midRiseX,
    midRiseY,
    midWanderAlpha,
    midWanderX,
    nearX,
    nearY,
    reduceMotion,
  ]);

  const farStyle = useAnimatedStyle(() => ({
    opacity: farAlpha.value,
    transform: [{ translateY: farY.value }],
  }));
  const midRiseStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: midRiseX.value }, { translateY: midRiseY.value }],
  }));
  const midWanderStyle = useAnimatedStyle(() => ({
    opacity: midWanderAlpha.value,
    transform: [{ translateX: midWanderX.value }],
  }));
  const nearStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: nearX.value }, { translateY: nearY.value }],
  }));

  if (width <= 0 || height <= 0) {
    return null;
  }

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" accessible={false}>
      <Animated.View style={[StyleSheet.absoluteFill, farStyle]} pointerEvents="none">
        <GroupedParticleSvg particles={groups.farRise} width={width} height={height} />
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, midRiseStyle]} pointerEvents="none">
        <GroupedParticleSvg particles={groups.midRise} width={width} height={height} />
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, midWanderStyle]} pointerEvents="none">
        <GroupedParticleSvg particles={groups.midWander} width={width} height={height} />
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, nearStyle]} pointerEvents="none">
        <GroupedParticleSvg particles={groups.nearWander} width={width} height={height} />
      </Animated.View>
    </View>
  );
});
