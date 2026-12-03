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
  Line,
  LinearGradient,
  Path,
  Polygon,
  RadialGradient,
  Rect,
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
 * Smooth 0 -> 1 -> 0 periodic oscillator that pauses when blurred or reduced-motion is active.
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
 * Continuous 0 -> 1 looping driver for rising steam, falling petals, water ripples, and koi motion.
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
}

/* -------------------------------------------------------------------------- */
/* 1. Blue-and-White Porcelain Lotus Bowl (青花荷花瓷碗)                         */
/* -------------------------------------------------------------------------- */
function PorcelainLotusBowlArt({ size, animate }: InternalArtProps) {
  const uid = useId();
  const wave = useGentleWave(2700, animate, 0.15);

  const lotusStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: (wave.value - 0.5) * -2 },
      { scale: 0.98 + wave.value * 0.04 },
    ],
  }));

  const shimmerStyle = useAnimatedStyle(() => ({
    opacity: 0.35 + wave.value * 0.45,
  }));

  return (
    <View style={[styles.artBox, { width: size, height: size }]}>
      <Animated.View style={[StyleSheet.absoluteFill, shimmerStyle]}>
        <Svg width={size} height={size} viewBox="0 0 100 100">
          <Defs>
            <RadialGradient id={`lotusGlow-${uid}`} cx="50%" cy="46%" r="44%">
              <Stop offset="0%" stopColor="#93C5FD" stopOpacity="0.45" />
              <Stop offset="100%" stopColor="#93C5FD" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Circle cx="50" cy="46" r="42" fill={`url(#lotusGlow-${uid})`} />
        </Svg>
      </Animated.View>

      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Defs>
          <LinearGradient id={`porcelainBody-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor="#F8FAFC" />
            <Stop offset="55%" stopColor="#E2E8F0" />
            <Stop offset="100%" stopColor="#94A3B8" />
          </LinearGradient>
        </Defs>
        {/* Shadow */}
        <Ellipse cx="50" cy="88" rx="28" ry="6" fill="rgba(4, 10, 18, 0.42)" />
        {/* Wooden stand */}
        <Path d="M32 82 L68 82 L64 88 L36 88 Z" fill="#5C341E" stroke="#3E2010" strokeWidth="1.2" />
        {/* Porcelain Bowl */}
        <Path
          d="M16 52 C16 74, 30 83, 50 83 C70 83, 84 74, 84 52 Z"
          fill={`url(#porcelainBody-${uid})`}
          stroke="#1E3A8A"
          strokeWidth="1.8"
        />
        {/* Cobalt-blue rim & scroll motifs */}
        <Ellipse cx="50" cy="52" rx="34" ry="8" fill="#1E3A8A" stroke="#DBEAFE" strokeWidth="1.4" />
        <Ellipse cx="50" cy="52" rx="30" ry="5.8" fill="#0F4C5C" />
        <Path
          d="M24 62 Q34 57 42 63 Q50 69 58 63 Q66 57 76 62"
          fill="none"
          stroke="#1D4ED8"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <Path
          d="M30 72 Q40 67 50 72 Q60 67 70 72"
          fill="none"
          stroke="#2563EB"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
        {/* Jade lotus pad */}
        <Ellipse cx="40" cy="51" rx="12" ry="3.8" fill="#2D8A62" stroke="#6EE7B7" strokeWidth="0.9" />
      </Svg>

      <Animated.View style={[StyleSheet.absoluteFill, lotusStyle]}>
        <Svg width={size} height={size} viewBox="0 0 100 100">
          {/* Blooming lotus */}
          <Path d="M52 50 C42 42, 41 30, 52 24 C63 30, 62 42, 52 50 Z" fill="#F472B6" stroke="#FDF2F8" strokeWidth="1.1" />
          <Path d="M52 50 C36 47, 31 36, 40 28 C47 34, 49 43, 52 50 Z" fill="#F9A8D4" stroke="#FDF2F8" strokeWidth="1" />
          <Path d="M52 50 C68 47, 73 36, 64 28 C57 34, 55 43, 52 50 Z" fill="#F9A8D4" stroke="#FDF2F8" strokeWidth="1" />
          <Circle cx="52" cy="39" r="3.4" fill="#FCD34D" />
        </Svg>
      </Animated.View>
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* 2. Gilded Chinese Tea Set (金边功夫茶具)                                     */
/* -------------------------------------------------------------------------- */
function TeaSetArt({ size, animate }: InternalArtProps) {
  const uid = useId();
  const steamLoop = useLoopCycle(3200, animate);

  const steam1Style = useAnimatedStyle(() => {
    const p = steamLoop.value;
    const opacity = p < 0.2 ? p / 0.2 : p > 0.75 ? (1 - p) / 0.25 : 1;
    return {
      opacity: opacity * 0.78,
      transform: [
        { translateY: -p * 16 },
        { translateX: Math.sin(p * Math.PI * 2) * 2.5 },
      ],
    };
  });

  const steam2Style = useAnimatedStyle(() => {
    const p = (steamLoop.value + 0.48) % 1;
    const opacity = p < 0.2 ? p / 0.2 : p > 0.75 ? (1 - p) / 0.25 : 1;
    return {
      opacity: opacity * 0.7,
      transform: [
        { translateY: -p * 14 },
        { translateX: Math.cos(p * Math.PI * 2) * 2.2 },
      ],
    };
  });

  return (
    <View style={[styles.artBox, { width: size, height: size }]}>
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Defs>
          <LinearGradient id={`woodTray-${uid}`} x1="0%" y1="0%" x2="100%" y2="0%">
            <Stop offset="0%" stopColor="#5B321A" />
            <Stop offset="50%" stopColor="#7C4525" />
            <Stop offset="100%" stopColor="#4A2713" />
          </LinearGradient>
        </Defs>
        <Ellipse cx="50" cy="87" rx="38" ry="6" fill="rgba(4, 10, 18, 0.45)" />
        {/* Wooden tea tray */}
        <Rect x="12" y="68" width="76" height="14" rx="5" fill={`url(#woodTray-${uid})`} stroke="#D97706" strokeWidth="1.2" />
        <Line x1="18" y1="73" x2="82" y2="73" stroke="#F7D08A" strokeOpacity="0.45" strokeWidth="1" />

        {/* Yixing Clay Teapot */}
        <Path d="M22 52 C14 50, 13 60, 21 63" fill="none" stroke="#991B1B" strokeWidth="3.2" strokeLinecap="round" />
        <Path d="M51 54 L61 44" stroke="#991B1B" strokeWidth="3.8" strokeLinecap="round" />
        <Ellipse cx="37" cy="59" rx="15" ry="12" fill="#991B1B" stroke="#F7D08A" strokeWidth="1.2" />
        <Ellipse cx="37" cy="48" rx="9" ry="3.2" fill="#B91C1C" stroke="#F7D08A" strokeWidth="1.1" />
        <Circle cx="37" cy="43.5" r="2.6" fill="#F7D08A" />

        {/* Two Gaiwan / Porcelain Tea Cups */}
        <Path d="M58 61 C58 69, 63 72, 68 72 C73 72, 78 69, 78 61 Z" fill="#F8FAFC" stroke="#F7D08A" strokeWidth="1.2" />
        <Ellipse cx="68" cy="61" rx="10" ry="2.6" fill="#D97706" />
        <Path d="M76 64 C76 70, 80 73, 84 73 C88 73, 91 70, 91 64 Z" fill="#F8FAFC" stroke="#F7D08A" strokeWidth="1.1" />
        <Ellipse cx="83.5" cy="64" rx="7.5" ry="2" fill="#D97706" />
      </Svg>

      {/* Animated Steam Wisps */}
      <Animated.View style={[StyleSheet.absoluteFill, steam1Style]} pointerEvents="none">
        <Svg width={size} height={size} viewBox="0 0 100 100">
          <Path d="M61 42 C58 36, 65 31, 61 24" fill="none" stroke="#FEF3C7" strokeWidth="2.1" strokeLinecap="round" />
          <Path d="M68 56 C65 50, 71 45, 68 38" fill="none" stroke="#FEF3C7" strokeWidth="1.8" strokeLinecap="round" />
        </Svg>
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, steam2Style]} pointerEvents="none">
        <Svg width={size} height={size} viewBox="0 0 100 100">
          <Path d="M83 58 C80 52, 86 48, 83 41" fill="none" stroke="#E0F2FE" strokeWidth="1.7" strokeLinecap="round" />
        </Svg>
      </Animated.View>
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* 3. Bamboo Grove Arrangement (翠竹雅韵)                                       */
/* -------------------------------------------------------------------------- */
function BambooGroveArt({ size, animate }: InternalArtProps) {
  const wave = useGentleWave(2900, animate, 0.25);

  const swayLeftStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${(wave.value - 0.5) * 4.5}deg` }],
  }));

  const swayRightStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${(0.5 - wave.value) * 3.8}deg` }],
  }));

  return (
    <View style={[styles.artBox, { width: size, height: size }]}>
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Ellipse cx="50" cy="88" rx="30" ry="6" fill="rgba(4, 10, 18, 0.45)" />
        {/* Carved Stone Planter */}
        <Path d="M24 73 L76 73 L71 87 L29 87 Z" fill="#475569" stroke="#94A3B8" strokeWidth="1.4" />
        <Rect x="22" y="70" width="56" height="5" rx="2" fill="#64748B" stroke="#CBD5E1" strokeWidth="1" />
      </Svg>

      {/* Left & Center Swaying Stalks */}
      <Animated.View style={[StyleSheet.absoluteFill, swayLeftStyle]}>
        <Svg width={size} height={size} viewBox="0 0 100 100">
          <Line x1="36" y1="71" x2="33" y2="20" stroke="#2E8B57" strokeWidth="5.2" strokeLinecap="round" />
          <Line x1="32" y1="54" x2="38" y2="54" stroke="#A7F3D0" strokeWidth="1.4" />
          <Line x1="31" y1="38" x2="37" y2="38" stroke="#A7F3D0" strokeWidth="1.4" />
          <Line x1="50" y1="71" x2="50" y2="14" stroke="#10B981" strokeWidth="5.6" strokeLinecap="round" />
          <Line x1="46" y1="50" x2="54" y2="50" stroke="#D1FAE5" strokeWidth="1.5" />
          <Line x1="46" y1="32" x2="54" y2="32" stroke="#D1FAE5" strokeWidth="1.5" />
          {/* Leaves */}
          <Path d="M33 34 Q18 28 14 35 Q24 38 33 34 Z" fill="#34D399" />
          <Path d="M33 24 Q20 14 16 21 Q25 25 33 24 Z" fill="#6EE7B7" />
          <Path d="M50 22 Q36 12 32 19 Q41 23 50 22 Z" fill="#34D399" />
          <Path d="M50 18 Q65 10 69 17 Q59 21 50 18 Z" fill="#6EE7B7" />
        </Svg>
      </Animated.View>

      {/* Right Swaying Stalk */}
      <Animated.View style={[StyleSheet.absoluteFill, swayRightStyle]}>
        <Svg width={size} height={size} viewBox="0 0 100 100">
          <Line x1="65" y1="71" x2="68" y2="24" stroke="#059669" strokeWidth="4.8" strokeLinecap="round" />
          <Line x1="63" y1="52" x2="70" y2="52" stroke="#A7F3D0" strokeWidth="1.3" />
          <Line x1="64" y1="36" x2="71" y2="36" stroke="#A7F3D0" strokeWidth="1.3" />
          <Path d="M67 36 Q82 29 86 36 Q76 40 67 36 Z" fill="#34D399" />
          <Path d="M68 25 Q80 16 84 23 Q75 26 68 25 Z" fill="#6EE7B7" />
        </Svg>
      </Animated.View>
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* 4. Plum Blossom Tree (寒梅映月树)                                           */
/* -------------------------------------------------------------------------- */
function PlumBlossomTreeArt({ size, animate }: InternalArtProps) {
  const uid = useId();
  const sway = useGentleWave(3400, animate, 0.2);
  const petalLoop = useLoopCycle(3900, animate);

  const canopyStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${(sway.value - 0.5) * 2.8}deg` }],
  }));

  const petal1Style = useAnimatedStyle(() => {
    const p = petalLoop.value;
    const opacity = p < 0.15 ? p / 0.15 : p > 0.8 ? (1 - p) / 0.2 : 1;
    return {
      opacity: opacity * 0.92,
      transform: [
        { translateX: Math.sin(p * Math.PI * 2) * 6 },
        { translateY: p * 38 },
        { rotate: `${p * 180}deg` },
      ],
    };
  });

  const petal2Style = useAnimatedStyle(() => {
    const p = (petalLoop.value + 0.52) % 1;
    const opacity = p < 0.15 ? p / 0.15 : p > 0.8 ? (1 - p) / 0.2 : 1;
    return {
      opacity: opacity * 0.88,
      transform: [
        { translateX: Math.cos(p * Math.PI * 2) * 5 },
        { translateY: p * 34 },
        { rotate: `${-p * 150}deg` },
      ],
    };
  });

  return (
    <View style={[styles.artBox, { width: size, height: size }]}>
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Defs>
          <RadialGradient id={`plumGlow-${uid}`} cx="50%" cy="38%" r="45%">
            <Stop offset="0%" stopColor="#F472B6" stopOpacity="0.34" />
            <Stop offset="100%" stopColor="#F472B6" stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Circle cx="50" cy="38" r="42" fill={`url(#plumGlow-${uid})`} />
        <Ellipse cx="52" cy="90" rx="28" ry="6" fill="rgba(4, 10, 18, 0.45)" />
        {/* Gnarled Chinese Plum Trunk */}
        <Path
          d="M48 89 C46 74, 54 66, 50 54 C46 44, 34 38, 22 30"
          fill="none"
          stroke="#4A2718"
          strokeWidth="6.5"
          strokeLinecap="round"
        />
        <Path
          d="M50 56 C58 46, 68 40, 80 32"
          fill="none"
          stroke="#4A2718"
          strokeWidth="4.8"
          strokeLinecap="round"
        />
        <Path
          d="M49 48 C50 36, 54 24, 56 16"
          fill="none"
          stroke="#5C3220"
          strokeWidth="4"
          strokeLinecap="round"
        />
      </Svg>

      {/* Swaying Plum Blossoms */}
      <Animated.View style={[StyleSheet.absoluteFill, canopyStyle]}>
        <Svg width={size} height={size} viewBox="0 0 100 100">
          {[
            { cx: 24, cy: 30, r: 7 },
            { cx: 38, cy: 22, r: 8.5 },
            { cx: 56, cy: 17, r: 9 },
            { cx: 74, cy: 26, r: 8 },
            { cx: 64, cy: 38, r: 7.5 },
            { cx: 34, cy: 40, r: 7 },
            { cx: 50, cy: 31, r: 9.5 },
          ].map((b, i) => (
            <G key={i}>
              <Circle cx={b.cx} cy={b.cy} r={b.r} fill={i % 2 === 0 ? '#E11D48' : '#FB7185'} />
              <Circle cx={b.cx} cy={b.cy} r={b.r * 0.38} fill="#FDE68A" />
            </G>
          ))}
        </Svg>
      </Animated.View>

      {/* Falling Plum Petals */}
      <Animated.View style={[StyleSheet.absoluteFill, petal1Style]} pointerEvents="none">
        <Svg width={size} height={size} viewBox="0 0 100 100">
          <Ellipse cx="32" cy="38" rx="3" ry="1.8" fill="#FDA4AF" />
        </Svg>
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, petal2Style]} pointerEvents="none">
        <Svg width={size} height={size} viewBox="0 0 100 100">
          <Ellipse cx="68" cy="40" rx="2.8" ry="1.7" fill="#FB7185" />
        </Svg>
      </Animated.View>
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* 5. Peach Blossom Tree (灼灼桃花树)                                          */
/* -------------------------------------------------------------------------- */
function PeachBlossomTreeArt({ size, animate }: InternalArtProps) {
  const uid = useId();
  const sway = useGentleWave(3600, animate, 0.55);
  const petalLoop = useLoopCycle(4300, animate);

  const canopyStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${(sway.value - 0.5) * 2.6}deg` }],
  }));

  const petalStyle = useAnimatedStyle(() => {
    const p = petalLoop.value;
    const opacity = p < 0.15 ? p / 0.15 : p > 0.8 ? (1 - p) / 0.2 : 1;
    return {
      opacity: opacity * 0.9,
      transform: [
        { translateX: Math.sin(p * Math.PI * 2 + 1) * 7 },
        { translateY: p * 36 },
        { rotate: `${p * 140}deg` },
      ],
    };
  });

  return (
    <View style={[styles.artBox, { width: size, height: size }]}>
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Defs>
          <RadialGradient id={`peachGlow-${uid}`} cx="50%" cy="36%" r="48%">
            <Stop offset="0%" stopColor="#FBBF24" stopOpacity="0.22" />
            <Stop offset="60%" stopColor="#F9A8D4" stopOpacity="0.25" />
            <Stop offset="100%" stopColor="#F9A8D4" stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Circle cx="50" cy="36" r="44" fill={`url(#peachGlow-${uid})`} />
        <Ellipse cx="50" cy="90" rx="28" ry="6" fill="rgba(4, 10, 18, 0.45)" />
        {/* Sculptural Warm Wood Trunk */}
        <Path d="M44 89 C45 73, 47 62, 50 50 C53 62, 55 73, 56 89 Z" fill="#6D3B23" />
        <Path d="M50 52 L28 34 M50 52 L72 34 M50 48 L50 22" stroke="#6D3B23" strokeWidth="4.6" strokeLinecap="round" />
      </Svg>

      <Animated.View style={[StyleSheet.absoluteFill, canopyStyle]}>
        <Svg width={size} height={size} viewBox="0 0 100 100">
          <Circle cx="30" cy="35" r="16" fill="#F472B6" fillOpacity="0.85" />
          <Circle cx="70" cy="35" r="16" fill="#F472B6" fillOpacity="0.85" />
          <Circle cx="50" cy="24" r="19" fill="#F9A8D4" fillOpacity="0.92" />
          <Circle cx="42" cy="36" r="13" fill="#FBCFE8" fillOpacity="0.88" />
          <Circle cx="60" cy="34" r="13" fill="#FBCFE8" fillOpacity="0.88" />
          {/* Blossom centers */}
          <Circle cx="30" cy="33" r="2.2" fill="#FDE68A" />
          <Circle cx="50" cy="21" r="2.5" fill="#FDE68A" />
          <Circle cx="68" cy="32" r="2.2" fill="#FDE68A" />
        </Svg>
      </Animated.View>

      <Animated.View style={[StyleSheet.absoluteFill, petalStyle]} pointerEvents="none">
        <Svg width={size} height={size} viewBox="0 0 100 100">
          <Ellipse cx="44" cy="40" rx="3" ry="1.8" fill="#FBCFE8" />
          <Ellipse cx="62" cy="45" rx="2.6" ry="1.5" fill="#F9A8D4" />
        </Svg>
      </Animated.View>
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* 6. Red Silk Palace Lantern (红绸宫灯)                                       */
/* -------------------------------------------------------------------------- */
function RedPalaceLanternArt({ size, animate }: InternalArtProps) {
  const uid = useId();
  const swing = useGentleWave(2800, animate, 0.25);
  const pulse = useGentleWave(1900, animate, 0.6);

  const lanternStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${(swing.value - 0.5) * 5.2}deg` }],
  }));

  const tasselStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${(swing.value - 0.5) * 9}deg` }],
  }));

  const glowStyle = useAnimatedStyle(() => ({
    opacity: 0.45 + pulse.value * 0.45,
    transform: [{ scale: 0.94 + pulse.value * 0.12 }],
  }));

  return (
    <View style={[styles.artBox, { width: size, height: size }]}>
      <Animated.View style={[StyleSheet.absoluteFill, glowStyle]}>
        <Svg width={size} height={size} viewBox="0 0 100 100">
          <Defs>
            <RadialGradient id={`lanternGlow-${uid}`} cx="50%" cy="44%" r="46%">
              <Stop offset="0%" stopColor="#FBBF24" stopOpacity="0.65" />
              <Stop offset="55%" stopColor="#EF4444" stopOpacity="0.28" />
              <Stop offset="100%" stopColor="#EF4444" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Circle cx="50" cy="44" r="44" fill={`url(#lanternGlow-${uid})`} />
        </Svg>
      </Animated.View>

      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Ellipse cx="50" cy="91" rx="22" ry="5" fill="rgba(4, 10, 18, 0.45)" />
        {/* Wooden hook stand */}
        <Line x1="50" y1="8" x2="50" y2="20" stroke="#F7D08A" strokeWidth="2.4" />
      </Svg>

      <Animated.View style={[StyleSheet.absoluteFill, lanternStyle]}>
        <Svg width={size} height={size} viewBox="0 0 100 100">
          {/* Top & Bottom Gold-Wood Caps */}
          <Rect x="34" y="18" width="32" height="6" rx="2" fill="#78350F" stroke="#F7D08A" strokeWidth="1.3" />
          {/* Crimson Silk Body */}
          <Ellipse cx="50" cy="44" rx="24" ry="21" fill="#B91C1C" stroke="#F7D08A" strokeWidth="1.6" />
          <Ellipse cx="50" cy="44" rx="14" ry="21" fill="none" stroke="#F7D08A" strokeWidth="1.1" strokeOpacity="0.7" />
          <Ellipse cx="50" cy="44" rx="6" ry="21" fill="#EF4444" fillOpacity="0.55" stroke="#F7D08A" strokeWidth="0.9" />
          <Circle cx="50" cy="44" r="7" fill="#FDE68A" fillOpacity="0.45" />
          <Rect x="36" y="63" width="28" height="6" rx="2" fill="#78350F" stroke="#F7D08A" strokeWidth="1.3" />
        </Svg>
      </Animated.View>

      <Animated.View style={[StyleSheet.absoluteFill, tasselStyle]}>
        <Svg width={size} height={size} viewBox="0 0 100 100">
          <Circle cx="50" cy="72" r="2.6" fill="#F7D08A" />
          <Line x1="50" y1="74" x2="50" y2="88" stroke="#DC2626" strokeWidth="3.2" strokeLinecap="round" />
          <Line x1="47" y1="76" x2="46" y2="87" stroke="#F7D08A" strokeWidth="1.2" strokeLinecap="round" />
          <Line x1="53" y1="76" x2="54" y2="87" stroke="#F7D08A" strokeWidth="1.2" strokeLinecap="round" />
        </Svg>
      </Animated.View>
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* 7. Traditional Chinese Knot (吉祥中国结)                                    */
/* -------------------------------------------------------------------------- */
function ChineseKnotArt({ size, animate }: InternalArtProps) {
  const sway = useGentleWave(2600, animate, 0.35);

  const knotStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${(sway.value - 0.5) * 4}deg` }],
  }));

  const tasselsStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${(sway.value - 0.5) * 9.5}deg` }],
  }));

  return (
    <View style={[styles.artBox, { width: size, height: size }]}>
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Ellipse cx="50" cy="91" rx="20" ry="4.5" fill="rgba(4, 10, 18, 0.42)" />
        <Line x1="50" y1="10" x2="50" y2="20" stroke="#F7D08A" strokeWidth="2.2" />
      </Svg>

      <Animated.View style={[StyleSheet.absoluteFill, knotStyle]}>
        <Svg width={size} height={size} viewBox="0 0 100 100">
          {/* Outer decorative loops */}
          <Circle cx="50" cy="23" r="6" fill="none" stroke="#DC2626" strokeWidth="3.2" />
          <Circle cx="28" cy="45" r="6" fill="none" stroke="#DC2626" strokeWidth="3.2" />
          <Circle cx="72" cy="45" r="6" fill="none" stroke="#DC2626" strokeWidth="3.2" />
          {/* Diamond Pan Chang Knot */}
          <Polygon
            points="50,24 72,45 50,66 28,45"
            fill="#991B1B"
            stroke="#F7D08A"
            strokeWidth="1.8"
          />
          <Line x1="39" y1="35" x2="61" y2="55" stroke="#EF4444" strokeWidth="3.6" strokeLinecap="round" />
          <Line x1="61" y1="35" x2="39" y2="55" stroke="#EF4444" strokeWidth="3.6" strokeLinecap="round" />
          <Circle cx="50" cy="45" r="4.5" fill="#F7D08A" />
        </Svg>
      </Animated.View>

      <Animated.View style={[StyleSheet.absoluteFill, tasselsStyle]}>
        <Svg width={size} height={size} viewBox="0 0 100 100">
          <Circle cx="50" cy="69" r="3.2" fill="#F7D08A" />
          <Line x1="46" y1="71" x2="43" y2="88" stroke="#DC2626" strokeWidth="3" strokeLinecap="round" />
          <Line x1="50" y1="72" x2="50" y2="89" stroke="#B91C1C" strokeWidth="3.2" strokeLinecap="round" />
          <Line x1="54" y1="71" x2="57" y2="88" stroke="#DC2626" strokeWidth="3" strokeLinecap="round" />
        </Svg>
      </Animated.View>
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* 8. Folding Silk Fan (折扇清风)                                               */
/* -------------------------------------------------------------------------- */
function FoldingFanArt({ size, animate }: InternalArtProps) {
  const uid = useId();
  const wave = useGentleWave(3100, animate, 0.4);

  const fanStyle = useAnimatedStyle(() => ({
    transform: [
      { scaleX: 0.84 + wave.value * 0.2 },
      { rotate: `${(wave.value - 0.5) * 6}deg` },
    ],
  }));

  return (
    <View style={[styles.artBox, { width: size, height: size }]}>
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Ellipse cx="50" cy="86" rx="24" ry="5" fill="rgba(4, 10, 18, 0.42)" />
      </Svg>

      <Animated.View style={[StyleSheet.absoluteFill, fanStyle]}>
        <Svg width={size} height={size} viewBox="0 0 100 100">
          <Defs>
            <LinearGradient id={`fanSilk-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <Stop offset="0%" stopColor="#FEF3C7" />
              <Stop offset="55%" stopColor="#FDE68A" />
              <Stop offset="100%" stopColor="#F59E0B" />
            </LinearGradient>
          </Defs>
          {/* Silk Fan Leaf */}
          <Path
            d="M14 44 C26 18, 74 18, 86 44 L66 64 C56 56, 44 56, 34 64 Z"
            fill={`url(#fanSilk-${uid})`}
            stroke="#B45309"
            strokeWidth="1.6"
          />
          {/* Painted ink landscape & plum blossom */}
          <Path d="M28 45 Q42 32 52 44 Q62 34 72 44" fill="none" stroke="#334155" strokeWidth="1.6" strokeLinecap="round" />
          <Circle cx="64" cy="34" r="3" fill="#E11D48" />
          <Circle cx="70" cy="38" r="2.4" fill="#FB7185" />
          {/* Bamboo Ribs */}
          {[22, 34, 46, 54, 66, 78].map((x, idx) => (
            <Line
              key={idx}
              x1="50"
              y1="78"
              x2={x}
              y2="46"
              stroke="#78350F"
              strokeWidth="2.1"
              strokeLinecap="round"
            />
          ))}
          <Circle cx="50" cy="78" r="3.6" fill="#F7D08A" stroke="#78350F" strokeWidth="1.2" />
        </Svg>
      </Animated.View>
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* 9. Chinese Lion Dance Ornament (瑞狮呈祥摆件)                                */
/* -------------------------------------------------------------------------- */
function LionDanceArt({ size, animate }: InternalArtProps) {
  const uid = useId();
  const bob = useGentleWave(2100, animate, 0.3);
  const shimmer = useGentleWave(1600, animate, 0.7);

  const headStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: (bob.value - 0.5) * -3.2 },
      { rotate: `${(bob.value - 0.5) * 4.5}deg` },
    ],
  }));

  const auraStyle = useAnimatedStyle(() => ({
    opacity: 0.35 + shimmer.value * 0.45,
  }));

  return (
    <View style={[styles.artBox, { width: size, height: size }]}>
      <Animated.View style={[StyleSheet.absoluteFill, auraStyle]}>
        <Svg width={size} height={size} viewBox="0 0 100 100">
          <Defs>
            <RadialGradient id={`lionGlow-${uid}`} cx="50%" cy="48%" r="45%">
              <Stop offset="0%" stopColor="#FBBF24" stopOpacity="0.45" />
              <Stop offset="100%" stopColor="#FBBF24" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Circle cx="50" cy="48" r="42" fill={`url(#lionGlow-${uid})`} />
        </Svg>
      </Animated.View>

      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Ellipse cx="50" cy="89" rx="28" ry="5.5" fill="rgba(4, 10, 18, 0.45)" />
        {/* Silk Cape / Base */}
        <Path d="M26 68 L74 68 L80 86 L20 86 Z" fill="#B91C1C" stroke="#F7D08A" strokeWidth="1.5" />
        <Path d="M32 76 L68 76" stroke="#F7D08A" strokeWidth="2.2" strokeDasharray="4 4" />
      </Svg>

      <Animated.View style={[StyleSheet.absoluteFill, headStyle]}>
        <Svg width={size} height={size} viewBox="0 0 100 100">
          {/* Lion Ears */}
          <Circle cx="24" cy="34" r="9" fill="#DC2626" stroke="#F7D08A" strokeWidth="1.6" />
          <Circle cx="76" cy="34" r="9" fill="#DC2626" stroke="#F7D08A" strokeWidth="1.6" />
          {/* Lion Head */}
          <Ellipse cx="50" cy="46" rx="26" ry="22" fill="#DC2626" stroke="#F7D08A" strokeWidth="1.8" />
          {/* Horn & Fluffy Brow */}
          <Polygon points="50,14 55,26 45,26" fill="#F7D08A" />
          <Ellipse cx="38" cy="38" rx="9" ry="5" fill="#FEF3C7" />
          <Ellipse cx="62" cy="38" rx="9" ry="5" fill="#FEF3C7" />
          {/* Expressive Eyes */}
          <Circle cx="38" cy="44" r="4.5" fill="#1E293B" stroke="#F7D08A" strokeWidth="1.2" />
          <Circle cx="62" cy="44" r="4.5" fill="#1E293B" stroke="#F7D08A" strokeWidth="1.2" />
          <Circle cx="39" cy="43" r="1.5" fill="#FFFFFF" />
          <Circle cx="63" cy="43" r="1.5" fill="#FFFFFF" />
          {/* Jade Nose & Beard */}
          <Ellipse cx="50" cy="52" rx="6" ry="4" fill="#10B981" stroke="#F7D08A" strokeWidth="1.2" />
          <Path d="M30 60 Q50 70 70 60" fill="none" stroke="#FEF3C7" strokeWidth="4" strokeLinecap="round" />
        </Svg>
      </Animated.View>
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* 10. Chinese Stone Lantern (庭院石灯笼)                                      */
/* -------------------------------------------------------------------------- */
function StoneLanternArt({ size, animate }: InternalArtProps) {
  const uid = useId();
  const pulse = useGentleWave(2200, animate, 0.5);

  const glowStyle = useAnimatedStyle(() => ({
    opacity: 0.45 + pulse.value * 0.45,
    transform: [{ scale: 0.94 + pulse.value * 0.1 }],
  }));

  return (
    <View style={[styles.artBox, { width: size, height: size }]}>
      <Animated.View style={[StyleSheet.absoluteFill, glowStyle]}>
        <Svg width={size} height={size} viewBox="0 0 100 100">
          <Defs>
            <RadialGradient id={`stoneGlow-${uid}`} cx="50%" cy="46%" r="44%">
              <Stop offset="0%" stopColor="#FDE68A" stopOpacity="0.65" />
              <Stop offset="100%" stopColor="#F59E0B" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Circle cx="50" cy="46" r="40" fill={`url(#stoneGlow-${uid})`} />
        </Svg>
      </Animated.View>

      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Ellipse cx="50" cy="90" rx="26" ry="5.5" fill="rgba(4, 10, 18, 0.48)" />
        {/* Stone Pedestal & Pillar */}
        <Path d="M32 80 L68 80 L72 88 L28 88 Z" fill="#64748B" stroke="#CBD5E1" strokeWidth="1.2" />
        <Rect x="43" y="56" width="14" height="24" fill="#94A3B8" stroke="#CBD5E1" strokeWidth="1.1" />
        {/* Firebox Chamber */}
        <Rect x="36" y="37" width="28" height="19" rx="2" fill="#475569" stroke="#CBD5E1" strokeWidth="1.3" />
        <Rect x="42" y="40" width="16" height="13" rx="2" fill="#FDE68A" />
        <Line x1="50" y1="40" x2="50" y2="53" stroke="#475569" strokeWidth="1.6" />
        {/* Curved Pagoda Stone Roof */}
        <Path d="M22 38 Q50 20 78 38 L70 40 L30 40 Z" fill="#64748B" stroke="#E2E8F0" strokeWidth="1.3" />
        <Circle cx="50" cy="21" r="4" fill="#94A3B8" stroke="#E2E8F0" strokeWidth="1.1" />
      </Svg>
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* 11. Koi Pond (锦鲤戏水池)                                                   */
/* -------------------------------------------------------------------------- */
function KoiPondArt({ size, animate }: InternalArtProps) {
  const uid = useId();
  const koiLoop = useLoopCycle(4600, animate);

  const koiStyle = useAnimatedStyle(() => {
    const angle = koiLoop.value * Math.PI * 2;
    return {
      transform: [
        { translateX: Math.cos(angle) * 6 },
        { translateY: Math.sin(angle) * 3.5 },
        { rotate: `${Math.sin(angle) * 14}deg` },
      ],
    };
  });

  const rippleStyle = useAnimatedStyle(() => {
    const p = koiLoop.value;
    return {
      opacity: (1 - p) * 0.65,
      transform: [{ scale: 0.72 + p * 0.35 }],
    };
  });

  return (
    <View style={[styles.artBox, { width: size, height: size }]}>
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Defs>
          <RadialGradient id={`koiWater-${uid}`} cx="50%" cy="50%" r="50%">
            <Stop offset="0%" stopColor="#14B8A6" />
            <Stop offset="70%" stopColor="#0F766E" />
            <Stop offset="100%" stopColor="#115E59" />
          </RadialGradient>
        </Defs>
        <Ellipse cx="50" cy="84" rx="42" ry="9" fill="rgba(4, 10, 18, 0.45)" />
        {/* Natural Stone Border */}
        <Ellipse cx="50" cy="56" rx="44" ry="27" fill="#475569" stroke="#94A3B8" strokeWidth="1.6" />
        {/* Jade Water */}
        <Ellipse cx="50" cy="56" rx="38" ry="21" fill={`url(#koiWater-${uid})`} />
        {/* Lotus Leaf & Moon Reflection */}
        <Ellipse cx="26" cy="48" rx="8" ry="4.5" fill="#10B981" stroke="#6EE7B7" strokeWidth="0.8" />
        <Circle cx="70" cy="45" r="4.5" fill="#FEF3C7" fillOpacity="0.45" />
      </Svg>

      {/* Concentric Water Ripples */}
      <Animated.View style={[StyleSheet.absoluteFill, rippleStyle]} pointerEvents="none">
        <Svg width={size} height={size} viewBox="0 0 100 100">
          <Ellipse cx="50" cy="56" rx="24" ry="12" fill="none" stroke="#99F6E4" strokeWidth="1.2" />
        </Svg>
      </Animated.View>

      {/* Swimming Red & Gold Koi */}
      <Animated.View style={[StyleSheet.absoluteFill, koiStyle]} pointerEvents="none">
        <Svg width={size} height={size} viewBox="0 0 100 100">
          <Ellipse cx="44" cy="56" rx="8" ry="3.4" fill="#EF4444" stroke="#FEF2F2" strokeWidth="0.9" />
          <Polygon points="35,56 30,52 30,60" fill="#FCA5A5" />
          <Ellipse cx="58" cy="61" rx="7" ry="3" fill="#FBBF24" stroke="#FEF3C7" strokeWidth="0.8" />
          <Polygon points="66,61 71,57 71,65" fill="#FDE68A" />
        </Svg>
      </Animated.View>
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* 12. Classical Moon Gate (月洞门)                                            */
/* -------------------------------------------------------------------------- */
function MoonGateArt({ size, animate }: InternalArtProps) {
  const uid = useId();
  const mist = useGentleWave(3400, animate, 0.35);

  const mistStyle = useAnimatedStyle(() => ({
    opacity: 0.35 + mist.value * 0.4,
    transform: [{ translateX: (mist.value - 0.5) * 4 }],
  }));

  return (
    <View style={[styles.artBox, { width: size, height: size }]}>
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Defs>
          <RadialGradient id={`gateMoon-${uid}`} cx="50%" cy="48%" r="42%">
            <Stop offset="0%" stopColor="#E0E7FF" stopOpacity="0.45" />
            <Stop offset="100%" stopColor="#1E293B" stopOpacity="0.85" />
          </RadialGradient>
        </Defs>
        <Ellipse cx="50" cy="90" rx="40" ry="6" fill="rgba(4, 10, 18, 0.48)" />
        {/* Courtyard Wall */}
        <Rect x="14" y="24" width="72" height="64" rx="4" fill="#CBD5E1" stroke="#64748B" strokeWidth="1.6" />
        {/* Upturned Dark Tile Roof */}
        <Path d="M8 26 Q50 12 92 26 L86 30 L14 30 Z" fill="#334155" stroke="#94A3B8" strokeWidth="1.3" />
        {/* Circular Moon Gate Cutout */}
        <Circle cx="50" cy="58" r="22" fill={`url(#gateMoon-${uid})`} stroke="#475569" strokeWidth="3.2" />
        {/* Distant Bamboo & Moon inside Gate */}
        <Circle cx="56" cy="48" r="5" fill="#FEF3C7" fillOpacity="0.85" />
        <Line x1="40" y1="78" x2="42" y2="42" stroke="#10B981" strokeWidth="2.4" />
      </Svg>

      <Animated.View style={[StyleSheet.absoluteFill, mistStyle]} pointerEvents="none">
        <Svg width={size} height={size} viewBox="0 0 100 100">
          <Ellipse cx="50" cy="68" rx="16" ry="5" fill="#E0F2FE" fillOpacity="0.35" />
        </Svg>
      </Animated.View>
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* 13. Miniature Wooden Pavilion (飞檐凉亭)                                    */
/* -------------------------------------------------------------------------- */
function WoodenPavilionArt({ size, animate }: InternalArtProps) {
  const uid = useId();
  const lanternFlicker = useGentleWave(1800, animate, 0.4);
  const lanternSway = useGentleWave(2600, animate, 0.2);

  const glowStyle = useAnimatedStyle(() => ({
    opacity: 0.5 + lanternFlicker.value * 0.45,
  }));

  const lanternsStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${(lanternSway.value - 0.5) * 4}deg` }],
  }));

  return (
    <View style={[styles.artBox, { width: size, height: size }]}>
      <Animated.View style={[StyleSheet.absoluteFill, glowStyle]}>
        <Svg width={size} height={size} viewBox="0 0 100 100">
          <Defs>
            <RadialGradient id={`pavGlow-${uid}`} cx="50%" cy="54%" r="44%">
              <Stop offset="0%" stopColor="#FBBF24" stopOpacity="0.52" />
              <Stop offset="100%" stopColor="#F59E0B" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Circle cx="50" cy="54" r="42" fill={`url(#pavGlow-${uid})`} />
        </Svg>
      </Animated.View>

      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Ellipse cx="50" cy="91" rx="42" ry="6" fill="rgba(4, 10, 18, 0.48)" />
        {/* Stone Terrace */}
        <Rect x="16" y="79" width="68" height="9" rx="2" fill="#94A3B8" stroke="#E2E8F0" strokeWidth="1.2" />
        {/* Crimson Wooden Pillars */}
        <Rect x="25" y="45" width="5" height="34" fill="#991B1B" />
        <Rect x="70" y="45" width="5" height="34" fill="#991B1B" />
        <Rect x="47.5" y="45" width="5" height="34" fill="#7F1D1D" />
        {/* Upper & Lower Upturned Flying Eaves (飞檐) */}
        <Path d="M8 48 Q50 30 92 48 L80 51 L20 51 Z" fill="#334155" stroke="#F7D08A" strokeWidth="1.3" />
        <Path d="M20 33 Q50 18 80 33 L70 36 L30 36 Z" fill="#1E293B" stroke="#F7D08A" strokeWidth="1.3" />
        {/* Gold Roof Finial */}
        <Circle cx="50" cy="18" r="3.5" fill="#F7D08A" />
      </Svg>

      {/* Hanging Eaves Lanterns */}
      <Animated.View style={[StyleSheet.absoluteFill, lanternsStyle]} pointerEvents="none">
        <Svg width={size} height={size} viewBox="0 0 100 100">
          <Line x1="20" y1="49" x2="20" y2="54" stroke="#F7D08A" strokeWidth="1.2" />
          <Ellipse cx="20" cy="58" rx="4.5" ry="5.5" fill="#EF4444" stroke="#F7D08A" strokeWidth="1" />
          <Line x1="80" y1="49" x2="80" y2="54" stroke="#F7D08A" strokeWidth="1.2" />
          <Ellipse cx="80" cy="58" rx="4.5" ry="5.5" fill="#EF4444" stroke="#F7D08A" strokeWidth="1" />
        </Svg>
      </Animated.View>
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* Public Dispatcher                                                          */
/* -------------------------------------------------------------------------- */

export const GardenDecorationArtwork = memo(function GardenDecorationArtwork({
  decorationId,
  size = 64,
  isActive = true,
}: GardenDecorationArtworkProps) {
  const reduceMotion = useReduceMotion();
  const animate = isActive && !reduceMotion;

  switch (decorationId) {
    case 'small_flower':
      return <PorcelainLotusBowlArt size={size} animate={animate} />;
    case 'glowing_flower':
      return <TeaSetArt size={size} animate={animate} />;
    case 'rose_bush':
      return <BambooGroveArt size={size} animate={animate} />;
    case 'cherry_blossom_tree':
      return <PlumBlossomTreeArt size={size} animate={animate} />;
    case 'moonflower_tree':
      return <PeachBlossomTreeArt size={size} animate={animate} />;
    case 'star_lantern':
      return <RedPalaceLanternArt size={size} animate={animate} />;
    case 'crescent_moon_ornament':
      return <ChineseKnotArt size={size} animate={animate} />;
    case 'floating_constellation':
      return <FoldingFanArt size={size} animate={animate} />;
    case 'shooting_star_fountain':
      return <LionDanceArt size={size} animate={animate} />;
    case 'stone_pathway':
      return <StoneLanternArt size={size} animate={animate} />;
    case 'small_pond':
      return <KoiPondArt size={size} animate={animate} />;
    case 'magical_archway':
      return <MoonGateArt size={size} animate={animate} />;
    case 'moonlit_fountain':
      return <WoodenPavilionArt size={size} animate={animate} />;
  }
});

const styles = StyleSheet.create({
  artBox: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
});
