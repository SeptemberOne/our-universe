import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Image,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';

import type { PhotoLibraryItem } from '@/features/photos/types';
import { fonts, radius, spacing } from '@/theme/tokens';

import { formatHandwrittenPhotoDate } from './albumLayout';
import { WashiTapeStrip } from './ScrapbookDecorations';

interface PhotoLightboxModalProps {
  readonly photo: PhotoLibraryItem | null;
  readonly photos: readonly PhotoLibraryItem[];
  readonly onSelectPhoto: (photo: PhotoLibraryItem) => void;
  readonly onClose: () => void;
  readonly onRequestUrlRefresh: () => void;
}

/**
 * Vintage enlarged photo viewer presenting a tapped memory in a crisp Polaroid print.
 */
export function PhotoLightboxModal({
  photo,
  photos,
  onSelectPhoto,
  onClose,
  onRequestUrlRefresh,
}: PhotoLightboxModalProps) {
  const { t, i18n } = useTranslation();
  const { width: viewportWidth, height: viewportHeight } = useWindowDimensions();
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);
  const [erroredUrl, setErroredUrl] = useState<string | null>(null);

  const currentIndex = photo ? photos.findIndex((item) => item.path === photo.path) : -1;
  const hasPrev = currentIndex > 0;
  const hasNext = currentIndex >= 0 && currentIndex < photos.length - 1;

  const loading = Boolean(photo && loadedUrl !== photo.signedUrl && erroredUrl !== photo.signedUrl);
  const errored = Boolean(photo && erroredUrl === photo.signedUrl);

  const handlePrev = useCallback(() => {
    if (hasPrev) {
      const target = photos[currentIndex - 1];
      if (target) {
        onSelectPhoto(target);
      }
    }
  }, [currentIndex, hasPrev, onSelectPhoto, photos]);

  const handleNext = useCallback(() => {
    if (hasNext) {
      const target = photos[currentIndex + 1];
      if (target) {
        onSelectPhoto(target);
      }
    }
  }, [currentIndex, hasNext, onSelectPhoto, photos]);

  if (!photo) {
    return null;
  }

  const cardWidth = Math.min(400, viewportWidth - 36);
  const imageHeight = Math.min(viewportHeight * 0.56, cardWidth * 1.05);
  const dateLabel = formatHandwrittenPhotoDate(photo.createdAt, i18n.language);

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={styles.overlay}>
        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={t('ourMemories.closeViewerAccessibility')}
          style={StyleSheet.absoluteFill}
        />

        <View style={[styles.printCard, { width: cardWidth }]}>
          <View style={styles.topTape} pointerEvents="none">
            <WashiTapeStrip tone="champagne" rotationDeg={-3} width={76} height={18} />
          </View>

          <View style={[styles.photoWell, { height: imageHeight }]}>
            <Image
              key={photo.signedUrl}
              source={{ uri: photo.signedUrl }}
              resizeMode="contain"
              onLoad={() => {
                setLoadedUrl(photo.signedUrl);
                setErroredUrl(null);
              }}
              onError={() => {
                setErroredUrl(photo.signedUrl);
                onRequestUrlRefresh();
              }}
              style={styles.fullImage}
            />

            {loading ? (
              <View style={styles.stateCover}>
                <ActivityIndicator size="large" color="#8D6E4E" />
              </View>
            ) : null}

            {errored ? (
              <View style={styles.stateCover}>
                <Text style={styles.errorText}>{t('ourMemories.photoLoadError')}</Text>
              </View>
            ) : null}
          </View>

          <View style={styles.captionRow}>
            <Text style={styles.handwrittenCaption}>{dateLabel}</Text>
            {currentIndex >= 0 ? (
              <Text style={styles.counterText}>
                {currentIndex + 1} / {photos.length}
              </Text>
            ) : null}
          </View>

          <View style={styles.actionRow}>
            <Pressable
              onPress={handlePrev}
              disabled={!hasPrev}
              accessibilityRole="button"
              accessibilityLabel={t('ourMemories.prevPhotoAccessibility')}
              style={({ pressed }) => [
                styles.navPill,
                !hasPrev && styles.navPillDisabled,
                pressed && hasPrev && styles.pressed,
              ]}
            >
              <Text style={styles.navPillText}>‹ {t('ourMemories.prevLabel')}</Text>
            </Pressable>

            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel={t('ourMemories.closeViewerAccessibility')}
              style={({ pressed }) => [styles.closePill, pressed && styles.pressed]}
            >
              <Text style={styles.closePillText}>{t('ourMemories.closeLabel')}</Text>
            </Pressable>

            <Pressable
              onPress={handleNext}
              disabled={!hasNext}
              accessibilityRole="button"
              accessibilityLabel={t('ourMemories.nextPhotoAccessibility')}
              style={({ pressed }) => [
                styles.navPill,
                !hasNext && styles.navPillDisabled,
                pressed && hasNext && styles.pressed,
              ]}
            >
              <Text style={styles.navPillText}>{t('ourMemories.nextLabel')} ›</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(18, 10, 6, 0.86)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  printCard: {
    backgroundColor: '#FCF8EE',
    borderRadius: 6,
    paddingTop: 14,
    paddingHorizontal: 14,
    paddingBottom: 16,
    borderWidth: 1,
    borderColor: 'rgba(176, 150, 112, 0.5)',
    shadowColor: '#000',
    shadowOpacity: 0.55,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 12 },
    elevation: 16,
    gap: spacing.sm,
  },
  topTape: {
    position: 'absolute',
    top: -10,
    alignSelf: 'center',
    zIndex: 10,
  },
  photoWell: {
    width: '100%',
    backgroundColor: '#251A13',
    borderRadius: 2,
    overflow: 'hidden',
  },
  fullImage: {
    width: '100%',
    height: '100%',
  },
  stateCover: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(244, 234, 214, 0.85)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.md,
  },
  errorText: {
    fontFamily: fonts.serif,
    fontSize: 13,
    color: '#6B4E35',
    textAlign: 'center',
  },
  captionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 2,
  },
  handwrittenCaption: {
    fontFamily: fonts.serif,
    fontStyle: 'italic',
    fontSize: 15,
    color: '#4E3826',
  },
  counterText: {
    fontFamily: fonts.sans,
    fontSize: 12,
    color: '#846B54',
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
    paddingTop: 4,
  },
  navPill: {
    minHeight: 38,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(92, 66, 44, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(132, 102, 72, 0.3)',
    justifyContent: 'center',
    alignItems: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as Record<string, unknown>) : null),
  },
  navPillDisabled: {
    opacity: 0.35,
  },
  navPillText: {
    fontFamily: fonts.serif,
    fontSize: 13,
    color: '#4B3624',
    fontWeight: '600',
  },
  closePill: {
    minHeight: 38,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    backgroundColor: '#4E3423',
    justifyContent: 'center',
    alignItems: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as Record<string, unknown>) : null),
  },
  closePillText: {
    fontFamily: fonts.sans,
    fontSize: 13,
    color: '#FAF0DC',
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.82,
    transform: [{ scale: 0.97 }],
  },
});
