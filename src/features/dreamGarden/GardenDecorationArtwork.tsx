import { memo, useEffect, useId, useState } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  LinearGradient,
  Path,
  RadialGradient,
  Stop,
} from 'react-native-svg';

import type { GardenDecorationId } from './types';

export interface GardenDecorationArtworkProps {
  readonly decorationId: GardenDecorationId;
  readonly size?: number;
  readonly isActive?: boolean;
}

function useReduceMotion(): boolean {
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (active) {
          setReduceMotion(enabled);
        }
      })
      .catch(() => {});

    const subscription = AccessibilityInfo.addEventListener?.(
      'reduceMotionChanged',
      (enabled) => {
        setReduceMotion(enabled);
      },
    );

    return () => {
      active = false;
      subscription?.remove?.();
    };
  }, []);

  return reduceMotion;
}

/**
 * Shared 0 -> 1 -> 0 smooth periodic oscillator that pauses cleanly when the screen
 * is blurred or reduced motion is enabled.
 */
function useGentleWave(durationMs: number, enabled: boolean, initial = 0) {
  const wave = useSharedValue(initial);

  useEffect(() => {
    if (!enabled) {
      cancelAnimation(wave);
      wave.value = 0.5;
      return;
    }

    wave.value = initial;
    wave.value = withRepeat(
      withSequence(
        withTiming(1, { duration: durationMs, easing: Easing.inOut(Easing.sin) }),
        withTiming(0, { duration: durationMs, easing: Easing.inOut(Easing.sin) }),
      ),
      -1,
      false,
    );

    return () => {
      cancelAnimation(wave);
    };
  }, [durationMs, enabled, initial, wave]);

  return wave;
}

/**
 * Continuous 0 -> 1 looping progress driver (for drifting petals, ripples, shooting stars).
 */
function useLoopCycle(durationMs: number, enabled: boolean) {
  const progress = useSharedValue(0);

  useEffect(() => {
    if (!enabled) {
      cancelAnimation(progress);
      progress.value = 0.35;
      return;
    }

    progress.value = 0;
    progress.value = withRepeat(
      withTiming(1, { duration: durationMs, easing: Easing.linear }),
      -1,
      false,
    );

    return () => {
      cancelAnimation(progress);
    };
  }, [durationMs, enabled, progress]);

  return progress;
}

interface InternalArtProps {
  readonly size: number;
  readonly animate: boolean;
  readonly uid: string;
}

// 1. Small Flower — delicate rose-pink petals, gentle breeze sway + softly glowing golden center
function SmallFlowerArt({ size, animate, uid }: InternalArtProps) {
  const sway = useGentleWave(2400, animate, 0.2);
  const glow = useGentleWave(1900, animate, 0.5);

  const swayStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${(sway.value - 0.5) * 8}deg` }],
  }));

  const glowStyle = useAnimatedStyle(() => ({
    opacity: 0.45 + glow.value * 0.55,
    transform: [{ scale: 0.9 + glow.value * 0.22 }],
  }));

  return (
    <View style={[styles.artBox, { width: size, height: size }]}>
      <Animated.View style={[styles.layer, swayStyle]}>
        <Svg width={size} height={size} viewBox="0 0 64 64">
          <Defs>
            <RadialGradient id={`${uid}-sf-p`} cx="50%" cy="40%" r="60%">
              <Stop offset="0%" stopColor="#FFE6F0" />
              <Stop offset="55%" stopColor="#F5A8C7" />
              <Stop offset="100%" stopColor="#D46A99" />
            </RadialGradient>
          </Defs>
          {/* Stem & leaves */}
          <Path
            d="M32 56 C31 46, 31 38, 32 30"
            stroke="#5BB48E"
            strokeWidth={3}
            strokeLinecap="round"
            fill="none"
          />
          <Path d="M31 46 C22 45, 19 39, 23 37 C27 36, 30 41, 31 45 Z" fill="#4CA37F" />
          <Path d="M32 42 C41 40, 44 35, 40 33 C36 32, 33 37, 32 41 Z" fill="#68C39C" />
          {/* 5 delicate petals */}
          <G transform="translate(32, 24)">
            {[0, 72, 144, 216, 288].map((deg) => (
              <Ellipse
                key={deg}
                cx={0}
                cy={-9}
                rx={5.6}
                ry={9.2}
                fill={`url(#${uid}-sf-p)`}
                transform={`rotate(${deg})`}
              />
            ))}
          </G>
        </Svg>
      </Animated.View>
      <Animated.View style={[styles.layer, glowStyle]}>
        <Svg width={size} height={size} viewBox="0 0 64 64">
          <Defs>
            <RadialGradient id={`${uid}-sf-c`} cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor="#FFF7D6" stopOpacity="1" />
              <Stop offset="55%" stopColor="#F7D08A" stopOpacity="0.85" />
              <Stop offset="100%" stopColor="#F7D08A" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Circle cx={32} cy={24} r={10} fill={`url(#${uid}-sf-c)`} />
          <Circle cx={32} cy={24} r={4.2} fill="#FFF2B8" />
        </Svg>
      </Animated.View>
    </View>
  );
}

