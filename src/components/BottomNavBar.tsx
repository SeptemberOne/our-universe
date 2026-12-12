import { usePathname, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, layout, radius, shadows, spacing, typography } from '@/theme/tokens';

type NavTabId = 'home' | 'games' | 'memories' | 'garden' | 'sendingLove';

interface NavTabItem {
  readonly id: NavTabId;
  readonly route: '/' | '/games' | '/photos' | '/dream-garden' | '/little-love';
  readonly symbol: string;
}

const NAV_TABS: readonly NavTabItem[] = [
  { id: 'home', route: '/', symbol: '✦' },
  { id: 'games', route: '/games', symbol: '❖' },
  { id: 'memories', route: '/photos', symbol: '☾' },
  { id: 'garden', route: '/dream-garden', symbol: '❀' },
  { id: 'sendingLove', route: '/little-love', symbol: '✧' },
] as const;

export function isNavTabActive(tabId: NavTabId, pathname: string): boolean {
  if (tabId === 'home') {
    return pathname === '/' || pathname === '/index';
  }
  if (tabId === 'games') {
    return pathname === '/games' || pathname.startsWith('/play/');
  }
  if (tabId === 'memories') {
    return pathname === '/photos' || pathname === '/memories';
  }
  if (tabId === 'garden') {
    return pathname === '/dream-garden';
  }
  return pathname === '/little-love';
}

export function shouldShowBottomNav(pathname: string): boolean {
  if (pathname === '/auth' || pathname === '/couple') {
    return false;
  }
  return true;
}

export function BottomNavBar() {
  const { t } = useTranslation();
  const pathname = usePathname();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  if (!shouldShowBottomNav(pathname)) {
    return null;
  }

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.wrapper,
        { paddingBottom: Math.max(insets.bottom, spacing.sm) },
      ]}
    >
      <View style={styles.bar} accessibilityRole="tablist">
        {NAV_TABS.map((tab) => {
          const active = isNavTabActive(tab.id, pathname);
          const label = t(`nav.${tab.id}`);
          return (
            <Pressable
              key={tab.id}
              onPress={() => {
                if (!active || pathname.startsWith('/play/')) {
                  router.push(tab.route as Parameters<typeof router.push>[0]);
                }
              }}
              accessibilityRole="tab"
              accessibilityLabel={label}
              accessibilityState={{ selected: active }}
              style={({ pressed }) => [
                styles.tabButton,
                active && styles.tabButtonActive,
                pressed && styles.tabPressed,
              ]}
            >
              <Text
                style={[styles.tabSymbol, active && styles.tabSymbolActive]}
                accessibilityElementsHidden
              >
                {tab.symbol}
              </Text>
              <Text
                style={[styles.tabLabel, active && styles.tabLabelActive]}
                numberOfLines={1}
              >
                {label}
              </Text>
              {active ? <View style={styles.activeDot} /> : null}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingTop: spacing.xs,
  },
  bar: {
    width: '100%',
    maxWidth: 500,
    minHeight: layout.bottomNavHeight,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
    backgroundColor: colors.surface.navBar,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border.subtle,
    paddingHorizontal: spacing.xs + 2,
    paddingVertical: spacing.xs + 2,
    ...shadows.elevated,
  },
  tabButton: {
    flex: 1,
    minHeight: layout.minTouchTarget + 6,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: 'rgba(232, 214, 174, 0.3)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingHorizontal: 2,
  },
  tabButtonActive: {
    backgroundColor: colors.surface.pillActive,
    borderWidth: 1,
    borderColor: 'rgba(232, 214, 174, 0.55)',
  },
  tabPressed: {
    opacity: 0.78,
  },
  tabSymbol: {
    fontSize: 16,
    lineHeight: 19,
    color: colors.text.muted,
  },
  tabSymbolActive: {
    color: colors.accent.starlight,
  },
  tabLabel: {
    ...typography.caption,
    fontSize: 11,
    lineHeight: 14,
    color: colors.text.muted,
  },
  tabLabelActive: {
    color: colors.text.accent,
    fontWeight: '600',
  },
  activeDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.accent.starlight,
    marginTop: 1,
  },
});
