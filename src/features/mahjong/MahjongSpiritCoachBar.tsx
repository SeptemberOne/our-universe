import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';

import { fonts, radius, spacing } from '@/theme/tokens';

import { TUTORIAL_STEPS, type TutorialProgressState } from './mahjongTutorial';

export interface MahjongSpiritCoachBarProps {
  readonly mode: 'tutorial' | 'practice';
  readonly tutorialProgress?: TutorialProgressState;
  readonly practiceMessageKey?: string | null;
  readonly practiceWon?: boolean;
  readonly onNextTutorialStep?: () => void;
  readonly onFinishTutorialToPractice?: () => void;
  readonly onExitMode: () => void;
}

export function MahjongSpiritCoachBar({
  mode,
  tutorialProgress,
  practiceMessageKey,
  practiceWon = false,
  onNextTutorialStep,
  onFinishTutorialToPractice,
  onExitMode,
}: MahjongSpiritCoachBarProps) {
  const { t } = useTranslation();
  const reduceMotion = useReducedMotion() ?? false;
  const spiritFloat = useSharedValue(0);

  useEffect(() => {
    if (reduceMotion) {
      spiritFloat.value = 0;
      return;
    }
    spiritFloat.value = withRepeat(
      withSequence(
        withTiming(-3, { duration: 1500, easing: Easing.inOut(Easing.sin) }),
        withTiming(0, { duration: 1500, easing: Easing.inOut(Easing.sin) }),
      ),
      -1,
      true,
    );
  }, [reduceMotion, spiritFloat]);

  const spiritAnimStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: spiritFloat.value }],
  }));

  const isTutorial = mode === 'tutorial' && tutorialProgress;
  const stepCount = TUTORIAL_STEPS.length;
  const stepNum = isTutorial ? tutorialProgress.stepIndex + 1 : 0;
  const stepDef = isTutorial ? TUTORIAL_STEPS[tutorialProgress.stepIndex] : null;

  const messageText = isTutorial
    ? t(tutorialProgress.spiritMessageKey)
    : practiceWon
      ? t('mahjong.practice.wonSpirit')
      : practiceMessageKey
        ? t(practiceMessageKey)
        : t('mahjong.practice.defaultSpirit');

  const instructionText =
    isTutorial && !tutorialProgress.completedAll && stepDef
      ? t(`mahjong.tutorial.steps.${stepDef.id}.instruction`)
      : null;

  return (
    <View style={styles.coachCard}>
      <View style={styles.topRow}>
        <Animated.View style={[styles.spiritAvatar, spiritAnimStyle]}>
          <Svg width={34} height={34} viewBox="0 0 64 64">
            <Circle
              cx={32}
              cy={32}
              r={28}
              fill="rgba(99, 212, 158, 0.18)"
              stroke="#7ADEC2"
              strokeWidth={2.5}
            />
            <Path
              d="M32 14 C36 24, 42 28, 50 32 C42 36, 36 40, 32 50 C28 40, 22 36, 14 32 C22 28, 28 24, 32 14 Z"
              fill="#F7D08A"
            />
            <Circle cx={32} cy={32} r={5} fill="#FFFDF5" />
          </Svg>
        </Animated.View>

        <View style={styles.textBlock}>
          <View style={styles.headerLine}>
            <Text style={styles.spiritName}>{t('mahjong.coach.spiritTeacher')}</Text>
            {isTutorial ? (
              <Text style={styles.stepBadge}>
                {t('mahjong.tutorial.stepCounter', { current: stepNum, total: stepCount })}
              </Text>
            ) : (
              <Text style={styles.stepBadge}>{t('mahjong.practice.noRewardsBadge')}</Text>
            )}
          </View>

          <Text style={styles.spiritMessage}>{messageText}</Text>
          {instructionText ? <Text style={styles.instruction}>{instructionText}</Text> : null}
        </View>
      </View>

      <View style={styles.actionsRow}>
        <Pressable
          onPress={onExitMode}
          accessibilityRole="button"
          style={({ pressed }) => [styles.exitBtn, pressed && styles.pressed]}
        >
          <Text style={styles.exitBtnText}>{t('mahjong.coach.backToStandard')}</Text>
        </Pressable>

        {isTutorial && !tutorialProgress.completedAll ? (
          <Pressable
            onPress={onNextTutorialStep}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.nextBtn,
              tutorialProgress.actionCompleted && styles.nextBtnReady,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.nextBtnText}>
              {tutorialProgress.stepIndex === stepCount - 1
                ? t('mahjong.tutorial.finish')
                : tutorialProgress.actionCompleted
                  ? t('mahjong.tutorial.next')
                  : t('mahjong.tutorial.skipStep')}
            </Text>
          </Pressable>
        ) : null}

        {isTutorial && tutorialProgress.completedAll && onFinishTutorialToPractice ? (
          <Pressable
            onPress={onFinishTutorialToPractice}
            accessibilityRole="button"
            style={({ pressed }) => [styles.nextBtn, styles.nextBtnReady, pressed && styles.pressed]}
          >
            <Text style={styles.nextBtnText}>{t('mahjong.tutorial.tryPractice')}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  coachCard: {
    width: '100%',
    maxWidth: 920,
    backgroundColor: 'rgba(10, 26, 25, 0.92)',
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: 'rgba(122, 222, 194, 0.36)',
    paddingVertical: spacing.xs + 2,
    paddingHorizontal: spacing.sm + 2,
    gap: spacing.xs,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  spiritAvatar: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  textBlock: {
    flex: 1,
    gap: 2,
  },
  headerLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  spiritName: {
    fontFamily: fonts.sans,
    fontSize: 11,
    fontWeight: '700',
    color: '#7ADEC2',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  stepBadge: {
    fontFamily: fonts.sans,
    fontSize: 10.5,
    fontWeight: '600',
    color: '#F7D08A',
    backgroundColor: 'rgba(247, 208, 138, 0.14)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },
  spiritMessage: {
    fontFamily: fonts.sans,
    fontSize: 12.5,
    fontWeight: '600',
    color: '#FFFDF5',
    lineHeight: 17,
  },
  instruction: {
    fontFamily: fonts.sans,
    fontSize: 11.5,
    color: 'rgba(202, 232, 218, 0.85)',
    lineHeight: 16,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: spacing.xs,
  },
  exitBtn: {
    minHeight: 32,
    paddingHorizontal: spacing.sm + 2,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(160, 204, 186, 0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  exitBtnText: {
    fontFamily: fonts.sans,
    fontSize: 11.5,
    fontWeight: '600',
    color: 'rgba(224, 240, 232, 0.88)',
  },
  nextBtn: {
    minHeight: 32,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(30, 111, 86, 0.6)',
    borderWidth: 1,
    borderColor: 'rgba(122, 222, 194, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  nextBtnReady: {
    backgroundColor: '#1E6F56',
    borderColor: '#7ADEC2',
  },
  nextBtnText: {
    fontFamily: fonts.sans,
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFDF5',
  },
  pressed: {
    opacity: 0.84,
    transform: [{ scale: 0.97 }],
  },
});