// 2. Glowing Flower — larger luminous magical lotus with slow pulsing glow
function GlowingFlowerArt({ size, animate, uid }: InternalArtProps) {
  const pulse = useGentleWave(2200, animate, 0.3);

  const auraStyle = useAnimatedStyle(() => ({
    opacity: 0.4 + pulse.value * 0.6,
    transform: [{ scale: 0.88 + pulse.value * 0.22 }],
  }));

  const bloomStyle = useAnimatedStyle(() => ({
    transform: [{ scale: 0.97 + pulse.value * 0.06 }],
  }));

  return (
    <View style={[styles.artBox, { width: size, height: size }]}>
      <Animated.View style={[styles.layer, auraStyle]}>
        <Svg width={size} height={size} viewBox="0 0 64 64">
          <Defs>
            <RadialGradient id={`${uid}-gf-a`} cx="50%" cy="46%" r="50%">
              <Stop offset="0%" stopColor="#FFF4C2" stopOpacity="0.85" />
              <Stop offset="55%" stopColor="#F7D08A" stopOpacity="0.34" />
              <Stop offset="100%" stopColor="#F7D08A" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Circle cx={32} cy={30} r={28} fill={`url(#${uid}-gf-a)`} />
        </Svg>
      </Animated.View>
      <Animated.View style={[styles.layer, bloomStyle]}>
        <Svg width={size} height={size} viewBox="0 0 64 64">
          <Defs>
            <LinearGradient id={`${uid}-gf-p`} x1="0%" y1="0%" x2="0%" y2="100%">
              <Stop offset="0%" stopColor="#FFFBE6" />
              <Stop offset="60%" stopColor="#F8D892" />
              <Stop offset="100%" stopColor="#E39D68" />
            </LinearGradient>
          </Defs>
          {/* Base leaves */}
          <Path d="M32 52 C18 52, 11 45, 16 41 C21 39, 27 45, 32 49 Z" fill="#3F9A84" />
          <Path d="M32 52 C46 52, 53 45, 48 41 C43 39, 37 45, 32 49 Z" fill="#52B69A" />
          {/* Outer petals */}
          <G transform="translate(32, 32)">
            {[-58, -28, 0, 28, 58].map((deg) => (
              <Path
                key={deg}
                d="M0 6 C-7 -2, -6 -16, 0 -22 C6 -16, 7 -2, 0 6 Z"
                fill={`url(#${uid}-gf-p)`}
                opacity={deg === 0 ? 1 : 0.88}
                transform={`rotate(${deg})`}
              />
            ))}
          </G>
          <Circle cx={32} cy={33} r={5.5} fill="#FFFDF0" />
          <Circle cx={32} cy={33} r={3} fill="#FFE082" />
        </Svg>
      </Animated.View>
    </View>
  );
}

// 3. Rose Bush — lush foliage with multiple roses, subtle leaf sway & drifting petal
function RoseBushArt({ size, animate, uid }: InternalArtProps) {
  const sway = useGentleWave(2800, animate, 0.1);
  const petalCycle = useLoopCycle(4200, animate);

  const bushStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${(sway.value - 0.5) * 4}deg` }],
  }));

  const petalStyle = useAnimatedStyle(() => {
    const p = petalCycle.value;
    const opacity = p < 0.15 ? p / 0.15 : p > 0.78 ? (1 - p) / 0.22 : 0.9;
    return {
      opacity,
      transform: [
        { translateX: Math.sin(p * Math.PI * 2) * (size * 0.08) },
        { translateY: p * (size * 0.26) },
        { rotate: `${p * 75}deg` },
      ],
    };
  });

  return (
    <View style={[styles.artBox, { width: size, height: size }]}>
      <Animated.View style={[styles.layer, bushStyle]}>
        <Svg width={size} height={size} viewBox="0 0 64 64">
          <Defs>
            <RadialGradient id={`${uid}-rb-l`} cx="45%" cy="35%" r="65%">
              <Stop offset="0%" stopColor="#4DAE88" />
              <Stop offset="65%" stopColor="#2A7A5E" />
              <Stop offset="100%" stopColor="#194B3E" />
            </RadialGradient>
            <RadialGradient id={`${uid}-rb-r`} cx="40%" cy="35%" r="60%">
              <Stop offset="0%" stopColor="#FFD2E2" />
              <Stop offset="55%" stopColor="#EC6F9A" />
              <Stop offset="100%" stopColor="#B83B6A" />
            </RadialGradient>
          </Defs>
          {/* Lush foliage clusters */}
          <Circle cx={20} cy={40} r={13} fill={`url(#${uid}-rb-l)`} />
          <Circle cx={44} cy={40} r={13} fill={`url(#${uid}-rb-l)`} />
          <Circle cx={32} cy={32} r={16} fill={`url(#${uid}-rb-l)`} />
          <Ellipse cx={32} cy={47} rx={22} ry={8} fill="#1E5D49" />
          {/* Detailed rose blooms */}
          {[
            { cx: 22, cy: 36, r: 5.5 },
            { cx: 34, cy: 26, r: 6.2 },
            { cx: 43, cy: 37, r: 5.2 },
            { cx: 30, cy: 41, r: 4.8 },
          ].map((rose, i) => (
            <G key={i}>
              <Circle cx={rose.cx} cy={rose.cy} r={rose.r} fill={`url(#${uid}-rb-r)`} />
              <Path
                d={`M${rose.cx - 2} ${rose.cy} C${rose.cx - 1} ${rose.cy - 2.5}, ${rose.cx + 2.5} ${rose.cy - 2}, ${rose.cx + 1.5} ${rose.cy + 1}`}
                stroke="#FFE7F0"
                strokeWidth={1.1}
                fill="none"
                strokeLinecap="round"
              />
            </G>
          ))}
        </Svg>
      </Animated.View>
      <Animated.View style={[styles.layer, petalStyle]}>
        <Svg width={size} height={size} viewBox="0 0 64 64">
          <Ellipse cx={42} cy={26} rx={2.6} ry={1.6} fill="#F9B4CE" />
        </Svg>
      </Animated.View>
    </View>
  );
}

