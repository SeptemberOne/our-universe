import { LinearGradient } from 'expo-linear-gradient';
import { useVideoPlayer, VideoView } from 'expo-video';
import { memo, useCallback, useEffect, useState } from 'react';
import { AccessibilityInfo, Image, StyleSheet, useWindowDimensions, View } from 'react-native';

import { colors } from '@/theme/tokens';

import { DreamGardenParticles } from './DreamGardenParticles';

const GARDEN_VIDEO_SOURCE = require('../../../assets/videos/dream-garden-loop.mp4') as number;
const GARDEN_POSTER_SOURCE = require('../../../assets/images/dream-garden-poster.jpg') as number;

const SLOW_PLAYBACK_RATE = 0.85;

/**
 * Full-screen seamlessly looping fairy-tale garden video backdrop for native iOS/Android.
 * Reserves exact window dimensions on first render and reveals VideoView only on
 * onFirstFrameRender over a pixel-identical frame-0 poster to prevent any initial snap.
 */
export const DreamGardenBackdrop = memo(function DreamGardenBackdrop({
  isActive = true,
}: {
  readonly isActive?: boolean;
}) {
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const [reduceMotion, setReduceMotion] = useState(false);
  const [isFirstFrameReady, setIsFirstFrameReady] = useState(false);

  const handleFirstFrameRender = useCallback(() => {
    setIsFirstFrameReady(true);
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

  const player = useVideoPlayer(GARDEN_VIDEO_SOURCE, (instance) => {
    instance.loop = true;
    instance.muted = true;
    instance.playbackRate = SLOW_PLAYBACK_RATE;
    instance.play();
  });

  useEffect(() => {
    if (reduceMotion || !isActive) {
      player.pause();
    } else {
      player.loop = true;
      player.muted = true;
      player.playbackRate = SLOW_PLAYBACK_RATE;
      player.play();
    }
  }, [isActive, player, reduceMotion]);

  const frameStyle = {
    width: windowWidth,
    height: windowHeight,
  };

  return (
    <View style={[styles.container, frameStyle]} pointerEvents="none" accessible={false}>
      <Image
        source={GARDEN_POSTER_SOURCE}
        resizeMode="cover"
        fadeDuration={0}
        style={[styles.mediaLayer, frameStyle]}
      />

      {!reduceMotion ? (
        <VideoView
          player={player}
          style={[
            styles.mediaLayer,
            frameStyle,
            { opacity: isFirstFrameReady ? 1 : 0 },
          ]}
          contentFit="cover"
          nativeControls={false}
          allowsPictureInPicture={false}
          onFirstFrameRender={handleFirstFrameRender}
        />
      ) : null}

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

      <DreamGardenParticles
        width={windowWidth}
        height={windowHeight}
        isActive={isActive}
        reduceMotion={reduceMotion}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 0,
    left: 0,
    backgroundColor: colors.background.deepSpace,
    overflow: 'hidden',
  },
  mediaLayer: {
    position: 'absolute',
    top: 0,
    left: 0,
  },
});
