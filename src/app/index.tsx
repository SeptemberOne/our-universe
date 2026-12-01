import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Image, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Line, Rect, Text as SvgText } from 'react-native-svg';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CelestialCard } from '@/components/CelestialCard';
import { HomeCelestialBackdrop } from '@/components/HomeCelestialBackdrop';
import { LanguageToggle } from '@/components/LanguageToggle';
import { OrbitBadge } from '@/components/OrbitBadge';
import { AmbientMusicButton } from '@/features/ambientMusic/AmbientMusicButton';
import { useAuth } from '@/features/auth/AuthContext';
import { useCouple } from '@/features/couple/CoupleContext';
import { GAME_STAR_REWARDS } from '@/features/dreamGarden/dreamGardenLogic';
import { LOVE_LETTER_STAR_REWARD } from '@/features/loveLetters/loveLetterLogic';
import { DreamGardenTileBackdrop } from '@/features/dreamGarden/DreamGardenTileBackdrop';
import { useDreamGarden } from '@/features/dreamGarden/useDreamGarden';
import { usePhotoLibrary } from '@/features/photos/usePhotoLibrary';
import { getAppLanguage, setAppLanguage, type AppLanguage } from '@/i18n';
import { colors, layout, radius, shadows, spacing, typography } from '@/theme/tokens';

interface GameHighlight {
  readonly id: 'play' | 'photoJigsaw';
  readonly route: '/play/memory-match' | '/play/photo-jigsaw';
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
] as const;