// 4. Cherry Blossom Tree — flowering miniature sakura tree with gentle sway & drifting petals
function CherryBlossomTreeArt({ size, animate, uid }: InternalArtProps) {
  const sway = useGentleWave(3000, animate, 0.25);
  const drift = useLoopCycle(4600, animate);

  const canopyStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${(sway.value - 0.5) * 4.5}deg` }],
  }));

  const petalStyle = useAnimatedStyle(() => {
    const p = drift.value;
    const opacity = p < 0.12 ? p / 0.12 : p > 0.8 ? (1 - p) / 0.2 : 0.92;
    return {
      opacity,
      transform: [
        { translateX: -p * (size * 0.16) + Math.sin(p * Math.PI * 2) * (size * 0.05) },
        { translateY: p * (size * 0.34) },
      ],
    };
  });

  return (
    <View style={[styles.artBox, { width: size, height: size }]}>
      {/* Grounded trunk */}
      <View style={styles.layer}>
        <Svg width={size} height={size} viewBox="0 0 64 64">
          <Path
            d="M30 57 C30 47, 29 41, 27 34 L34 34 C35 42, 36 48, 37 57 Z"
            fill="#6E4E4A"
          />
          <Path
            d="M31 40 C26 36, 22 33, 19 30"
            stroke="#6E4E4A"
            strokeWidth={2.6}
            strokeLinecap="round"
          />
          <Path
            d="M33 38 C38 34, 42 32, 45 29"
            stroke="#6E4E4A"
            strokeWidth={2.4}
            strokeLinecap="round"
          />
        </Svg>
      </View>
      {/* Swaying sakura canopy */}
      <Animated.View style={[styles.layer, canopyStyle]}>
        <Svg width={size} height={size} viewBox="0 0 64 64">
          <Defs>
            <RadialGradient id={`${uid}-cb-c`} cx="45%" cy="35%" r="65%">
              <Stop offset="0%" stopColor="#FFEBF3" />
              <Stop offset="55%" stopColor="#F9B4CF" />
              <Stop offset="100%" stopColor="#D679A4" />
            </RadialGradient>
          </Defs>
          <Circle cx={20} cy={27} r={12} fill={`url(#${uid}-cb-c)`} />
          <Circle cx={44} cy={27} r={11.5} fill={`url(#${uid}-cb-c)`} />
          <Circle cx={32} cy={19} r={14} fill={`url(#${uid}-cb-c)`} />
          <Circle cx={32} cy={29} r={11} fill="#FBC4DA" opacity={0.9} />
          {/* Tiny blossom highlights */}
          <Circle cx={25} cy={17} r={2.2} fill="#FFF5F9" />
          <Circle cx={38} cy={19} r={2} fill="#FFF5F9" />
          <Circle cx={45} cy={26} r={1.8} fill="#FFF5F9" />
          <Circle cx={18} cy={26} r={2} fill="#FFF5F9" />
        </Svg>
      </Animated.View>
      {/* Drifting sakura petals */}
      <Animated.View style={[styles.layer, petalStyle]}>
        <Svg width={size} height={size} viewBox="0 0 64 64">
          <Ellipse cx={42} cy={28} rx={2.5} ry={1.5} fill="#FFD6E7" transform="rotate(-24 42 28)" />
          <Ellipse cx={26} cy={34} rx={2.1} ry={1.3} fill="#FFC2DC" transform="rotate(20 26 34)" />
        </Svg>
      </Animated.View>
    </View>
  );
}

// 5. Moonflower Tree — enchanted twilight tree with luminous blossoms & rising magical motes
function MoonflowerTreeArt({ size, animate, uid }: InternalArtProps) {
  const glow = useGentleWave(2400, animate, 0.4);
  const motes = useLoopCycle(4400, animate);

  const glowStyle = useAnimatedStyle(() => ({
    opacity: 0.45 + glow.value * 0.55,
    transform: [{ scale: 0.96 + glow.value * 0.08 }],
  }));

  const moteStyle = useAnimatedStyle(() => {
    const p = motes.value;
    const opacity = p < 0.2 ? p / 0.2 : p > 0.75 ? (1 - p) / 0.25 : 0.9;
    return {
      opacity,
      transform: [
        { translateY: -p * (size * 0.26) },
        { translateX: Math.sin(p * Math.PI * 2) * (size * 0.05) },
      ],
    };
  });

  return (
    <View style={[styles.artBox, { width: size, height: size }]}>
      <View style={styles.layer}>
        <Svg width={size} height={size} viewBox="0 0 64 64">
          <Defs>
            <RadialGradient id={`${uid}-mt-c`} cx="50%" cy="35%" r="65%">
              <Stop offset="0%" stopColor="#8E7CE6" />
              <Stop offset="60%" stopColor="#4B4296" />
              <Stop offset="100%" stopColor="#262259" />
            </RadialGradient>
          </Defs>
          {/* Silver-violet trunk */}
          <Path d="M30 57 C29 47, 29 40, 27 33 L35 33 C36 42, 36 48, 37 57 Z" fill="#5D5685" />
          {/* Canopy */}
          <Circle cx={20} cy={27} r={12} fill={`url(#${uid}-mt-c)`} />
          <Circle cx={44} cy={27} r={11.5} fill={`url(#${uid}-mt-c)`} />
          <Circle cx={32} cy={19} r={14.5} fill={`url(#${uid}-mt-c)`} />
          <Circle cx={32} cy={29} r={10.5} fill="#5C50A8" />
        </Svg>
      </View>
      {/* Luminous moonflowers */}
      <Animated.View style={[styles.layer, glowStyle]}>
        <Svg width={size} height={size} viewBox="0 0 64 64">
          <Defs>
            <RadialGradient id={`${uid}-mt-g`} cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor="#FFFFFF" />
              <Stop offset="45%" stopColor="#DCD2FF" stopOpacity="0.9" />
              <Stop offset="100%" stopColor="#B6A4FF" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          {[
            { cx: 21, cy: 25, r: 6.2 },
            { cx: 33, cy: 17, r: 7 },
            { cx: 43, cy: 26, r: 6 },
            { cx: 31, cy: 29, r: 5.5 },
          ].map((b, idx) => (
            <G key={idx}>
              <Circle cx={b.cx} cy={b.cy} r={b.r} fill={`url(#${uid}-mt-g)`} />
              <Circle cx={b.cx} cy={b.cy} r={2.3} fill="#FFFDF5" />
            </G>
          ))}
        </Svg>
      </Animated.View>
      {/* Subtle rising magical particles */}
      <Animated.View style={[styles.layer, moteStyle]}>
        <Svg width={size} height={size} viewBox="0 0 64 64">
          <Circle cx={17} cy={36} r={1.8} fill="#E4DCFF" />
          <Circle cx={47} cy={32} r={1.6} fill="#F7D08A" />
        </Svg>
      </Animated.View>
    </View>
  );
}

