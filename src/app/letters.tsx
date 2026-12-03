import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { HomeCelestialBackdrop } from '@/components/HomeCelestialBackdrop';
import { CelestialButton } from '@/components/CelestialButton';
import { CelestialCard } from '@/components/CelestialCard';
import { AmbientMusicButton } from '@/features/ambientMusic/AmbientMusicButton';
import { useAuth } from '@/features/auth/AuthContext';
import { useCouple } from '@/features/couple/CoupleContext';
import { LetterEditorModal } from '@/features/loveLetters/LetterEditorModal';
import { LetterEnvelopeCard } from '@/features/loveLetters/LetterEnvelopeCard';
import { LetterReaderModal } from '@/features/loveLetters/LetterReaderModal';
import {
  LetterStarRewardToast,
  type LetterStarRewardToastEvent,
} from '@/features/loveLetters/LetterStarRewardToast';
import {
  decodeOpenWhenCategory,
  formatLetterDate,
  resolveAuthorName,
} from '@/features/loveLetters/loveLetterLogic';
import { claimLetterStarReward } from '@/features/loveLetters/loveLetterService';
import type {
  LoveLetterRecord,
  LoveLetterType,
  OpenWhenPresetKey,
} from '@/features/loveLetters/types';
import { useLoveLetters } from '@/features/loveLetters/useLoveLetters';
import { getAppLanguage } from '@/i18n';
import { colors, layout, radius, spacing, typography } from '@/theme/tokens';

const STAR_REWARD_TOAST_MS = 3600;

