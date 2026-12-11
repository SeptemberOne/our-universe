import { memo, useEffect, useId } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, Path, RadialGradient, Stop } from 'react-native-svg';

import type { LittleLoveGestureId } from './types';

export interface LittleLoveAnimationProps {
  readonly gestureId: LittleLoveGestureId;
  readonly size?: number;
  readonly isActive?: boolean;
}

function useCycle(durationMs: number, enabled: boolean) {
  const progress = useSharedValue(0);
  useEffect(() => {
    if (!enabled) {
      cancelAnimation(progress);
      progress.value = 0.45;
      return;
    }
    progress.value = 0;
    progress.value = withRepeat(
      withTiming(1, { duration: durationMs, easing: Easing.inOut(Easing.sin) }),
      -1,
      false,
    );
    return () => cancelAnimation(progress);
  }, [durationMs, enabled, progress]);
  return progress;
}

function usePulse(durationMs: number, enabled: boolean) {
  const wave = useSharedValue(0.2);
  useEffect(() => {
    if (!enabled) {
      cancelAnimation(wave);
      wave.value = 0.5;
      return;
    }
    wave.value = 0;
    wave.value = withRepeat(
      withSequence(
        withTiming(1, { duration: durationMs, easing: Easing.inOut(Easing.sin) }),
        withTiming(0, { duration: durationMs, easing: Easing.inOut(Easing.sin) }),
      ),
      -1,
      false,
    );
    return () => cancelAnimation(wave);
  }, [durationMs, enabled, wave]);
  return wave;
}