// 6. Star Lantern — ornamental golden lantern with flickering glowing star core
function StarLanternArt({ size, animate, uid }: InternalArtProps) {
  const flicker = useGentleWave(1600, animate, 0.2);

  const glowStyle = useAnimatedStyle(() => ({
    opacity: 0.55 + flicker.value * 0.45,
    transform: [{ scale: 0.92 + flicker.value * 0.16 }],
  }));

  return (
    <View style={[styles.artBox, { width: size, height: size }]}>
      <Animated.View style={[styles.layer, glowStyle]}>
        <Svg width={size} height={size} viewBox="0 0 64 64">
          <Defs>
            <RadialGradient id={`${uid}-sl-a`} cx="50%" cy="52%" r="50%">
              <Stop offset="0%" stopColor="#FFF5CC" stopOpacity="0.9" />
              <Stop offset="48%" stopColor="#F7C978" stopOpacity="0.38" />
              <Stop offset="100%" stopColor="#F7C978" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Circle cx={32} cy={34} r={26} fill={`url(#${uid}-sl-a)`} />
        </Svg>
      </Animated.View>
      <View style={styles.layer}>
        <Svg width={size} height={size} viewBox="0 0 64 64">
          {/* Ornamental top ring & cap */}
          <Circle cx={32} cy={12} r={3.2} stroke="#E8C680" strokeWidth={2} fill="none" />
          <Path d="M22 21 C25 16, 39 16, 42 21 Z" fill="#C9A25B" />
          {/* Glass housing */}
          <Path
            d="M23 21 L41 21 L43 45 L21 45 Z"
            fill="rgba(255, 226, 150, 0.22)"
            stroke="#E8C680"
            strokeWidth={2}
            strokeLinejoin="round"
          />
          {/* Base pedestal */}
          <Path d="M19 45 L45 45 L42 51 L22 51 Z" fill="#B58E4A" />
        </Svg>
      </View>
      <Animated.View style={[styles.layer, glowStyle]}>
        <Svg width={size} height={size} viewBox="0 0 64 64">
          <Path
            d="M32 25 L34.2 31.2 L40.5 33.4 L34.2 35.6 L32 41.8 L29.8 35.6 L23.5 33.4 L29.8 31.2 Z"
            fill="#FFF7D6"
          />
        </Svg>
      </Animated.View>
    </View>
  );
}

// 7. Crescent Moon Ornament — sculpted golden crescent on plinth with shimmer & floating motes
function CrescentMoonOrnamentArt({ size, animate, uid }: InternalArtProps) {
  const shimmer = useGentleWave(2300, animate, 0.3);
  const float = useGentleWave(2900, animate, 0.1);

  const shimmerStyle = useAnimatedStyle(() => ({
    opacity: 0.45 + shimmer.value * 0.55,
    transform: [{ scale: 0.94 + shimmer.value * 0.12 }],
  }));

  const particlesStyle = useAnimatedStyle(() => ({
    opacity: 0.4 + float.value * 0.6,
    transform: [{ translateY: (float.value - 0.5) * -5 }],
  }));

  return (
    <View style={[styles.artBox, { width: size, height: size }]}>
      <Animated.View style={[styles.layer, shimmerStyle]}>
        <Svg width={size} height={size} viewBox="0 0 64 64">
          <Defs>
            <RadialGradient id={`${uid}-cm-a`} cx="48%" cy="44%" r="50%">
              <Stop offset="0%" stopColor="#FFF2C2" stopOpacity="0.68" />
              <Stop offset="60%" stopColor="#E6C687" stopOpacity="0.22" />
              <Stop offset="100%" stopColor="#E6C687" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Circle cx={32} cy={29} r={24} fill={`url(#${uid}-cm-a)`} />
        </Svg>
      </Animated.View>
      <View style={styles.layer}>
        <Svg width={size} height={size} viewBox="0 0 64 64">
          <Defs>
            <LinearGradient id={`${uid}-cm-g`} x1="0%" y1="0%" x2="100%" y2="100%">
              <Stop offset="0%" stopColor="#FFF9DF" />
              <Stop offset="55%" stopColor="#F5D38E" />
              <Stop offset="100%" stopColor="#C99A4E" />
            </LinearGradient>
          </Defs>
          {/* Crescent moon sculpture */}
          <Path
            d="M36 12 C23 13, 15 24, 18 36 C21 47, 34 51, 44 45 C34 46, 26 39, 26 29 C26 21, 30 15, 36 12 Z"
            fill={`url(#${uid}-cm-g)`}
          />
          {/* Ornate plinth */}
          <Path d="M23 51 L41 51 L44 56 L20 56 Z" fill="#6F74A8" />
          <Path d="M26 48 L38 48 L40 51 L24 51 Z" fill="#9AA0D4" />
        </Svg>
      </View>
      <Animated.View style={[styles.layer, particlesStyle]}>
        <Svg width={size} height={size} viewBox="0 0 64 64">
          <Circle cx={45} cy={22} r={2.2} fill="#FFF5CC" />
          <Circle cx={49} cy={31} r={1.5} fill="#C8BAFF" />
          <Circle cx={39} cy={27} r={1.4} fill="#FFFFFF" />
        </Svg>
      </Animated.View>
    </View>
  );
}

