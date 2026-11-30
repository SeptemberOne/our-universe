import { useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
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

import { CelestialBackdrop } from '@/components/CelestialBackdrop';
import { CelestialButton } from '@/components/CelestialButton';
import { CelestialCard } from '@/components/CelestialCard';
import { OrbitBadge } from '@/components/OrbitBadge';
import { useAuth } from '@/features/auth/AuthContext';
import { useCouple } from '@/features/couple/CoupleContext';
import { LetterEditorModal } from '@/features/loveLetters/LetterEditorModal';
import { LetterEnvelopeCard } from '@/features/loveLetters/LetterEnvelopeCard';
import { LetterReaderModal } from '@/features/loveLetters/LetterReaderModal';
import {
  decodeOpenWhenCategory,
  filterLoveLetters,
  formatLetterDate,
  groupOpenWhenLetters,
  resolveAuthorName,
} from '@/features/loveLetters/loveLetterLogic';
import type {
  LetterFilter,
  LoveLetterRecord,
  LoveLetterType,
  OpenWhenPresetKey,
} from '@/features/loveLetters/types';
import { useLoveLetters } from '@/features/loveLetters/useLoveLetters';
import { getAppLanguage } from '@/i18n';
import { colors, layout, radius, spacing, typography } from '@/theme/tokens';

const FILTER_OPTIONS: readonly LetterFilter[] = ['all', 'open_when', 'love_note', 'love_letter'];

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

  const [activeFilter, setActiveFilter] = useState<LetterFilter>('all');
  const [selectedOpenWhenCategory, setSelectedOpenWhenCategory] = useState<string | null>(null);
  const [readingLetterId, setReadingLetterId] = useState<string | null>(null);
  const [editorState, setEditorState] = useState<{
    readonly mode: 'create' | 'edit';
    readonly initialLetter: LoveLetterRecord | null;
    readonly key: number;
  } | null>(null);
  const [editorError, setEditorError] = useState<string | null>(null);
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);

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

  const openWhenGroups = useMemo(() => groupOpenWhenLetters(letters), [letters]);

  const effectiveOpenWhenCategory = useMemo(() => {
    if (!selectedOpenWhenCategory) {
      return null;
    }
    return openWhenGroups.some((g) => g.categoryKey === selectedOpenWhenCategory)
      ? selectedOpenWhenCategory
      : null;
  }, [openWhenGroups, selectedOpenWhenCategory]);

  const filteredLetters = useMemo(() => {
    const base = filterLoveLetters(letters, activeFilter);
    if (activeFilter === 'open_when' && effectiveOpenWhenCategory) {
      return base.filter((item) => item.openWhenCategory === effectiveOpenWhenCategory);
    }
    return base;
  }, [activeFilter, effectiveOpenWhenCategory, letters]);

  const readingLetter = useMemo(
    () => (readingLetterId ? (letters.find((item) => item.id === readingLetterId) ?? null) : null),
    [letters, readingLetterId],
  );

  const filterCounts = useMemo(
    () => ({
      all: letters.length,
      open_when: letters.filter((item) => item.letterType === 'open_when').length,
      love_note: letters.filter((item) => item.letterType === 'love_note').length,
      love_letter: letters.filter((item) => item.letterType === 'love_letter').length,
    }),
    [letters],
  );

  const handleBack = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  }, [router]);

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
        const res = await createLetter(input);
        if (res.ok) {
          setEditorState(null);
          setBannerSuccess(t('loveLetters.feedback.created'));
        } else {
          setEditorError(t(`loveLetters.errors.${res.errorKey}`));
        }
        return;
      }

      const target = editorState.initialLetter;
      if (!target) {
        return;
      }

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
    [createLetter, editorState, t, updateLetter],
  );

  const handleDeleteLetter = useCallback(
    async (letterId: string) => {
      setBannerError(null);
      setBannerSuccess(null);
      const res = await deleteLetter(letterId);
      if (res.ok) {
        setReadingLetterId(null);
        setBannerSuccess(t('loveLetters.feedback.deleted'));
      } else {
        setReadingLetterId(null);
        setBannerError(t(`loveLetters.errors.${res.errorKey}`));
      }
    },
    [deleteLetter, t],
  );

  const handleSelectFilter = useCallback((nextFilter: LetterFilter) => {
    setActiveFilter(nextFilter);
    if (nextFilter !== 'open_when') {
      setSelectedOpenWhenCategory(null);
    }
  }, []);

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

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          {FILTER_OPTIONS.map((filter) => {
            const selected = activeFilter === filter;
            return (
              <Pressable
                key={filter}
                onPress={() => handleSelectFilter(filter)}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                style={({ pressed }) => [
                  styles.filterPill,
                  selected && styles.filterPillActive,
                  pressed && styles.pressed,
                ]}
              >
                <Text
                  style={[styles.filterPillText, selected && styles.filterPillTextActive]}
                >
                  {t(`loveLetters.filters.${filter}`, { count: filterCounts[filter] })}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {activeFilter === 'open_when' && openWhenGroups.length > 0 ? (
          <CelestialCard style={styles.openWhenBrowser}>
            <Text style={styles.openWhenHeading} accessibilityRole="header">
              {t('loveLetters.openWhenSection.heading')}
            </Text>
            <Text style={styles.openWhenSubtitle}>
              {t('loveLetters.openWhenSection.subtitle')}
            </Text>
            <View style={styles.occasionChipRow}>
              <Pressable
                onPress={() => setSelectedOpenWhenCategory(null)}
                accessibilityRole="button"
                accessibilityState={{ selected: effectiveOpenWhenCategory === null }}
                style={({ pressed }) => [
                  styles.occasionChip,
                  effectiveOpenWhenCategory === null && styles.occasionChipActive,
                  pressed && styles.pressed,
                ]}
              >
                <Text
                  style={[
                    styles.occasionChipText,
                    effectiveOpenWhenCategory === null && styles.occasionChipTextActive,
                  ]}
                >
                  {t('loveLetters.openWhenSection.allOccasions')}
                </Text>
              </Pressable>
              {openWhenGroups.map((group) => {
                const selected = effectiveOpenWhenCategory === group.categoryKey;
                const label = formatOccasionLabel(group.categoryKey) ?? group.categoryKey;
                return (
                  <Pressable
                    key={group.categoryKey}
                    onPress={() => setSelectedOpenWhenCategory(group.categoryKey)}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    style={({ pressed }) => [
                      styles.occasionChip,
                      selected && styles.occasionChipActive,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text
                      style={[
                        styles.occasionChipText,
                        selected && styles.occasionChipTextActive,
                      ]}
                    >
                      {label} ({group.letters.length})
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </CelestialCard>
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
        ) : filteredLetters.length === 0 ? (
          <CelestialCard style={styles.statusCard}>
            <Text style={styles.statusTitle} accessibilityRole="header">
              {t('loveLetters.filteredEmpty.title')}
            </Text>
            <Text style={styles.statusBody}>{t('loveLetters.filteredEmpty.body')}</Text>
          </CelestialCard>
        ) : (
          <View style={styles.lettersList}>
            {filteredLetters.map((letter) => {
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
                  onOpen={(selected) => setReadingLetterId(selected.id)}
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
      <CelestialBackdrop />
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

            <View style={styles.header}>
              <OrbitBadge label={t('loveLetters.badge')} tone="subtle" />
              <Text style={styles.title} accessibilityRole="header">
                {t('loveLetters.title')}
              </Text>
              <Text style={styles.tagline}>{t('loveLetters.tagline')}</Text>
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
          onClose={() => setReadingLetterId(null)}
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
  header: {
    gap: spacing.sm,
    marginBottom: spacing.lg,
  },
  title: {
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '700',
    color: colors.text.primary,
  },
  tagline: {
    ...typography.body,
    color: colors.accent.starlight,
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
  filterRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingVertical: 2,
  },
  filterPill: {
    minHeight: layout.minTouchTarget,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border.subtle,
    backgroundColor: colors.surface.pill,
    justifyContent: 'center',
    alignItems: 'center',
  },
  filterPillActive: {
    backgroundColor: colors.surface.pillActive,
    borderColor: colors.border.accent,
  },
  filterPillText: {
    ...typography.caption,
    color: colors.text.secondary,
    fontWeight: '600',
  },
  filterPillTextActive: {
    color: colors.text.accent,
    fontWeight: '700',
  },
  openWhenBrowser: {
    gap: spacing.sm,
  },
  openWhenHeading: {
    ...typography.cardTitle,
    color: colors.accent.teal,
  },
  openWhenSubtitle: {
    ...typography.caption,
    color: colors.text.secondary,
  },
  occasionChipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs + 2,
    marginTop: spacing.xs,
  },
  occasionChip: {
    minHeight: layout.minTouchTarget,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border.subtle,
    backgroundColor: 'rgba(7, 11, 26, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  occasionChipActive: {
    backgroundColor: 'rgba(114, 214, 201, 0.16)',
    borderColor: 'rgba(114, 214, 201, 0.55)',
  },
  occasionChipText: {
    ...typography.caption,
    color: colors.text.secondary,
    fontWeight: '600',
  },
  occasionChipTextActive: {
    color: colors.accent.teal,
    fontWeight: '700',
  },
  lettersList: {
    gap: spacing.md,
  },
});
