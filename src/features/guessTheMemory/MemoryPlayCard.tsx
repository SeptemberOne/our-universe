import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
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

interface MemoryPlayCardProps {
  readonly memoryId: string;
  readonly photoPath: string;
  readonly signedUrl?: string;
  readonly question: string;
  readonly answer: string;
  readonly currentPosition: number;
  readonly totalCount: number;
  readonly isAnswerRevealed: boolean;
  readonly photoMissingFromLibrary: boolean;
  readonly badgeLabel: string;
  readonly progressLabel: string;
  readonly questionLabel: string;
  readonly promptHint: string;
  readonly revealButtonLabel: string;
  readonly answerLabel: string;
  readonly revealNote: string;
  readonly previousLabel: string;
  readonly nextLabel: string;
  readonly shuffleLabel: string;
  readonly editLabel: string;
  readonly photoAccessibilityLabel: string;
  readonly photoUnavailableLabel: string;
  readonly onReveal: () => void;
  readonly onPrevious: () => void;
  readonly onNext: () => void;
  readonly onShuffle: () => void;
  readonly onEdit: () => void;
  readonly onImageError?: (photoPath: string, signedUrl: string) => void;
}

function MemoryPlayCardComponent({
  photoPath,
  signedUrl,
  question,
  answer,
  totalCount,
  isAnswerRevealed,
  photoMissingFromLibrary,
  badgeLabel,
  progressLabel,
  questionLabel,
  promptHint,
  revealButtonLabel,
  answerLabel,
  revealNote,
  previousLabel,
  nextLabel,
  shuffleLabel,
  editLabel,
  photoAccessibilityLabel,
  photoUnavailableLabel,
  onReveal,
  onPrevious,
  onNext,
  onShuffle,
  onEdit,
  onImageError,
}: MemoryPlayCardProps) {
  const reduceMotion = useReducedMotion() ?? false;
  const revealProgress = useSharedValue(isAnswerRevealed ? 1 : 0);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  useEffect(() => {
    const target = isAnswerRevealed ? 1 : 0;
    if (reduceMotion) {
      revealProgress.value = target;
      return;
    }

    revealProgress.value = withTiming(target, {
      duration: 360,
      easing: Easing.out(Easing.cubic),
    });
  }, [isAnswerRevealed, reduceMotion, revealProgress]);

  const answerAnimatedStyle = useAnimatedStyle(() => {
    if (reduceMotion) {
      return {
        opacity: revealProgress.value,
      };
    }

    return {
      opacity: revealProgress.value,
      transform: [
        { translateY: interpolate(revealProgress.value, [0, 1], [10, 0]) },
        { scale: interpolate(revealProgress.value, [0, 1], [0.97, 1]) },
      ],
    };
  });

  const imageSource = useMemo(
    () => (signedUrl ? { uri: signedUrl } : undefined),
    [signedUrl],
  );

  const handleImageError = useCallback(() => {
    if (!signedUrl) {
      return;
    }
    setFailedUrl(signedUrl);
    onImageError?.(photoPath, signedUrl);
  }, [onImageError, photoPath, signedUrl]);

  const hasImageError =
    photoMissingFromLibrary || !imageSource || (signedUrl !== undefined && failedUrl === signedUrl);

  return (
    <CelestialCard highlighted style={styles.card}>
      <View style={styles.metaRow}>
        <OrbitBadge label={badgeLabel} tone="accent" />
        <View style={styles.metaRight}>
          <Text style={styles.progressText}>{progressLabel}</Text>
          <Pressable
            onPress={onEdit}
            accessibilityRole="button"
            accessibilityLabel={editLabel}
            style={({ pressed }) => [styles.inlineEditButton, pressed && styles.pressed]}
          >
            <Text style={styles.inlineEditText}>{editLabel}</Text>
          </Pressable>
        </View>
      </View>

      <View
        style={styles.photoContainer}
        accessible
        accessibilityRole="image"
        accessibilityLabel={photoAccessibilityLabel}
      >
        {hasImageError ? (
          <View style={styles.photoFallback}>
            <Text style={styles.fallbackGlyph} accessibilityElementsHidden>
              ✵
            </Text>
            <Text style={styles.fallbackText}>{photoUnavailableLabel}</Text>
          </View>
        ) : (
          <Image
            source={imageSource}
            resizeMode="cover"
            style={styles.photo}
            accessible={false}
            onError={handleImageError}
          />
        )}
      </View>

      <View style={styles.questionSection}>
        <Text style={styles.sectionLabel}>{questionLabel}</Text>
        <Text style={styles.questionText}>{question}</Text>
      </View>

      {isAnswerRevealed ? (
        <Animated.View
          style={[styles.answerCard, answerAnimatedStyle]}
          accessibilityLiveRegion="polite"
        >
          <View style={styles.answerHeader}>
            <Text style={styles.answerGlyph} accessibilityElementsHidden>
              ✦
            </Text>
            <Text style={styles.answerLabel}>{answerLabel}</Text>
          </View>
          <Text style={styles.answerText}>{answer}</Text>
          <Text style={styles.revealNote}>{revealNote}</Text>
        </Animated.View>
      ) : (
        <View style={styles.hiddenPromptBox}>
          <Text style={styles.promptHint}>{promptHint}</Text>
          <CelestialButton label={revealButtonLabel} onPress={onReveal} variant="primary" />
        </View>
      )}

      {totalCount > 1 ? (
        <View style={styles.navRow}>
          <CelestialButton
            label={previousLabel}
            onPress={onPrevious}
            variant="subtle"
            style={styles.navButton}
          />
          <CelestialButton
            label={nextLabel}
            onPress={onNext}
            variant="secondary"
            style={styles.navButton}
          />
          <CelestialButton
            label={shuffleLabel}
            onPress={onShuffle}
            variant="subtle"
            style={styles.shuffleButton}
          />
        </View>
      ) : null}
    </CelestialCard>
  );
}

