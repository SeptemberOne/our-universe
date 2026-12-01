import { LinearGradient } from 'expo-linear-gradient';
import { useVideoPlayer, VideoView } from 'expo-video';
import { memo, useCallback, useEffect, useState } from 'react';
import { AccessibilityInfo, Image, StyleSheet, useWindowDimensions, View } from 'react-native';

import { colors } from '@/theme/tokens';

const HOME_VIDEO_SOURCE = require('../../assets/videos/home-celestial-loop.mp4') as number;
const HOME_POSTER_SOURCE = require('../../assets/images/home-celestial-poster.jpg') as number;

const SLOW_PLAYBACK_RATE = 0.85;

/**
 * Full-screen seamlessly looping celestial starlight video backdrop for the Home screen
 * on native iOS/Android. Reserves exact screen dimensions on frame 0 and reveals
 * VideoView on onFirstFrameRender over a pixel-identical frame-0 poster.
 */
export const HomeCelestialBackdrop = memo(function HomeCelestialBackdrop() {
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

  const player = useVideoPlayer(HOME_VIDEO_SOURCE, (instance) => {
    instance.loop = true;
    instance.muted = true;
    instance.playbackRate = SLOW_PLAYBACK_RATE;
    instance.play();
  });

  useEffect(() => {
    if (reduceMotion) {
      player.pause();
    } else {
      player.loop = true;
      player.muted = true;
      player.playbackRate = SLOW_PLAYBACK_RATE;
      player.play();
    }
  }, [player, reduceMotion]);

  const frameStyle = {
    width: windowWidth,
    height: windowHeight,
  };

  return (
    <View style={[styles.container, frameStyle]} pointerEvents="none" accessible={false}>
      <Image
        source={HOME_POSTER_SOURCE}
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