// 8. Floating Constellation — connected luminous stars gently floating and twinkling
function FloatingConstellationArt({ size, animate, uid }: InternalArtProps) {
  const float = useGentleWave(2700, animate, 0.2);
  const twinkleA = useGentleWave(1700, animate, 0);
  const twinkleB = useGentleWave(2100, animate, 0.7);

  const floatStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: (float.value - 0.5) * -5 }],
  }));

  const starAStyle = useAnimatedStyle(() => ({
    opacity: 0.4 + twinkleA.value * 0.6,
  }));

  const starBStyle = useAnimatedStyle(() => ({
    opacity: 0.35 + twinkleB.value * 0.65,
  }));

  return (
    <View style={[styles.artBox, { width: size, height: size }]}>
      <Animated.View style={[styles.layer, floatStyle]}>
        <Svg width={size} height={size} viewBox="0 0 64 64">
          <Defs>
            <RadialGradient id={`${uid}-fc-a`} cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor="#9AD0FF" stopOpacity="0.34" />
              <Stop offset="100%" stopColor="#9AD0FF" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Circle cx={32} cy={32} r={26} fill={`url(#${uid}-fc-a)`} />
          {/* Constellation connecting lines */}
          <Path
            d="M14 40 L24 25 L36 30 L48 18 M24 25 L31 44 L48 39"
            stroke="rgba(186, 220, 255, 0.62)"
            strokeWidth={1.4}
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
        <Animated.View style={[styles.layer, starAStyle]}>
          <Svg width={size} height={size} viewBox="0 0 64 64">
            <Circle cx={24} cy={25} r={4.2} fill="rgba(176, 218, 255, 0.45)" />
            <Circle cx={24} cy={25} r={2.3} fill="#FFFFFF" />
            <Circle cx={48} cy={18} r={4.6} fill="rgba(247, 208, 138, 0.48)" />
            <Circle cx={48} cy={18} r={2.5} fill="#FFF8DC" />
            <Circle cx={31} cy={44} r={3.6} fill="rgba(200, 184, 255, 0.45)" />
            <Circle cx={31} cy={44} r={2} fill="#EFEAFF" />
          </Svg>
        </Animated.View>
        <Animated.View style={[styles.layer, starBStyle]}>
          <Svg width={size} height={size} viewBox="0 0 64 64">
            <Circle cx={14} cy={40} r={3.6} fill="rgba(176, 218, 255, 0.45)" />
            <Circle cx={14} cy={40} r={2} fill="#E6F4FF" />
            <Circle cx={36} cy={30} r={4} fill="rgba(247, 208, 138, 0.42)" />
            <Circle cx={36} cy={30} r={2.1} fill="#FFF4CC" />
            <Circle cx={48} cy={39} r={3.5} fill="rgba(176, 218, 255, 0.45)" />
            <Circle cx={48} cy={39} r={1.9} fill="#FFFFFF" />
          </Svg>
        </Animated.View>
      </Animated.View>
    </View>
  );
}

// 9. Shooting Star Fountain — celestial fountain with shimmering water & periodic falling star
function ShootingStarFountainArt({ size, animate, uid }: InternalArtProps) {
  const water = useGentleWave(1600, animate, 0.3);
  const starCycle = useLoopCycle(3600, animate);

  const waterStyle = useAnimatedStyle(() => ({
    opacity: 0.55 + water.value * 0.45,
    transform: [{ translateY: (water.value - 0.5) * 2 }],
  }));

  const shootingStarStyle = useAnimatedStyle(() => {
    const p = starCycle.value;
    // Active during first 55% of cycle, calm pause for remainder
    if (p > 0.55) {
      return { opacity: 0, transform: [{ translateX: 0 }, { translateY: 0 }] };
    }
    const t = p / 0.55;
    const opacity = t < 0.2 ? t / 0.2 : t > 0.75 ? (1 - t) / 0.25 : 1;
    return {
      opacity,
      transform: [
        { translateX: -t * (size * 0.32) },
        { translateY: t * (size * 0.34) },
      ],
    };
  });

  return (
    <View style={[styles.artBox, { width: size, height: size }]}>
      <View style={styles.layer}>
        <Svg width={size} height={size} viewBox="0 0 64 64">
          <Defs>
            <LinearGradient id={`${uid}-ssf-b`} x1="0%" y1="0%" x2="0%" y2="100%">
              <Stop offset="0%" stopColor="#7C8AD0" />
              <Stop offset="100%" stopColor="#3B4278" />
            </LinearGradient>
          </Defs>
          {/* Lower stone basin */}
          <Ellipse cx={32} cy={47} rx={22} ry={7.5} fill={`url(#${uid}-ssf-b)`} />
          <Ellipse cx={32} cy={45.5} rx={18} ry={4.8} fill="#5CC4E6" opacity={0.78} />
          {/* Pedestal spire */}
          <Path d="M29 45 L30.5 26 L33.5 26 L35 45 Z" fill="#929EE0" />
          <Path d="M32 18 L34 23 L39 25 L34 27 L32 32 L30 27 L25 25 L30 23 Z" fill="#FFE6A3" />
        </Svg>
      </View>
      <Animated.View style={[styles.layer, waterStyle]}>
        <Svg width={size} height={size} viewBox="0 0 64 64">
          <Path
            d="M31 28 C23 30, 19 37, 19 45"
            stroke="#A8ECFF"
            strokeWidth={2}
            fill="none"
            strokeLinecap="round"
          />
          <Path
            d="M33 28 C41 30, 45 37, 45 45"
            stroke="#A8ECFF"
            strokeWidth={2}
            fill="none"
            strokeLinecap="round"
          />
        </Svg>
      </Animated.View>
      {/* Periodic falling star */}
      <Animated.View style={[styles.layer, shootingStarStyle]}>
        <Svg width={size} height={size} viewBox="0 0 64 64">
          <Path
            d="M44 16 L54 7"
            stroke="#FFE5A0"
            strokeWidth={1.8}
            strokeLinecap="round"
            opacity={0.75}
          />
          <Circle cx={44} cy={16} r={2.8} fill="#FFF7D6" />
        </Svg>
      </Animated.View>
    </View>
  );
}

