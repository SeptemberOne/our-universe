import { LinearGradient } from 'expo-linear-gradient';
import { memo } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';

import type { PhotoLibraryItem } from '@/features/photos/types';
import { fonts } from '@/theme/tokens';

import type { ScrapbookDecoration, ScrapbookPhotoSlot } from './albumLayout';
import { PolaroidPhotoCard } from './PolaroidPhotoCard';
import { ScrapbookEphemera } from './ScrapbookDecorations';

const FAIRYTALE_MAP_LEFT = require('../../../assets/images/our-memories/fairytale-map-left.jpg') as number;
const FAIRYTALE_MAP_RIGHT = require('../../../assets/images/our-memories/fairytale-map-right.jpg') as number;

interface ScrapbookPageProps {
  readonly side: 'left' | 'right';
  readonly pageNumber: number;
  readonly stainSeed: number;
  readonly slots: readonly ScrapbookPhotoSlot[];
  readonly decorations: readonly ScrapbookDecoration[];
  readonly pageWidth: number;
  readonly pageHeight: number;
  readonly onPressPhoto: (photo: PhotoLibraryItem) => void;
  readonly onRequestUrlRefresh: () => void;
}

/**
 * Single aged parchment leaf of the two-page handmade scrapbook.
 */
export const ScrapbookPage = memo(function ScrapbookPage({
  side,
  pageNumber,
  stainSeed,
  slots,
  decorations,
  pageWidth,
  pageHeight,
  onPressPhoto,
  onRequestUrlRefresh,
}: ScrapbookPageProps) {
  const isLeft = side === 'left';
  const stainX = isLeft ? 28 + (stainSeed % 45) : 55 + (stainSeed % 35);
  const stainY = 25 + ((stainSeed * 3) % 55);

  return (
    <View
      style={[
        styles.pageContainer,
        isLeft ? styles.leftCornerRadius : styles.rightCornerRadius,
        {
          width: pageWidth,
          height: pageHeight,
        },
      ]}
    >
      {/* Hand-painted fairytale storybook map illustration */}
      <Image
        source={isLeft ? FAIRYTALE_MAP_LEFT : FAIRYTALE_MAP_RIGHT}
        resizeMode="cover"
        fadeDuration={0}
        style={StyleSheet.absoluteFill}
      />

      {/* Soft warm parchment patina & antique edge vignette */}
      <Svg
        width={pageWidth}
        height={pageHeight}
        viewBox="0 0 100 140"
        preserveAspectRatio="none"
        pointerEvents="none"
        style={StyleSheet.absoluteFill}
      >
        <Defs>
          <RadialGradient id={`stain-${side}-${pageNumber}`} cx={`${stainX}%`} cy={`${stainY}%`} r="46%">
            <Stop offset="0%" stopColor="#A97E47" stopOpacity={0.1} />
            <Stop offset="100%" stopColor="#F5EBD4" stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id={`edgeWear-${side}-${pageNumber}`} cx="50%" cy="50%" r="74%">
            <Stop offset="68%" stopColor="#F5EBD4" stopOpacity={0} />
            <Stop offset="100%" stopColor="#6D4E2B" stopOpacity={0.22} />
          </RadialGradient>
        </Defs>

        <Rect x="0" y="0" width="100" height="140" fill={`url(#stain-${side}-${pageNumber})`} />
        <Rect x="0" y="0" width="100" height="140" fill={`url(#edgeWear-${side}-${pageNumber})`} />
      </Svg>

      {/* Handcrafted ephemera & paper decorations */}
      {decorations.map((dec) => (
        <ScrapbookEphemera
          key={dec.id}
          decoration={dec}
          pageWidth={pageWidth}
          pageHeight={pageHeight}
        />
      ))}

      {/* Instant-photo frames */}
      {slots.map((slot) => (
        <PolaroidPhotoCard
          key={slot.photo.path}
          slot={slot}
          pageWidth={pageWidth}
          pageHeight={pageHeight}
          onPressPhoto={onPressPhoto}
          onRequestUrlRefresh={onRequestUrlRefresh}
        />
      ))}

      {/* Soft inner spine gutter shadow */}
      <LinearGradient
        colors={
          isLeft
            ? ['rgba(74, 48, 24, 0)', 'rgba(54, 34, 16, 0.24)']
            : ['rgba(54, 34, 16, 0.24)', 'rgba(74, 48, 24, 0)']
        }
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        pointerEvents="none"
        style={[styles.spineShadow, isLeft ? styles.spineShadowLeft : styles.spineShadowRight]}
      />

      {/* Corner page number */}
      <Text
        pointerEvents="none"
        style={[
          styles.pageNumber,
          isLeft ? styles.pageNumberLeft : styles.pageNumberRight,
        ]}
      >
        {pageNumber}
      </Text>
    </View>
  );
});

const styles = StyleSheet.create({
  pageContainer: {
    position: 'relative',
    overflow: 'hidden',
    backgroundColor: '#F3E7CC',
    borderColor: 'rgba(138, 108, 72, 0.34)',
    borderTopWidth: 1,
    borderBottomWidth: 1,
  },
  leftCornerRadius: {
    borderTopLeftRadius: 6,
    borderBottomLeftRadius: 6,
    borderLeftWidth: 1,
  },
  rightCornerRadius: {
    borderTopRightRadius: 6,
    borderBottomRightRadius: 6,
    borderRightWidth: 1,
  },
  spineShadow: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 18,
    zIndex: 10,
  },
  spineShadowLeft: {
    right: 0,
  },
  spineShadowRight: {
    left: 0,
  },
  pageNumber: {
    position: 'absolute',
    bottom: 6,
    fontFamily: fonts.serif,
    fontStyle: 'italic',
    fontSize: 10,
    color: 'rgba(92, 68, 46, 0.72)',
    zIndex: 12,
  },
  pageNumberLeft: {
    left: 10,
  },
  pageNumberRight: {
    right: 10,
  },
});