export const LittleLoveAnimation = memo(function LittleLoveAnimation({
  gestureId,
  size = 132,
  isActive = true,
}: LittleLoveAnimationProps) {
  const uid = useId();
  const reduceMotion = useReducedMotion() ?? false;
  const animate = isActive && !reduceMotion;

  const cycle = useCycle(2400, animate);
  const pulse = usePulse(1300, animate);

  // 1. Thinking of You: glowing heart floats upward and fades into stars
  const floatHeartStyle = useAnimatedStyle(() => {
    const p = cycle.value;
    const opacity = p < 0.15 ? p / 0.15 : p > 0.78 ? (1 - p) / 0.22 : 1;
    return {
      opacity,
      transform: [{ translateY: 14 - p * 34 }, { scale: 0.9 + pulse.value * 0.14 }],
    };
  });

  // 2. Sending a Kiss: small kiss symbols and hearts travel upwards
  const kiss1Style = useAnimatedStyle(() => {
    const p = cycle.value;
    return {
      opacity: p < 0.2 ? p / 0.2 : 1 - p,
      transform: [{ translateY: 16 - p * 38 }, { translateX: -18 + Math.sin(p * 6) * 5 }],
    };
  });
  const kiss2Style = useAnimatedStyle(() => {
    const p = (cycle.value + 0.45) % 1;
    return {
      opacity: p < 0.2 ? p / 0.2 : 1 - p,
      transform: [{ translateY: 16 - p * 38 }, { translateX: 18 + Math.cos(p * 6) * 5 }],
    };
  });

  // 3. Need a Hug: two animated arms/hearts gently embrace
  const leftEmbraceStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: -18 + pulse.value * 14 },
      { rotate: `${-10 + pulse.value * 10}deg` },
    ],
  }));
  const rightEmbraceStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: 18 - pulse.value * 14 },
      { rotate: `${10 - pulse.value * 10}deg` },
    ],
  }));

  // 4. Goodnight: crescent moon rises with twinkling stars
  const moonStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: 6 - pulse.value * 8 }, { rotate: `${-6 + pulse.value * 6}deg` }],
  }));
  const starTwinkleStyle = useAnimatedStyle(() => ({
    opacity: 0.35 + pulse.value * 0.65,
    transform: [{ scale: 0.85 + pulse.value * 0.25 }],
  }));

  // 5. A Little Surprise: golden particles burst outward
  const burstStyle = useAnimatedStyle(() => {
    const p = cycle.value;
    const opacity = p < 0.18 ? p / 0.18 : 1 - p;
    return {
      opacity,
      transform: [{ scale: 0.45 + p * 0.85 }, { rotate: `${p * 45}deg` }],
    };
  });

  // 6. I Miss You: glowing heart travels across a starry background
  const travelHeartStyle = useAnimatedStyle(() => {
    const p = cycle.value;
    const x = -34 + p * 68;
    const y = -Math.sin(p * Math.PI) * 16;
    const opacity = p < 0.15 ? p / 0.15 : p > 0.85 ? (1 - p) / 0.15 : 1;
    return {
      opacity,
      transform: [{ translateX: x }, { translateY: y }],
    };
  });

  // 7. I'm Proud of You: golden star expands and shines
  const expandStarStyle = useAnimatedStyle(() => ({
    transform: [{ scale: 0.82 + pulse.value * 0.34 }, { rotate: `${pulse.value * 12}deg` }],
  }));

  // 8. You Make Me Smile: warm glowing sunrise with sparkling particles
  const sunriseStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: 10 - pulse.value * 14 }, { scale: 0.94 + pulse.value * 0.1 }],
  }));

  // 9. I'm Here for You: two hands/hearts form an embrace
  const holdLeftStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: -12 + pulse.value * 10 }],
  }));
  const holdRightStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: 12 - pulse.value * 10 }],
  }));

  // 10. Can't Wait to See You: two hearts move towards each other and join
  const joinLeftStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: -24 + pulse.value * 21 }, { scale: 0.92 + pulse.value * 0.12 }],
  }));
  const joinRightStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: 24 - pulse.value * 21 }, { scale: 0.92 + pulse.value * 0.12 }],
  }));

  const glowPalette: Readonly<Record<LittleLoveGestureId, string>> = {
    thinking_of_you: '#FF7B9C',
    sending_a_kiss: '#F472B6',
    need_a_hug: '#F7B267',
    goodnight: '#B8A9FF',
    little_surprise: '#F7D08A',
    i_miss_you: '#9ED2FF',
    proud_of_you: '#FDE047',
    you_make_me_smile: '#FB923C',
    im_here_for_you: '#6EE7B7',
    cant_wait_to_see_you: '#E879F9',
  };
  const glowColor = glowPalette[gestureId];

  return (
    <View style={[styles.stage, { width: size, height: size }]}>
      <Svg width={size} height={size} viewBox="0 0 120 120" style={StyleSheet.absoluteFill}>
        <Defs>
          <RadialGradient id={`llGlow-${uid}`} cx="50%" cy="50%" r="48%">
            <Stop offset="0%" stopColor={glowColor} stopOpacity="0.45" />
            <Stop offset="100%" stopColor={glowColor} stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Circle cx="60" cy="60" r="54" fill={`url(#llGlow-${uid})`} />
        <Circle cx="24" cy="28" r="1.4" fill="#FDE68A" fillOpacity="0.8" />
        <Circle cx="94" cy="26" r="1.6" fill="#E0E7FF" fillOpacity="0.8" />
        <Circle cx="20" cy="86" r="1.2" fill="#E0E7FF" fillOpacity="0.7" />
        <Circle cx="98" cy="84" r="1.4" fill="#FDE68A" fillOpacity="0.8" />
      </Svg>

      {gestureId === 'thinking_of_you' && (
        <>
          <Animated.View style={[styles.centered, starTwinkleStyle]}>
            <Text style={styles.starBurstText}>✦ ✧ ✦</Text>
          </Animated.View>
          <Animated.View style={[styles.centered, floatHeartStyle]}>
            <Text style={styles.heroEmoji}>❤️</Text>
          </Animated.View>
        </>
      )}

      {gestureId === 'sending_a_kiss' && (
        <>
          <Animated.View style={[styles.centered, kiss1Style]}>
            <Text style={styles.subEmoji}>💋</Text>
          </Animated.View>
          <Animated.View style={[styles.centered, kiss2Style]}>
            <Text style={styles.subEmoji}>💖</Text>
          </Animated.View>
          <Animated.View style={[styles.centered, starTwinkleStyle]}>
            <Text style={styles.heroEmoji}>😘</Text>
          </Animated.View>
        </>
      )}

      {gestureId === 'need_a_hug' && (
        <>
          <Animated.View style={[styles.centered, leftEmbraceStyle]}>
            <Text style={styles.embraceEmoji}>🩷</Text>
          </Animated.View>
          <Animated.View style={[styles.centered, rightEmbraceStyle]}>
            <Text style={styles.embraceEmoji}>💛</Text>
          </Animated.View>
          <View style={styles.centered}>
            <Text style={styles.heroEmoji}>🤗</Text>
          </View>
        </>
      )}

      {gestureId === 'goodnight' && (
        <>
          <Animated.View style={[styles.centered, starTwinkleStyle]}>
            <Text style={styles.starOrbitText}>✦   ★   ✧</Text>
          </Animated.View>
          <Animated.View style={[styles.centered, moonStyle]}>
            <Text style={styles.heroEmoji}>🌙</Text>
          </Animated.View>
        </>
      )}

      {gestureId === 'little_surprise' && (
        <>
          <Animated.View style={[styles.centered, burstStyle]}>
            <Svg width={size} height={size} viewBox="0 0 120 120">
              {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => {
                const rad = (deg * Math.PI) / 180;
                const cx = 60 + Math.cos(rad) * 34;
                const cy = 60 + Math.sin(rad) * 34;
                return <Circle key={deg} cx={cx} cy={cy} r="3.2" fill="#FDE68A" />;
              })}
            </Svg>
          </Animated.View>
          <Animated.View style={[styles.centered, starTwinkleStyle]}>
            <Text style={styles.heroEmoji}>✨</Text>
          </Animated.View>
        </>
      )}

      {gestureId === 'i_miss_you' && (
        <>
          <Animated.View style={[styles.centered, travelHeartStyle]}>
            <Text style={styles.subEmoji}>💗</Text>
          </Animated.View>
          <View style={styles.centered}>
            <Text style={styles.heroEmoji}>🥺</Text>
          </View>
        </>
      )}

      {gestureId === 'proud_of_you' && (
        <>
          <Animated.View style={[styles.centered, expandStarStyle]}>
            <Text style={styles.heroEmoji}>🌟</Text>
          </Animated.View>
        </>
      )}

      {gestureId === 'you_make_me_smile' && (
        <>
          <Animated.View style={[styles.centered, sunriseStyle]}>
            <Svg width={size} height={size} viewBox="0 0 120 120">
              <Path
                d="M28 76 A32 32 0 0 1 92 76 Z"
                fill="#FDBA74"
                fillOpacity="0.45"
                stroke="#FDE68A"
                strokeWidth="1.5"
              />
            </Svg>
          </Animated.View>
          <Animated.View style={[styles.centered, starTwinkleStyle]}>
            <Text style={styles.heroEmoji}>😊</Text>
          </Animated.View>
        </>
      )}

      {gestureId === 'im_here_for_you' && (
        <>
          <Animated.View style={[styles.centered, holdLeftStyle]}>
            <Text style={styles.subEmoji}>🤍</Text>
          </Animated.View>
          <Animated.View style={[styles.centered, holdRightStyle]}>
            <Text style={styles.subEmoji}>💚</Text>
          </Animated.View>
          <View style={styles.centered}>
            <Text style={styles.heroEmoji}>🫶</Text>
          </View>
        </>
      )}

      {gestureId === 'cant_wait_to_see_you' && (
        <>
          <Animated.View style={[styles.centered, joinLeftStyle]}>
            <Text style={styles.embraceEmoji}>💗</Text>
          </Animated.View>
          <Animated.View style={[styles.centered, joinRightStyle]}>
            <Text style={styles.embraceEmoji}>💜</Text>
          </Animated.View>
          <Animated.View style={[styles.centered, starTwinkleStyle]}>
            <Text style={styles.heroEmoji}>💞</Text>
          </Animated.View>
        </>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  stage: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    overflow: 'visible',
  },
  centered: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroEmoji: {
    fontSize: 44,
  },
  subEmoji: {
    fontSize: 22,
  },
  embraceEmoji: {
    fontSize: 26,
  },
  starBurstText: {
    fontSize: 18,
    color: '#FDE68A',
    marginTop: -54,
  },
  starOrbitText: {
    fontSize: 15,
    color: '#E0E7FF',
    marginTop: -46,
  },
});