export default function LoveLettersScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const currentLanguage = getAppLanguage();
  const { isConfigured, status: authStatus, user } = useAuth();
  const {
    status: coupleStatus,
    snapshot,
    errorKey: coupleErrorKey,
    refresh: refreshCouple,
  } = useCouple();
  const {
    status: lettersStatus,
    letters,
    errorKey: lettersErrorKey,
    mutatingId,
    refresh: refreshLetters,
    createLetter,
    updateLetter,
    deleteLetter,
  } = useLoveLetters();

  const [readingLetterId, setReadingLetterId] = useState<string | null>(null);
  const [editorState, setEditorState] = useState<{
    readonly mode: 'create' | 'edit';
    readonly initialLetter: LoveLetterRecord | null;
    readonly key: number;
  } | null>(null);
  const [editorError, setEditorError] = useState<string | null>(null);
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [listStarReward, setListStarReward] = useState<LetterStarRewardToastEvent | null>(null);
  const [readerStarReward, setReaderStarReward] = useState<LetterStarRewardToastEvent | null>(null);

  const mountedRef = useRef(true);
  const readingLetterIdRef = useRef<string | null>(null);
  const listRewardTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const readerRewardTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    readingLetterIdRef.current = readingLetterId;
  }, [readingLetterId]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (listRewardTimerRef.current) {
        clearTimeout(listRewardTimerRef.current);
      }
      if (readerRewardTimerRef.current) {
        clearTimeout(readerRewardTimerRef.current);
      }
    };
  }, []);

  const showListStarReward = useCallback((stars: number) => {
    if (!mountedRef.current || stars <= 0) {
      return;
    }
    if (listRewardTimerRef.current) {
      clearTimeout(listRewardTimerRef.current);
    }
    setListStarReward({ id: Date.now(), stars });
    listRewardTimerRef.current = setTimeout(() => {
      if (mountedRef.current) {
        setListStarReward(null);
      }
    }, STAR_REWARD_TOAST_MS);
  }, []);

  const showReaderStarReward = useCallback((stars: number) => {
    if (!mountedRef.current || stars <= 0) {
      return;
    }
    if (readerRewardTimerRef.current) {
      clearTimeout(readerRewardTimerRef.current);
    }
    setReaderStarReward({ id: Date.now(), stars });
    readerRewardTimerRef.current = setTimeout(() => {
      if (mountedRef.current) {
        setReaderStarReward(null);
      }
    }, STAR_REWARD_TOAST_MS);
  }, []);

  const coupleId = snapshot?.couple?.id ?? null;
  const members = useMemo(() => snapshot?.members ?? [], [snapshot?.members]);

  const formatOccasionLabel = useCallback(
    (rawCategory: string | null): string | null => {
      const decoded = decodeOpenWhenCategory(rawCategory);
      if (decoded.kind === 'preset') {
        return t(`loveLetters.openWhenPresets.${decoded.preset}`);
      }
      if (decoded.kind === 'custom') {
        return t('loveLetters.openWhenCustomDisplay', { occasion: decoded.label });
      }
      return null;
    },
    [t],
  );

  const formatAuthor = useCallback(
    (authorId: string) =>
      resolveAuthorName(authorId, members, user?.id, {
        youLabel: t('loveLetters.authorYou'),
        partnerFallback: t('loveLetters.authorPartner'),
      }),
    [members, t, user?.id],
  );

  const readingLetter = useMemo(
    () => (readingLetterId ? (letters.find((item) => item.id === readingLetterId) ?? null) : null),
    [letters, readingLetterId],
  );

  const handleBack = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  }, [router]);

  const handleOpenLetter = useCallback(
    (selected: LoveLetterRecord) => {
      setReaderStarReward(null);
      setReadingLetterId(selected.id);
      readingLetterIdRef.current = selected.id;

      // Newly created letters are rewarded at creation time and never on open.
      if (selected.rewardMode === 'create') {
        return;
      }

      void claimLetterStarReward(selected.id, 'open').then((res) => {
        if (!mountedRef.current) {
          return;
        }
        if (res.ok && res.data.awarded && res.data.starsAwarded > 0) {
          if (readingLetterIdRef.current === selected.id) {
            showReaderStarReward(res.data.starsAwarded);
          } else {
            showListStarReward(res.data.starsAwarded);
          }
        }
      });
    },
    [showListStarReward, showReaderStarReward],
  );

  const handleCloseReader = useCallback(() => {
    setReadingLetterId(null);
    setReaderStarReward(null);
  }, []);

  const handleOpenCreateEditor = useCallback(() => {
    setEditorError(null);
    setBannerError(null);
    setBannerSuccess(null);
    setEditorState({
      mode: 'create',
      initialLetter: null,
      key: Date.now(),
    });
  }, []);

  const handleOpenEditEditor = useCallback((letter: LoveLetterRecord) => {
    setReadingLetterId(null);
    setReaderStarReward(null);
    setEditorError(null);
    setBannerError(null);
    setBannerSuccess(null);
    setEditorState({
      mode: 'edit',
      initialLetter: letter,
      key: Date.now(),
    });
  }, []);

  const handleCloseEditor = useCallback(() => {
    if (mutatingId) {
      return;
    }
    setEditorState(null);
    setEditorError(null);
  }, [mutatingId]);

  const handleSubmitEditor = useCallback(
    async (input: {
      readonly title: string;
      readonly body: string;
      readonly letterType: LoveLetterType;
      readonly openWhenSelection: OpenWhenPresetKey | 'custom' | null;
      readonly customOccasion: string;
    }) => {
      if (!editorState) {
        return;
      }

      setEditorError(null);

      if (editorState.mode === 'create') {
        const res = await createLetter({
          title: input.title,
          body: input.body,
          letterType: 'love_letter',
          openWhenSelection: null,
          customOccasion: '',
        });
        if (res.ok) {
          setEditorState(null);
          setBannerSuccess(t('loveLetters.feedback.created'));

          const rewardRes = await claimLetterStarReward(res.data.id, 'create');
          if (
            mountedRef.current &&
            rewardRes.ok &&
            rewardRes.data.awarded &&
            rewardRes.data.starsAwarded > 0
          ) {
            showListStarReward(rewardRes.data.starsAwarded);
          }
        } else {
          setEditorError(t(`loveLetters.errors.${res.errorKey}`));
        }
        return;
      }

      const target = editorState.initialLetter;
      if (!target) {
        return;
      }

      // Editing an existing letter never grants additional stars.
      const res = await updateLetter({
        id: target.id,
        ...input,
      });

      if (res.ok) {
        setEditorState(null);
        setBannerSuccess(t('loveLetters.feedback.updated'));
      } else {
        setEditorError(t(`loveLetters.errors.${res.errorKey}`));
      }
    },
    [createLetter, editorState, showListStarReward, t, updateLetter],
  );

  const handleDeleteLetter = useCallback(
    async (letterId: string) => {
      setBannerError(null);
      setBannerSuccess(null);
      const res = await deleteLetter(letterId);
      if (res.ok) {
        setReadingLetterId(null);
        setReaderStarReward(null);
        setBannerSuccess(t('loveLetters.feedback.deleted'));
      } else {
        setReadingLetterId(null);
        setReaderStarReward(null);
        setBannerError(t(`loveLetters.errors.${res.errorKey}`));
      }
    },
    [deleteLetter, t],
  );

  const isCoupleInitialLoading =
    authStatus === 'loading' || coupleStatus === 'loading' || coupleStatus === 'idle';
  const isInitialLettersLoading =
    (lettersStatus === 'loading' || lettersStatus === 'idle') && letters.length === 0;

  let bodyContent: React.ReactNode;

  if (!isConfigured) {
    bodyContent = (
      <CelestialCard highlighted style={styles.statusCard}>
        <Text style={styles.statusTitle} accessibilityRole="header">
          {t('loveLetters.unconfigured.title')}
        </Text>
        <Text style={styles.statusBody}>{t('loveLetters.unconfigured.body')}</Text>
        <CelestialButton
          label={t('loveLetters.backLabel')}
          onPress={handleBack}
          variant="secondary"
        />
      </CelestialCard>
    );
  } else if (coupleStatus === 'error') {
    bodyContent = (
      <CelestialCard highlighted style={styles.statusCard}>
        <Text style={styles.statusTitle} accessibilityRole="header">
          {t('loveLetters.loadErrorTitle')}
        </Text>
        <Text style={styles.statusBody}>
          {t(`couple.errors.${coupleErrorKey ?? 'unknown'}`)}
        </Text>
        <CelestialButton
          label={t('loveLetters.retryLabel')}
          onPress={() => void refreshCouple()}
          variant="primary"
        />
      </CelestialCard>
    );
  } else if (isCoupleInitialLoading) {
    bodyContent = (
      <CelestialCard style={styles.loadingCard}>
        <View accessibilityLiveRegion="polite" style={styles.loadingContent}>
          <ActivityIndicator size="large" color={colors.accent.starlight} />
          <Text style={styles.statusBody}>{t('loveLetters.loading')}</Text>
        </View>
      </CelestialCard>
    );
  } else if (!coupleId) {
    bodyContent = (
      <CelestialCard highlighted style={styles.statusCard}>
        <Text style={styles.statusTitle} accessibilityRole="header">
          {t('loveLetters.noCouple.title')}
        </Text>
        <Text style={styles.statusBody}>{t('loveLetters.noCouple.body')}</Text>
        <CelestialButton
          label={t('loveLetters.noCouple.action')}
          onPress={() => router.replace('/couple')}
          variant="primary"
        />
      </CelestialCard>
    );
  } else if (lettersStatus === 'error' && letters.length === 0) {
    bodyContent = (
      <CelestialCard highlighted style={styles.statusCard}>
        <Text style={styles.statusTitle} accessibilityRole="header">
          {t('loveLetters.loadErrorTitle')}
        </Text>
        <Text style={styles.statusBody}>
          {t(`loveLetters.errors.${lettersErrorKey ?? 'unknown'}`)}
        </Text>
        <CelestialButton
          label={t('loveLetters.retryLabel')}
          onPress={() => void refreshLetters()}
          variant="primary"
        />
      </CelestialCard>
    );
  } else if (isInitialLettersLoading) {
    bodyContent = (
      <CelestialCard style={styles.loadingCard}>
        <View accessibilityLiveRegion="polite" style={styles.loadingContent}>
          <ActivityIndicator size="large" color={colors.accent.starlight} />
          <Text style={styles.statusBody}>{t('loveLetters.loading')}</Text>
        </View>
      </CelestialCard>
    );
  } else {
    bodyContent = (
      <View style={styles.contentStack}>
        <CelestialButton
          label={t('loveLetters.writeButton')}
          onPress={handleOpenCreateEditor}
          variant="primary"
        />

        {listStarReward ? <LetterStarRewardToast event={listStarReward} /> : null}

        {bannerError ? (
          <View style={styles.errorBanner} accessibilityLiveRegion="polite">
            <Text style={styles.errorBannerText}>{bannerError}</Text>
          </View>
        ) : null}

        {bannerSuccess ? (
          <View style={styles.successBanner} accessibilityLiveRegion="polite">
            <Text style={styles.successBannerText}>{bannerSuccess}</Text>
          </View>
        ) : null}

        {letters.length === 0 ? (
          <CelestialCard highlighted style={styles.statusCard}>
            <Text style={styles.statusTitle} accessibilityRole="header">
              {t('loveLetters.empty.title')}
            </Text>
            <Text style={styles.statusBody}>{t('loveLetters.empty.body')}</Text>
            <CelestialButton
              label={t('loveLetters.writeButton')}
              onPress={handleOpenCreateEditor}
              variant="secondary"
            />
          </CelestialCard>
        ) : (
          <View style={styles.lettersList}>
            {letters.map((letter) => {
              const typeLabel = t(`loveLetters.types.${letter.letterType}`);
              const openWhenLabel = formatOccasionLabel(letter.openWhenCategory);
              const authorLabel = formatAuthor(letter.authorId);
              const dateLabel = formatLetterDate(letter.createdAt, currentLanguage);
              const accessibilityLabel = openWhenLabel
                ? t('loveLetters.card.openWhenAccessibility', {
                    title: letter.title,
                    occasion: openWhenLabel,
                    author: authorLabel,
                  })
                : t('loveLetters.card.accessibility', {
                    title: letter.title,
                    type: typeLabel,
                    author: authorLabel,
                  });

              return (
                <LetterEnvelopeCard
                  key={letter.id}
                  letter={letter}
                  typeLabel={typeLabel}
                  openWhenLabel={openWhenLabel}
                  authorLabel={authorLabel}
                  dateLabel={dateLabel}
                  openHintLabel={t('loveLetters.card.openHint')}
                  accessibilityLabel={accessibilityLabel}
                  onOpen={handleOpenLetter}
                />
              );
            })}
          </View>
        )}
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <HomeCelestialBackdrop />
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
                accessibilityLabel={t('loveLetters.backAccessibility')}
                style={({ pressed }) => [styles.pillButton, pressed && styles.pressed]}
              >
                <Text style={styles.pillButtonText}>← {t('loveLetters.backLabel')}</Text>
              </Pressable>

              <View style={styles.topBarRight}>
                <AmbientMusicButton />
                {isConfigured && coupleId ? (
                  <Pressable
                    onPress={() => void refreshLetters()}
                    disabled={lettersStatus === 'loading'}
                    accessibilityRole="button"
                    accessibilityLabel={t('loveLetters.refreshAccessibility')}
                    style={({ pressed }) => [
                      styles.pillButton,
                      lettersStatus === 'loading' && styles.disabledPill,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text style={styles.pillButtonText}>↻ {t('loveLetters.refreshLabel')}</Text>
                  </Pressable>
                ) : null}
              </View>
            </View>

            {bodyContent}
          </View>
        </ScrollView>
      </SafeAreaView>

      {readingLetter ? (
        <LetterReaderModal
          key={`${readingLetter.id}:${readingLetter.updatedAt}`}
          visible
          letter={readingLetter}
          appLanguage={currentLanguage}
          typeLabel={t(`loveLetters.types.${readingLetter.letterType}`)}
          authorLabel={formatAuthor(readingLetter.authorId)}
          dateLabel={formatLetterDate(readingLetter.createdAt, currentLanguage)}
          isDeleting={mutatingId === readingLetter.id}
          starRewardEvent={readerStarReward}
          onClose={handleCloseReader}
          onEdit={handleOpenEditEditor}
          onDelete={handleDeleteLetter}
        />
      ) : null}

      {editorState && coupleId ? (
        <LetterEditorModal
          key={editorState.key}
          visible
          mode={editorState.mode}
          initialLetter={editorState.initialLetter}
          isSaving={Boolean(mutatingId)}
          serverError={editorError}
          onClose={handleCloseEditor}
          onSubmit={handleSubmitEditor}
        />
      ) : null}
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
    paddingHorizontal: spacing.lg + 2,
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
  topBarRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flexShrink: 0,
  },
  pillButton: {
    minHeight: layout.minTouchTarget,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    backgroundColor: colors.surface.pill,
    borderWidth: 1,
    borderColor: colors.border.subtle,
    justifyContent: 'center',
    alignItems: 'center',
  },
  pillButtonText: {
    ...typography.caption,
    color: colors.text.primary,
    fontWeight: '600',
  },
  disabledPill: {
    opacity: 0.55,
  },
  pressed: {
    opacity: 0.78,
  },
  contentStack: {
    gap: spacing.md,
  },
  loadingCard: {
    paddingVertical: spacing.xxl,
  },
  loadingContent: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
  },
  statusCard: {
    gap: spacing.md,
  },
  statusTitle: {
    ...typography.cardTitle,
    color: colors.text.primary,
  },
  statusBody: {
    ...typography.body,
    color: colors.text.secondary,
  },
  errorBanner: {
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: 'rgba(242, 167, 198, 0.5)',
    backgroundColor: 'rgba(242, 167, 198, 0.12)',
    padding: spacing.md,
  },
  errorBannerText: {
    ...typography.caption,
    color: colors.accent.rose,
  },
  successBanner: {
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: 'rgba(114, 214, 201, 0.45)',
    backgroundColor: 'rgba(114, 214, 201, 0.12)',
    padding: spacing.md,
  },
  successBannerText: {
    ...typography.caption,
    color: colors.accent.teal,
  },
  lettersList: {
    gap: spacing.md,
  },
});
