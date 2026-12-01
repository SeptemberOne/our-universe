import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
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

import { colors, fonts, radius, spacing } from '@/theme/tokens';

import { MahjongTilePreview } from './MahjongTileView';
import type { MahjongTileKind } from './types';

export interface MahjongHowToPlayModalProps {
  readonly visible: boolean;
  readonly isFirstTime: boolean;
  readonly tutorialCompleted: boolean;
  readonly onStartTutorial: () => void;
  readonly onStartPractice: () => void;
  readonly onClose: () => void;
}

const SAMPLE_CIRCLE_1: MahjongTileKind = {
  kindId: 'circle-1',
  suit: 'circle',
  rank: 1,
  matchGroup: 'circle-1',
};

const SAMPLE_FLOWER_PLUM: MahjongTileKind = {
  kindId: 'flower-plum',
  suit: 'flower',
  flower: 'plum',
  matchGroup: 'flower',
};

const SAMPLE_FLOWER_ORCHID: MahjongTileKind = {
  kindId: 'flower-orchid',
  suit: 'flower',
  flower: 'orchid',
  matchGroup: 'flower',
};

const SAMPLE_SEASON_SPRING: MahjongTileKind = {
  kindId: 'season-spring',
  suit: 'season',
  season: 'spring',
  matchGroup: 'season',
};

const SAMPLE_SEASON_SUMMER: MahjongTileKind = {
  kindId: 'season-summer',
  suit: 'season',
  season: 'summer',
  matchGroup: 'season',
};

