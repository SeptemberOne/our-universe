import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CelestialBackdrop } from '@/components/CelestialBackdrop';
import { CelestialCard } from '@/components/CelestialCard';
import { LanguageToggle } from '@/components/LanguageToggle';
import { OrbitBadge } from '@/components/OrbitBadge';
import { useAuth } from '@/features/auth/AuthContext';
import { useCouple } from '@/features/couple/CoupleContext';
import { GAME_STAR_REWARDS } from '@/features/dreamGarden/dreamGardenLogic';
import { useDreamGarden } from '@/features/dreamGarden/useDreamGarden';
import { usePhotoLibrary } from '@/features/photos/usePhotoLibrary';
import { getAppLanguage, setAppLanguage, type AppLanguage } from '@/i18n';
import { triggerHaptic } from '@/lib/haptics';
import { colors, layout, radius, shadows, spacing, typography } from '@/theme/tokens';

interface GameHighlight {
  readonly id: 'play' | 'photoJigsaw' | 'guessMemory';
  readonly route: '/play/memory-match' | '/play/photo-jigsaw' | '/play/guess-the-memory';
  readonly symbol: string;
  readonly accentColor: string;
  readonly rewardStars: number;
}

const GAME_HIGHLIGHTS: readonly GameHighlight[] = [
  {
    id: 'play',
    route: '/play/memory-match',
    symbol: '✦',
    accentColor: colors.accent.starlight,
    rewardStars: GAME_STAR_REWARDS.memory_match,
  },
  {
    id: 'photoJigsaw',
    route: '/play/photo-jigsaw',
    symbol: '❖',
    accentColor: colors.accent.lavender,
    rewardStars: GAME_STAR_REWARDS.photo_jigsaw,
  },
  {
    id: 'guessMemory',
    route: '/play/guess-the-memory',
    symbol: '✵',
    accentColor: colors.accent.teal,
    rewardStars: GAME_STAR_REWARDS.guess_the_memory,
  },
] as const;

function CelestialEmblem() {
  return (
    <View style={styles.emblemContainer} accessible={false} accessibilityElementsHidden>
      <View style={styles.emblemHalo} />
      <View style={styles.outerOrbit}>
        <View style={[styles.orbitStar, styles.orbitStarTop]} />
        <View style={[styles.orbitStar, styles.orbitStarBottom]} />
        <View style={styles.innerCore}>
          <View style={styles.twinHeartLeft} />
          <View style={styles.twinHeartRight} />
        </View>
      </View>
    </View>
  );
}

