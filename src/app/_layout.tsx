import { Stack, usePathname, useRouter } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef } from 'react';
import { I18nextProvider, useTranslation } from 'react-i18next';
import { AppState, ActivityIndicator, Platform, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { BottomNavBar } from '@/components/BottomNavBar';
import { CelestialBackdrop } from '@/components/CelestialBackdrop';
import { CelestialButton } from '@/components/CelestialButton';
import { CelestialCard } from '@/components/CelestialCard';
import { AmbientMusicProvider } from '@/features/ambientMusic/AmbientMusicContext';
import { AuthProvider, useAuth } from '@/features/auth/AuthContext';
import { resolveProtectedRoute } from '@/features/auth/routeGuard';
import { CompanionProvider } from '@/features/companions/CompanionContext';
import { CompanionOverlay } from '@/features/companions/CompanionOverlay';
import { CoupleProvider, useCouple } from '@/features/couple/CoupleContext';
import { extractReceivedGestureIdFromUrl } from '@/features/littleLove/littleLoveLogic';
import { readPendingLittleLoveClick } from '@/features/littleLove/pendingNotificationClick';
import { hydrateLanguagePreference, i18n } from '@/i18n';
import { colors, layout, spacing, typography } from '@/theme/tokens';

void SplashScreen.preventAutoHideAsync();

function AuthNavigationShell() {
  const { t } = useTranslation();
  const { isConfigured, status: authStatus, errorKey, retrySessionHydration } = useAuth();
  const { status: coupleStatus, snapshot } = useCouple();
  const pathname = usePathname();
  const router = useRouter();

  const hasCouple = Boolean(snapshot?.couple);
  const pendingReceivedIdRef = useRef<string | null>(null);
  const lastNavigatedRef = useRef<{ id: string; at: number } | null>(null);

  const navigateToReceivedGesture = useCallback(
    (recordId: string | null, source: string) => {
      if (pathname === '/little-love') {
        console.info('[little-love] layout_skip_nav_already_on_screen', {
          gestureRecordId: recordId,
          source,
        });
        return;
      }

      const dedupKey = recordId ?? '__none__';
      const now = Date.now();
      if (
        lastNavigatedRef.current &&
        lastNavigatedRef.current.id === dedupKey &&
        now - lastNavigatedRef.current.at < 3000
      ) {
        console.info('[little-love] layout_skip_duplicate_nav', {
          gestureRecordId: recordId,
          source,
        });
        return;
      }
      lastNavigatedRef.current = { id: dedupKey, at: now };

      const dest = recordId
        ? `/little-love?received=${encodeURIComponent(recordId)}`
        : '/little-love';
      console.info('[little-love] layout_router_push', {
        gestureRecordId: recordId,
        source,
        fromPathname: pathname,
        dest,
      });
      router.push(dest as Parameters<typeof router.push>[0]);
    },
    [pathname, router],
  );

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
      return;
    }

    const handleSwMessage = (event: MessageEvent) => {
      const data = event.data as
        | { type?: string; gestureRecordId?: string | null; url?: string | null }
        | undefined;
      if (!data || data.type !== 'LITTLE_LOVE_NOTIFICATION_CLICK') {
        return;
      }

      const recordId =
        (typeof data.gestureRecordId === 'string' && data.gestureRecordId.trim().length > 0
          ? data.gestureRecordId.trim()
          : null) || extractReceivedGestureIdFromUrl(data.url);

      console.info('[little-love] layout_sw_message_received', {
        gestureRecordId: recordId,
        authStatus,
        coupleStatus,
        pathname,
      });

      if (isConfigured && (authStatus !== 'authenticated' || coupleStatus !== 'loaded')) {
        if (recordId) {
          pendingReceivedIdRef.current = recordId;
        }
        return;
      }

      if (!isConfigured || hasCouple) {
        navigateToReceivedGesture(recordId, 'sw_message');
      }
    };

    navigator.serviceWorker.addEventListener('message', handleSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', handleSwMessage);
    };
  }, [authStatus, coupleStatus, hasCouple, isConfigured, navigateToReceivedGesture, pathname]);

  useEffect(() => {
    if (
      pendingReceivedIdRef.current &&
      (!isConfigured || authStatus === 'authenticated') &&
      (!isConfigured || coupleStatus === 'loaded')
    ) {
      const pendingId = pendingReceivedIdRef.current;
      pendingReceivedIdRef.current = null;
      if (!isConfigured || hasCouple) {
        navigateToReceivedGesture(pendingId, 'post_auth_hydration');
      }
    }
  }, [authStatus, coupleStatus, hasCouple, isConfigured, navigateToReceivedGesture]);

  useEffect(() => {
    if (Platform.OS !== 'web') {
      return;
    }
    const authReady = !isConfigured || authStatus === 'authenticated';
    const coupleReady = !isConfigured || (coupleStatus === 'loaded' && hasCouple);
    if (!authReady || !coupleReady || pathname === '/little-love') {
      return;
    }

    const checkPendingClick = () => {
      void readPendingLittleLoveClick().then((pending) => {
        if (!pending) {
          return;
        }
        navigateToReceivedGesture(pending.gestureRecordId, 'pending_cache');
      });
    };

    checkPendingClick();

    const onVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        checkPendingClick();
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibilityChange);
    }
    const appSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        checkPendingClick();
      }
    });

    return () => {
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
      appSub.remove();
    };
  }, [authStatus, coupleStatus, hasCouple, isConfigured, navigateToReceivedGesture, pathname]);

  useEffect(() => {
    const target = resolveProtectedRoute({
      isSupabaseConfigured: isConfigured,
      authStatus,
      coupleStatus,
      hasCouple,
      pathname,
    });

    if (target && target !== pathname) {
      router.replace(target);
    }
  }, [authStatus, coupleStatus, hasCouple, isConfigured, pathname, router]);

  const showSessionLoader = isConfigured && authStatus === 'loading';
  const showSessionError = isConfigured && authStatus === 'error';

  return (
    <View style={styles.root}>
      <Stack
        screenOptions={{
          headerShown: false,
          animation: 'fade',
          contentStyle: { backgroundColor: colors.background.deepSpace },
        }}
      />
      {!showSessionLoader && !showSessionError && (!isConfigured || authStatus === 'authenticated') ? (
        <CompanionOverlay />
      ) : null}
      {!showSessionLoader && !showSessionError && (!isConfigured || authStatus === 'authenticated') ? (
        <BottomNavBar />
      ) : null}
      {showSessionLoader ? (
        <View style={styles.loadingOverlay} accessibilityLiveRegion="polite">
          <CelestialBackdrop />
          <ActivityIndicator size="large" color={colors.accent.starlight} />
          <Text style={styles.loadingText}>{t('auth.loadingSession')}</Text>
        </View>
      ) : null}
      {showSessionError ? (
        <View style={styles.loadingOverlay} accessibilityLiveRegion="polite">
          <CelestialBackdrop />
          <CelestialCard highlighted style={styles.errorCard}>
            <Text style={styles.errorTitle} accessibilityRole="header">
              {t('auth.sessionError.title')}
            </Text>
            <Text style={styles.loadingText}>
              {t(`auth.errors.${errorKey ?? 'unknown'}`)}
            </Text>
            <CelestialButton
              label={t('auth.sessionError.retry')}
              onPress={() => void retrySessionHydration()}
              variant="primary"
            />
          </CelestialCard>
        </View>
      ) : null}
    </View>
  );
}

export default function RootLayout() {
  useEffect(() => {
    let isMounted = true;

    async function prepare() {
      try {
        await hydrateLanguagePreference();
      } finally {
        if (isMounted) {
          await SplashScreen.hideAsync();
        }
      }
    }

    void prepare();

    return () => {
      isMounted = false;
    };
  }, []);

  return (
    <SafeAreaProvider>
      <I18nextProvider i18n={i18n}>
        <AmbientMusicProvider>
          <AuthProvider>
            <CoupleProvider>
              <CompanionProvider>
                <StatusBar style="light" />
                <AuthNavigationShell />
              </CompanionProvider>
            </CoupleProvider>
          </AuthProvider>
        </AmbientMusicProvider>
      </I18nextProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background.deepSpace,
  },
  loadingOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background.deepSpace,
    gap: spacing.md,
    paddingHorizontal: spacing.xl,
  },
  loadingText: {
    ...typography.body,
    color: colors.text.secondary,
    textAlign: 'center',
  },
  errorCard: {
    width: '100%',
    maxWidth: layout.maxContentWidth,
    gap: spacing.md,
  },
  errorTitle: {
    ...typography.cardTitle,
    color: colors.text.primary,
    textAlign: 'center',
  },
});
