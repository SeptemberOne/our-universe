import { Stack, usePathname, useRouter } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef } from 'react';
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
import { consumePendingLittleLoveClick } from '@/features/littleLove/pendingNotificationClick';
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
        typeof data.gestureRecordId === 'string' && data.gestureRecordId.trim().length > 0
          ? data.gestureRecordId.trim()
          : null;

      console.info('[little-love] sw_message_received', {
        gestureRecordId: recordId,
        authStatus,
        pathname,
      });

      if (!recordId) {
        router.push('/little-love' as Parameters<typeof router.push>[0]);
        return;
      }

      if (isConfigured && authStatus !== 'authenticated') {
        pendingReceivedIdRef.current = recordId;
        return;
      }

      router.push(
        `/little-love?received=${encodeURIComponent(recordId)}` as Parameters<typeof router.push>[0],
      );
    };

    navigator.serviceWorker.addEventListener('message', handleSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', handleSwMessage);
    };
  }, [authStatus, isConfigured, pathname, router]);

  useEffect(() => {
    if (
      pendingReceivedIdRef.current &&
      (!isConfigured || authStatus === 'authenticated') &&
      (!isConfigured || !coupleStatus || coupleStatus !== 'loading')
    ) {
      const pendingId = pendingReceivedIdRef.current;
      pendingReceivedIdRef.current = null;
      if (!isConfigured || hasCouple) {
        router.push(
          `/little-love?received=${encodeURIComponent(pendingId)}` as Parameters<typeof router.push>[0],
        );
      }
    }
  }, [authStatus, coupleStatus, hasCouple, isConfigured, router]);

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
      void consumePendingLittleLoveClick().then((pending) => {
        if (!pending) {
          return;
        }
        console.info('[little-love] layout_consumed_pending_click', {
          gestureRecordId: pending.gestureRecordId,
          pathname,
        });
        const dest = pending.gestureRecordId
          ? `/little-love?received=${encodeURIComponent(pending.gestureRecordId)}`
          : '/little-love';
        router.push(dest as Parameters<typeof router.push>[0]);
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
  }, [authStatus, coupleStatus, hasCouple, isConfigured, pathname, router]);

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
