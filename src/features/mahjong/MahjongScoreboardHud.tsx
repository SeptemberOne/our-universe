import { memo, useEffect, useState } from 'react';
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

import { colors, fonts, radius, spacing } from '@/theme/tokens';

import type { MahjongTurnPhase } from './mahjongCompanion';
import { MahjongFloatingScore } from './MahjongFloatingScore';
import { MahjongTilePreview } from './MahjongTileView';
import { formatMahjongDuration } from './MahjongVictoryModal';
import type { MahjongMoveScoreBreakdown, MahjongTileKind } from './types';

export interface MahjongScoreboardHudProps {
  readonly playerScore: number;
  readonly playerMoves: number;
  readonly playerRemaining: number;
  readonly playerLastMove: MahjongMoveScoreBreakdown | null;
  readonly spiritScore: number;
  readonly spiritMoves: number;
  readonly spiritRemaining: number;
  readonly spiritCompleted: boolean;
  readonly spiritStuck: boolean;
  readonly spiritLastMove: MahjongMoveScoreBreakdown | null;
  readonly spiritScoreEventId: number;
  readonly spiritPreviewKinds: readonly [MahjongTileKind, MahjongTileKind] | null;
  readonly spiritSelectionStage: 0 | 1 | 2;
  readonly spiritLastMatchedKinds: readonly [MahjongTileKind, MahjongTileKind] | null;
  readonly elapsedSeconds: number;
  readonly turnPhase: MahjongTurnPhase;
}

function formatScoreToast(
  breakdown: MahjongMoveScoreBreakdown,
  t: (key: string, opts?: Record<string, unknown>) => string,
): string {
  const parts: string[] = [
    breakdown.baseReason === 'flower_pair'
      ? t('mahjong.scoring.flowerPair', { pts: breakdown.basePoints })
      : breakdown.baseReason === 'season_pair'
        ? t('mahjong.scoring.seasonPair', { pts: breakdown.basePoints })
        : t('mahjong.scoring.ordinaryPair', { pts: breakdown.basePoints }),
  ];
  if (breakdown.revealBonus > 0) {
    parts.push(t('mahjong.scoring.revealBonus', { pts: breakdown.revealBonus }));
  }
  if (breakdown.unlockBonus > 0) {
    parts.push(t('mahjong.scoring.unlockBonus', { pts: breakdown.unlockBonus }));
  }
  if (breakdown.finalPairBonus > 0) {
    parts.push(t('mahjong.scoring.finalBonus', { pts: breakdown.finalPairBonus }));
  }
  return parts.join(' · ');
}