function CelestialEmblem() {
  const reduceMotion = useReducedMotion() ?? false;
  const floatY = useSharedValue(0);
  const breathScale = useSharedValue(1);
  const haloOpacity = useSharedValue(1);

  useEffect(() => {
    if (reduceMotion) {
      floatY.value = 0;
      breathScale.value = 1;
      haloOpacity.value = 1;
      return;
    }

    floatY.value = withRepeat(
      withSequence(
        withTiming(-4, { duration: 3600, easing: Easing.inOut(Easing.sin) }),
        withTiming(3, { duration: 3600, easing: Easing.inOut(Easing.sin) }),
      ),
      -1,
      true,
    );

    breathScale.value = withRepeat(
      withSequence(
        withTiming(1.03, { duration: 3600, easing: Easing.inOut(Easing.sin) }),
        withTiming(1, { duration: 3600, easing: Easing.inOut(Easing.sin) }),
      ),
      -1,
      true,
    );

    haloOpacity.value = withRepeat(
      withSequence(
        withTiming(0.72, { duration: 3600, easing: Easing.inOut(Easing.sin) }),
        withTiming(1, { duration: 3600, easing: Easing.inOut(Easing.sin) }),
      ),
      -1,
      true,
    );
  }, [breathScale, floatY, haloOpacity, reduceMotion]);

  const emblemAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: floatY.value }, { scale: breathScale.value }],
  }));

  const haloAnimatedStyle = useAnimatedStyle(() => ({
    opacity: haloOpacity.value,
  }));

  return (
    <Animated.View
      style={[styles.emblemContainer, emblemAnimatedStyle]}
      accessible={false}
      accessibilityElementsHidden
    >
      <Animated.View style={[styles.emblemHalo, haloAnimatedStyle]} />
      <View style={styles.outerOrbit}>
        <View style={[styles.orbitStar, styles.orbitStarTop]} />
        <View style={[styles.orbitStar, styles.orbitStarBottom]} />
        <View style={styles.innerCore}>
          <View style={styles.twinHeartLeft} />
          <View style={styles.twinHeartRight} />
        </View>
      </View>
    </Animated.View>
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
  const [isHomeFocused, setIsHomeFocused] = useState(true);

  useFocusEffect(
    useCallback(() => {
      setIsHomeFocused(true);
      return () => {
        setIsHomeFocused(false);
      };
    }, []),
  );

  const handleSelectLanguage = useCallback(
    (language: AppLanguage) => {
      if (language !== i18n.language) {
        void setAppLanguage(language);
      }
    },
    [i18n.language],
  );

  const handleOpenCoupleSpace = useCallback(() => {
    if (isConfigured && authStatus === 'unauthenticated') {
      router.push('/auth');
    } else {
      router.push('/couple');
    }
  }, [authStatus, isConfigured, router]);

  const handleNavigate = useCallback(
    (
      route:
        | '/'
        | '/games'
        | '/photos'
        | '/memories'
        | '/letters'
        | '/dream-garden'
        | '/play/memory-match'
        | '/play/photo-jigsaw'
        | '/play/mahjong',
    ) => {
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
      <HomeCelestialBackdrop />
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.innerColumn}>
            {/* Top Bar: Couple Space Pill + Ambient Music + Language Toggle */}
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

              <View style={styles.topBarRight}>
                <AmbientMusicButton />
                <LanguageToggle
                  currentLanguage={currentLanguage}
                  onSelectLanguage={handleSelectLanguage}
                  groupAccessibilityLabel={t('language.groupLabel')}
                />
              </View>
            </View>

            {/* Celestial Hero */}
            <View style={styles.hero}>
              <CelestialEmblem />
              <Text style={styles.greetingText} accessibilityRole="header">
                {greetingText}
              </Text>
              <Text style={styles.heroTagline}>{t('app.tagline')}</Text>
            </View>

            {/* Featured Dream Garden Centerpiece */}
            <Pressable
              onPress={() => handleNavigate('/dream-garden')}
              accessibilityRole="button"
              accessibilityLabel={`${t('home.destinations.garden.title')}. ${t('home.destinations.garden.subtitle')}`}
              accessibilityHint={t('home.openGardenHint')}
              style={({ pressed }) => [styles.gardenCardPressable, pressed && styles.cardPressed]}
            >
              <View style={styles.gardenHeroCard}>
                <DreamGardenTileBackdrop isActive={isHomeFocused} />
                <View style={styles.gardenCardTop}>
                  <Text style={styles.gardenCardTitle}>
                    {t('home.destinations.garden.title')}
                  </Text>
                  <Text style={styles.gardenMoonGlyph} accessibilityElementsHidden>
                    ☾
                  </Text>
                </View>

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
              </View>
            </Pressable>

            {/* Shared Memories — directly beneath Dream Garden */}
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

              {/* Mahjong Card */}
              <Pressable
                onPress={() => handleNavigate('/play/mahjong')}
                accessibilityRole="button"
                accessibilityLabel={`${t('home.destinations.mahjong.title')}. ${t('home.destinations.mahjong.subtitle')}`}
                accessibilityHint={t('home.openMahjongHint')}
                style={({ pressed }) => [pressed && styles.cardPressed]}
              >
                <CelestialCard highlighted style={styles.gameCard}>
                  <View style={styles.gameRow}>
                    <View
                      style={[styles.symbolBadge, { borderColor: '#63D49E' }]}
                      accessibilityElementsHidden
                    >
                      <Svg width={22} height={24} viewBox="0 0 22 24">
                        <Rect
                          x={2}
                          y={1.5}
                          width={18}
                          height={21}
                          rx={3}
                          fill="#FCF6E6"
                          stroke="#4BA886"
                          strokeWidth={1.5}
                        />
                        <Line x1={5} y1={19.5} x2={17} y2={19.5} stroke="#7EA58D" strokeWidth={1.5} />
                        <SvgText
                          x={11}
                          y={14}
                          textAnchor="middle"
                          fill="#1C7C54"
                          fontSize={11}
                          fontWeight="bold"
                        >
                          發
                        </SvgText>
                      </Svg>
                    </View>
                    <View style={styles.gameTextBlock}>
                      <Text style={styles.cardTitle}>
                        {t('home.destinations.mahjong.title')}
                      </Text>
                      <Text style={styles.cardSubtitle} numberOfLines={2}>
                        {t('home.destinations.mahjong.subtitle')}
                      </Text>
                    </View>
                    <View style={styles.rewardChip}>
                      <Text style={styles.rewardChipText}>+{GAME_STAR_REWARDS.mahjong} ★</Text>
                    </View>
                  </View>
                </CelestialCard>
              </Pressable>

              {/* Our Memories Handcrafted Scrapbook Card */}
              <Pressable
                onPress={() => handleNavigate('/memories')}
                accessibilityRole="button"
                accessibilityLabel={`${t('home.destinations.ourMemories.title')}. ${t('home.destinations.ourMemories.subtitle')}`}
                accessibilityHint={t('home.openOurMemoriesHint')}
                style={({ pressed }) => [pressed && styles.cardPressed]}
              >
                <CelestialCard style={styles.gameCard}>
                  <View style={styles.gameRow}>
                    <View
                      style={[styles.symbolBadge, { borderColor: colors.accent.teal }]}
                      accessibilityElementsHidden
                    >
                      <Text style={[styles.symbolText, { color: colors.accent.teal }]}>📖</Text>
                    </View>
                    <View style={styles.gameTextBlock}>
                      <Text style={styles.cardTitle}>
                        {t('home.destinations.ourMemories.title')}
                      </Text>
                      <Text style={styles.cardSubtitle} numberOfLines={2}>
                        {t('home.destinations.ourMemories.subtitle')}
                      </Text>
                    </View>
                    <View style={styles.rewardChip}>
                      <Text style={styles.rewardChipText}>{t('home.statusOpen')} →</Text>
                    </View>
                  </View>
                </CelestialCard>
              </Pressable>

              {/* Love Letters Card */}
              <Pressable
                onPress={() => handleNavigate('/letters')}
                accessibilityRole="button"
                accessibilityLabel={`${t('home.destinations.letters.title')}. ${t('home.destinations.letters.subtitle')}`}
                accessibilityHint={t('home.openLettersHint')}
                style={({ pressed }) => [pressed && styles.cardPressed]}
              >
                <CelestialCard highlighted style={styles.gameCard}>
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
                      <Text style={styles.cardSubtitle} numberOfLines={2}>
                        {t('home.destinations.letters.subtitle')}
                      </Text>
                    </View>
                    <View style={styles.rewardChip}>
                      <Text style={styles.rewardChipText}>+{LOVE_LETTER_STAR_REWARD} ★</Text>
                    </View>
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
  topBarRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flexShrink: 0,
  },
  couplePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
    flexShrink: 1,
    minWidth: 0,
    minHeight: layout.minTouchTarget - 4,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(15, 20, 42, 0.6)',
    borderWidth: 1,
    borderColor: colors.border.subtle,
    ...(Platform.OS === 'web'
      ? ({ backdropFilter: 'blur(10px)' } as Record<string, unknown>)
      : null),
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
    ...typography.screenTitle,
    color: colors.text.primary,
    textAlign: 'center',
    marginBottom: spacing.xs,
  },
  heroTagline: {
    ...typography.tagline,
    color: colors.text.accent,
    textAlign: 'center',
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
    textShadowColor: 'rgba(6, 10, 24, 0.78)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 6,
  },
  gardenCardSubtitle: {
    ...typography.body,
    color: 'rgba(242, 245, 255, 0.94)',
    textShadowColor: 'rgba(6, 10, 24, 0.75)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 5,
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
    textShadowColor: 'rgba(6, 10, 24, 0.8)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 5,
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
    backgroundColor: 'rgba(15, 20, 42, 0.6)',
    ...(Platform.OS === 'web'
      ? ({ backdropFilter: 'blur(10px)' } as Record<string, unknown>)
      : null),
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
    backgroundColor: 'rgba(15, 20, 42, 0.6)',
    ...(Platform.OS === 'web'
      ? ({ backdropFilter: 'blur(10px)' } as Record<string, unknown>)
      : null),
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
  cardPressed: {
    opacity: 0.88,
    transform: [{ scale: 0.99 }],
  },
  pressed: {
    opacity: 0.78,
  },
});
