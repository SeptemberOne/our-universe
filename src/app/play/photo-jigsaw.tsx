import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CelestialBackdrop } from '@/components/CelestialBackdrop';
import { CelestialButton } from '@/components/CelestialButton';
import { CelestialCard } from '@/components/CelestialCard';
import { AmbientMusicButton } from '@/features/ambientMusic/AmbientMusicButton';
import { useAuth } from '@/features/auth/AuthContext';
import { useCouple } from '@/features/couple/CoupleContext';
import {
  shouldRefreshPhotoLibraryOnFocus,
  type FocusRefreshPolicyInput,
} from '@/features/memoryMatch/gameEngine';
import { PhotoJigsawBoard } from '@/features/photoJigsaw/PhotoJigsawBoard';
import { extractPlayableJigsawPhotos } from '@/features/photoJigsaw/photoJigsawLogic';
import type { PhotoLibraryItem } from '@/features/photos/types';
import { usePhotoLibrary } from '@/features/photos/usePhotoLibrary';
import { colors, layout, radius, spacing, typography } from '@/theme/tokens';

export default function PhotoJigsawScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { isConfigured, status: authStatus } = useAuth();
  const {
    status: coupleStatus,
    snapshot,
    errorKey: coupleErrorKey,
    refresh: refreshCouple,
  } = useCouple();
  const {
    status: photoStatus,
    photos,
    errorKey: photoErrorKey,
    refresh: refreshPhotos,
  } = usePhotoLibrary();

  const [isDraggingPiece, setIsDraggingPiece] = useState(false);
  const [scrollSignal, setScrollSignal] = useState(0);

  const handleScrollSettled = useCallback(() => {
    setScrollSignal((prev) => prev + 1);
  }, []);

  const playablePhotos = useMemo(() => {
    const valid = extractPlayableJigsawPhotos(photos);
    const validSet = new Set(valid.map((item) => item.path));
    const unique: PhotoLibraryItem[] = [];
    for (const photo of photos) {
      if (validSet.has(photo.path)) {
        validSet.delete(photo.path);
        unique.push(photo);
      }
    }
    return unique;
  }, [photos]);

  const coupleId = snapshot?.couple?.id ?? null;

  const focusRefreshContextRef = useRef<{
    policyInput: Omit<FocusRefreshPolicyInput, 'wasBlurred'>;
    refresh: () => Promise<void>;
  }>({
    policyInput: {
      isConfigured,
      isAuthenticated: authStatus === 'authenticated',
      hasCouple: Boolean(coupleId),
      photoStatus,
      playablePhotoCount: playablePhotos.length,
    },
    refresh: refreshPhotos,
  });

  useEffect(() => {
    focusRefreshContextRef.current = {
      policyInput: {
        isConfigured,
        isAuthenticated: authStatus === 'authenticated',
        hasCouple: Boolean(coupleId),
        photoStatus,
        playablePhotoCount: playablePhotos.length,
      },
      refresh: refreshPhotos,
    };
  }, [authStatus, coupleId, isConfigured, photoStatus, playablePhotos.length, refreshPhotos]);

  const wasBlurredRef = useRef(false);

  useFocusEffect(
    useCallback(() => {
      const wasBlurred = wasBlurredRef.current;
      wasBlurredRef.current = false;

      const current = focusRefreshContextRef.current;
      if (
        shouldRefreshPhotoLibraryOnFocus({
          ...current.policyInput,
          wasBlurred,
        })
      ) {
        void current.refresh();
      }

      return () => {
        wasBlurredRef.current = true;
      };
    }, []),
  );

  const handleReloadPhotos = useCallback(() => {
    void refreshPhotos();
  }, [refreshPhotos]);

  const handleBack = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  }, [router]);

  const renderStatusShell = (card: React.ReactNode) => (
    <View style={styles.innerColumn}>
      <View style={styles.topBar}>
        <Pressable
          onPress={handleBack}
          accessibilityRole="button"
          accessibilityLabel={t('photoJigsaw.backAccessibility')}
          style={({ pressed }) => [
            styles.actionPill,
            pressed && styles.actionPillPressed,
          ]}
        >
          <Text style={styles.actionPillText}>← {t('photoJigsaw.backLabel')}</Text>
        </Pressable>

        <AmbientMusicButton />
      </View>

      {card}
    </View>
  );

  let content: React.ReactNode;

  if (!isConfigured) {
    content = renderStatusShell(
      <CelestialCard highlighted style={styles.statusCard}>
        <Text style={styles.statusTitle} accessibilityRole="header">
          {t('photoJigsaw.notConfigured.title')}
        </Text>
        <Text style={styles.statusBody}>{t('photoJigsaw.notConfigured.body')}</Text>
        <CelestialButton
          label={t('photoJigsaw.completion.backHome')}
          onPress={handleBack}
          variant="primary"
        />
      </CelestialCard>,
    );
  } else if (coupleStatus === 'error') {
    content = renderStatusShell(
      <CelestialCard highlighted style={styles.statusCard}>
        <Text style={styles.statusTitle} accessibilityRole="header">
          {t('photoJigsaw.loadErrorTitle')}
        </Text>
        <Text style={styles.statusBody}>
          {t(`couple.errors.${coupleErrorKey ?? 'unknown'}`)}
        </Text>
        <CelestialButton
          label={t('photoJigsaw.retryLabel')}
          onPress={() => void refreshCouple()}
          variant="primary"
        />
      </CelestialCard>,
    );
  } else if (authStatus === 'loading' || coupleStatus === 'loading' || coupleStatus === 'idle') {
    content = renderStatusShell(
      <CelestialCard style={styles.loadingCard}>
        <View accessibilityLiveRegion="polite" style={styles.loadingContent}>
          <ActivityIndicator size="large" color={colors.accent.starlight} />
          <Text style={styles.statusBody}>{t('photoJigsaw.loading')}</Text>
        </View>
      </CelestialCard>,
    );
  } else if (!coupleId) {
    content = renderStatusShell(
      <CelestialCard highlighted style={styles.statusCard}>
        <Text style={styles.statusTitle} accessibilityRole="header">
          {t('photoJigsaw.noCouple.title')}
        </Text>
        <Text style={styles.statusBody}>{t('photoJigsaw.noCouple.body')}</Text>
        <CelestialButton
          label={t('photoJigsaw.goToCoupleLabel')}
          onPress={() => router.replace('/couple')}
          variant="primary"
        />
      </CelestialCard>,
    );
  } else if (photoStatus === 'error') {
    content = renderStatusShell(
      <CelestialCard highlighted style={styles.statusCard}>
        <Text style={styles.statusTitle} accessibilityRole="header">
          {t('photoJigsaw.loadErrorTitle')}
        </Text>
        <Text style={styles.statusBody}>
          {t(`photos.errors.${photoErrorKey ?? 'unknown'}`)}
        </Text>
        <CelestialButton
          label={t('photoJigsaw.retryLabel')}
          onPress={handleReloadPhotos}
          variant="primary"
        />
      </CelestialCard>,
    );
  } else if (
    (photoStatus === 'loading' || photoStatus === 'idle') &&
    playablePhotos.length === 0
  ) {
    content = renderStatusShell(
      <CelestialCard style={styles.loadingCard}>
        <View accessibilityLiveRegion="polite" style={styles.loadingContent}>
          <ActivityIndicator size="large" color={colors.accent.starlight} />
          <Text style={styles.statusBody}>{t('photoJigsaw.loading')}</Text>
        </View>
      </CelestialCard>,
    );
  } else if (playablePhotos.length === 0) {
    content = renderStatusShell(
      <CelestialCard highlighted style={styles.statusCard}>
        <Text style={styles.statusTitle} accessibilityRole="header">
          {t('photoJigsaw.empty.title')}
        </Text>
        <Text style={styles.statusBody}>{t('photoJigsaw.empty.body')}</Text>
        <View style={styles.statusActions}>
          <CelestialButton
            label={t('photoJigsaw.openPhotosLabel')}
            onPress={() => router.push('/photos')}
            variant="primary"
          />
          <CelestialButton
            label={t('photoJigsaw.refreshLabel')}
            onPress={handleReloadPhotos}
            loading={photoStatus === 'loading'}
            variant="secondary"
          />
        </View>
      </CelestialCard>,
    );
  } else {
    content = (
      <PhotoJigsawBoard
        key={coupleId}
        playablePhotos={playablePhotos}
        isReloadingPhotos={photoStatus === 'loading'}
        scrollSignal={scrollSignal}
        onReloadPhotos={handleReloadPhotos}
        onDragStateChange={setIsDraggingPiece}
        onBack={handleBack}
      />
    );
  }

  return (
    <View style={styles.root}>
      <CelestialBackdrop />
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <ScrollView
          scrollEnabled={!isDraggingPiece}
          onScrollEndDrag={handleScrollSettled}
          onMomentumScrollEnd={handleScrollSettled}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {content}
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background.deepSpace,
  },
  safeArea: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: layout.bottomNavClearance,
    alignItems: 'center',
  },
  innerColumn: {
    width: '100%',
    maxWidth: layout.maxContentWidth,
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.lg,
    gap: spacing.md,
  },
  actionPill: {
    minHeight: layout.minTouchTarget,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    backgroundColor: colors.surface.pill,
    borderWidth: 1,
    borderColor: colors.border.subtle,
    justifyContent: 'center',
    alignItems: 'center',
  },
  actionPillPressed: {
    opacity: 0.78,
  },
  actionPillText: {
    ...typography.caption,
    color: colors.text.primary,
    fontWeight: '600',
  },
  header: {
    alignItems: 'center',
    marginBottom: spacing.lg,
    gap: spacing.sm,
  },
  title: {
    ...typography.heroTitle,
    fontSize: 28,
    lineHeight: 34,
    color: colors.text.primary,
    textAlign: 'center',
  },
  statusCard: {
    gap: spacing.md,
  },
  statusTitle: {
    ...typography.cardTitle,
    color: colors.text.primary,
    textAlign: 'center',
  },
  statusBody: {
    ...typography.body,
    color: colors.text.secondary,
    textAlign: 'center',
  },
  statusActions: {
    gap: spacing.sm,
  },
  loadingCard: {
    paddingVertical: spacing.xxl,
  },
  loadingContent: {
    alignItems: 'center',
    gap: spacing.md,
  },
});
