import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CelestialButton } from '@/components/CelestialButton';
import { CelestialCard } from '@/components/CelestialCard';
import { useAuth } from '@/features/auth/AuthContext';
import { useCouple } from '@/features/couple/CoupleContext';
import { DreamGardenBackdrop } from '@/features/dreamGarden/DreamGardenBackdrop';
import {
  arePlacementsEqual,
  canPurchaseDecoration,
  GAME_STAR_REWARDS,
  GARDEN_DECORATION_CATALOGUE,
  getDecorationById,
  hasClaimedGameToday,
  placeOrMoveDecoration,
  removeDecorationFromGarden,
} from '@/features/dreamGarden/dreamGardenLogic';
import { GardenCanvas } from '@/features/dreamGarden/GardenCanvas';
import { GardenDecorationArtwork } from '@/features/dreamGarden/GardenDecorationArtwork';
import type {
  GardenDecorationId,
  GardenPlacement,
  RewardGameType,
} from '@/features/dreamGarden/types';
import { useDreamGarden } from '@/features/dreamGarden/useDreamGarden';
import { colors, layout, radius, spacing, typography } from '@/theme/tokens';

type GardenPanelTab = 'inventory' | 'shop' | 'rewards';

export default function DreamGardenScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { isConfigured, status: authStatus, user } = useAuth();
  const {
    status: coupleStatus,
    snapshot: coupleSnapshot,
    errorKey: coupleErrorKey,
    refresh: refreshCouple,
  } = useCouple();
  const {
    status: gardenStatus,
    snapshot: gardenSnapshot,
    errorKey: gardenErrorKey,
    purchasingId,
    isSavingPlacements,
    refresh: refreshGarden,
    purchaseDecoration,
    savePlacements,
  } = useDreamGarden();

  const [activeTab, setActiveTab] = useState<GardenPanelTab>('shop');
  const [isEditing, setIsEditing] = useState(false);
  const [isScreenFocused, setIsScreenFocused] = useState(true);
  const [draftPlacements, setDraftPlacements] = useState<readonly GardenPlacement[]>([]);
  const [selectedDecorationId, setSelectedDecorationId] = useState<GardenDecorationId | null>(null);
  const [recentlyPlacedCell, setRecentlyPlacedCell] = useState<{
    readonly col: number;
    readonly row: number;
  } | null>(null);
  const [bannerMessage, setBannerMessage] = useState<{
    readonly tone: 'success' | 'error';
    readonly text: string;
  } | null>(null);

  const placementGlowTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (placementGlowTimerRef.current !== null) {
        clearTimeout(placementGlowTimerRef.current);
      }
    };
  }, []);

  const wasBlurredRef = useRef(false);
  useFocusEffect(
    useCallback(() => {
      setIsScreenFocused(true);
      const wasBlurred = wasBlurredRef.current;
      wasBlurredRef.current = false;
      if (wasBlurred) {
        void refreshGarden();
      }
      return () => {
        setIsScreenFocused(false);
        wasBlurredRef.current = true;
      };
    }, [refreshGarden]),
  );

  const coupleId = coupleSnapshot?.couple?.id ?? null;
  const savedPlacements = useMemo(
    () => gardenSnapshot?.placements ?? [],
    [gardenSnapshot?.placements],
  );
  const ownedIds = useMemo(
    () => gardenSnapshot?.ownedIds ?? [],
    [gardenSnapshot?.ownedIds],
  );
  const starBalance = gardenSnapshot?.starBalance ?? 0;
  const lifetimeStars = gardenSnapshot?.lifetimeStars ?? 0;
  const recentClaims = useMemo(
    () => gardenSnapshot?.recentClaims ?? [],
    [gardenSnapshot?.recentClaims],
  );

  const displayedPlacements = isEditing ? draftPlacements : savedPlacements;
  const hasUnsavedChanges = useMemo(
    () => isEditing && !arePlacementsEqual(draftPlacements, savedPlacements),
    [draftPlacements, isEditing, savedPlacements],
  );

  const placedIdsSet = useMemo(
    () => new Set<GardenDecorationId>(displayedPlacements.map((p) => p.decorationId)),
    [displayedPlacements],
  );

  const handleBack = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  }, [router]);

  const handleStartEditing = useCallback(() => {
    setBannerMessage(null);
    setDraftPlacements(savedPlacements);
    setSelectedDecorationId(null);
    setIsEditing(true);
    setActiveTab('inventory');
  }, [savedPlacements]);

  const handleCancelEditing = useCallback(() => {
    setIsEditing(false);
    setDraftPlacements([]);
    setSelectedDecorationId(null);
    setBannerMessage(null);
  }, []);

  const handleResetDraft = useCallback(() => {
    setDraftPlacements(savedPlacements);
    setSelectedDecorationId(null);
    setBannerMessage(null);
  }, [savedPlacements]);

  const handleCellPress = useCallback(
    (col: number, row: number) => {
      if (!isEditing || !selectedDecorationId) {
        return;
      }
      const result = placeOrMoveDecoration(draftPlacements, ownedIds, {
        decorationId: selectedDecorationId,
        gridCol: col,
        gridRow: row,
      });
      if (result.ok) {
        setDraftPlacements(result.placements);
        setSelectedDecorationId(null);
        setBannerMessage(null);
        setRecentlyPlacedCell({ col, row });
        if (placementGlowTimerRef.current !== null) {
          clearTimeout(placementGlowTimerRef.current);
        }
        placementGlowTimerRef.current = setTimeout(() => {
          setRecentlyPlacedCell(null);
          placementGlowTimerRef.current = null;
        }, 900);
      } else if (result.reason === 'cellOccupied') {
        setBannerMessage({
          tone: 'error',
          text: t('dreamGarden.editor.cellOccupied'),
        });
      }
    },
    [draftPlacements, isEditing, ownedIds, selectedDecorationId, t],
  );

  const handleSelectPlacedDecoration = useCallback((decorationId: GardenDecorationId) => {
    setSelectedDecorationId((prev) => (prev === decorationId ? null : decorationId));
    setBannerMessage(null);
  }, []);

  const handleRemoveSelected = useCallback(() => {
    if (!selectedDecorationId) {
      return;
    }
    setDraftPlacements((prev) => removeDecorationFromGarden(prev, selectedDecorationId));
    setSelectedDecorationId(null);
    setBannerMessage(null);
  }, [selectedDecorationId]);

  const handleSaveGarden = useCallback(async () => {
    setBannerMessage(null);
    const res = await savePlacements(draftPlacements);
    if (res.ok) {
      setIsEditing(false);
      setSelectedDecorationId(null);
      setBannerMessage({
        tone: 'success',
        text: t('dreamGarden.editor.savedSuccess'),
      });
    } else {
      setBannerMessage({
        tone: 'error',
        text: t(`dreamGarden.errors.${res.errorKey}`),
      });
    }
  }, [draftPlacements, savePlacements, t]);

  const handleBuyDecoration = useCallback(
    async (decorationId: GardenDecorationId) => {
      setBannerMessage(null);
      const check = canPurchaseDecoration({ decorationId, starBalance, ownedIds });
      if (!check.ok) {
        setBannerMessage({
          tone: 'error',
          text: t(`dreamGarden.errors.${check.reason}`),
        });
        return;
      }

      const res = await purchaseDecoration(decorationId);
      if (res.ok) {
        setBannerMessage({
          tone: 'success',
          text: t('dreamGarden.shop.purchasedSuccess', {
            name: t(`dreamGarden.decorations.${decorationId}`),
          }),
        });
      } else {
        setBannerMessage({
          tone: 'error',
          text: t(`dreamGarden.errors.${res.errorKey}`),
        });
      }
    },
    [ownedIds, purchaseDecoration, starBalance, t],
  );

  const handleOpenGame = useCallback(
    (gameType: RewardGameType) => {
      if (gameType === 'memory_match') {
        router.push('/play/memory-match');
      } else if (gameType === 'guess_the_memory') {
        router.push('/play/guess-the-memory');
      } else {
        router.push('/play/photo-jigsaw');
      }
    },
    [router],
  );

  const renderStatusShell = (card: React.ReactNode) => (
    <View style={styles.innerColumn}>
      <View style={styles.topBar}>
        <Pressable
          onPress={handleBack}
          accessibilityRole="button"
          accessibilityLabel={t('dreamGarden.backAccessibility')}
          style={({ pressed }) => [styles.actionPill, pressed && styles.pressed]}
        >
          <Text style={styles.actionPillText}>← {t('dreamGarden.backLabel')}</Text>
        </Pressable>
      </View>

      <View style={styles.header}>
        <Text style={styles.title} accessibilityRole="header">
          {t('dreamGarden.title')}
        </Text>
      </View>

      {card}
    </View>
  );

  let content: React.ReactNode;

  if (!isConfigured) {
    content = renderStatusShell(
      <CelestialCard highlighted style={styles.statusCard}>
        <Text style={styles.statusTitle} accessibilityRole="header">
          {t('dreamGarden.notConfigured.title')}
        </Text>
        <Text style={styles.statusBody}>{t('dreamGarden.notConfigured.body')}</Text>
        <CelestialButton
          label={t('dreamGarden.backHome')}
          onPress={handleBack}
          variant="primary"
        />
      </CelestialCard>,
    );
  } else if (coupleStatus === 'error') {
    content = renderStatusShell(
      <CelestialCard highlighted style={styles.statusCard}>
        <Text style={styles.statusTitle} accessibilityRole="header">
          {t('dreamGarden.loadErrorTitle')}
        </Text>
        <Text style={styles.statusBody}>
          {t(`couple.errors.${coupleErrorKey ?? 'unknown'}`)}
        </Text>
        <CelestialButton
          label={t('dreamGarden.retryLabel')}
          onPress={() => void refreshCouple()}
          variant="primary"
        />
      </CelestialCard>,
    );
  } else if (authStatus === 'loading' || coupleStatus === 'loading' || coupleStatus === 'idle') {
    content = renderStatusShell(
      <CelestialCard style={styles.loadingCard}>
        <View accessibilityLiveRegion="polite" style={styles.loadingContent}>
          <ActivityIndicator size="large" color={colors.accent.starlight} />
          <Text style={styles.statusBody}>{t('dreamGarden.loading')}</Text>
        </View>
      </CelestialCard>,
    );
  } else if (!coupleId) {
    content = renderStatusShell(
      <CelestialCard highlighted style={styles.statusCard}>
        <Text style={styles.statusTitle} accessibilityRole="header">
          {t('dreamGarden.noCouple.title')}
        </Text>
        <Text style={styles.statusBody}>{t('dreamGarden.noCouple.body')}</Text>
        <CelestialButton
          label={t('dreamGarden.goToCoupleLabel')}
          onPress={() => router.replace('/couple')}
          variant="primary"
        />
      </CelestialCard>,
    );
  } else if (gardenStatus === 'error') {
    content = renderStatusShell(
      <CelestialCard highlighted style={styles.statusCard}>
        <Text style={styles.statusTitle} accessibilityRole="header">
          {t('dreamGarden.loadErrorTitle')}
        </Text>
        <Text style={styles.statusBody}>
          {t(`dreamGarden.errors.${gardenErrorKey ?? 'unknown'}`)}
        </Text>
        <CelestialButton
          label={t('dreamGarden.retryLabel')}
          onPress={() => void refreshGarden()}
          variant="primary"
        />
      </CelestialCard>,
    );
  } else if ((gardenStatus === 'loading' || gardenStatus === 'idle') && !gardenSnapshot) {
    content = renderStatusShell(
      <CelestialCard style={styles.loadingCard}>
        <View accessibilityLiveRegion="polite" style={styles.loadingContent}>
          <ActivityIndicator size="large" color={colors.accent.starlight} />
          <Text style={styles.statusBody}>{t('dreamGarden.loading')}</Text>
        </View>
      </CelestialCard>,
    );
  } else {
    const selectedIsPlaced = Boolean(
      selectedDecorationId && placedIdsSet.has(selectedDecorationId),
    );

    content = (
      <View style={styles.innerColumn}>
        <View style={styles.topBar}>
          <Pressable
            onPress={handleBack}
            accessibilityRole="button"
            accessibilityLabel={t('dreamGarden.backAccessibility')}
            style={({ pressed }) => [styles.actionPill, pressed && styles.pressed]}
          >
            <Text style={styles.actionPillText}>← {t('dreamGarden.backLabel')}</Text>
          </Pressable>

          <View style={styles.starBalancePill} accessibilityLiveRegion="polite">
            <Text style={styles.starSymbol}>★</Text>
            <Text style={styles.starBalanceText}>
              {t('dreamGarden.starBalanceValue', { count: starBalance })}
            </Text>
          </View>
        </View>

        <View style={styles.header}>
          <Text style={styles.title} accessibilityRole="header">
            {t('dreamGarden.title')}
          </Text>
          <Text style={styles.subtitle}>{t('dreamGarden.subtitle')}</Text>
        </View>

        {bannerMessage ? (
          <View
            accessibilityLiveRegion="polite"
            style={[
              styles.banner,
              bannerMessage.tone === 'success' ? styles.bannerSuccess : styles.bannerError,
            ]}
          >
            <Text style={styles.bannerText}>{bannerMessage.text}</Text>
          </View>
        ) : null}

        <GardenCanvas
          placements={displayedPlacements}
          isEditing={isEditing}
          isScreenFocused={isScreenFocused}
          selectedDecorationId={selectedDecorationId}
          recentlyPlacedCell={recentlyPlacedCell}
          onCellPress={handleCellPress}
          onSelectPlacedDecoration={handleSelectPlacedDecoration}
        />

        {/* Garden Edit Controls */}
        <CelestialCard style={styles.editorBarCard}>
          {isEditing ? (
            <View style={styles.editorActiveStack}>
              <Text style={styles.editorHint}>
                {selectedDecorationId
                  ? t('dreamGarden.editor.selectedHint', {
                      name: t(`dreamGarden.decorations.${selectedDecorationId}`),
                    })
                  : t('dreamGarden.editor.idleHint')}
              </Text>

              <View style={styles.editorActionRow}>
                {selectedIsPlaced ? (
                  <Pressable
                    onPress={handleRemoveSelected}
                    accessibilityRole="button"
                    style={({ pressed }) => [
                      styles.miniPill,
                      styles.removePill,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text style={styles.removePillText}>
                      {t('dreamGarden.editor.removeFromGarden')}
                    </Text>
                  </Pressable>
                ) : null}

                {hasUnsavedChanges ? (
                  <Pressable
                    onPress={handleResetDraft}
                    accessibilityRole="button"
                    style={({ pressed }) => [styles.miniPill, pressed && styles.pressed]}
                  >
                    <Text style={styles.miniPillText}>{t('dreamGarden.editor.resetDraft')}</Text>
                  </Pressable>
                ) : null}

                <Pressable
                  onPress={handleCancelEditing}
                  disabled={isSavingPlacements}
                  accessibilityRole="button"
                  style={({ pressed }) => [styles.miniPill, pressed && styles.pressed]}
                >
                  <Text style={styles.miniPillText}>{t('dreamGarden.editor.cancel')}</Text>
                </Pressable>
              </View>

              <CelestialButton
                label={t('dreamGarden.editor.saveGarden')}
                onPress={() => void handleSaveGarden()}
                loading={isSavingPlacements}
                disabled={!hasUnsavedChanges}
                variant="primary"
              />
            </View>
          ) : (
            <View style={styles.editorSummaryRow}>
              <View style={styles.summaryStats}>
                <Text style={styles.summaryTitle}>
                  {t('dreamGarden.summary.placedCount', {
                    placed: savedPlacements.length,
                    owned: ownedIds.length,
                  })}
                </Text>
                <Text style={styles.summaryCaption}>
                  {t('dreamGarden.summary.lifetimeStars', { count: lifetimeStars })}
                </Text>
              </View>

              <Pressable
                onPress={handleStartEditing}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.actionPill,
                  styles.editPill,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.editPillText}>✦ {t('dreamGarden.editor.editButton')}</Text>
              </Pressable>
            </View>
          )}
        </CelestialCard>

        {/* Tab Bar: Shop / Inventory / Rewards */}
        <View style={styles.tabBar}>
          {(['shop', 'inventory', 'rewards'] as const).map((tab) => {
            const active = activeTab === tab;
            return (
              <Pressable
                key={tab}
                onPress={() => setActiveTab(tab)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={({ pressed }) => [
                  styles.tabButton,
                  active && styles.tabButtonActive,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={[styles.tabText, active && styles.tabTextActive]}>
                  {t(`dreamGarden.tabs.${tab}`)}
                  {tab === 'inventory' ? ` (${ownedIds.length})` : ''}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {activeTab === 'inventory' ? (
          <CelestialCard style={styles.panelCard}>
            <Text style={styles.panelTitle} accessibilityRole="header">
              {t('dreamGarden.inventory.title')}
            </Text>

            {ownedIds.length === 0 ? (
              <View style={styles.emptyPanel}>
                <Text style={styles.statusBody}>{t('dreamGarden.inventory.empty')}</Text>
                <CelestialButton
                  label={t('dreamGarden.inventory.openShop')}
                  onPress={() => setActiveTab('shop')}
                  variant="secondary"
                />
              </View>
            ) : (
              <View style={styles.inventoryGrid}>
                {ownedIds.map((decorationId) => {
                  const isPlaced = placedIdsSet.has(decorationId);
                  const isSelected = isEditing && selectedDecorationId === decorationId;
                  return (
                    <Pressable
                      key={decorationId}
                      onPress={() => {
                        if (!isEditing) {
                          setDraftPlacements(savedPlacements);
                          setIsEditing(true);
                        }
                        setSelectedDecorationId((prev) =>
                          prev === decorationId ? null : decorationId,
                        );
                      }}
                      accessibilityRole="button"
                      accessibilityState={{ selected: isSelected }}
                      style={({ pressed }) => [
                        styles.inventoryItem,
                        isSelected && styles.inventoryItemSelected,
                        pressed && styles.pressed,
                      ]}
                    >
                      <GardenDecorationArtwork
                        decorationId={decorationId}
                        size={54}
                        isActive={isScreenFocused && activeTab === 'inventory'}
                      />
                      <Text style={styles.itemName} numberOfLines={2}>
                        {t(`dreamGarden.decorations.${decorationId}`)}
                      </Text>
                      <Text
                        style={[
                          styles.placementBadge,
                          isPlaced ? styles.placedBadgeText : styles.availableBadgeText,
                        ]}
                      >
                        {isPlaced
                          ? t('dreamGarden.inventory.placed')
                          : t('dreamGarden.inventory.available')}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            )}
          </CelestialCard>
        ) : activeTab === 'shop' ? (
          <CelestialCard style={styles.panelCard}>
            <View style={styles.shopHeader}>
              <Text style={styles.panelTitle} accessibilityRole="header">
                {t('dreamGarden.shop.title')}
              </Text>
              <Text style={styles.summaryCaption}>
                ★ {starBalance}
              </Text>
            </View>

            <View style={styles.shopList}>
              {GARDEN_DECORATION_CATALOGUE.map((item) => {
                const owned = ownedIds.includes(item.id);
                const placed = placedIdsSet.has(item.id);
                const canAfford = starBalance >= item.price;
                const isBuyingThis = purchasingId === item.id;

                return (
                  <View key={item.id} style={styles.shopRow}>
                    <View style={styles.shopArtworkFrame}>
                      <GardenDecorationArtwork
                        decorationId={item.id}
                        size={58}
                        isActive={isScreenFocused && activeTab === 'shop'}
                      />
                    </View>

                    <View style={styles.shopRowInfo}>
                      <Text style={styles.shopItemTitle}>
                        {t(`dreamGarden.decorations.${item.id}`)}
                      </Text>
                      <Text style={styles.shopItemMeta}>
                        {t(`dreamGarden.categories.${item.category}`)} · ★ {item.price}
                      </Text>
                    </View>

                    {owned ? (
                      <View style={styles.ownedTag}>
                        <Text style={styles.ownedTagText}>
                          {placed
                            ? t('dreamGarden.shop.placed')
                            : t('dreamGarden.shop.owned')}
                        </Text>
                      </View>
                    ) : (
                      <Pressable
                        onPress={() => void handleBuyDecoration(item.id)}
                        disabled={!canAfford || purchasingId !== null}
                        accessibilityRole="button"
                        style={({ pressed }) => [
                          styles.buyButton,
                          !canAfford && styles.buyButtonDisabled,
                          pressed && canAfford && styles.pressed,
                        ]}
                      >
                        {isBuyingThis ? (
                          <ActivityIndicator size="small" color={colors.text.inverse} />
                        ) : (
                          <Text
                            style={[
                              styles.buyButtonText,
                              !canAfford && styles.buyButtonTextDisabled,
                            ]}
                          >
                            {canAfford
                              ? t('dreamGarden.shop.buy', { price: item.price })
                              : t('dreamGarden.shop.needStars', { price: item.price })}
                          </Text>
                        )}
                      </Pressable>
                    )}
                  </View>
                );
              })}
            </View>
          </CelestialCard>
        ) : (
          <CelestialCard style={styles.panelCard}>
            <Text style={styles.panelTitle} accessibilityRole="header">
              {t('dreamGarden.rewards.dailyTitle')}
            </Text>
            <Text style={styles.summaryCaption}>{t('dreamGarden.rewards.dailySubtitle')}</Text>

            <View style={styles.dailyGamesList}>
              {(['memory_match', 'guess_the_memory', 'photo_jigsaw'] as const).map((gameType) => {
                const claimedToday = Boolean(
                  user?.id && hasClaimedGameToday(recentClaims, user.id, gameType),
                );
                return (
                  <View key={gameType} style={styles.dailyGameRow}>
                    <View style={styles.shopRowInfo}>
                      <Text style={styles.shopItemTitle}>
                        {t(`dreamGarden.games.${gameType}`)}
                      </Text>
                      <Text style={styles.shopItemMeta}>
                        +{GAME_STAR_REWARDS[gameType]} ★ ·{' '}
                        {claimedToday
                          ? t('dreamGarden.rewards.claimedToday')
                          : t('dreamGarden.rewards.availableToday')}
                      </Text>
                    </View>

                    <Pressable
                      onPress={() => handleOpenGame(gameType)}
                      accessibilityRole="button"
                      style={({ pressed }) => [
                        styles.miniPill,
                        !claimedToday && styles.miniPillActive,
                        pressed && styles.pressed,
                      ]}
                    >
                      <Text
                        style={[
                          styles.miniPillText,
                          !claimedToday && styles.miniPillTextActive,
                        ]}
                      >
                        {t('dreamGarden.rewards.playGame')}
                      </Text>
                    </Pressable>
                  </View>
                );
              })}
            </View>

            <Text style={[styles.panelTitle, styles.historyHeading]} accessibilityRole="header">
              {t('dreamGarden.rewards.historyTitle')}
            </Text>

            {recentClaims.length === 0 ? (
              <Text style={styles.summaryCaption}>{t('dreamGarden.rewards.historyEmpty')}</Text>
            ) : (
              <View style={styles.historyList}>
                {recentClaims.slice(0, 10).map((claim) => {
                  const isCurrentUser = claim.userId === user?.id;
                  return (
                    <View key={claim.id} style={styles.historyRow}>
                      <Text style={styles.historyText}>
                        {t(`dreamGarden.games.${claim.gameType}`)} ·{' '}
                        {isCurrentUser
                          ? t('dreamGarden.rewards.you')
                          : t('dreamGarden.rewards.partner')}
                      </Text>
                      <Text style={styles.historyStars}>
                        +{claim.starsAwarded} ★ · {claim.rewardDate}
                      </Text>
                    </View>
                  );
                })}
              </View>
            )}
          </CelestialCard>
        )}

        {/* Hidden reference to ensure catalogue helper stays used for strict TS */}
        {selectedDecorationId && !getDecorationById(selectedDecorationId) ? null : null}
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <DreamGardenBackdrop />
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {content}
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
    gap: spacing.md,
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.md,
  },
  actionPill: {
    minHeight: layout.minTouchTarget,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(11, 16, 36, 0.58)',
    borderWidth: 1,
    borderColor: 'rgba(232, 214, 174, 0.24)',
    justifyContent: 'center',
    alignItems: 'center',
    ...(Platform.OS === 'web'
      ? ({ backdropFilter: 'blur(10px)' } as Record<string, unknown>)
      : null),
  },
  actionPillText: {
    ...typography.caption,
    color: colors.text.primary,
    fontWeight: '600',
  },
  starBalancePill: {
    minHeight: layout.minTouchTarget,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(11, 16, 36, 0.62)',
    borderWidth: 1,
    borderColor: colors.border.accent,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    ...(Platform.OS === 'web'
      ? ({ backdropFilter: 'blur(10px)' } as Record<string, unknown>)
      : null),
  },
  starSymbol: {
    fontSize: 16,
    color: colors.accent.starlight,
  },
  starBalanceText: {
    ...typography.caption,
    color: colors.text.accent,
    fontWeight: '700',
  },
  header: {
    alignItems: 'center',
    gap: spacing.xs,
  },
  title: {
    ...typography.heroTitle,
    fontSize: 28,
    lineHeight: 34,
    color: colors.text.primary,
    textAlign: 'center',
    textShadowColor: 'rgba(6, 10, 24, 0.72)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 8,
  },
  subtitle: {
    ...typography.body,
    color: 'rgba(240, 243, 255, 0.92)',
    textAlign: 'center',
    maxWidth: 360,
    textShadowColor: 'rgba(6, 10, 24, 0.72)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 6,
  },
  banner: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  bannerSuccess: {
    backgroundColor: 'rgba(114, 214, 201, 0.14)',
    borderColor: 'rgba(114, 214, 201, 0.45)',
  },
  bannerError: {
    backgroundColor: 'rgba(242, 167, 198, 0.14)',
    borderColor: 'rgba(242, 167, 198, 0.45)',
  },
  bannerText: {
    ...typography.caption,
    color: colors.text.primary,
    textAlign: 'center',
  },
  editorBarCard: {
    gap: spacing.sm,
    backgroundColor: 'rgba(11, 16, 36, 0.62)',
    borderColor: 'rgba(232, 214, 174, 0.24)',
    ...(Platform.OS === 'web'
      ? ({ backdropFilter: 'blur(12px)' } as Record<string, unknown>)
      : null),
  },
  editorSummaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.md,
  },
  summaryStats: {
    flex: 1,
    gap: 2,
  },
  summaryTitle: {
    ...typography.caption,
    color: colors.text.primary,
    fontWeight: '600',
  },
  summaryCaption: {
    ...typography.caption,
    color: colors.text.muted,
  },
  editPill: {
    backgroundColor: colors.surface.pillActive,
    borderColor: colors.border.accent,
  },
  editPillText: {
    ...typography.caption,
    color: colors.text.accent,
    fontWeight: '600',
  },
  editorActiveStack: {
    gap: spacing.sm,
  },
  editorHint: {
    ...typography.caption,
    color: colors.text.secondary,
  },
  editorActionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  removePill: {
    borderColor: 'rgba(242, 167, 198, 0.45)',
    backgroundColor: 'rgba(242, 167, 198, 0.12)',
  },
  removePillText: {
    ...typography.caption,
    color: colors.accent.rose,
    fontWeight: '600',
  },
  tabBar: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  tabButton: {
    flex: 1,
    minHeight: layout.minTouchTarget,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(11, 16, 36, 0.58)',
    borderWidth: 1,
    borderColor: 'rgba(232, 214, 174, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
    ...(Platform.OS === 'web'
      ? ({ backdropFilter: 'blur(10px)' } as Record<string, unknown>)
      : null),
  },
  tabButtonActive: {
    backgroundColor: 'rgba(247, 208, 138, 0.22)',
    borderColor: colors.border.accent,
  },
  tabText: {
    ...typography.caption,
    color: colors.text.secondary,
    fontWeight: '600',
  },
  tabTextActive: {
    color: colors.text.accent,
  },
  panelCard: {
    gap: spacing.md,
    backgroundColor: 'rgba(11, 16, 36, 0.68)',
    borderColor: 'rgba(232, 214, 174, 0.22)',
    ...(Platform.OS === 'web'
      ? ({ backdropFilter: 'blur(12px)' } as Record<string, unknown>)
      : null),
  },
  panelTitle: {
    ...typography.cardTitle,
    fontSize: 16,
    color: colors.text.primary,
  },
  emptyPanel: {
    gap: spacing.md,
    alignItems: 'center',
  },
  inventoryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  inventoryItem: {
    width: '31%',
    minHeight: 112,
    padding: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surface.pill,
    borderWidth: 1,
    borderColor: colors.border.subtle,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  inventoryItemSelected: {
    borderWidth: 2,
    borderColor: colors.accent.starlight,
    backgroundColor: colors.surface.pillActive,
  },
  itemName: {
    ...typography.caption,
    fontSize: 12,
    color: colors.text.primary,
    textAlign: 'center',
  },
  placementBadge: {
    fontSize: 11,
    fontWeight: '600',
  },
  placedBadgeText: {
    color: colors.accent.teal,
  },
  availableBadgeText: {
    color: colors.accent.starlight,
  },
  shopHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  miniPill: {
    minHeight: 36,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: colors.surface.pill,
    borderWidth: 1,
    borderColor: colors.border.subtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniPillActive: {
    backgroundColor: colors.surface.pillActive,
    borderColor: colors.border.accent,
  },
  miniPillText: {
    ...typography.caption,
    color: colors.text.secondary,
    fontWeight: '600',
  },
  miniPillTextActive: {
    color: colors.text.accent,
  },
  shopList: {
    gap: spacing.sm,
  },
  shopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.sm + 2,
    borderRadius: radius.md,
    backgroundColor: 'rgba(14, 21, 48, 0.56)',
    borderWidth: 1,
    borderColor: 'rgba(232, 214, 174, 0.16)',
  },
  shopArtworkFrame: {
    width: 64,
    height: 64,
    borderRadius: radius.md,
    backgroundColor: 'rgba(18, 25, 56, 0.68)',
    borderWidth: 1,
    borderColor: 'rgba(232, 214, 174, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  shopRowInfo: {
    flex: 1,
    gap: 2,
  },
  shopItemTitle: {
    ...typography.body,
    color: colors.text.primary,
    fontWeight: '600',
  },
  shopItemMeta: {
    ...typography.caption,
    color: colors.text.muted,
  },
  ownedTag: {
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(114, 214, 201, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(114, 214, 201, 0.4)',
  },
  ownedTagText: {
    ...typography.caption,
    color: colors.accent.teal,
    fontWeight: '600',
  },
  buyButton: {
    minHeight: 38,
    minWidth: 84,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: colors.accent.starlight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buyButtonDisabled: {
    backgroundColor: colors.surface.pill,
    borderWidth: 1,
    borderColor: colors.border.subtle,
  },
  buyButtonText: {
    ...typography.caption,
    color: colors.text.inverse,
    fontWeight: '700',
  },
  buyButtonTextDisabled: {
    color: colors.text.muted,
  },
  dailyGamesList: {
    gap: spacing.sm,
  },
  dailyGameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: 'rgba(14, 21, 48, 0.55)',
    borderWidth: 1,
    borderColor: colors.border.subtle,
  },
  historyHeading: {
    marginTop: spacing.xs,
  },
  historyList: {
    gap: spacing.xs,
  },
  historyRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(214, 224, 255, 0.08)',
  },
  historyText: {
    ...typography.caption,
    color: colors.text.primary,
  },
  historyStars: {
    ...typography.caption,
    color: colors.accent.starlight,
    fontWeight: '600',
  },
  statusCard: {
    gap: spacing.md,
  },
  statusTitle: {
    ...typography.cardTitle,
    color: colors.text.primary,
    textAlign: 'center',
  },
  statusBody: {
    ...typography.body,
    color: colors.text.secondary,
    textAlign: 'center',
  },
  loadingCard: {
    paddingVertical: spacing.xxl,
  },
  loadingContent: {
    alignItems: 'center',
    gap: spacing.md,
  },
  pressed: {
    opacity: 0.78,
  },
});
