import { LinearGradient } from 'expo-linear-gradient';
import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, RadialGradient, Rect, Stop } from 'react-native-svg';

import type { PhotoLibraryItem } from '@/features/photos/types';
import { fonts } from '@/theme/tokens';

import type { ScrapbookDecoration, ScrapbookPhotoSlot } from './albumLayout';
import { PolaroidPhotoCard } from './PolaroidPhotoCard';
import { ScrapbookEphemera } from './ScrapbookDecorations';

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
      {/* Aged cream/parchment gradient base */}
      <LinearGradient
        colors={isLeft ? ['#EDE0C3', '#F5EBD4', '#EFE1C2'] : ['#EFE1C2', '#F6EDD7', '#ECE0C1']}
        locations={[0, 0.55, 1]}
        start={{ x: 0, y: 0.15 }}
        end={{ x: 1, y: 0.85 }}
        style={StyleSheet.absoluteFill}
      />

      {/* Subtle tea-stain patina & vintage deckle edge vignette */}
      <Svg
        width={pageWidth}
        height={pageHeight}
        viewBox="0 0 100 140"
        preserveAspectRatio="none"
        pointerEvents="none"
        style={StyleSheet.absoluteFill}
      >
        <Defs>
          <RadialGradient id={`stain-${side}-${pageNumber}`} cx={`${stainX}%`} cy={`${stainY}%`} r="44%">
            <Stop offset="0%" stopColor="#A97E47" stopOpacity={0.18} />
            <Stop offset="55%" stopColor="#C49E65" stopOpacity={0.07} />
            <Stop offset="100%" stopColor="#F5EBD4" stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id={`stain2-${side}-${pageNumber}`} cx={`${isLeft ? 72 : 28}%`} cy={`${(stainY + 38) % 80 + 10}%`} r="28%">
            <Stop offset="0%" stopColor="#9C713E" stopOpacity={0.12} />
            <Stop offset="100%" stopColor="#F5EBD4" stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id={`edgeWear-${side}-${pageNumber}`} cx="50%" cy="50%" r="72%">
            <Stop offset="66%" stopColor="#F5EBD4" stopOpacity={0} />
            <Stop offset="100%" stopColor="#7A5932" stopOpacity={0.25} />
          </RadialGradient>
        </Defs>

        <Rect x="0" y="0" width="100" height="140" fill={`url(#stain-${side}-${pageNumber})`} />
        <Rect x="0" y="0" width="100" height="140" fill={`url(#stain2-${side}-${pageNumber})`} />
        <Rect x="0" y="0" width="100" height="140" fill={`url(#edgeWear-${side}-${pageNumber})`} />

        {/* Delicate parchment speckles */}
        <Circle cx={16 + (stainSeed % 18)} cy={24} r={0.55} fill="#8C6E4B" fillOpacity={0.22} />
        <Circle cx={74 - (stainSeed % 22)} cy={96} r={0.6} fill="#8C6E4B" fillOpacity={0.2} />
        <Circle cx={42} cy={122 - (stainSeed % 15)} r={0.5} fill="#8C6E4B" fillOpacity={0.24} />
        <Circle cx={84 - (stainSeed % 14)} cy={32 + (stainSeed % 16)} r={0.45} fill="#7B5C3A" fillOpacity={0.2} />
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