// 10. Small Pond — organic reflective pond with expanding water ripples & moonlight glint
function SmallPondArt({ size, animate, uid }: InternalArtProps) {
  const ripple = useLoopCycle(3400, animate);
  const glint = useGentleWave(2200, animate, 0.3);

  const rippleStyle = useAnimatedStyle(() => {
    const p = ripple.value;
    return {
      opacity: (1 - p) * 0.72,
      transform: [{ scale: 0.55 + p * 0.65 }],
    };
  });

  const glintStyle = useAnimatedStyle(() => ({
    opacity: 0.35 + glint.value * 0.65,
  }));

  return (
    <View style={[styles.artBox, { width: size, height: size }]}>
      <View style={styles.layer}>
        <Svg width={size} height={size} viewBox="0 0 64 64">
          <Defs>
            <RadialGradient id={`${uid}-sp-w`} cx="45%" cy="42%" r="58%">
              <Stop offset="0%" stopColor="#90E4F5" />
              <Stop offset="55%" stopColor="#3B8BB8" />
              <Stop offset="100%" stopColor="#1A446E" />
            </RadialGradient>
          </Defs>
          {/* Mossy edge stones */}
          <Ellipse cx={14} cy={39} rx={5.5} ry={3.5} fill="#6F7D9E" />
          <Ellipse cx={51} cy={36} rx={5} ry={3.2} fill="#5C6B8D" />
          <Ellipse cx={46} cy={45} rx={4.2} ry={2.8} fill="#7B8AAC" />
          {/* Water body */}
          <Path
            d="M11 36 C11 26, 24 22, 36 23 C48 24, 54 30, 53 38 C52 46, 40 50, 26 49 C15 48, 11 43, 11 36 Z"
            fill={`url(#${uid}-sp-w)`}
            stroke="rgba(166, 232, 248, 0.55)"
            strokeWidth={1.3}
          />
          {/* Lily pad */}
          <Path d="M18 33 A4.5 3.2 0 1 1 23 36 L20 34 Z" fill="#4BA886" />
          <Circle cx={20} cy={32.5} r={1.8} fill="#F9B8D0" />
        </Svg>
      </View>
      {/* Expanding ripple */}
      <Animated.View style={[styles.layer, rippleStyle]}>
        <Svg width={size} height={size} viewBox="0 0 64 64">
          <Ellipse
            cx={35}
            cy={36}
            rx={11}
            ry={6}
            stroke="#D6F7FF"
            strokeWidth={1.2}
            fill="none"
          />
        </Svg>
      </Animated.View>
      {/* Moonlight reflection */}
      <Animated.View style={[styles.layer, glintStyle]}>
        <Svg width={size} height={size} viewBox="0 0 64 64">
          <Path
            d="M30 31 L40 31 M32 35 L38 35"
            stroke="#FFF4CC"
            strokeWidth={1.6}
            strokeLinecap="round"
            opacity={0.85}
          />
        </Svg>
      </Animated.View>
    </View>
  );
}

