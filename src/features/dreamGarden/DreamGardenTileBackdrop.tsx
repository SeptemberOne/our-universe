import { LinearGradient } from 'expo-linear-gradient';
import { useVideoPlayer, VideoView } from 'expo-video';
import { memo, useCallback, useEffect, useState } from 'react';
import { AccessibilityInfo, Image, StyleSheet, View } from 'react-native';

import { colors } from '@/theme/tokens';

const GARDEN_VIDEO_SOURCE = require('../../../assets/videos/dream-garden-loop.mp4') as number;
const GARDEN_POSTER_SOURCE = require('../../../assets/images/dream-garden-poster.jpg') as number;
const SLOW_PLAYBACK_RATE = 0.85;

export interface DreamGardenTileBackdropProps {
  readonly isActive?: boolean;
}

/**
 * Clipped preview window of the Dream Garden looping video for the Home screen tile (native).
 * Pauses automatically when Home loses focus so it never competes with the full Dream Garden player.
 */
export const DreamGardenTileBackdrop = memo(function DreamGardenTileBackdrop({
  isActive = true,
}: DreamGardenTileBackdropProps) {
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

  const shouldPlay = isActive && !reduceMotion;

  const player = useVideoPlayer(GARDEN_VIDEO_SOURCE, (instance) => {
    instance.loop = true;
    instance.muted = true;
    instance.playbackRate = SLOW_PLAYBACK_RATE;
    if (shouldPlay) {
      instance.play();
    }
  });

  useEffect(() => {
    if (shouldPlay) {
      player.loop = true;
      player.muted = true;
      player.playbackRate = SLOW_PLAYBACK_RATE;
      player.play();
    } else {
      player.pause();
    }
  }, [player, shouldPlay]);

  return (
    <View style={styles.container} pointerEvents="none" accessible={false}>
      <Image
        source={GARDEN_POSTER_SOURCE}
        resizeMode="cover"
        fadeDuration={0}
        style={StyleSheet.absoluteFill}
      />

      {!reduceMotion ? (
        <VideoView
          player={player}
          style={[StyleSheet.absoluteFill, { opacity: isFirstFrameReady ? 1 : 0 }]}
          contentFit="cover"
          nativeControls={false}
          allowsPictureInPicture={false}
          onFirstFrameRender={handleFirstFrameRender}
        />
      ) : null}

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
