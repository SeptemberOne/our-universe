import { LinearGradient } from 'expo-linear-gradient';
import { createElement, memo, useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';

import { colors } from '@/theme/tokens';

import { DreamGardenParticles } from './DreamGardenParticles';

const VIDEO_URL = '/videos/dream-garden-loop.mp4';
const POSTER_URL = '/images/dream-garden-poster.jpg';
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
 * Full-screen seamlessly looping fairy-tale garden video backdrop for Web & mobile Safari.
 * Locks viewport geometry immediately and reveals the <video> only once its pixel-identical
 * frame 0 is decoded so there is zero horizontal snap, poster jump, or flash.
 */
export const DreamGardenBackdrop = memo(function DreamGardenBackdrop({
  isActive = true,
}: {
  readonly isActive?: boolean;
}) {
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

    if (reduceMotion || !isActive) {
      video.pause();
    } else {
      void video.play().catch(() => {
        // Autoplay may wait for gesture in strict environments; poster remains visible seamlessly.
      });
    }
  }, [isActive, reduceMotion]);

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

      {/* Gentle twilight vignette for text legibility without obscuring the central clearing */}
      <LinearGradient
        colors={[
          'rgba(7, 10, 24, 0.48)',
          'rgba(7, 10, 24, 0.12)',
          'rgba(7, 10, 24, 0.08)',
          'rgba(7, 10, 24, 0.56)',
        ]}
        locations={[0, 0.28, 0.68, 1]}
        style={StyleSheet.absoluteFill}
      />

      <DreamGardenParticles isActive={isActive} reduceMotion={reduceMotion} />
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
