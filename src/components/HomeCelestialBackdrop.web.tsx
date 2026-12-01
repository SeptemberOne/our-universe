import { LinearGradient } from 'expo-linear-gradient';
import { createElement, memo, useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';

import { colors } from '@/theme/tokens';

const VIDEO_URL = '/videos/home-celestial-loop.mp4';
const POSTER_URL = '/images/home-celestial-poster.jpg';
const VIDEO_INTRINSIC_WIDTH = 540;
const VIDEO_INTRINSIC_HEIGHT = 960;
const SLOW_PLAYBACK_RATE = 0.85;

const MEDIA_BASE_STYLE = {
  position: 'absolute' as const,
  top: 0,
  left: 0,
  width: '100%',
  height: '100%',
  objectFit: 'cover' as const,
  objectPosition: 'center center',
  pointerEvents: 'none' as const,
  userSelect: 'none' as const,
};

/**
 * Full-screen seamlessly looping celestial starlight video backdrop for the Home screen
 * on Web & mobile Safari. Locks viewport geometry immediately and reveals <video> only
 * once its pixel-identical frame 0 is decoded so there is zero snap, shift, or flash.
 */
export const HomeCelestialBackdrop = memo(function HomeCelestialBackdrop() {
  const [reduceMotion, setReduceMotion] = useState(false);
  const [isVideoReady, setIsVideoReady] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const handleVideoFrameReady = useCallback(() => {
    setIsVideoReady(true);
  }, []);

  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (active) {
          setReduceMotion(enabled);
        }
      })
      .catch(() => {});

    const mediaQuery =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;

    if (mediaQuery?.matches) {
      setReduceMotion(true);
    }

    const handleMediaChange = (event: MediaQueryListEvent) => {
      setReduceMotion(event.matches);
    };

    mediaQuery?.addEventListener?.('change', handleMediaChange);

    return () => {
      active = false;
      mediaQuery?.removeEventListener?.('change', handleMediaChange);
    };
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) {
      return;
    }
    video.muted = true;
    video.defaultMuted = true;
    video.loop = true;
    video.playbackRate = SLOW_PLAYBACK_RATE;

    if (video.readyState >= 2) {
      setIsVideoReady(true);
    }

    if (reduceMotion) {
      video.pause();
    } else {
      void video.play().catch(() => {
        // Autoplay may wait for gesture in strict environments; poster remains visible seamlessly.
      });
    }
  }, [reduceMotion]);

  return (
    <View
      style={[
        styles.container,
        {
          position: 'fixed',
          top: 0,
          left: 0,
          width: '100vw',
          height: '100dvh',
        } as unknown as Record<string, unknown>,
      ]}
      pointerEvents="none"
      accessible={false}
    >
      {createElement('img', {
        src: POSTER_URL,
        width: VIDEO_INTRINSIC_WIDTH,
        height: VIDEO_INTRINSIC_HEIGHT,
        alt: '',
        decoding: 'sync',
        'aria-hidden': true,
        style: MEDIA_BASE_STYLE,
      })}

      {!reduceMotion
        ? createElement('video', {
            ref: videoRef,
            src: VIDEO_URL,
            width: VIDEO_INTRINSIC_WIDTH,
            height: VIDEO_INTRINSIC_HEIGHT,
            autoPlay: true,
            loop: true,
            muted: true,
            playsInline: true,
            preload: 'auto',
            disablePictureInPicture: true,
            onLoadedData: handleVideoFrameReady,
            onCanPlay: handleVideoFrameReady,
            onPlaying: handleVideoFrameReady,
            'aria-hidden': true,
            style: {
              ...MEDIA_BASE_STYLE,
              opacity: isVideoReady ? 1 : 0,
            },
          })
        : null}

      {/* Subtle atmospheric vignette for effortless readability without dimming the stars */}
      <LinearGradient
        colors={[
          'rgba(6, 9, 22, 0.24)',
          'rgba(6, 9, 22, 0.04)',
          'rgba(6, 9, 22, 0.06)',
          'rgba(6, 9, 22, 0.34)',
        ]}
        locations={[0, 0.28, 0.72, 1]}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: colors.background.deepSpace,
    overflow: 'hidden',
  },
});
