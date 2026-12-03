import { useRouter } from 'expo-router';
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CelestialCard } from '@/components/CelestialCard';
import { HomeCelestialBackdrop } from '@/components/HomeCelestialBackdrop';
import { AmbientMusicButton } from '@/features/ambientMusic/AmbientMusicButton';
import { GAME_STAR_REWARDS } from '@/features/dreamGarden/dreamGardenLogic';
import type { RewardGameType } from '@/features/dreamGarden/types';
import { useDreamGarden } from '@/features/dreamGarden/useDreamGarden';
import { colors, layout, radius, spacing, typography } from '@/theme/tokens';

interface GameCatalogItem {
  readonly id: 'play' | 'photoJigsaw' | 'mahjong';
  readonly gameType: RewardGameType;
  readonly route: '/play/memory-match' | '/play/photo-jigsaw' | '/play/mahjong';
  readonly symbol: string;
  readonly accentColor: string;
}

const GAMES: readonly GameCatalogItem[] = [
  {
    id: 'play',
    gameType: 'memory_match',
    route: '/play/memory-match',
    symbol: '✦',
    accentColor: colors.accent.starlight,
  },
  {
    id: 'photoJigsaw',
    gameType: 'photo_jigsaw',
    route: '/play/photo-jigsaw',
    symbol: '❖',
    accentColor: colors.accent.lavender,
  },
  {
    id: 'mahjong',
    gameType: 'mahjong',
    route: '/play/mahjong',
    symbol: '發',
    accentColor: '#63D49E',
  },
] as const;

export default function GamesHubScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { snapshot: gardenSnapshot } = useDreamGarden();

  const starBalance = gardenSnapshot?.starBalance ?? 0;

  const handleOpenGame = useCallback(
    (route: '/play/memory-match' | '/play/photo-jigsaw' | '/play/mahjong') => {
      router.push(route);
    },
    [router],
  );

  return (
    <View style={styles.root}>
      <HomeCelestialBackdrop />
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.innerColumn}>
            <View style={styles.topRow}>
              <AmbientMusicButton />
              <Pressable
                onPress={() => {
                  router.push('/dream-garden');
                }}
                accessibilityRole="button"
                style={({ pressed }) => [styles.starPill, pressed && styles.pressed]}
              >
                <Text style={styles.starSymbol}>★</Text>
                <Text style={styles.starText}>
                  {t('dreamGarden.starBalanceValue', { count: starBalance })}
                </Text>
              </Pressable>
            </View>

            <View style={styles.header}>
              <Text style={styles.subtitle}>{t('gamesHub.subtitle')}</Text>
            </View>

            <View style={styles.cardStack}>
              {GAMES.map((game) => {
                const stars = GAME_STAR_REWARDS[game.gameType];
                const title = t(`home.destinations.${game.id}.title`);
                const subtitle = t(`home.destinations.${game.id}.subtitle`);

                return (
                  <Pressable
                    key={game.id}
                    onPress={() => handleOpenGame(game.route)}
                    accessibilityRole="button"
                    accessibilityLabel={`${title}. ${subtitle}`}
                    style={({ pressed }) => [pressed && styles.cardPressed]}
                  >
                    <CelestialCard highlighted={game.id === 'play'} style={styles.gameCard}>
                      <View style={styles.cardTopRow}>
                        <View
                          style={[styles.symbolCircle, { borderColor: game.accentColor }]}
                          accessibilityElementsHidden
                        >
                          <Text style={[styles.symbolText, { color: game.accentColor }]}>
                            {game.symbol}
                          </Text>
                        </View>

                        <View style={styles.rewardBadge}>
                          <Text style={styles.rewardBadgeText}>+{stars} ★</Text>
                        </View>
                      </View>

                      <Text style={styles.cardTitle}>{title}</Text>
                      <Text style={styles.cardBody}>{subtitle}</Text>

                      <View style={styles.cardFooter}>
                        <Text style={styles.playLink}>{t('home.statusNext')} →</Text>
                      </View>
                    </CelestialCard>
                  </Pressable>
                );
              })}

              {/* Our Memories Interactive Photo Album */}
              <Pressable
                onPress={() => router.push('/memories')}
                accessibilityRole="button"
                accessibilityLabel={`${t('home.destinations.ourMemories.title')}. ${t('home.destinations.ourMemories.subtitle')}`}
                accessibilityHint={t('home.openOurMemoriesHint')}
                style={({ pressed }) => [pressed && styles.cardPressed]}
              >
                <CelestialCard style={styles.gameCard}>
                  <View style={styles.cardTopRow}>
                    <View
                      style={[styles.symbolCircle, { borderColor: colors.accent.teal }]}
                      accessibilityElementsHidden
                    >
                      <Text style={[styles.symbolText, { color: colors.accent.teal }]}>📖</Text>
                    </View>
                  </View>

                  <Text style={styles.cardTitle}>
                    {t('home.destinations.ourMemories.title')}
                  </Text>
                  <Text style={styles.cardBody}>
                    {t('home.destinations.ourMemories.subtitle')}
                  </Text>

                  <View style={styles.cardFooter}>
                    <Text style={styles.playLink}>{t('home.statusOpen')} →</Text>
                  </View>
                </CelestialCard>
              </Pressable>
            </View>
          </View>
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
    paddingHorizontal: spacing.lg + 2,
    paddingTop: spacing.md,
    paddingBottom: layout.bottomNavClearance,
    alignItems: 'center',
  },
  innerColumn: {
    width: '100%',
    maxWidth: layout.maxContentWidth,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    marginBottom: spacing.md,
    gap: spacing.sm,
  },
  starPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 36,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: colors.surface.pillActive,
    borderWidth: 1,
    borderColor: colors.border.accent,
  },
  starSymbol: {
    fontSize: 14,
    color: colors.accent.starlight,
  },
  starText: {
    ...typography.caption,
    color: colors.text.accent,
    fontWeight: '700',
  },
  header: {
    gap: spacing.xs,
    marginBottom: spacing.xl,
  },
  subtitle: {
    ...typography.body,
    color: colors.text.secondary,
  },
  cardStack: {
    gap: spacing.md,
  },
  gameCard: {
    gap: spacing.sm,
  },
  cardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.xs,
  },
  symbolCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    backgroundColor: colors.surface.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  symbolText: {
    fontSize: 18,
  },
  rewardBadge: {
    paddingHorizontal: spacing.md,
    paddingVertical: 5,
    borderRadius: radius.pill,
    backgroundColor: colors.surface.pillActive,
    borderWidth: 1,
    borderColor: colors.border.accent,
  },
  rewardBadgeClaimed: {
    backgroundColor: colors.surface.pill,
    borderColor: colors.border.subtle,
  },
  rewardBadgeText: {
    ...typography.caption,
    fontSize: 12,
    color: colors.text.accent,
    fontWeight: '700',
  },
  rewardBadgeTextClaimed: {
    color: colors.text.muted,
    fontWeight: '500',
  },
  cardTitle: {
    ...typography.cardTitle,
    fontSize: 20,
    lineHeight: 26,
    color: colors.text.primary,
  },
  cardBody: {
    ...typography.body,
    color: colors.text.secondary,
  },
  cardFooter: {
    marginTop: spacing.xs,
    alignItems: 'flex-end',
  },
  playLink: {
    ...typography.caption,
    color: colors.text.accent,
    fontWeight: '700',
  },
  cardPressed: {
    opacity: 0.88,
    transform: [{ scale: 0.99 }],
  },
  pressed: {
    opacity: 0.78,
  },
});
