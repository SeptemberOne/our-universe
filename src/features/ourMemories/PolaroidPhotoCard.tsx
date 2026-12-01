import { memo, useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import type { PhotoLibraryItem } from '@/features/photos/types';
import { fonts } from '@/theme/tokens';

import {
  formatHandwrittenPhotoDate,
  type ScrapbookFrameVariant,
  type ScrapbookPhotoSlot,
} from './albumLayout';
import { WashiTapeStrip } from './ScrapbookDecorations';

interface PolaroidPhotoCardProps {
  readonly slot: ScrapbookPhotoSlot;
  readonly pageWidth: number;
  readonly pageHeight: number;
  readonly onPressPhoto: (photo: PhotoLibraryItem) => void;
  readonly onRequestUrlRefresh: () => void;
}

function getFrameDimensions(
  variant: ScrapbookFrameVariant,
  pageWidth: number,
  pageHeight: number,
): { readonly width: number; readonly height: number } {
  const isTallMobilePage = pageHeight > pageWidth * 1.45;
  const maxCardW = pageWidth * (isTallMobilePage ? 0.84 : 0.78);
  const maxCardH = pageHeight * (isTallMobilePage ? 0.42 : 0.43);

  if (variant === 'landscape') {
    const width = Math.min(maxCardW, pageWidth * (isTallMobilePage ? 0.84 : 0.75));
    const height = Math.min(maxCardH, width * 0.86);
    return { width, height };
  }
  if (variant === 'tall') {
    const height = Math.min(maxCardH, pageHeight * 0.42);
    const width = Math.min(maxCardW * 0.9, height * 0.78);
    return { width, height };
  }
  if (variant === 'square') {
    const side = Math.min(maxCardW * 0.92, maxCardH * 0.94);
    return { width: side, height: side * 1.1 };
  }

  // portrait
  const height = Math.min(maxCardH, pageHeight * 0.41);
  const width = Math.min(maxCardW * 0.94, height * 0.84);
  return { width, height };
}

/**
 * Vintage instant-photo Polaroid card taped onto aged scrapbook paper.
 * Uses Pressable cleanly without swallowing parent swipe gestures unless tapped.
 */
export const PolaroidPhotoCard = memo(function PolaroidPhotoCard({
  slot,
  pageWidth,
  pageHeight,
  onPressPhoto,
  onRequestUrlRefresh,
}: PolaroidPhotoCardProps) {
  const { i18n, t } = useTranslation();
  const [imageState, setImageState] = useState<'loading' | 'ready' | 'error'>('loading');

  const { width: cardWidth, height: cardHeight } = getFrameDimensions(
    slot.variant,
    pageWidth,
    pageHeight,
  );

  const rawLeft = slot.centerXRatio * pageWidth - cardWidth / 2;
  const rawTop = slot.centerYRatio * pageHeight - cardHeight / 2;
  const left = Math.max(8, Math.min(pageWidth - cardWidth - 8, rawLeft));
  const top = Math.max(12, Math.min(pageHeight - cardHeight - 16, rawTop));

  const dateLabel = formatHandwrittenPhotoDate(slot.photo.createdAt, i18n.language);

  const handleLoad = useCallback(() => {
    setImageState('ready');
  }, []);

  const handleError = useCallback(() => {
    setImageState('error');
    onRequestUrlRefresh();
  }, [onRequestUrlRefresh]);

  const scaleFactor = Math.max(0.95, Math.min(1.65, pageWidth / 210));
  const framePad = Math.round(5 * scaleFactor);
  const chinHeight = Math.round(16 * scaleFactor);
  const dateFontSize = Math.round(9.5 * scaleFactor);
  const tapeWidth = Math.round(44 * scaleFactor);
  const tapeHeight = Math.round(13 * scaleFactor);

  const tapeLeft =
    slot.tapePlacement === 'top_left'
      ? 6
      : slot.tapePlacement === 'top_right'
        ? cardWidth - tapeWidth - 6
        : (cardWidth - tapeWidth) / 2;

  return (
    <View
      style={[
        styles.slotWrapper,
        {
          left,
          top,
          width: cardWidth,
          height: cardHeight,
          transform: [{ rotate: `${slot.rotationDeg}deg` }],
        },
      ]}
    >
      <Pressable
        onPress={() => onPressPhoto(slot.photo)}
        accessibilityRole="button"
        accessibilityLabel={t('ourMemories.photoCardAccessibility', { date: dateLabel })}
        accessibilityHint={t('ourMemories.photoCardHint')}
        style={({ pressed }) => [
          styles.polaroidFrame,
          {
            paddingTop: framePad,
            paddingHorizontal: framePad,
            paddingBottom: Math.max(4, framePad - 1),
          },
          pressed && styles.polaroidPressed,
        ]}
      >
        <View style={styles.photoWell}>
          <Image
            key={slot.photo.signedUrl}
            source={{ uri: slot.photo.signedUrl }}
            resizeMode="cover"
            onLoad={handleLoad}
            onError={handleError}
            style={styles.photoImage}
          />

          {imageState === 'loading' ? (
            <View style={styles.stateOverlay} pointerEvents="none">
              <ActivityIndicator size="small" color="#8D6E4E" />
            </View>
          ) : null}

          {imageState === 'error' ? (
            <View style={styles.stateOverlay} pointerEvents="none">
              <Text style={styles.errorGlyph}>☾</Text>
            </View>
          ) : null}

          <View style={styles.innerPhotoFrame} pointerEvents="none" />
        </View>

        <View style={[styles.chin, { height: chinHeight }]}>
          <Text
            style={[
              styles.handwrittenDate,
              { fontSize: dateFontSize, lineHeight: Math.round(dateFontSize * 1.25) },
            ]}
            numberOfLines={1}
          >
            {dateLabel}
          </Text>
        </View>
      </Pressable>

      {/* Washi tape resting over top border */}
      <View
        pointerEvents="none"
        style={[
          styles.tapeAnchor,
          {
            left: tapeLeft,
            top: -Math.round(tapeHeight * 0.52),
          },
        ]}
      >
        <WashiTapeStrip
          tone={slot.tapeTone}
          rotationDeg={slot.tapeRotationDeg}
          width={tapeWidth}
          height={tapeHeight}
        />
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  slotWrapper: {
    position: 'absolute',
    zIndex: 5,
  },
  polaroidFrame: {
    flex: 1,
    backgroundColor: '#FCF8EE',
    borderRadius: 3,
    paddingTop: 5,
    paddingHorizontal: 5,
    paddingBottom: 4,
    borderWidth: 1,
    borderColor: 'rgba(176, 150, 112, 0.42)',
    shadowColor: '#2A180B',
    shadowOpacity: 0.28,
    shadowRadius: 5,
    shadowOffset: { width: 1, height: 3 },
    elevation: 4,
    ...(Platform.OS === 'web'
      ? ({
          cursor: 'pointer',
          transitionProperty: 'transform',
          transitionDuration: '140ms',
        } as Record<string, unknown>)
      : null),
  },
  polaroidPressed: {
    transform: [{ scale: 0.97 }],
    opacity: 0.94,
  },
  photoWell: {
    flex: 1,
    backgroundColor: '#DDD0B8',
    overflow: 'hidden',
    borderRadius: 1,
  },
  photoImage: {
    width: '100%',
    height: '100%',
  },
  innerPhotoFrame: {
    ...StyleSheet.absoluteFill,
    borderWidth: 1,
    borderColor: 'rgba(65, 42, 22, 0.14)',
  },
  stateOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(235, 222, 198, 0.8)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorGlyph: {
    fontFamily: fonts.serif,
    fontSize: 16,
    color: '#8D6E4E',
  },
  chin: {
    height: 15,
    justifyContent: 'center',
    alignItems: 'center',
    paddingTop: 2,
  },
  handwrittenDate: {
    fontFamily: fonts.serif,
    fontStyle: 'italic',
    fontSize: 9,
    lineHeight: 11,
    color: '#5C4432',
    letterSpacing: 0.2,
  },
  tapeAnchor: {
    position: 'absolute',
    zIndex: 9,
  },
});