export const MahjongScoreboardHud = memo(function MahjongScoreboardHud({
  playerScore,
  playerMoves,
  playerRemaining,
  playerLastMove,
  spiritScore,
  spiritMoves,
  spiritRemaining,
  spiritCompleted,
  spiritStuck,
  spiritLastMove,
  spiritScoreEventId,
  spiritPreviewKinds,
  spiritSelectionStage,
  spiritLastMatchedKinds,
  elapsedSeconds,
  turnPhase,
}: MahjongScoreboardHudProps) {
  const { t } = useTranslation();
  const reduceMotion = useReducedMotion() ?? false;
  const [showInfo, setShowInfo] = useState(false);

  const spiritGlow = useSharedValue(0);
  const spiritRemoveAnim = useSharedValue(1);
  const isSpiritTurn = turnPhase === 'spirit_thinking' || turnPhase === 'spirit_moving';
  const isPlayerTurn = turnPhase === 'player_turn';

  useEffect(() => {
    if (turnPhase === 'spirit_moving' && !reduceMotion) {
      spiritRemoveAnim.value = 1;
      spiritRemoveAnim.value = withSequence(
        withTiming(1.06, { duration: 140 }),
        withTiming(0.75, { duration: 380, easing: Easing.out(Easing.ease) }),
        withTiming(1, { duration: 160 }),
      );
    } else {
      spiritRemoveAnim.value = 1;
    }
  }, [reduceMotion, spiritMoves, spiritRemoveAnim, turnPhase]);

  const spiritTilesAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: spiritRemoveAnim.value }],
    opacity: spiritRemoveAnim.value < 0.85 ? 0.55 : 1,
  }));

  useEffect(() => {
    if (!isSpiritTurn || reduceMotion) {
      spiritGlow.value = isSpiritTurn ? 1 : 0;
      return;
    }
    spiritGlow.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 480, easing: Easing.inOut(Easing.ease) }),
        withTiming(0.35, { duration: 480, easing: Easing.inOut(Easing.ease) }),
      ),
      -1,
      true,
    );
  }, [isSpiritTurn, reduceMotion, spiritGlow]);

  const spiritGlowStyle = useAnimatedStyle(() => ({
    borderColor: `rgba(122, 222, 194, ${0.26 + spiritGlow.value * 0.64})`,
    backgroundColor: `rgba(14, 40, 36, ${0.84 + spiritGlow.value * 0.12})`,
  }));

  const turnLabelKey =
    turnPhase === 'spirit_thinking'
      ? 'mahjong.turns.spiritThinking'
      : turnPhase === 'spirit_moving'
        ? 'mahjong.turns.spiritMoving'
        : turnPhase === 'player_won'
          ? 'mahjong.turns.playerWon'
          : turnPhase === 'spirit_won'
            ? 'mahjong.turns.spiritWon'
            : turnPhase === 'stuck'
              ? 'mahjong.turns.stuck'
              : 'mahjong.turns.yourTurn';

  return (
    <View style={styles.wrapper}>
      <View style={styles.hudRow}>
        {/* Player Panel */}
        <View style={[styles.playerCard, isPlayerTurn && styles.playerCardActive]}>
          <View style={styles.cardHeader}>
            <Text style={styles.playerHeader}>{t('mahjong.hud.yourScore')}</Text>
            {isPlayerTurn ? (
              <View style={styles.activeDotPlayer} />
            ) : null}
          </View>
          <View style={styles.metricsRow}>
            <View style={styles.metric}>
              <Text style={styles.metricLabel}>{t('mahjong.hud.scoreLabel')}</Text>
              <Text style={styles.metricValue}>{playerScore.toLocaleString()}</Text>
            </View>
            <View style={styles.metric}>
              <Text style={styles.metricLabel}>{t('mahjong.hud.movesLabel')}</Text>
              <Text style={styles.metricValue}>{playerMoves}</Text>
            </View>
            <View style={styles.metric}>
              <Text style={styles.metricLabel}>{t('mahjong.hud.tilesLeft')}</Text>
              <Text style={styles.metricValue}>{playerRemaining}</Text>
            </View>
          </View>
          {playerLastMove && isPlayerTurn ? (
            <View style={styles.scoreToastPlayer}>
              <Text style={styles.scoreToastText} numberOfLines={1}>
                {formatScoreToast(playerLastMove, t)}
              </Text>
            </View>
          ) : null}
        </View>

        {/* Center Turn Status + Timer + Info Toggle */}
        <View style={styles.centerColumn}>
          <View
            style={[
              styles.turnBadge,
              isSpiritTurn ? styles.turnBadgeSpirit : styles.turnBadgePlayer,
            ]}
          >
            <Text
              style={[
                styles.turnBadgeText,
                isSpiritTurn && styles.turnBadgeTextSpirit,
              ]}
              numberOfLines={1}
            >
              {t(turnLabelKey)}
            </Text>
          </View>

          <View style={styles.timeInfoRow}>
            <Text style={styles.timeText}>
              {t('mahjong.hud.time')}: {formatMahjongDuration(elapsedSeconds)}
            </Text>
            <Pressable
              onPress={() => setShowInfo((prev) => !prev)}
              accessibilityRole="button"
              accessibilityLabel={t('mahjong.hud.infoAccessibility')}
              style={({ pressed }) => [styles.infoBtn, pressed && styles.pressed]}
            >
              <Text style={styles.infoBtnText}>?</Text>
            </Pressable>
          </View>
        </View>

        {/* Garden Spirit Panel with Animated Turn Border & Compact Move Preview */}
        <Animated.View style={[styles.spiritCard, spiritGlowStyle]}>
          <View style={styles.cardHeader}>
            <Text style={styles.spiritHeader} numberOfLines={1}>
              {t('mahjong.hud.spiritScore')}
            </Text>
            {spiritCompleted ? (
              <Text style={styles.spiritStateTag}>{t('mahjong.turns.doneTag')}</Text>
            ) : spiritStuck ? (
              <Text style={styles.spiritStateTag}>{t('mahjong.turns.stuckTag')}</Text>
            ) : isSpiritTurn ? (
              <View style={styles.activeDotSpirit} />
            ) : null}
          </View>

          <View style={styles.metricsRow}>
            <View style={styles.metric}>
              <Text style={styles.metricLabel}>{t('mahjong.hud.scoreLabel')}</Text>
              <Text style={[styles.metricValue, styles.spiritValue]}>
                {spiritScore.toLocaleString()}
              </Text>
            </View>
            <View style={styles.metric}>
              <Text style={styles.metricLabel}>{t('mahjong.hud.movesLabel')}</Text>
              <Text style={[styles.metricValue, styles.spiritValue]}>{spiritMoves}</Text>
            </View>
            <View style={styles.metric}>
              <Text style={styles.metricLabel}>{t('mahjong.hud.tilesLeft')}</Text>
              <Text style={[styles.metricValue, styles.spiritValue]}>{spiritRemaining}</Text>
            </View>
          </View>

          {spiritPreviewKinds && spiritSelectionStage > 0 ? (
            <View style={styles.spiritMovePreview}>
              <Text style={styles.previewLabel} numberOfLines={1}>
                {t('mahjong.turns.thinkingDots')}
              </Text>
              <View style={styles.previewTiles}>
                <MahjongTilePreview
                  kind={spiritPreviewKinds[0]}
                  width={20}
                  isSelected={spiritSelectionStage >= 1}
                />
                <MahjongTilePreview
                  kind={spiritPreviewKinds[1]}
                  width={20}
                  isSelected={spiritSelectionStage >= 2}
                />
              </View>
            </View>
          ) : spiritLastMatchedKinds ? (
            <View style={styles.spiritMovePreview}>
              <Text style={styles.previewLabel} numberOfLines={1}>
                {spiritLastMove && turnPhase === 'spirit_moving'
                  ? formatScoreToast(spiritLastMove, t)
                  : t('mahjong.turns.lastMatch')}
              </Text>
              <Animated.View style={[styles.previewTiles, spiritTilesAnimStyle]}>
                <MahjongTilePreview kind={spiritLastMatchedKinds[0]} width={20} />
                <MahjongTilePreview kind={spiritLastMatchedKinds[1]} width={20} />
              </Animated.View>
            </View>
          ) : null}

          {spiritLastMove && spiritScoreEventId > 0 ? (
            <MahjongFloatingScore
              eventId={spiritScoreEventId}
              breakdown={spiritLastMove}
              tone="spirit"
            />
          ) : null}
        </Animated.View>
      </View>

      {showInfo ? (
        <View style={styles.tooltipCard}>
          <Text style={styles.tooltipTitle}>{t('mahjong.hud.tooltipTitle')}</Text>
          <Text style={styles.tooltipLine}>{t('mahjong.hud.tooltipStats')}</Text>
          <Text style={styles.tooltipLine}>{t('mahjong.scoring.rulesSummary')}</Text>
          <Text style={styles.tooltipLine}>{t('mahjong.welcome.winRulesDesc')}</Text>
        </View>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  wrapper: {
    width: '100%',
    maxWidth: 940,
    gap: 4,
  },
  hudRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 6,
  },
  playerCard: {
    flex: 1,
    backgroundColor: 'rgba(10, 24, 24, 0.86)',
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: 'rgba(130, 198, 168, 0.24)',
    paddingVertical: 5,
    paddingHorizontal: 7,
    justifyContent: 'center',
  },
  playerCardActive: {
    borderColor: 'rgba(247, 208, 138, 0.72)',
    backgroundColor: 'rgba(24, 30, 22, 0.9)',
  },
  spiritCard: {
    flex: 1,
    backgroundColor: 'rgba(10, 24, 24, 0.86)',
    borderRadius: radius.lg,
    borderWidth: 1.25,
    borderColor: 'rgba(122, 222, 194, 0.28)',
    paddingVertical: 5,
    paddingHorizontal: 7,
    justifyContent: 'center',
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  playerHeader: {
    fontFamily: fonts.sans,
    fontSize: 10,
    fontWeight: '700',
    color: '#F7D08A',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  spiritHeader: {
    fontFamily: fonts.sans,
    fontSize: 10,
    fontWeight: '700',
    color: '#7ADEC2',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    flexShrink: 1,
  },
  spiritStateTag: {
    fontFamily: fonts.sans,
    fontSize: 9,
    fontWeight: '700',
    color: '#EAF7F0',
    backgroundColor: 'rgba(122, 222, 194, 0.2)',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: radius.pill,
  },
  activeDotPlayer: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#F7D08A',
  },
  activeDotSpirit: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#7ADEC2',
  },
  metricsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
  },
  metric: {
    alignItems: 'center',
    flex: 1,
  },
  metricLabel: {
    fontFamily: fonts.sans,
    fontSize: 9,
    color: 'rgba(196, 224, 210, 0.76)',
  },
  metricValue: {
    fontFamily: fonts.serif,
    fontSize: 13,
    fontWeight: '700',
    color: colors.accent.starlight,
  },
  spiritValue: {
    color: '#8CE8CF',
  },
  centerColumn: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    minWidth: 96,
    maxWidth: 132,
  },
  turnBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  turnBadgePlayer: {
    backgroundColor: 'rgba(247, 208, 138, 0.18)',
    borderColor: 'rgba(247, 208, 138, 0.6)',
  },
  turnBadgeSpirit: {
    backgroundColor: 'rgba(30, 111, 86, 0.45)',
    borderColor: '#7ADEC2',
  },
  turnBadgeText: {
    fontFamily: fonts.sans,
    fontSize: 10.5,
    fontWeight: '700',
    color: '#FFFDF5',
  },
  turnBadgeTextSpirit: {
    color: '#A6F4DD',
  },
  timeInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  timeText: {
    fontFamily: fonts.sans,
    fontSize: 10.5,
    fontWeight: '600',
    color: 'rgba(218, 238, 228, 0.88)',
  },
  infoBtn: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(160, 204, 186, 0.4)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoBtnText: {
    fontFamily: fonts.sans,
    fontSize: 10,
    fontWeight: '700',
    color: '#F7D08A',
  },
  spiritMovePreview: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 3,
    paddingTop: 3,
    borderTopWidth: 1,
    borderTopColor: 'rgba(122, 222, 194, 0.18)',
    gap: 4,
  },
  previewLabel: {
    fontFamily: fonts.sans,
    fontSize: 9.5,
    fontWeight: '600',
    color: '#9CE9D0',
    flex: 1,
  },
  previewTiles: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  scoreToastPlayer: {
    marginTop: 3,
    paddingTop: 2,
    borderTopWidth: 1,
    borderTopColor: 'rgba(247, 208, 138, 0.2)',
  },
  scoreToastText: {
    fontFamily: fonts.sans,
    fontSize: 9.5,
    fontWeight: '700',
    color: '#F7D08A',
  },
  tooltipCard: {
    backgroundColor: 'rgba(9, 23, 22, 0.96)',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: 'rgba(122, 222, 194, 0.42)',
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 6,
    gap: 2,
  },
  tooltipTitle: {
    fontFamily: fonts.sans,
    fontSize: 11,
    fontWeight: '700',
    color: '#F7D08A',
  },
  tooltipLine: {
    fontFamily: fonts.sans,
    fontSize: 10.5,
    lineHeight: 15,
    color: 'rgba(220, 240, 230, 0.9)',
  },
  pressed: {
    opacity: 0.78,
  },
});