export const MemoryPlayCard = memo(MemoryPlayCardComponent);

const styles = StyleSheet.create({
  card: {
    gap: spacing.lg,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
    flexWrap: 'wrap',
  },
  metaRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  progressText: {
    ...typography.caption,
    color: colors.text.accent,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  inlineEditButton: {
    minHeight: layout.minTouchTarget,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border.subtle,
    backgroundColor: colors.surface.pill,
    justifyContent: 'center',
    alignItems: 'center',
  },
  inlineEditText: {
    ...typography.caption,
    color: colors.text.primary,
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.78,
  },
  photoContainer: {
    width: '100%',
    aspectRatio: 4 / 3,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border.subtle,
    backgroundColor: colors.background.midnight,
    overflow: 'hidden',
  },
  photo: {
    width: '100%',
    height: '100%',
  },
  photoFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
    gap: spacing.sm,
  },
  fallbackGlyph: {
    fontSize: 28,
    color: colors.accent.teal,
  },
  fallbackText: {
    ...typography.caption,
    color: colors.text.secondary,
    textAlign: 'center',
  },
  questionSection: {
    gap: spacing.xs,
  },
  sectionLabel: {
    ...typography.caption,
    color: colors.accent.teal,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  questionText: {
    fontSize: 21,
    lineHeight: 28,
    fontWeight: '700',
    color: colors.text.primary,
  },
  hiddenPromptBox: {
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border.subtle,
    backgroundColor: 'rgba(7, 11, 26, 0.56)',
  },
  promptHint: {
    ...typography.body,
    color: colors.text.secondary,
  },
  answerCard: {
    gap: spacing.sm,
    padding: spacing.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: 'rgba(114, 214, 201, 0.45)',
    backgroundColor: 'rgba(114, 214, 201, 0.12)',
  },
  answerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  answerGlyph: {
    fontSize: 15,
    color: colors.accent.starlight,
  },
  answerLabel: {
    ...typography.caption,
    color: colors.accent.starlight,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  answerText: {
    fontSize: 19,
    lineHeight: 26,
    fontWeight: '700',
    color: colors.text.primary,
  },
  revealNote: {
    ...typography.caption,
    color: colors.accent.teal,
  },
  navRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  navButton: {
    flex: 1,
    minWidth: 112,
  },
  shuffleButton: {
    minWidth: 96,
  },
});