// 11. Moonlit Fountain — two-tier fantasy fountain with illuminated cascading water streams
function MoonlitFountainArt({ size, animate, uid }: InternalArtProps) {
  const flow = useGentleWave(1500, animate, 0.2);
  const shimmer = useGentleWave(2200, animate, 0.6);

  const streamStyle = useAnimatedStyle(() => ({
    opacity: 0.55 + flow.value * 0.45,
    transform: [{ translateY: (flow.value - 0.5) * 2.2 }],
  }));

  const poolStyle = useAnimatedStyle(() => ({
    opacity: 0.4 + shimmer.value * 0.6,
  }));

  return (
    <View style={[styles.artBox, { width: size, height: size }]}>
      <View style={styles.layer}>
        <Svg width={size} height={size} viewBox="0 0 64 64">
          <Defs>
            <LinearGradient id={`${uid}-mf-s`} x1="0%" y1="0%" x2="0%" y2="100%">
              <Stop offset="0%" stopColor="#B6C4F0" />
              <Stop offset="100%" stopColor="#5B679E" />
            </LinearGradient>
          </Defs>
          {/* Lower pool basin */}
          <Ellipse cx={32} cy={49} rx={23} ry={7.5} fill={`url(#${uid}-mf-s)`} />
          <Ellipse cx={32} cy={47.5} rx={19} ry={4.6} fill="#66C2EC" opacity={0.82} />
          {/* Pedestal & upper tier */}
          <Path d="M29 47 L30 28 L34 28 L35 47 Z" fill="#9AA8DE" />
          <Ellipse cx={32} cy={29} rx={12} ry={4.2} fill={`url(#${uid}-mf-s)`} />
          <Ellipse cx={32} cy={28.2} rx={9.5} ry={2.4} fill="#9EE6FF" />
          {/* Finial orb */}
          <Circle cx={32} cy={18} r={4} fill="#E6ECFF" />
        </Svg>
      </View>
      <Animated.View style={[styles.layer, streamStyle]}>
        <Svg width={size} height={size} viewBox="0 0 64 64">
          {/* Upper tier arcs */}
          <Path d="M31 20 C26 21, 24 24, 24 28" stroke="#C6F2FF" strokeWidth={1.8} fill="none" strokeLinecap="round" />
          <Path d="M33 20 C38 21, 40 24, 40 28" stroke="#C6F2FF" strokeWidth={1.8} fill="none" strokeLinecap="round" />
          {/* Lower tier cascades */}
          <Path d="M21 30 C16 34, 15 41, 16 47" stroke="#A6E8FF" strokeWidth={2} fill="none" strokeLinecap="round" />
          <Path d="M43 30 C48 34, 49 41, 48 47" stroke="#A6E8FF" strokeWidth={2} fill="none" strokeLinecap="round" />
        </Svg>
      </Animated.View>
      <Animated.View style={[styles.layer, poolStyle]}>
        <Svg width={size} height={size} viewBox="0 0 64 64">
          <Ellipse cx={32} cy={47.5} rx={12} ry={2.5} stroke="#FFF5D6" strokeWidth={1.1} fill="none" />
        </Svg>
      </Animated.View>
    </View>
  );
}

// 12. Stone Pathway — natural mossy stepping stones with warm ambient rim glow & delicate motes
function StonePathwayArt({ size, animate, uid }: InternalArtProps) {
  const glow = useGentleWave(2500, animate, 0.3);
  const float = useGentleWave(3100, animate, 0.1);

  const glowStyle = useAnimatedStyle(() => ({
    opacity: 0.35 + glow.value * 0.55,
  }));

  const moteStyle = useAnimatedStyle(() => ({
    opacity: 0.4 + float.value * 0.6,
    transform: [{ translateY: (float.value - 0.5) * -4 }],
  }));

  return (
    <View style={[styles.artBox, { width: size, height: size }]}>
      <Animated.View style={[styles.layer, glowStyle]}>
        <Svg width={size} height={size} viewBox="0 0 64 64">
          <Defs>
            <RadialGradient id={`${uid}-st-a`} cx="50%" cy="55%" r="50%">
              <Stop offset="0%" stopColor="#F7D08A" stopOpacity="0.34" />
              <Stop offset="100%" stopColor="#F7D08A" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Ellipse cx={32} cy={38} rx={25} ry={16} fill={`url(#${uid}-st-a)`} />
        </Svg>
      </Animated.View>
      <View style={styles.layer}>
        <Svg width={size} height={size} viewBox="0 0 64 64">
          {/* Natural mossy stepping stones */}
          <Ellipse cx={21} cy={45} rx={11} ry={6} fill="#7B89AD" stroke="#C5D2F2" strokeWidth={1.2} />
          <Ellipse cx={37} cy={36} rx={10} ry={5.2} fill="#8896BA" stroke="#D4E0FA" strokeWidth={1.2} />
          <Ellipse cx={26} cy={26} rx={8} ry={4.2} fill="#6E7C9F" stroke="#BDCBE8" strokeWidth={1.1} />
          <Ellipse cx={41} cy={21} rx={6.2} ry={3.4} fill="#7E8CB0" stroke="#CBD7F2" strokeWidth={1} />
          {/* Tiny moss tufts */}
          <Circle cx={13} cy={42} r={2.2} fill="#4CA37F" />
          <Circle cx={45} cy={39} r={2} fill="#58B790" />
        </Svg>
      </View>
      <Animated.View style={[styles.layer, moteStyle]}>
        <Svg width={size} height={size} viewBox="0 0 64 64">
          <Circle cx={28} cy={19} r={1.8} fill="#FFE9AD" />
          <Circle cx={47} cy={29} r={1.5} fill="#D4C7FF" />
        </Svg>
      </Animated.View>
    </View>
  );
}

