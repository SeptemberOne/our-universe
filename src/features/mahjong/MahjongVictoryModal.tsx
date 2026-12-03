import { memo, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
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

import {
  StarRewardBanner,
  type StarRewardBannerState,
} from '@/features/dreamGarden/StarRewardBanner';
import { colors, fonts, radius, spacing } from '@/theme/tokens';

import type { MahjongScoreBreakdownTotals, MahjongWinnerResult } from './types';

export interface MahjongVictoryModalProps {
  readonly visible: boolean;
  readonly mode: 'won' | 'spirit_won' | 'compared' | 'stuck';
  readonly playerScore: number;
  readonly playerMoves: number;
  readonly playerBreakdown: MahjongScoreBreakdownTotals;
  readonly spiritScore: number;
  readonly spiritMoves: number;
  readonly spiritBreakdown: MahjongScoreBreakdownTotals;
  readonly winnerResult: MahjongWinnerResult;
  readonly elapsedSeconds: number;
  readonly remainingTiles: number;
  readonly canUndo: boolean;
  readonly rewardState: StarRewardBannerState;
  readonly defaultPlayerName?: string;
  readonly leaderboardSubmitting?: boolean;
  readonly leaderboardSubmittedRank?: number | null;
  readonly leaderboardNotQualified?: boolean;
  readonly leaderboardErrorKey?: string | null;
  readonly onSubmitLeaderboardScore?: (playerName: string) => void;
  readonly onOpenLeaderboard?: () => void;
  readonly onReplay: () => void;
  readonly onReturnMenu: () => void;
  readonly onUndo: () => void;
  readonly onShuffle: () => void;
  readonly onCompareResults?: () => void;
}

export function formatMahjongDuration(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

export const MahjongVictoryModal = memo(function MahjongVictoryModal({
  visible,
  mode,
  playerScore,
  playerMoves,
  playerBreakdown,
  spiritScore,
  spiritMoves,
  spiritBreakdown,
  winnerResult,
  elapsedSeconds,
  remainingTiles,
  canUndo,
  rewardState,
  defaultPlayerName = '',
  leaderboardSubmitting = false,
  leaderboardSubmittedRank = null,
  leaderboardNotQualified = false,
  leaderboardErrorKey = null,
  onSubmitLeaderboardScore,
  onOpenLeaderboard,
  onReplay,
  onReturnMenu,
  onUndo,
  onShuffle,
  onCompareResults,
}: MahjongVictoryModalProps) {
  const { t } = useTranslation();
  const reduceMotion = useReducedMotion() ?? false;
  const spiritFloat = useSharedValue(0);
  const [nameInput, setNameInput] = useState(defaultPlayerName);

  useEffect(() => {
    if (visible && defaultPlayerName && !nameInput.trim()) {
      setNameInput(defaultPlayerName);
    }
  }, [defaultPlayerName, nameInput, visible]);

  useEffect(() => {
    if (!visible || mode !== 'won' || reduceMotion) {
      spiritFloat.value = 0;
      return;
    }
    spiritFloat.value = withRepeat(
      withSequence(
        withTiming(-7, { duration: 1200, easing: Easing.inOut(Easing.sin) }),
        withTiming(2, { duration: 1200, easing: Easing.inOut(Easing.sin) }),
      ),
      -1,
      true,
    );
  }, [mode, reduceMotion, spiritFloat, visible]);

  const spiritAnimStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: spiritFloat.value }],
  }));

  if (!visible) {
    return null;
  }

  const isFinished = mode !== 'stuck';
  const playerWon = winnerResult.winner === 'player';
  const isDraw = winnerResult.winner === 'draw';
  const playerBonusTotal =
    playerBreakdown.revealBonuses + playerBreakdown.unlockBonuses + playerBreakdown.finalPairBonus;
  const spiritBonusTotal =
    spiritBreakdown.revealBonuses + spiritBreakdown.unlockBonuses + spiritBreakdown.finalPairBonus;

  const reasonText =
    winnerResult.reason === 'cleared_first'
      ? playerWon
        ? t('mahjong.result.reasonPlayerClearedFirst')
        : t('mahjong.result.reasonSpiritClearedFirst')
      : winnerResult.reason === 'more_pairs'
        ? playerWon
          ? t('mahjong.result.reasonPlayerMoreTiles', {
              you: winnerResult.playerTilesRemoved,
              spirit: winnerResult.spiritTilesRemoved,
            })
          : t('mahjong.result.reasonSpiritMoreTiles', {
              you: winnerResult.playerTilesRemoved,
              spirit: winnerResult.spiritTilesRemoved,
            })
        : winnerResult.reason === 'higher_score'
          ? playerWon
            ? t('mahjong.result.reasonPlayerHigherScore')
            : t('mahjong.result.reasonSpiritHigherScore')
          : t('mahjong.result.reasonDraw');

  return (
    <Modal visible={visible} transparent animationType={reduceMotion ? 'none' : 'fade'}>
      <View style={styles.backdrop}>
        <ScrollView
          contentContainerStyle={styles.scrollBackdrop}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
        <View style={styles.card}>
          {isFinished ? (
            <Animated.View style={[styles.spiritEmblem, spiritAnimStyle]}>
              <Svg width={50} height={50} viewBox="0 0 64 64">
                <Circle cx={32} cy={32} r={28} fill="rgba(99, 212, 158, 0.16)" stroke="#7ADEC2" strokeWidth={2} />
                <Path
                  d="M32 14 C36 24, 42 28, 50 32 C42 36, 36 40, 32 50 C28 40, 22 36, 14 32 C22 28, 28 24, 32 14 Z"
                  fill="#F7D08A"
                />
                <Circle cx={32} cy={32} r={5} fill="#FFFDF5" />
              </Svg>
            </Animated.View>
          ) : null}

          <Text style={styles.title} accessibilityRole="header">
            {isFinished
              ? isDraw
                ? t('mahjong.result.titleDraw')
                : playerWon
                  ? t('mahjong.victory.titleBeatSpirit')
                  : t('mahjong.result.titleSpiritWon')
              : t('mahjong.stuck.title')}
          </Text>

          <Text style={styles.subtitle}>
            {isFinished ? reasonText : t('mahjong.stuck.subtitle', { remaining: remainingTiles })}
          </Text>

          {isFinished ? (
            <>
              <View style={styles.statsGrid}>
                <View style={styles.statBox}>
                  <Text style={styles.statLabel}>{t('mahjong.result.tilesRemovedLabel')}</Text>
                  <Text style={styles.statValue}>
                    {winnerResult.playerTilesRemoved} / {winnerResult.spiritTilesRemoved}
                  </Text>
                </View>
                <View style={styles.statBox}>
                  <Text style={styles.statLabel}>{t('mahjong.result.totalScoreLabel')}</Text>
                  <Text style={styles.statValue}>
                    {playerScore} / {spiritScore}
                  </Text>
                </View>
                <View style={styles.statBox}>
                  <Text style={styles.statLabel}>{t('mahjong.result.bonusesLabel')}</Text>
                  <Text style={styles.statValue}>
                    +{playerBonusTotal} / +{spiritBonusTotal}
                  </Text>
                </View>
                <View style={styles.statBox}>
                  <Text style={styles.statLabel}>{t('mahjong.victory.movesLabel')}</Text>
                  <Text style={styles.statValue}>
                    {playerMoves} / {spiritMoves}
                  </Text>
                </View>
                <View style={styles.statBoxFull}>
                  <Text style={styles.statLabel}>{t('mahjong.hud.time')}</Text>
                  <Text style={styles.statValue}>{formatMahjongDuration(elapsedSeconds)}</Text>
                </View>
              </View>

              {mode === 'won' ? <StarRewardBanner state={rewardState} /> : null}

              {playerWon && !isDraw && onSubmitLeaderboardScore ? (
                <View style={styles.leaderboardSubmitBox}>
                  <Text style={styles.leaderboardBoxTitle}>
                    {t('mahjong.leaderboard.submitTitle')}
                  </Text>
                  <Text style={styles.leaderboardFinalScore}>
                    {t('mahjong.leaderboard.finalScore', { score: playerScore.toLocaleString() })}
                  </Text>

                  {leaderboardSubmittedRank !== null ? (
                    <Text style={styles.leaderboardSuccessText}>
                      {t('mahjong.leaderboard.savedRank', { rank: leaderboardSubmittedRank })}
                    </Text>
                  ) : leaderboardNotQualified ? (
                    <Text style={styles.leaderboardNotQualifiedText}>
                      {t('mahjong.leaderboard.notQualified', { score: playerScore.toLocaleString() })}
                    </Text>
                  ) : (
                    <>
                      <TextInput
                        value={nameInput}
                        onChangeText={setNameInput}
                        placeholder={t('mahjong.leaderboard.namePlaceholder')}
                        placeholderTextColor="rgba(182, 214, 198, 0.55)"
                        maxLength={40}
                        editable={!leaderboardSubmitting}
                        accessibilityLabel={t('mahjong.leaderboard.nameLabel')}
                        style={styles.nameInput}
                      />
                      {leaderboardErrorKey ? (
                        <Text style={styles.leaderboardErrorText}>
                          {t(`mahjong.leaderboard.errors.${leaderboardErrorKey}`)}
                        </Text>
                      ) : null}
                      <Pressable
                        onPress={() => onSubmitLeaderboardScore(nameInput)}
                        disabled={leaderboardSubmitting || nameInput.trim().length === 0}
                        accessibilityRole="button"
                        style={({ pressed }) => [
                          styles.submitScoreBtn,
                          (leaderboardSubmitting || nameInput.trim().length === 0) && styles.disabledBtn,
                          pressed && styles.pressed,
                        ]}
                      >
                        {leaderboardSubmitting ? (
                          <ActivityIndicator size="small" color="#1B1406" />
                        ) : (
                          <Text style={styles.submitScoreBtnText}>
                            {t('mahjong.leaderboard.submitButton')}
                          </Text>
                        )}
                      </Pressable>
                    </>
                  )}
                </View>
              ) : null}
            </>
          ) : null}

          <View style={styles.actionsColumn}>
            {isFinished && onOpenLeaderboard ? (
              <Pressable
                onPress={onOpenLeaderboard}
                accessibilityRole="button"
                style={({ pressed }) => [styles.leaderboardViewBtn, pressed && styles.pressed]}
              >
                <Text style={styles.leaderboardViewBtnText}>
                  {t('mahjong.leaderboard.viewButton')}
                </Text>
              </Pressable>
            ) : null}
            {mode === 'stuck' ? (
              <>
                <View style={styles.stuckRow}>
                  <Pressable
                    onPress={onUndo}
                    disabled={!canUndo}
                    style={({ pressed }) => [
                      styles.secondaryButton,
                      !canUndo && styles.disabledBtn,
                      pressed && canUndo && styles.pressed,
                    ]}
                  >
                    <Text style={styles.secondaryButtonText}>{t('mahjong.controls.undo')}</Text>
                  </Pressable>
                  <Pressable
                    onPress={onShuffle}
                    style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
                  >
                    <Text style={styles.secondaryButtonText}>{t('mahjong.controls.shuffle')}</Text>
                  </Pressable>
                </View>
                {onCompareResults ? (
                  <Pressable
                    onPress={onCompareResults}
                    style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
                  >
                    <Text style={styles.secondaryButtonText}>
                      {t('mahjong.result.finishAndCompare')}
                    </Text>
                  </Pressable>
                ) : null}
              </>
            ) : null}

            <Pressable
              onPress={onReplay}
              style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
            >
              <Text style={styles.primaryButtonText}>{t('mahjong.victory.playAgain')}</Text>
            </Pressable>

            <Pressable
              onPress={onReturnMenu}
              style={({ pressed }) => [styles.ghostButton, pressed && styles.pressed]}
            >
              <Text style={styles.ghostButtonText}>{t('mahjong.victory.returnMenu')}</Text>
            </Pressable>
          </View>
        </View>
        </ScrollView>
      </View>
    </Modal>
  );
});

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(5, 11, 22, 0.82)',
    padding: spacing.lg,
  },
  scrollBackdrop: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: '#0E211D',
    borderRadius: radius.xl,
    borderWidth: 1.5,
    borderColor: 'rgba(122, 222, 194, 0.36)',
    padding: spacing.xl,
    alignItems: 'center',
    gap: spacing.md,
    shadowColor: '#02060E',
    shadowOpacity: 0.72,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 12 },
    elevation: 16,
  },
  spiritEmblem: {
    marginBottom: spacing.xs,
  },
  title: {
    fontFamily: fonts.serif,
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '700',
    color: '#F7EBD3',
    textAlign: 'center',
  },
  subtitle: {
    fontFamily: fonts.sans,
    fontSize: 13.5,
    lineHeight: 20,
    color: 'rgba(220, 236, 228, 0.84)',
    textAlign: 'center',
  },
  statsGrid: {
    width: '100%',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    justifyContent: 'space-between',
  },
  statBox: {
    width: '48%',
    backgroundColor: 'rgba(8, 17, 24, 0.72)',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: 'rgba(130, 200, 172, 0.22)',
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    gap: 2,
  },
  statBoxFull: {
    width: '100%',
    backgroundColor: 'rgba(8, 17, 24, 0.72)',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: 'rgba(130, 200, 172, 0.22)',
    paddingVertical: spacing.xs + 2,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    gap: 2,
  },
  statLabel: {
    fontFamily: fonts.sans,
    fontSize: 11,
    color: 'rgba(182, 214, 198, 0.78)',
  },
  statValue: {
    fontFamily: fonts.serif,
    fontSize: 17,
    fontWeight: '700',
    color: colors.accent.starlight,
  },
  actionsColumn: {
    width: '100%',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  stuckRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  primaryButton: {
    width: '100%',
    minHeight: 46,
    borderRadius: radius.pill,
    backgroundColor: '#1E6F56',
    borderWidth: 1,
    borderColor: '#7ADEC2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryButtonText: {
    fontFamily: fonts.serif,
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFDF5',
  },
  secondaryButton: {
    flex: 1,
    minHeight: 44,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(20, 44, 38, 0.9)',
    borderWidth: 1,
    borderColor: 'rgba(148, 218, 190, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryButtonText: {
    fontFamily: fonts.sans,
    fontSize: 13.5,
    fontWeight: '600',
    color: '#E3F6EE',
  },
  ghostButton: {
    width: '100%',
    minHeight: 40,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ghostButtonText: {
    fontFamily: fonts.sans,
    fontSize: 13,
    color: 'rgba(210, 228, 220, 0.8)',
  },
  disabledBtn: {
    opacity: 0.4,
  },
  leaderboardSubmitBox: {
    width: '100%',
    backgroundColor: 'rgba(8, 18, 26, 0.78)',
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: 'rgba(247, 208, 138, 0.34)',
    padding: spacing.md,
    gap: spacing.xs + 2,
    alignItems: 'center',
  },
  leaderboardBoxTitle: {
    fontFamily: fonts.serif,
    fontSize: 15,
    fontWeight: '700',
    color: '#F7D08A',
  },
  leaderboardFinalScore: {
    fontFamily: fonts.sans,
    fontSize: 13,
    fontWeight: '700',
    color: '#EAF7F0',
  },
  nameInput: {
    width: '100%',
    minHeight: 42,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: 'rgba(130, 200, 172, 0.38)',
    backgroundColor: 'rgba(11, 24, 24, 0.92)',
    paddingHorizontal: spacing.md,
    fontFamily: fonts.sans,
    fontSize: 14,
    color: '#FFFDF5',
  },
  submitScoreBtn: {
    width: '100%',
    minHeight: 42,
    borderRadius: radius.pill,
    backgroundColor: '#F7D08A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitScoreBtnText: {
    fontFamily: fonts.serif,
    fontSize: 14,
    fontWeight: '700',
    color: '#1A1305',
  },
  leaderboardSuccessText: {
    fontFamily: fonts.sans,
    fontSize: 13,
    fontWeight: '700',
    color: '#8CE8CF',
    textAlign: 'center',
  },
  leaderboardNotQualifiedText: {
    fontFamily: fonts.sans,
    fontSize: 12.5,
    color: 'rgba(220, 236, 228, 0.84)',
    textAlign: 'center',
  },
  leaderboardErrorText: {
    fontFamily: fonts.sans,
    fontSize: 12,
    color: '#F6A7B8',
    textAlign: 'center',
  },
  leaderboardViewBtn: {
    width: '100%',
    minHeight: 42,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(247, 208, 138, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(247, 208, 138, 0.5)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  leaderboardViewBtnText: {
    fontFamily: fonts.sans,
    fontSize: 13.5,
    fontWeight: '700',
    color: '#F7D08A',
  },
  pressed: {
    opacity: 0.85,
    transform: [{ scale: 0.98 }],
  },
});
