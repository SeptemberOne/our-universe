import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { colors, fonts, radius, spacing } from '@/theme/tokens';

import type { MahjongLeaderboardEntry } from './mahjongLeaderboardLogic';

export interface MahjongLeaderboardModalProps {
  readonly visible: boolean;
  readonly loading: boolean;
  readonly errorKey: string | null;
  readonly entries: readonly MahjongLeaderboardEntry[];
  readonly highlightRank?: number | null;
  readonly onRetry: () => void;
  readonly onClose: () => void;
}

export const MahjongLeaderboardModal = memo(function MahjongLeaderboardModal({
  visible,
  loading,
  errorKey,
  entries,
  highlightRank = null,
  onRetry,
  onClose,
}: MahjongLeaderboardModalProps) {
  const { t } = useTranslation();

  if (!visible) {
    return null;
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.headerRow}>
            <View style={styles.titleBlock}>
              <Text style={styles.title} accessibilityRole="header">
                {t('mahjong.leaderboard.title')}
              </Text>
              <Text style={styles.subtitle}>{t('mahjong.leaderboard.subtitle')}</Text>
            </View>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel={t('mahjong.welcome.close')}
              style={({ pressed }) => [styles.closePill, pressed && styles.pressed]}
            >
              <Text style={styles.closeText}>✕</Text>
            </Pressable>
          </View>

          {loading ? (
            <View style={styles.stateBox}>
              <ActivityIndicator size="small" color="#F7D08A" />
              <Text style={styles.stateText}>{t('mahjong.leaderboard.loading')}</Text>
            </View>
          ) : errorKey ? (
            <View style={styles.stateBox}>
              <Text style={styles.errorText}>{t(`mahjong.leaderboard.errors.${errorKey}`)}</Text>
              <Pressable
                onPress={onRetry}
                accessibilityRole="button"
                style={({ pressed }) => [styles.retryBtn, pressed && styles.pressed]}
              >
                <Text style={styles.retryText}>{t('dreamGarden.retryLabel')}</Text>
              </Pressable>
            </View>
          ) : entries.length === 0 ? (
            <View style={styles.stateBox}>
              <Text style={styles.stateText}>{t('mahjong.leaderboard.empty')}</Text>
            </View>
          ) : (
            <ScrollView style={styles.listScroll} showsVerticalScrollIndicator={false}>
              <View style={styles.listStack}>
                {entries.map((entry, idx) => {
                  const rank = idx + 1;
                  const isFirst = rank === 1;
                  const isSecond = rank === 2;
                  const isThird = rank === 3;
                  const isHighlighted = highlightRank === rank;

                  return (
                    <View
                      key={entry.id}
                      style={[
                        styles.row,
                        isFirst && styles.rowRank1,
                        isSecond && styles.rowRank2,
                        isThird && styles.rowRank3,
                        isHighlighted && styles.rowHighlighted,
                      ]}
                    >
                      <View
                        style={[
                          styles.rankBadge,
                          isFirst && styles.rankBadge1,
                          isSecond && styles.rankBadge2,
                          isThird && styles.rankBadge3,
                        ]}
                      >
                        <Text
                          style={[
                            styles.rankText,
                            isFirst && styles.rankText1,
                            isSecond && styles.rankText2,
                            isThird && styles.rankText3,
                          ]}
                        >
                          {rank <= 3 ? `${rank}` : `#${rank}`}
                        </Text>
                      </View>

                      <View style={styles.nameCol}>
                        <Text style={styles.nameText} numberOfLines={1}>
                          {entry.playerName}
                        </Text>
                        <Text style={styles.metaText} numberOfLines={1}>
                          {t(`mahjong.difficulty.${entry.difficulty}`)}
                        </Text>
                      </View>

                      <Text style={[styles.scoreText, isFirst && styles.scoreText1]}>
                        {entry.score.toLocaleString()}
                      </Text>
                    </View>
                  );
                })}
              </View>
            </ScrollView>
          )}

          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            style={({ pressed }) => [styles.doneButton, pressed && styles.pressed]}
          >
            <Text style={styles.doneButtonText}>{t('mahjong.welcome.close')}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
});

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(5, 11, 22, 0.84)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    maxHeight: '86%',
    backgroundColor: '#0E211D',
    borderRadius: radius.xl,
    borderWidth: 1.5,
    borderColor: 'rgba(247, 208, 138, 0.4)',
    padding: spacing.lg,
    gap: spacing.md,
    shadowColor: '#02060E',
    shadowOpacity: 0.72,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 12 },
    elevation: 16,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  titleBlock: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontFamily: fonts.serif,
    fontSize: 21,
    fontWeight: '700',
    color: '#F7EBD3',
  },
  subtitle: {
    fontFamily: fonts.sans,
    fontSize: 12,
    color: 'rgba(214, 234, 224, 0.78)',
  },
  closePill: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(160, 204, 186, 0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: {
    fontFamily: fonts.sans,
    fontSize: 14,
    fontWeight: '700',
    color: '#EAF7F0',
  },
  stateBox: {
    paddingVertical: spacing.xl,
    alignItems: 'center',
    gap: spacing.sm,
  },
  stateText: {
    fontFamily: fonts.sans,
    fontSize: 13.5,
    color: 'rgba(218, 236, 228, 0.85)',
    textAlign: 'center',
  },
  errorText: {
    fontFamily: fonts.sans,
    fontSize: 13,
    color: '#F6A7B8',
    textAlign: 'center',
  },
  retryBtn: {
    minHeight: 36,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(30, 111, 86, 0.7)',
    borderWidth: 1,
    borderColor: '#7ADEC2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryText: {
    fontFamily: fonts.sans,
    fontSize: 12.5,
    fontWeight: '700',
    color: '#FFFDF5',
  },
  listScroll: {
    maxHeight: 380,
  },
  listStack: {
    gap: 6,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: 'rgba(8, 18, 24, 0.78)',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: 'rgba(130, 200, 172, 0.18)',
    paddingVertical: 8,
    paddingHorizontal: spacing.sm + 2,
  },
  rowRank1: {
    backgroundColor: 'rgba(54, 42, 18, 0.75)',
    borderColor: 'rgba(247, 208, 138, 0.72)',
    borderWidth: 1.5,
  },
  rowRank2: {
    backgroundColor: 'rgba(24, 34, 48, 0.82)',
    borderColor: 'rgba(185, 208, 238, 0.56)',
  },
  rowRank3: {
    backgroundColor: 'rgba(42, 28, 24, 0.78)',
    borderColor: 'rgba(222, 165, 132, 0.52)',
  },
  rowHighlighted: {
    borderColor: '#7ADEC2',
    borderWidth: 1.5,
  },
  rankBadge: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankBadge1: {
    backgroundColor: 'rgba(247, 208, 138, 0.24)',
    borderWidth: 1,
    borderColor: '#F7D08A',
  },
  rankBadge2: {
    backgroundColor: 'rgba(185, 208, 238, 0.2)',
    borderWidth: 1,
    borderColor: '#C4D7F2',
  },
  rankBadge3: {
    backgroundColor: 'rgba(222, 165, 132, 0.2)',
    borderWidth: 1,
    borderColor: '#E4AE8E',
  },
  rankText: {
    fontFamily: fonts.sans,
    fontSize: 12,
    fontWeight: '700',
    color: 'rgba(218, 236, 228, 0.86)',
  },
  rankText1: {
    color: '#FBE0A3',
    fontSize: 13.5,
  },
  rankText2: {
    color: '#DCE9FA',
    fontSize: 13,
  },
  rankText3: {
    color: '#F2C6AA',
    fontSize: 13,
  },
  nameCol: {
    flex: 1,
    gap: 1,
  },
  nameText: {
    fontFamily: fonts.sans,
    fontSize: 14,
    fontWeight: '700',
    color: '#F7EBD3',
  },
  metaText: {
    fontFamily: fonts.sans,
    fontSize: 10.5,
    color: 'rgba(182, 214, 198, 0.78)',
  },
  scoreText: {
    fontFamily: fonts.serif,
    fontSize: 16,
    fontWeight: '700',
    color: colors.accent.starlight,
  },
  scoreText1: {
    color: '#FBE0A3',
    fontSize: 17.5,
  },
  doneButton: {
    width: '100%',
    minHeight: 44,
    borderRadius: radius.pill,
    backgroundColor: '#1E6F56',
    borderWidth: 1,
    borderColor: '#7ADEC2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneButtonText: {
    fontFamily: fonts.serif,
    fontSize: 14.5,
    fontWeight: '700',
    color: '#FFFDF5',
  },
  pressed: {
    opacity: 0.84,
    transform: [{ scale: 0.98 }],
  },
});