// 13. Magical Archway — flower-draped enchanted arch with swaying foliage & glowing portal
function MagicalArchwayArt({ size, animate, uid }: InternalArtProps) {
  const glow = useGentleWave(2400, animate, 0.4);
  const sway = useGentleWave(3000, animate, 0.2);

  const portalStyle = useAnimatedStyle(() => ({
    opacity: 0.42 + glow.value * 0.52,
    transform: [{ scale: 0.94 + glow.value * 0.1 }],
  }));

  const foliageStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${(sway.value - 0.5) * 3}deg` }],
  }));

  return (
    <View style={[styles.artBox, { width: size, height: size }]}>
      <Animated.View style={[styles.layer, portalStyle]}>
        <Svg width={size} height={size} viewBox="0 0 64 64">
          <Defs>
            <RadialGradient id={`${uid}-ma-g`} cx="50%" cy="48%" r="50%">
              <Stop offset="0%" stopColor="#FFEEC4" stopOpacity="0.82" />
              <Stop offset="55%" stopColor="#B8A4FF" stopOpacity="0.34" />
              <Stop offset="100%" stopColor="#B8A4FF" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Path d="M18 55 L18 32 A14 14 0 0 1 46 32 L46 55 Z" fill={`url(#${uid}-ma-g)`} />
        </Svg>
      </Animated.View>
      <View style={styles.layer}>
        <Svg width={size} height={size} viewBox="0 0 64 64">
          {/* Stone archway structure */}
          <Path
            d="M15 56 L15 32 A17 17 0 0 1 49 32 L49 56"
            stroke="#94A0CF"
            strokeWidth={5.5}
            strokeLinecap="round"
            fill="none"
          />
          <Path
            d="M15 56 L15 32 A17 17 0 0 1 49 32 L49 56"
            stroke="#D6DFFF"
            strokeWidth={1.6}
            strokeLinecap="round"
            fill="none"
          />
        </Svg>
      </View>
      <Animated.View style={[styles.layer, foliageStyle]}>
        <Svg width={size} height={size} viewBox="0 0 64 64">
          {/* Vine leaves & flowers draped over arch */}
          <Circle cx={16} cy={30} r={4.5} fill="#3E9674" />
          <Circle cx={22} cy={19} r={4.8} fill="#4DAA84" />
          <Circle cx={32} cy={15} r={5} fill="#3E9674" />
          <Circle cx={42} cy={19} r={4.8} fill="#4DAA84" />
          <Circle cx={48} cy={30} r={4.5} fill="#3E9674" />
          {/* Tiny blossoms */}
          <Circle cx={21} cy={18} r={2.3} fill="#F9B4CF" />
          <Circle cx={32} cy={14} r={2.5} fill="#FFF2C2" />
          <Circle cx={43} cy={18} r={2.3} fill="#D5C2FF" />
          <Circle cx={16} cy={31} r={2} fill="#F9B4CF" />
          <Circle cx={48} cy={31} r={2} fill="#D5C2FF" />
        </Svg>
      </Animated.View>
    </View>
  );
}

/**
 * Illustrated, smoothly animated fairy-tale artwork for all 13 Dream Garden decorations.
 * Used consistently in the Decoration Shop, Inventory, and 6×5 Garden Canvas.
 */
export const GardenDecorationArtwork = memo(function GardenDecorationArtwork({
  decorationId,
  size = 56,
  isActive = true,
}: GardenDecorationArtworkProps) {
  const reduceMotion = useReduceMotion();
  const rawUid = useId();
  const uid = rawUid.replace(/[^a-zA-Z0-9_-]/g, '');
  const animate = isActive && !reduceMotion;
  const ambientWave = useGentleWave(2800, animate, 0.25);

  const isLanternOrMagic =
    decorationId === 'star_lantern' ||
    decorationId === 'crescent_moon_ornament' ||
    decorationId === 'floating_constellation' ||
    decorationId === 'shooting_star_fountain' ||
    decorationId === 'glowing_flower';

  const auraStyle = useAnimatedStyle(() => ({
    opacity: isLanternOrMagic ? 0.22 + ambientWave.value * 0.28 : 0.1 + ambientWave.value * 0.14,
    transform: [{ scale: 0.92 + ambientWave.value * 0.14 }],
  }));

  return (
    <View
      style={[styles.container, { width: size, height: size }]}
      accessible={false}
      accessibilityElementsHidden
    >
      {decorationId !== 'stone_pathway' ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.ambientGlow,
            {
              width: Math.round(size * 0.86),
              height: Math.round(size * 0.86),
              borderRadius: Math.round(size * 0.43),
              backgroundColor:
                decorationId === 'star_lantern' || decorationId === 'crescent_moon_ornament'
                  ? 'rgba(247, 208, 138, 0.26)'
                  : decorationId === 'small_pond' || decorationId === 'moonlit_fountain'
                    ? 'rgba(130, 210, 240, 0.24)'
                    : 'rgba(190, 175, 255, 0.22)',
            },
            auraStyle,
          ]}
        />
      ) : null}
      {decorationId === 'small_flower' ? (
        <SmallFlowerArt size={size} animate={animate} uid={uid} />
      ) : decorationId === 'glowing_flower' ? (
        <GlowingFlowerArt size={size} animate={animate} uid={uid} />
      ) : decorationId === 'rose_bush' ? (
        <RoseBushArt size={size} animate={animate} uid={uid} />
      ) : decorationId === 'cherry_blossom_tree' ? (
        <CherryBlossomTreeArt size={size} animate={animate} uid={uid} />
      ) : decorationId === 'moonflower_tree' ? (
        <MoonflowerTreeArt size={size} animate={animate} uid={uid} />
      ) : decorationId === 'star_lantern' ? (
        <StarLanternArt size={size} animate={animate} uid={uid} />
      ) : decorationId === 'crescent_moon_ornament' ? (
        <CrescentMoonOrnamentArt size={size} animate={animate} uid={uid} />
      ) : decorationId === 'floating_constellation' ? (
        <FloatingConstellationArt size={size} animate={animate} uid={uid} />
      ) : decorationId === 'shooting_star_fountain' ? (
        <ShootingStarFountainArt size={size} animate={animate} uid={uid} />
      ) : decorationId === 'small_pond' ? (
        <SmallPondArt size={size} animate={animate} uid={uid} />
      ) : decorationId === 'moonlit_fountain' ? (
        <MoonlitFountainArt size={size} animate={animate} uid={uid} />
      ) : decorationId === 'stone_pathway' ? (
        <StonePathwayArt size={size} animate={animate} uid={uid} />
      ) : (
        <MagicalArchwayArt size={size} animate={animate} uid={uid} />
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  ambientGlow: {
    position: 'absolute',
  },
  artBox: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  layer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
