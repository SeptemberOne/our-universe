import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { CelestialButton } from '@/components/CelestialButton';
import { CelestialCard } from '@/components/CelestialCard';
import { OrbitBadge } from '@/components/OrbitBadge';
import { colors, layout, radius, spacing, typography } from '@/theme/tokens';
import { resolveReaderContentLanguage } from './letterTranslationLogic';
import {
  LetterStarRewardToast,
  type LetterStarRewardToastEvent,
} from './LetterStarRewardToast';
import { decodeOpenWhenCategory } from './loveLetterLogic';
import type { LetterLanguage, LoveLetterRecord } from './types';
import { useLetterTranslation } from './useLetterTranslation';

interface LetterReaderModalProps {
  readonly visible: boolean;
  readonly letter: LoveLetterRecord;
  readonly appLanguage: LetterLanguage;
  readonly typeLabel: string;
  readonly authorLabel: string;
  readonly dateLabel: string;
  readonly isDeleting: boolean;
  readonly starRewardEvent?: LetterStarRewardToastEvent | null;
  readonly onClose: () => void;
  readonly onEdit: (letter: LoveLetterRecord) => void;
  readonly onDelete: (letterId: string) => Promise<void>;
}

export function LetterReaderModal({
  visible,
  letter,
  appLanguage,
  typeLabel,
  authorLabel,
  dateLabel,
  isDeleting,
  starRewardEvent = null,
  onClose,
  onEdit,
  onDelete,
}: LetterReaderModalProps) {
  const { t } = useTranslation();
  const reduceMotion = useReducedMotion() ?? false;
  const openProgress = useSharedValue(reduceMotion ? 1 : 0);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const {
    originalLanguage,
    targetLanguage,
    viewMode,
    setViewMode,
    isTranslating,
    errorKey,
    retryTranslation,
    displayed,
  } = useLetterTranslation({ letter, appLanguage });

  useEffect(() => {
    if (reduceMotion) {
      openProgress.value = 1;
      return;
    }

    openProgress.value = withTiming(1, {
      duration: 460,
      easing: Easing.out(Easing.cubic),
    });
  }, [openProgress, reduceMotion]);

  const flapAnimatedStyle = useAnimatedStyle(() => {
    if (reduceMotion) {
      return { opacity: 0.9 };
    }

    const rotateX = interpolate(openProgress.value, [0, 1], [0, -160]);
    const opacity = interpolate(openProgress.value, [0, 0.55, 1], [1, 0.7, 0.35]);
    return {
      opacity,
      transform: [{ perspective: 700 }, { rotateX: `${rotateX}deg` }],
    };
  });

  const backdropAnimatedStyle = useAnimatedStyle(() => {
    if (reduceMotion) {
      return { opacity: 1 };
    }
    return {
      opacity: interpolate(openProgress.value, [0, 0.7, 1], [0, 0.9, 1]),
    };
  });

  const letterAnimatedStyle = useAnimatedStyle(() => {
    if (reduceMotion) {
      return { opacity: 1 };
    }

    return {
      opacity: openProgress.value,
      transform: [
        { translateY: interpolate(openProgress.value, [0, 1], [16, 0]) },
        { scale: interpolate(openProgress.value, [0, 1], [0.97, 1]) },
      ],
    };
  });

  // The occasion badge follows the selected Original / translated view, not only the app language.
  const contentLanguage = resolveReaderContentLanguage({
    isShowingTranslation: displayed.isShowingTranslation,
    originalLanguage,
    targetLanguage,
  });
  const decodedOpenWhen = decodeOpenWhenCategory(letter.openWhenCategory);
  let resolvedOpenWhenLabel: string | null = null;
  if (decodedOpenWhen.kind === 'preset') {
    resolvedOpenWhenLabel = t(`loveLetters.openWhenPresets.${decodedOpenWhen.preset}`, {
      lng: contentLanguage,
    });
  } else if (decodedOpenWhen.kind === 'custom') {
    resolvedOpenWhenLabel = t('loveLetters.openWhenCustomDisplay', {
      occasion: displayed.customOccasion ?? decodedOpenWhen.label,
      lng: contentLanguage,
    });
  }

  const translatedTabLabel =
    targetLanguage === 'zh-CN'
      ? t('loveLetters.translation.chineseTab')
      : t('loveLetters.translation.englishTab');

  const translatedBadgeLabel =
    originalLanguage === 'en'
      ? t('loveLetters.translation.badgeFromEn')
      : t('loveLetters.translation.badgeFromZh');

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose}>
      <View style={styles.backdropRoot}>
        <Animated.View
          style={[styles.backdropScrim, backdropAnimatedStyle]}
          pointerEvents="none"
        />
        <View style={styles.shell}>
          <Animated.View style={[styles.envelopeFlap, flapAnimatedStyle]} pointerEvents="none">
            <View style={styles.waxSeal}>
              <Text style={styles.waxSealText} accessibilityElementsHidden>
                ✦
              </Text>
            </View>
          </Animated.View>

          <Animated.View style={[styles.cardContainer, letterAnimatedStyle]}>
            <CelestialCard highlighted style={styles.card}>
              <ScrollView
                showsVerticalScrollIndicator={false}
                contentContainerStyle={styles.scrollContent}
              >
                <View style={styles.headerRow}>
                  <OrbitBadge
                    label={typeLabel}
                    tone={letter.letterType === 'open_when' ? 'accent' : 'subtle'}
                  />
                  <Pressable
                    onPress={onClose}
                    disabled={isDeleting}
                    accessibilityRole="button"
                    accessibilityLabel={t('loveLetters.reader.close')}
                    style={({ pressed }) => [styles.closePill, pressed && styles.pressed]}
                  >
                    <Text style={styles.closeText}>{t('loveLetters.reader.close')}</Text>
                  </Pressable>
                </View>

                {starRewardEvent ? <LetterStarRewardToast event={starRewardEvent} /> : null}

                <View style={styles.languageToggleRow}>
                  <Pressable
                    onPress={() => setViewMode('original')}
                    disabled={isDeleting}
                    accessibilityRole="button"
                    accessibilityState={{ selected: viewMode === 'original' }}
                    accessibilityLabel={t('loveLetters.translation.switchToOriginalAccessibility')}
                    style={({ pressed }) => [
                      styles.languageTab,
                      viewMode === 'original' && styles.languageTabActive,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text
                      style={[
                        styles.languageTabText,
                        viewMode === 'original' && styles.languageTabTextActive,
                      ]}
                    >
                      {t('loveLetters.translation.originalTab')}
                    </Text>
                  </Pressable>

                  <Pressable
                    onPress={() => setViewMode('translated')}
                    disabled={isDeleting}
                    accessibilityRole="button"
                    accessibilityState={{ selected: viewMode === 'translated' }}
                    accessibilityLabel={t('loveLetters.translation.switchToTranslatedAccessibility', {
                      language: translatedTabLabel,
                    })}
                    style={({ pressed }) => [
                      styles.languageTab,
                      viewMode === 'translated' && styles.languageTabActive,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text
                      style={[
                        styles.languageTabText,
                        viewMode === 'translated' && styles.languageTabTextActive,
                      ]}
                    >
                      {translatedTabLabel}
                    </Text>
                  </Pressable>
                </View>

                {isTranslating ? (
                  <View style={styles.translatingBanner} accessibilityLiveRegion="polite">
                    <ActivityIndicator size="small" color={colors.accent.starlight} />
                    <Text style={styles.translatingText}>
                      {t('loveLetters.translation.translating')}
                    </Text>
                  </View>
                ) : null}

                {errorKey ? (
                  <View style={styles.translationErrorBox} accessibilityLiveRegion="polite">
                    <Text style={styles.translationErrorText}>
                      {t(`loveLetters.translation.errors.${errorKey}`)}
                    </Text>
                    <Text style={styles.translationFallbackNote}>
                      {t('loveLetters.translation.showingOriginalFallback')}
                    </Text>
                    <CelestialButton
                      label={t('loveLetters.translation.retry')}
                      onPress={retryTranslation}
                      disabled={isDeleting}
                      variant="secondary"
                    />
                  </View>
                ) : null}

                {displayed.isShowingTranslation ? (
                  <View style={styles.translatedBadgeBox}>
                    <Text style={styles.translatedBadgeText}>{translatedBadgeLabel}</Text>
                  </View>
                ) : null}

                {resolvedOpenWhenLabel ? (
                  <View style={styles.occasionBox}>
                    <Text style={styles.occasionLabel}>{resolvedOpenWhenLabel}</Text>
                  </View>
                ) : null}

                <Text style={styles.title} accessibilityRole="header">
                  {displayed.title}
                </Text>

                <View style={styles.metaRow}>
                  <Text style={styles.authorText}>{authorLabel}</Text>
                  {dateLabel ? <Text style={styles.dateText}>{dateLabel}</Text> : null}
                </View>

                <View style={styles.letterPaper}>
                  <Text selectable style={styles.bodyText}>
                    {displayed.body}
                  </Text>
                  <Text style={styles.signatureNote}>{t('loveLetters.reader.signatureNote')}</Text>
                </View>

                {confirmingDelete ? (
                  <View style={styles.deleteConfirmBox}>
                    <Text style={styles.deleteConfirmText}>
                      {t('loveLetters.reader.confirmDeleteBody')}
                    </Text>
                    <View style={styles.actionRow}>
                      <CelestialButton
                        label={t('loveLetters.reader.cancelDelete')}
                        onPress={() => setConfirmingDelete(false)}
                        disabled={isDeleting}
                        variant="subtle"
                        style={styles.actionButton}
                      />
                      <CelestialButton
                        label={t('loveLetters.reader.confirmDelete')}
                        onPress={() => void onDelete(letter.id)}
                        loading={isDeleting}
                        variant="primary"
                        style={styles.actionButton}
                      />
                    </View>
                  </View>
                ) : (
                  <View style={styles.actionRow}>
                    <CelestialButton
                      label={t('loveLetters.reader.edit')}
                      onPress={() => onEdit(letter)}
                      disabled={isDeleting}
                      variant="secondary"
                      style={styles.actionButton}
                    />
                    <CelestialButton
                      label={t('loveLetters.reader.delete')}
                      onPress={() => setConfirmingDelete(true)}
                      disabled={isDeleting}
                      variant="subtle"
                      style={styles.actionButton}
                    />
                  </View>
                )}
              </ScrollView>
            </CelestialCard>
          </Animated.View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdropRoot: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.lg,
    position: 'relative',
  },
  backdropScrim: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(7, 11, 26, 0.42)',
    ...(Platform.OS === 'web'
      ? ({ backdropFilter: 'blur(4px)' } as Record<string, unknown>)
      : null),
  },
  shell: {
    width: '100%',
    maxWidth: layout.maxContentWidth,
    maxHeight: '90%',
  },
  envelopeFlap: {
    alignSelf: 'center',
    width: '86%',
    height: 26,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    backgroundColor: colors.surface.cardElevated,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: colors.border.accent,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: -4,
    zIndex: 1,
  },
  waxSeal: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.background.indigo,
    borderWidth: 1,
    borderColor: colors.accent.starlight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  waxSealText: {
    fontSize: 13,
    color: colors.accent.starlight,
  },
  cardContainer: {
    maxHeight: '100%',
  },
  card: {
    maxHeight: '100%',
    backgroundColor: 'rgba(20, 25, 52, 0.96)',
  },
  scrollContent: {
    gap: spacing.md,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.md,
  },
  closePill: {
    minHeight: layout.minTouchTarget,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border.subtle,
    backgroundColor: colors.surface.pill,
    justifyContent: 'center',
    alignItems: 'center',
  },
  closeText: {
    ...typography.caption,
    color: colors.text.primary,
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.78,
  },
  languageToggleRow: {
    flexDirection: 'row',
    gap: spacing.xs,
    padding: 4,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border.subtle,
    backgroundColor: 'rgba(7, 11, 26, 0.55)',
  },
  languageTab: {
    flex: 1,
    minHeight: layout.minTouchTarget,
    borderRadius: radius.pill,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
  },
  languageTabActive: {
    backgroundColor: colors.surface.pillActive,
    borderWidth: 1,
    borderColor: colors.border.accent,
  },
  languageTabText: {
    ...typography.caption,
    color: colors.text.secondary,
    fontWeight: '600',
  },
  languageTabTextActive: {
    color: colors.text.accent,
    fontWeight: '700',
  },
  translatingBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: 'rgba(247, 208, 138, 0.3)',
    backgroundColor: 'rgba(247, 208, 138, 0.08)',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  translatingText: {
    ...typography.caption,
    color: colors.accent.starlight,
    flex: 1,
  },
  translationErrorBox: {
    gap: spacing.xs,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: 'rgba(242, 167, 198, 0.45)',
    backgroundColor: 'rgba(242, 167, 198, 0.1)',
    padding: spacing.md,
  },
  translationErrorText: {
    ...typography.caption,
    color: colors.accent.rose,
    fontWeight: '600',
  },
  translationFallbackNote: {
    ...typography.caption,
    color: colors.text.secondary,
    marginBottom: spacing.xs,
  },
  translatedBadgeBox: {
    alignSelf: 'flex-start',
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: 'rgba(247, 208, 138, 0.32)',
    backgroundColor: 'rgba(247, 208, 138, 0.1)',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  translatedBadgeText: {
    ...typography.caption,
    color: colors.accent.starlight,
    fontWeight: '600',
  },
  occasionBox: {
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: 'rgba(114, 214, 201, 0.45)',
    backgroundColor: 'rgba(114, 214, 201, 0.12)',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  occasionLabel: {
    ...typography.caption,
    color: colors.accent.teal,
    fontWeight: '700',
  },
  title: {
    ...typography.screenTitle,
    fontSize: 24,
    lineHeight: 31,
    color: colors.text.primary,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  authorText: {
    ...typography.caption,
    color: colors.text.accent,
    fontWeight: '700',
  },
  dateText: {
    ...typography.caption,
    color: colors.text.muted,
  },
  letterPaper: {
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border.accent,
    backgroundColor: 'rgba(13, 17, 36, 0.86)',
    padding: spacing.xl,
    gap: spacing.lg,
  },
  bodyText: {
    fontSize: 16,
    lineHeight: 25,
    color: colors.text.primary,
  },
  signatureNote: {
    ...typography.caption,
    color: colors.accent.starlight,
    textAlign: 'right',
    fontStyle: 'italic',
  },
  deleteConfirmBox: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: 'rgba(242, 167, 198, 0.45)',
    backgroundColor: 'rgba(242, 167, 198, 0.08)',
  },
  deleteConfirmText: {
    ...typography.caption,
    color: colors.accent.rose,
  },
  actionRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  actionButton: {
    flex: 1,
  },
});
