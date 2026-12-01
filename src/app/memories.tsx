import { useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CelestialButton } from '@/components/CelestialButton';
import { CelestialCard } from '@/components/CelestialCard';
import { AmbientMusicButton } from '@/features/ambientMusic/AmbientMusicButton';
import { useAuth } from '@/features/auth/AuthContext';
import { useCouple } from '@/features/couple/CoupleContext';
import {
  buildScrapbookSpreads,
  clampSpreadIndex,
} from '@/features/ourMemories/albumLayout';
import { PhotoLightboxModal } from '@/features/ourMemories/PhotoLightboxModal';
import { ScrapbookBook } from '@/features/ourMemories/ScrapbookBook';
import { useOurMemoriesAlbum } from '@/features/ourMemories/useOurMemoriesAlbum';
import { WoodTableBackdrop } from '@/features/ourMemories/WoodTableBackdrop';
import type { PhotoLibraryItem } from '@/features/photos/types';
import { fonts, layout, radius, spacing, typography } from '@/theme/tokens';

/**
 * Interactive nostalgic two-page scrapbook displaying every photograph in the couple's
 * private Photo Library, synced automatically with Supabase Storage changes.
 */
export default function OurMemoriesScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { isConfigured, status: authStatus } = useAuth();
  const {
    status: coupleStatus,
    errorKey: coupleErrorKey,
    refresh: refreshCouple,
  } = useCouple();

  const {
    coupleId,
    status: albumStatus,
    photos,
    errorKey: albumErrorKey,
    syncState,
    refresh,
    refreshSignedUrls,
  } = useOurMemoriesAlbum();

  const [requestedSpreadIndex, setRequestedSpreadIndex] = useState(0);
  const [selectedPhoto, setSelectedPhoto] = useState<PhotoLibraryItem | null>(null);

  const spreads = useMemo(() => buildScrapbookSpreads(photos), [photos]);
  const activeSpreadIndex = clampSpreadIndex(requestedSpreadIndex, spreads.length);

  const activeLightboxPhoto = useMemo(() => {
    if (!selectedPhoto) {
      return null;
    }
    return photos.find((item) => item.path === selectedPhoto.path) ?? null;
  }, [photos, selectedPhoto]);

  const handleBack = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  }, [router]);

  const syncStatusLabel =
    syncState === 'reconnecting'
      ? t('ourMemories.sync.reconnecting')
      : syncState === 'syncing'
        ? t('ourMemories.sync.syncing')
        : t('ourMemories.sync.syncedCount', { count: photos.length });

  let bodyContent: React.ReactNode;

  if (!isConfigured) {
    bodyContent = (
      <View style={styles.stateWrapper}>
        <CelestialCard highlighted style={styles.parchmentCard}>
          <Text style={styles.cardTitle} accessibilityRole="header">
            {t('ourMemories.unconfigured.title')}
          </Text>
          <Text style={styles.cardBody}>{t('ourMemories.unconfigured.body')}</Text>
          <CelestialButton
            label={t('ourMemories.backLabel')}
            onPress={handleBack}
            variant="secondary"
          />
        </CelestialCard>
      </View>
    );
  } else if (coupleStatus === 'error') {
    bodyContent = (
      <View style={styles.stateWrapper}>
        <CelestialCard highlighted style={styles.parchmentCard}>
          <Text style={styles.cardTitle} accessibilityRole="header">
            {t('ourMemories.loadErrorTitle')}
          </Text>
          <Text style={styles.cardBody}>
            {t(`couple.errors.${coupleErrorKey ?? 'unknown'}`)}
          </Text>
          <CelestialButton
            label={t('ourMemories.retryLabel')}
            onPress={() => void refreshCouple()}
            variant="primary"
          />
        </CelestialCard>
      </View>
    );
  } else if (authStatus === 'loading' || coupleStatus === 'loading' || coupleStatus === 'idle') {
    bodyContent = (
      <View style={styles.stateWrapper}>
        <View style={styles.loadingPaperCard} accessibilityLiveRegion="polite">
          <ActivityIndicator size="large" color="#6B482D" />
          <Text style={styles.loadingPaperText}>{t('ourMemories.loading')}</Text>
        </View>
      </View>
    );
  } else if (!coupleId) {
    bodyContent = (
      <View style={styles.stateWrapper}>
        <CelestialCard highlighted style={styles.parchmentCard}>
          <Text style={styles.cardTitle} accessibilityRole="header">
            {t('ourMemories.noCouple.title')}
          </Text>
          <Text style={styles.cardBody}>{t('ourMemories.noCouple.body')}</Text>
          <CelestialButton
            label={t('ourMemories.noCouple.action')}
            onPress={() => router.replace('/couple')}
            variant="primary"
          />
        </CelestialCard>
      </View>
    );
  } else if (albumStatus === 'error' && photos.length === 0) {
    bodyContent = (
      <View style={styles.stateWrapper}>
        <CelestialCard highlighted style={styles.parchmentCard}>
          <Text style={styles.cardTitle} accessibilityRole="header">
            {t('ourMemories.loadErrorTitle')}
          </Text>
          <Text style={styles.cardBody}>
            {t(`photos.errors.${albumErrorKey ?? 'unknown'}`)}
          </Text>
          <CelestialButton
            label={t('ourMemories.retryLabel')}
            onPress={() => void refresh()}
            variant="primary"
          />
        </CelestialCard>
      </View>
    );
  } else if (albumStatus === 'loading' && photos.length === 0) {
    bodyContent = (
      <View style={styles.stateWrapper}>
        <View style={styles.loadingPaperCard} accessibilityLiveRegion="polite">
          <ActivityIndicator size="large" color="#6B482D" />
          <Text style={styles.loadingPaperText}>{t('ourMemories.loading')}</Text>
        </View>
      </View>
    );
  } else if (photos.length === 0) {
    bodyContent = (
      <View style={styles.stateWrapper}>
        <View style={styles.loadingPaperCard}>
          <Text style={styles.emptyScrapbookTitle} accessibilityRole="header">
            {t('ourMemories.empty.title')}
          </Text>
          <Text style={styles.emptyScrapbookBody}>{t('ourMemories.empty.body')}</Text>
          <CelestialButton
            label={t('ourMemories.empty.action')}
            onPress={() => router.push('/photos')}
            variant="primary"
          />
        </View>
      </View>
    );
  } else {
    bodyContent = (
      <View style={styles.albumStage}>
        <View style={styles.albumTitleBlock}>
          <Text style={styles.albumTitle} accessibilityRole="header">
            {t('ourMemories.title')}
          </Text>
          <Text style={styles.albumSubtitle}>{t('ourMemories.subtitle')}</Text>
        </View>

        <ScrapbookBook
          spreads={spreads}
          currentSpreadIndex={activeSpreadIndex}
          onChangeSpread={setRequestedSpreadIndex}
          onPressPhoto={setSelectedPhoto}
          onRequestUrlRefresh={refreshSignedUrls}
        />

        <View style={styles.syncRow} accessibilityLiveRegion="polite">
          <View
            style={[
              styles.syncDot,
              syncState === 'reconnecting'
                ? styles.syncDotWarn
                : syncState === 'syncing'
                  ? styles.syncDotSyncing
                  : styles.syncDotLive,
            ]}
          />
          <Text style={styles.syncText}>{syncStatusLabel}</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <WoodTableBackdrop />
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.innerColumn}>
            <View style={styles.topBar}>
              <Pressable
                onPress={handleBack}
                accessibilityRole="button"
                accessibilityLabel={t('ourMemories.backAccessibility')}
                style={({ pressed }) => [styles.woodPillButton, pressed && styles.pressed]}
              >
                <Text style={styles.woodPillText}>← {t('ourMemories.backLabel')}</Text>
              </Pressable>

              <View style={styles.topBarRight}>
                <AmbientMusicButton />
                {isConfigured && coupleId ? (
                  <Pressable
                    onPress={() => router.push('/photos')}
                    accessibilityRole="button"
                    accessibilityLabel={t('ourMemories.managePhotosAccessibility')}
                    style={({ pressed }) => [styles.woodPillButton, pressed && styles.pressed]}
                  >
                    <Text style={styles.woodPillText}>{t('ourMemories.managePhotosLabel')}</Text>
                  </Pressable>
                ) : null}
              </View>
            </View>

            {bodyContent}
          </View>
        </ScrollView>
      </SafeAreaView>

      <PhotoLightboxModal
        photo={activeLightboxPhoto}
        photos={photos}
        onSelectPhoto={setSelectedPhoto}
        onClose={() => setSelectedPhoto(null)}
        onRequestUrlRefresh={refreshSignedUrls}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#1E120C',
  },
  safeArea: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: spacing.xs + 4,
    paddingTop: spacing.xs + 4,
    paddingBottom: layout.bottomNavClearance,
    alignItems: 'center',
  },
  innerColumn: {
    width: '100%',
    maxWidth: 1380,
    flex: 1,
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.xs + 2,
  },
  topBarRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flexShrink: 0,
  },
  woodPillButton: {
    minHeight: layout.minTouchTarget - 2,
    paddingHorizontal: spacing.md + 2,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(42, 26, 16, 0.84)',
    borderWidth: 1,
    borderColor: 'rgba(226, 198, 152, 0.34)',
    justifyContent: 'center',
    alignItems: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as Record<string, unknown>) : null),
  },
  woodPillText: {
    ...typography.caption,
    color: '#F3E4C8',
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.82,
    transform: [{ scale: 0.97 }],
  },
  albumStage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs + 2,
  },
  albumTitleBlock: {
    alignItems: 'center',
    gap: 1,
    marginBottom: 0,
  },
  albumTitle: {
    fontFamily: fonts.serif,
    fontSize: 21,
    lineHeight: 25,
    color: '#F7EAD2',
    fontWeight: '700',
    letterSpacing: 0.4,
    textAlign: 'center',
  },
  albumSubtitle: {
    fontFamily: fonts.serif,
    fontStyle: 'italic',
    fontSize: 13,
    lineHeight: 18,
    color: 'rgba(235, 214, 180, 0.84)',
    textAlign: 'center',
  },
  syncRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.md,
    paddingVertical: 5,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(30, 18, 11, 0.68)',
    borderWidth: 1,
    borderColor: 'rgba(222, 195, 149, 0.22)',
  },
  syncDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  syncDotLive: {
    backgroundColor: '#9ED1A5',
  },
  syncDotSyncing: {
    backgroundColor: '#E8D6AE',
  },
  syncDotWarn: {
    backgroundColor: '#E5A47A',
  },
  syncText: {
    fontFamily: fonts.sans,
    fontSize: 11,
    color: 'rgba(235, 218, 188, 0.86)',
  },
  stateWrapper: {
    width: '100%',
    maxWidth: layout.maxContentWidth,
    alignSelf: 'center',
    marginTop: spacing.lg,
  },
  parchmentCard: {
    gap: spacing.md,
  },
  cardTitle: {
    ...typography.cardTitle,
    color: '#F4F0FF',
  },
  cardBody: {
    ...typography.body,
    color: '#C9C6DF',
  },
  loadingPaperCard: {
    backgroundColor: '#F3E7CC',
    borderRadius: radius.md,
    padding: spacing.xl,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    borderWidth: 1,
    borderColor: 'rgba(138, 108, 72, 0.42)',
    shadowColor: '#0A0401',
    shadowOpacity: 0.45,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
  },
  loadingPaperText: {
    fontFamily: fonts.serif,
    fontStyle: 'italic',
    fontSize: 15,
    color: '#5B402A',
    textAlign: 'center',
  },
  emptyScrapbookTitle: {
    fontFamily: fonts.serif,
    fontSize: 21,
    color: '#462F1D',
    fontWeight: '700',
    textAlign: 'center',
  },
  emptyScrapbookBody: {
    fontFamily: fonts.sans,
    fontSize: 14,
    lineHeight: 20,
    color: '#6B4F38',
    textAlign: 'center',
  },
});