export function MahjongHowToPlayModal({
  visible,
  isFirstTime,
  tutorialCompleted,
  onStartTutorial,
  onStartPractice,
  onClose,
}: MahjongHowToPlayModalProps) {
  const { t } = useTranslation();
  const reduceMotion = useReducedMotion() ?? false;
  const spiritFloat = useSharedValue(0);

  useEffect(() => {
    if (!visible || reduceMotion) {
      spiritFloat.value = 0;
      return;
    }
    spiritFloat.value = withRepeat(
      withSequence(
        withTiming(-5, { duration: 1500, easing: Easing.inOut(Easing.sin) }),
        withTiming(0, { duration: 1500, easing: Easing.inOut(Easing.sin) }),
      ),
      -1,
      true,
    );
  }, [reduceMotion, spiritFloat, visible]);

  const spiritAnimStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: spiritFloat.value }],
  }));

  return (
    <Modal visible={visible} transparent animationType={reduceMotion ? 'none' : 'fade'}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
          >
            <Animated.View style={[styles.spiritEmblem, spiritAnimStyle]}>
              <View style={styles.companionPairRow}>
                <View style={styles.lunaBadge}>
                  <Svg width={28} height={28} viewBox="0 0 32 32">
                    <Path
                      d="M19 6a10 10 0 1 0 7 17A9 9 0 1 1 19 6Z"
                      fill="#C6D8FF"
                    />
                  </Svg>
                </View>
                <View style={styles.solBadge}>
                  <Svg width={28} height={28} viewBox="0 0 32 32">
                    <Circle cx={16} cy={16} r={7} fill="#F7D08A" />
                    <Path
                      d="M16 4v4M16 24v4M4 16h4M24 16h4M7.5 7.5l2.8 2.8M21.7 21.7l2.8 2.8M24.5 7.5l-2.8 2.8M10.3 21.7l-2.8 2.8"
                      stroke="#F7D08A"
                      strokeWidth={2}
                      strokeLinecap="round"
                    />
                  </Svg>
                </View>
              </View>
            </Animated.View>

            <Text style={styles.title} accessibilityRole="header">
              {isFirstTime
                ? t('mahjong.welcome.firstTimeTitle')
                : t('mahjong.welcome.howToPlayTitle')}
            </Text>

            <Text style={styles.objectiveText}>{t('mahjong.welcome.objective')}</Text>

            {/* Visual Tile Examples */}
            <View style={styles.examplesCard}>
              <View style={styles.exampleRow}>
                <View style={styles.tilePair}>
                  <MahjongTilePreview kind={SAMPLE_CIRCLE_1} width={34} />
                  <MahjongTilePreview kind={SAMPLE_CIRCLE_1} width={34} />
                </View>
                <View style={styles.exampleTextCol}>
                  <Text style={styles.exampleLabel}>{t('mahjong.welcome.identicalTitle')}</Text>
                  <Text style={styles.exampleDesc}>{t('mahjong.welcome.identicalDesc')}</Text>
                </View>
              </View>

              <View style={styles.exampleDivider} />

              <View style={styles.exampleRow}>
                <View style={styles.tilePair}>
                  <MahjongTilePreview kind={SAMPLE_FLOWER_PLUM} width={34} />
                  <MahjongTilePreview kind={SAMPLE_FLOWER_ORCHID} width={34} />
                </View>
                <View style={styles.exampleTextCol}>
                  <Text style={styles.exampleLabel}>{t('mahjong.welcome.flowersTitle')}</Text>
                  <Text style={styles.exampleDesc}>{t('mahjong.welcome.flowersDesc')}</Text>
                </View>
              </View>

              <View style={styles.exampleDivider} />

              <View style={styles.exampleRow}>
                <View style={styles.tilePair}>
                  <MahjongTilePreview kind={SAMPLE_SEASON_SPRING} width={34} />
                  <MahjongTilePreview kind={SAMPLE_SEASON_SUMMER} width={34} />
                </View>
                <View style={styles.exampleTextCol}>
                  <Text style={styles.exampleLabel}>{t('mahjong.welcome.seasonsTitle')}</Text>
                  <Text style={styles.exampleDesc}>{t('mahjong.welcome.seasonsDesc')}</Text>
                </View>
              </View>
            </View>

            <Text style={styles.ruleTip}>{t('mahjong.welcome.freeTileRule')}</Text>

            <View style={styles.competitionCard}>
              <Text style={styles.competitionTitle}>{t('mahjong.welcome.winRulesTitle')}</Text>
              <Text style={styles.competitionText}>{t('mahjong.welcome.winRulesDesc')}</Text>
            </View>

            <View style={styles.actions}>
              <Pressable
                onPress={onStartTutorial}
                accessibilityRole="button"
                style={({ pressed }) => [styles.primaryBtn, pressed && styles.pressed]}
              >
                <Text style={styles.primaryBtnText}>
                  {tutorialCompleted
                    ? t('mahjong.welcome.restartTutorial')
                    : t('mahjong.welcome.startTutorial')}
                </Text>
              </Pressable>

              <Pressable
                onPress={onStartPractice}
                accessibilityRole="button"
                style={({ pressed }) => [styles.practiceBtn, pressed && styles.pressed]}
              >
                <Text style={styles.practiceBtnText}>{t('mahjong.welcome.startPractice')}</Text>
              </Pressable>

              <Pressable
                onPress={onClose}
                accessibilityRole="button"
                style={({ pressed }) => [styles.secondaryBtn, pressed && styles.pressed]}
              >
                <Text style={styles.secondaryBtnText}>
                  {isFirstTime
                    ? t('mahjong.welcome.skipToGame')
                    : t('mahjong.welcome.close')}
                </Text>
              </Pressable>
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(5, 11, 18, 0.8)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.md,
  },
  card: {
    width: '100%',
    maxWidth: 440,
    maxHeight: '90%',
    borderRadius: radius.xl,
    backgroundColor: '#0E2120',
    borderWidth: 1.5,
    borderColor: 'rgba(130, 198, 168, 0.44)',
    shadowColor: '#02070F',
    shadowOpacity: 0.65,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 12 },
  },
  scrollContent: {
    padding: spacing.lg,
    alignItems: 'center',
  },
  spiritEmblem: {
    marginBottom: spacing.xs,
  },
  companionPairRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  lunaBadge: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(182, 204, 255, 0.16)',
    borderWidth: 1.5,
    borderColor: 'rgba(182, 204, 255, 0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  solBadge: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(247, 208, 138, 0.16)',
    borderWidth: 1.5,
    borderColor: 'rgba(247, 208, 138, 0.6)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontFamily: fonts.serif,
    fontSize: 22,
    fontWeight: '700',
    color: '#F7EBD3',
    textAlign: 'center',
  },
  objectiveText: {
    fontFamily: fonts.sans,
    fontSize: 13.5,
    lineHeight: 20,
    color: 'rgba(220, 238, 228, 0.9)',
    textAlign: 'center',
    marginTop: spacing.xs,
  },
  examplesCard: {
    width: '100%',
    marginTop: spacing.md,
    backgroundColor: 'rgba(9, 22, 22, 0.85)',
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: 'rgba(130, 198, 168, 0.24)',
    padding: spacing.sm + 2,
    gap: spacing.xs + 2,
  },
  exampleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 2,
  },
  tilePair: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  exampleTextCol: {
    flex: 1,
  },
  exampleLabel: {
    fontFamily: fonts.sans,
    fontSize: 12.5,
    fontWeight: '700',
    color: '#F7D08A',
  },
  exampleDesc: {
    fontFamily: fonts.sans,
    fontSize: 11.5,
    lineHeight: 16,
    color: 'rgba(210, 230, 220, 0.84)',
  },
  exampleDivider: {
    height: 1,
    backgroundColor: 'rgba(130, 198, 168, 0.16)',
  },
  ruleTip: {
    fontFamily: fonts.sans,
    fontSize: 12,
    lineHeight: 17,
    color: '#9BE8CE',
    textAlign: 'center',
    marginTop: spacing.sm + 2,
  },
  competitionCard: {
    width: '100%',
    marginTop: spacing.sm + 2,
    backgroundColor: 'rgba(18, 42, 36, 0.85)',
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: 'rgba(122, 222, 194, 0.3)',
    padding: spacing.sm + 2,
    gap: 4,
  },
  competitionTitle: {
    fontFamily: fonts.sans,
    fontSize: 12,
    fontWeight: '700',
    color: '#7ADEC2',
  },
  competitionText: {
    fontFamily: fonts.sans,
    fontSize: 11.5,
    lineHeight: 16.5,
    color: 'rgba(218, 238, 228, 0.88)',
  },
  actions: {
    width: '100%',
    marginTop: spacing.md,
    gap: spacing.xs + 2,
  },
  primaryBtn: {
    minHeight: 44,
    borderRadius: radius.pill,
    backgroundColor: '#1E6F56',
    borderWidth: 1,
    borderColor: '#7ADEC2',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
  },
  primaryBtnText: {
    fontFamily: fonts.serif,
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFDF5',
  },
  practiceBtn: {
    minHeight: 42,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(247, 208, 138, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(247, 208, 138, 0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
  },
  practiceBtnText: {
    fontFamily: fonts.sans,
    fontSize: 13.5,
    fontWeight: '700',
    color: colors.accent.starlight,
  },
  secondaryBtn: {
    minHeight: 40,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: 'rgba(160, 204, 186, 0.25)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
  },
  secondaryBtnText: {
    fontFamily: fonts.sans,
    fontSize: 13,
    fontWeight: '600',
    color: 'rgba(224, 240, 232, 0.88)',
  },
  pressed: {
    opacity: 0.85,
    transform: [{ scale: 0.98 }],
  },
});