export default function HomeScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { isConfigured, status: authStatus } = useAuth();
  const { snapshot: coupleSnapshot } = useCouple();
  const { snapshot: gardenSnapshot } = useDreamGarden();
  const { photos } = usePhotoLibrary();
  const currentLanguage: AppLanguage = getAppLanguage();

  const handleSelectLanguage = useCallback(
    (language: AppLanguage) => {
      if (language !== i18n.language) {
        void setAppLanguage(language);
      }
    },
    [i18n.language],
  );

  const handleOpenCoupleSpace = useCallback(() => {
    triggerHaptic('selection');
    if (isConfigured && authStatus === 'unauthenticated') {
      router.push('/auth');
    } else {
      router.push('/couple');
    }
  }, [authStatus, isConfigured, router]);

  const handleNavigate = useCallback(
    (route: '/' | '/games' | '/photos' | '/letters' | '/dream-garden' | '/play/memory-match' | '/play/photo-jigsaw' | '/play/guess-the-memory') => {
      triggerHaptic('selection');
      router.push(route);
    },
    [router],
  );

  const coupleTitle = coupleSnapshot?.couple?.title ?? t('home.coupleCard.titleFallback');
  const displayName = coupleSnapshot?.myProfile?.displayName?.trim() ?? '';
  const greetingText = displayName
    ? t('home.personalGreeting', { name: displayName })
    : t('home.welcomeTitle');

  const coupleBadgeLabel = !isConfigured
    ? t('home.coupleCard.badgeLocal')
    : coupleSnapshot?.isCoupleFull
      ? t('home.coupleCard.badgeConnected')
      : coupleSnapshot?.couple
        ? t('home.coupleCard.badgeWaiting')
        : t('home.coupleCard.badgeSetup');

  const starBalance = gardenSnapshot?.starBalance ?? 0;
  const placedDecorationsCount = gardenSnapshot?.placements.length ?? 0;

  const recentPhotos = useMemo(
    () => photos.filter((p) => p.signedUrl.trim().length > 0).slice(0, 4),
    [photos],
  );

  return (
    <View style={styles.root}>
      <CelestialBackdrop />
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.innerColumn}>
            {/* Top Bar: Couple Space Pill + Language Toggle */}
            <View style={styles.topBar}>
              <Pressable
                onPress={handleOpenCoupleSpace}
                accessibilityRole="button"
                accessibilityLabel={`${coupleTitle}. ${coupleBadgeLabel}`}
                accessibilityHint={t('home.coupleCard.hint')}
                style={({ pressed }) => [styles.couplePill, pressed && styles.pressed]}
              >
                <Text style={styles.coupleHeart} accessibilityElementsHidden>
                  ♡
                </Text>
                <Text style={styles.couplePillTitle} numberOfLines={1}>
                  {coupleTitle}
                </Text>
                <View style={styles.coupleStatusDot} />
              </Pressable>

              <LanguageToggle
                currentLanguage={currentLanguage}
                onSelectLanguage={handleSelectLanguage}
                groupAccessibilityLabel={t('language.groupLabel')}
              />
            </View>

            {/* Celestial Hero */}
            <View style={styles.hero}>
              <CelestialEmblem />
              <Text style={styles.greetingText}>{greetingText}</Text>
              <Text style={styles.heroTitle} accessibilityRole="header">
                {t('app.name')}
              </Text>
              <Text style={styles.heroTagline}>{t('app.tagline')}</Text>

              <Pressable
                onPress={() => handleNavigate('/dream-garden')}
                accessibilityRole="button"
                accessibilityLabel={t('dreamGarden.starBalanceValue', { count: starBalance })}
                style={({ pressed }) => [styles.starSummaryPill, pressed && styles.pressed]}
              >
                <Text style={styles.starIcon}>★</Text>
                <Text style={styles.starSummaryText}>
                  {t('dreamGarden.starBalanceValue', { count: starBalance })}
                </Text>
                <Text style={styles.starDivider}>·</Text>
                <Text style={styles.starGardenLink}>{t('home.destinations.garden.title')}</Text>
              </Pressable>
            </View>

            {/* Featured Dream Garden Centerpiece */}
            <Pressable
              onPress={() => handleNavigate('/dream-garden')}
              accessibilityRole="button"
              accessibilityLabel={`${t('home.destinations.garden.title')}. ${t('home.destinations.garden.subtitle')}`}
              accessibilityHint={t('home.openGardenHint')}
              style={({ pressed }) => [styles.gardenCardPressable, pressed && styles.cardPressed]}
            >
              <LinearGradient
                colors={['rgba(24, 30, 61, 0.94)', 'rgba(18, 35, 58, 0.92)', 'rgba(15, 36, 46, 0.92)']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.gardenHeroCard}
              >
                <View style={styles.gardenMoonAura} pointerEvents="none" />
                <View style={styles.gardenCardTop}>
                  <OrbitBadge label={t('dreamGarden.badge')} tone="accent" />
                  <Text style={styles.gardenMoonGlyph} accessibilityElementsHidden>
                    ☾
                  </Text>
                </View>

                <Text style={styles.gardenCardTitle}>
                  {t('home.destinations.garden.title')}
                </Text>
                <Text style={styles.gardenCardSubtitle}>
                  {t('home.destinations.garden.subtitle')}
                </Text>

                <View style={styles.gardenFooterRow}>
                  <Text style={styles.gardenMetaText}>
                    {t('home.gardenMeta', {
                      placed: placedDecorationsCount,
                      stars: starBalance,
                    })}
                  </Text>
                  <View style={styles.enterPill}>
                    <Text style={styles.enterPillText}>{t('home.statusOpen')} →</Text>
                  </View>
                </View>
              </LinearGradient>
            </Pressable>

            {/* Games Discovery */}
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionTitle} accessibilityRole="header">
                {t('home.gamesSectionTitle')}
              </Text>
              <Pressable
                onPress={() => handleNavigate('/games')}
                accessibilityRole="button"
                style={({ pressed }) => [pressed && styles.pressed]}
              >
                <Text style={styles.sectionLink}>{t('home.viewAll')} →</Text>
              </Pressable>
            </View>

            <View style={styles.gameList}>
              {GAME_HIGHLIGHTS.map((item) => {
                const title = t(`home.destinations.${item.id}.title`);
                const subtitle = t(`home.destinations.${item.id}.subtitle`);
                return (
                  <Pressable
                    key={item.id}
                    onPress={() => handleNavigate(item.route)}
                    accessibilityRole="button"
                    accessibilityLabel={`${title}. ${subtitle}`}
                    style={({ pressed }) => [pressed && styles.cardPressed]}
                  >
                    <CelestialCard style={styles.gameCard}>
                      <View style={styles.gameRow}>
                        <View
                          style={[styles.symbolBadge, { borderColor: item.accentColor }]}
                          accessibilityElementsHidden
                        >
                          <Text style={[styles.symbolText, { color: item.accentColor }]}>
                            {item.symbol}
                          </Text>
                        </View>

                        <View style={styles.gameTextBlock}>
                          <Text style={styles.cardTitle}>{title}</Text>
                          <Text style={styles.cardSubtitle} numberOfLines={2}>
                            {subtitle}
                          </Text>
                        </View>

                        <View style={styles.rewardChip}>
                          <Text style={styles.rewardChipText}>+{item.rewardStars} ★</Text>
                        </View>
                      </View>
                    </CelestialCard>
                  </Pressable>
                );
              })}
            </View>

            {/* Recent Memories Strip */}
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionTitle} accessibilityRole="header">
                {t('home.recentMemoriesTitle')}
              </Text>
              <Pressable
                onPress={() => handleNavigate('/photos')}
                accessibilityRole="button"
                style={({ pressed }) => [pressed && styles.pressed]}
              >
                <Text style={styles.sectionLink}>{t('home.viewAll')} →</Text>
              </Pressable>
            </View>

            <Pressable
              onPress={() => handleNavigate('/photos')}
              accessibilityRole="button"
              accessibilityLabel={t('home.destinations.memories.title')}
              accessibilityHint={t('home.openPhotosHint')}
              style={({ pressed }) => [pressed && styles.cardPressed]}
            >
              <CelestialCard style={styles.memoriesCard}>
                {recentPhotos.length > 0 ? (
                  <View style={styles.photoStrip}>
                    {recentPhotos.map((photo) => (
                      <View key={photo.path} style={styles.photoStripFrame}>
                        <Image
                          source={{ uri: photo.signedUrl }}
                          resizeMode="cover"
                          style={styles.photoStripImage}
                        />
                      </View>
                    ))}
                  </View>
                ) : null}
                <View style={styles.memoriesFooter}>
                  <View style={styles.memoriesTextBlock}>
                    <Text style={styles.cardTitle}>
                      {t('home.destinations.memories.title')}
                    </Text>
                    <Text style={styles.cardSubtitle}>
                      {photos.length > 0
                        ? t('home.memoriesCountSubtitle', { count: photos.length })
                        : t('home.destinations.memories.subtitle')}
                    </Text>
                  </View>
                  <OrbitBadge label={t('home.statusOpen')} tone="subtle" />
                </View>
              </CelestialCard>
            </Pressable>

            {/* Love Letters Card */}
            <Pressable
              onPress={() => handleNavigate('/letters')}
              accessibilityRole="button"
              accessibilityLabel={`${t('home.destinations.letters.title')}. ${t('home.destinations.letters.subtitle')}`}
              accessibilityHint={t('home.openLettersHint')}
              style={({ pressed }) => [styles.lettersCardPressable, pressed && styles.cardPressed]}
            >
              <CelestialCard highlighted style={styles.lettersCard}>
                <View style={styles.gameRow}>
                  <View
                    style={[styles.symbolBadge, { borderColor: colors.accent.rose }]}
                    accessibilityElementsHidden
                  >
                    <Text style={[styles.symbolText, { color: colors.accent.rose }]}>✧</Text>
                  </View>
                  <View style={styles.gameTextBlock}>
                    <Text style={styles.cardTitle}>
                      {t('home.destinations.letters.title')}
                    </Text>
                    <Text style={styles.cardSubtitle}>
                      {t('home.destinations.letters.subtitle')}
                    </Text>
                  </View>
                  <OrbitBadge label={t('home.statusOpen')} tone="accent" />
                </View>
              </CelestialCard>
            </Pressable>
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
    paddingTop: spacing.sm + 2,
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
    gap: spacing.sm,
    marginBottom: spacing.xl,
  },
  couplePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
    maxWidth: '58%',
    minHeight: layout.minTouchTarget - 4,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: colors.surface.card,
    borderWidth: 1,
    borderColor: colors.border.subtle,
  },
  coupleHeart: {
    fontSize: 13,
    color: colors.accent.rose,
  },
  couplePillTitle: {
    ...typography.caption,
    color: colors.text.primary,
    fontWeight: '600',
    flexShrink: 1,
  },
  coupleStatusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.accent.starlight,
  },
  hero: {
    alignItems: 'center',
    marginBottom: spacing.xl,
  },
  emblemContainer: {
    marginBottom: spacing.md + 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emblemHalo: {
    position: 'absolute',
    width: 112,
    height: 112,
    borderRadius: 56,
    backgroundColor: 'rgba(121, 103, 201, 0.14)',
  },
  outerOrbit: {
    width: 84,
    height: 84,
    borderRadius: 42,
    borderWidth: 1,
    borderColor: colors.border.accent,
    backgroundColor: colors.surface.cardElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  orbitStar: {
    position: 'absolute',
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  orbitStarTop: {
    top: -3.5,
    backgroundColor: colors.accent.starlight,
  },
  orbitStarBottom: {
    bottom: -3.5,
    backgroundColor: colors.accent.lavender,
  },
  innerCore: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.surface.pillActive,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
  },
  twinHeartLeft: {
    width: 13,
    height: 13,
    borderRadius: 6.5,
    backgroundColor: colors.accent.starlight,
    marginRight: -3,
  },
  twinHeartRight: {
    width: 13,
    height: 13,
    borderRadius: 6.5,
    backgroundColor: colors.accent.rose,
    marginLeft: -3,
  },
  greetingText: {
    ...typography.caption,
    color: colors.accent.lavender,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    marginBottom: spacing.xs,
  },
  heroTitle: {
    ...typography.heroTitle,
    color: colors.text.primary,
    textAlign: 'center',
    marginBottom: spacing.xs,
  },
  heroTagline: {
    ...typography.tagline,
    color: colors.text.accent,
    textAlign: 'center',
    marginBottom: spacing.md + 2,
  },
  starSummaryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
    minHeight: 38,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    backgroundColor: colors.surface.pillActive,
    borderWidth: 1,
    borderColor: colors.border.accent,
  },
  starIcon: {
    fontSize: 14,
    color: colors.accent.starlight,
  },
  starSummaryText: {
    ...typography.caption,
    color: colors.text.accent,
    fontWeight: '700',
  },
  starDivider: {
    color: colors.text.muted,
  },
  starGardenLink: {
    ...typography.caption,
    color: colors.text.primary,
  },
  gardenCardPressable: {
    marginBottom: spacing.xl,
  },
  gardenHeroCard: {
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border.accent,
    padding: spacing.lg + 4,
    gap: spacing.sm,
    overflow: 'hidden',
    position: 'relative',
    ...shadows.elevated,
  },
  gardenMoonAura: {
    position: 'absolute',
    top: -28,
    right: -20,
    width: 130,
    height: 130,
    borderRadius: 65,
    backgroundColor: 'rgba(232, 214, 174, 0.11)',
  },
  gardenCardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.xs,
  },
  gardenMoonGlyph: {
    fontSize: 24,
    color: colors.accent.starlight,
  },
  gardenCardTitle: {
    ...typography.screenTitle,
    fontSize: 23,
    lineHeight: 30,
    color: colors.text.primary,
  },
  gardenCardSubtitle: {
    ...typography.body,
    color: colors.text.secondary,
  },
  gardenFooterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.sm,
    gap: spacing.sm,
  },
  gardenMetaText: {
    ...typography.caption,
    color: colors.text.accent,
    flexShrink: 1,
  },
  enterPill: {
    paddingHorizontal: spacing.md,
    paddingVertical: 7,
    borderRadius: radius.pill,
    backgroundColor: colors.accent.starlight,
  },
  enterPillText: {
    ...typography.caption,
    color: colors.text.inverse,
    fontWeight: '700',
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.md,
    marginTop: spacing.xs,
  },
  sectionTitle: {
    ...typography.sectionTitle,
    color: colors.text.muted,
    textTransform: 'uppercase',
  },
  sectionLink: {
    ...typography.caption,
    color: colors.text.accent,
    fontWeight: '600',
  },
  gameList: {
    gap: spacing.sm + 2,
    marginBottom: spacing.xl,
  },
  gameCard: {
    paddingVertical: spacing.md + 2,
    paddingHorizontal: spacing.lg,
  },
  gameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  symbolBadge: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    backgroundColor: colors.surface.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  symbolText: {
    fontSize: 17,
  },
  gameTextBlock: {
    flex: 1,
    gap: 2,
  },
  cardTitle: {
    ...typography.cardTitle,
    fontSize: 17,
    lineHeight: 22,
    color: colors.text.primary,
  },
  cardSubtitle: {
    ...typography.caption,
    color: colors.text.secondary,
    lineHeight: 19,
  },
  rewardChip: {
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 5,
    borderRadius: radius.pill,
    backgroundColor: colors.surface.pillActive,
    borderWidth: 1,
    borderColor: colors.border.accent,
  },
  rewardChipText: {
    ...typography.caption,
    fontSize: 12,
    color: colors.text.accent,
    fontWeight: '700',
  },
  memoriesCard: {
    gap: spacing.md,
    marginBottom: spacing.md + 2,
  },
  photoStrip: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  photoStripFrame: {
    flex: 1,
    aspectRatio: 1,
    borderRadius: radius.sm,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border.subtle,
    backgroundColor: colors.background.midnight,
  },
  photoStripImage: {
    width: '100%',
    height: '100%',
  },
  memoriesFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  memoriesTextBlock: {
    flex: 1,
    gap: 2,
  },
  lettersCardPressable: {
    marginBottom: spacing.md,
  },
  lettersCard: {
    paddingVertical: spacing.lg,
  },
  cardPressed: {
    opacity: 0.88,
    transform: [{ scale: 0.99 }],
  },
  pressed: {
    opacity: 0.78,
  },
});
