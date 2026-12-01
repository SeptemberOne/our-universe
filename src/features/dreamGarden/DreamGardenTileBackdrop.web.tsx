import { LinearGradient } from 'expo-linear-gradient';
import { createElement, memo, useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';

import { colors } from '@/theme/tokens';

const VIDEO_URL = '/videos/dream-garden-loop.mp4';
const POSTER_URL = '/images/dream-garden-poster.jpg';
const VIDEO_INTRINSIC_WIDTH = 540;
const VIDEO_INTRINSIC_HEIGHT = 960;
const SLOW_PLAYBACK_RATE = 0.85;

const TILE_MEDIA_STYLE = {
  position: 'absolute' as const,
  top: 0,
  left: 0,
  width: '100%',
  height: '100%',
  objectFit: 'cover' as const,
  objectPosition: 'center 46%',
  pointerEvents: 'none' as const,
  userSelect: 'none' as const,
};

export interface DreamGardenTileBackdropProps {
  readonly isActive?: boolean;
}

/**
 * Clipped preview window of the Dream Garden looping video for the Home screen tile (web).
 * Reuses the exact dream-garden-loop.mp4 asset and pauses when Home is unfocused.
 */
export const DreamGardenTileBackdrop = memo(function DreamGardenTileBackdrop({
  isActive = true,
}: DreamGardenTileBackdropProps) {
  const [reduceMotion, setReduceMotion] = useState(false);
  const [isVideoReady, setIsVideoReady] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const handleVideoReady = useCallback(() => {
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

  const shouldPlay = isActive && !reduceMotion;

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

    if (shouldPlay) {
      void video.play().catch(() => {});
    } else {
      video.pause();
    }
  }, [shouldPlay]);

  return (
    <View style={styles.container} pointerEvents="none" accessible={false}>
      {createElement('img', {
        src: POSTER_URL,
        width: VIDEO_INTRINSIC_WIDTH,
        height: VIDEO_INTRINSIC_HEIGHT,
        alt: '',
        decoding: 'sync',
        'aria-hidden': true,
        style: TILE_MEDIA_STYLE,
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
            onLoadedData: handleVideoReady,
            onCanPlay: handleVideoReady,
            onPlaying: handleVideoReady,
            'aria-hidden': true,
            style: {
              ...TILE_MEDIA_STYLE,
              opacity: isVideoReady ? 1 : 0,
            },
          })
        : null}

      {/* Subtle dark twilight scrim so Dream Garden title, subtitle & star count stay crisp */}
      <LinearGradient
        colors={[
          'rgba(8, 12, 28, 0.56)',
          'rgba(10, 16, 36, 0.32)',
          'rgba(7, 11, 26, 0.68)',
        ]}
        locations={[0, 0.48, 1]}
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
    backgroundColor: colors.background.midnight,
    overflow: 'hidden',
  },
});
