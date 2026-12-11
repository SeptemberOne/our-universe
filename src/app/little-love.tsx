import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { type ComponentRef, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  AppState,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { CelestialButton } from '@/components/CelestialButton';
import { CelestialCard } from '@/components/CelestialCard';
import { HomeCelestialBackdrop } from '@/components/HomeCelestialBackdrop';
import { AmbientMusicButton } from '@/features/ambientMusic/AmbientMusicButton';
import { useAuth } from '@/features/auth/AuthContext';
import { useCompanionExclusionZone } from '@/features/companions/CompanionContext';
import { useCouple } from '@/features/couple/CoupleContext';
import {
  extractReceivedGestureIdFromUrl,
  getLittleLoveGestureById,
  LITTLE_LOVE_COOLDOWN_SECONDS,
  LITTLE_LOVE_GESTURES,
} from '@/features/littleLove/littleLoveLogic';
import {
  fetchLittleLoveGestureById,
  fetchLittleLoveHistory,
  fetchLittleLoveStatus,
  markLittleLoveViewed,
  registerPushSubscription,
  sendLittleLoveGesture,
  unregisterPushSubscription,
} from '@/features/littleLove/littleLoveService';
import {
  acknowledgePendingLittleLoveClick,
  readPendingLittleLoveClick,
} from '@/features/littleLove/pendingNotificationClick';
import { LittleLoveAnimation } from '@/features/littleLove/LittleLoveAnimation';
import {
  getCurrentPushSubscriptionEndpoint,
  getPushCapabilityStatus,
  subscribeBrowserToWebPush,
  unsubscribeBrowserFromWebPush,
  type PushCapabilityStatus,
} from '@/features/littleLove/pushRegistration';
import type {
  LittleLoveGestureDefinition,
  LittleLoveGestureId,
  LittleLoveGestureRecord,
  LittleLoveStatus,
} from '@/features/littleLove/types';
import { colors, layout, radius, spacing, typography } from '@/theme/tokens';

function makeClientRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `ll-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function formatGestureTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export default function LittleLoveScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const params = useLocalSearchParams<{ received?: string }>();
  const { width: viewportWidth } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { isConfigured, status: authStatus, user } = useAuth();
  const { snapshot: coupleSnapshot } = useCouple();

  const [isScreenFocused, setIsScreenFocused] = useState(true);
  const [loading, setLoading] = useState(true);
  const [statusData, setStatusData] = useState<LittleLoveStatus | null>(null);
  const [history, setHistory] = useState<readonly LittleLoveGestureRecord[]>([]);
  const [pushCapability, setPushCapability] = useState<PushCapabilityStatus>('unsupported');
  const [pushBusy, setPushBusy] = useState(false);
  const [pushFeedback, setPushFeedback] = useState<string | null>(null);

  const [sendingId, setSendingId] = useState<LittleLoveGestureId | null>(null);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const [sentConfirmation, setSentConfirmation] = useState<LittleLoveGestureDefinition | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);

  const [receivedSpotlight, setReceivedSpotlight] = useState<LittleLoveGestureRecord | null>(null);
  const [replySelectorOpen, setReplySelectorOpen] = useState(false);
  const [replySendingId, setReplySendingId] = useState<LittleLoveGestureId | null>(null);
  const [replyError, setReplyError] = useState<string | null>(null);
  const [receivedLoading, setReceivedLoading] = useState(false);
  const [receivedError, setReceivedError] = useState<{
    readonly gestureRecordId: string;
    readonly message: string;
  } | null>(null);
  const [replyTargetName, setReplyTargetName] = useState<string | null>(null);
  const [confirmationZone, setConfirmationZone] = useState<{
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  } | null>(null);

  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const confirmationCardRef = useRef<ComponentRef<typeof View>>(null);
  const gestureSectionYRef = useRef<number>(280);
  const handledReceivedParamRef = useRef<string | null>(null);
  const inFlightGestureFetchRef = useRef<string | null>(null);
  const inFlightLockRef = useRef(false);
  const isAuthReady = !isConfigured || authStatus === 'authenticated';

  useCompanionExclusionZone(
    'little-love-confirmation',
    sentConfirmation ? confirmationZone : null,
  );

  const measureConfirmationCard = useCallback(() => {
    const node = confirmationCardRef.current as unknown as {
      measureInWindow?: (cb: (x: number, y: number, w: number, h: number) => void) => void;
    } | null;
    node?.measureInWindow?.((x, y, width, height) => {
      if (width > 0 && height > 0) {
        setConfirmationZone({ x, y, width, height });
      }
    });
  }, []);

  const isNarrow = viewportWidth < 480;
  const gridColumns = viewportWidth >= 760 ? 3 : 2;

  const openReceivedGestureById = useCallback(
    async (recordId: string, forceReload = false) => {
      const cleanId = recordId.trim();
      if (!cleanId) {
        return;
      }
      if (!isAuthReady) {
        console.info('[little-love] open_received_deferred', {
          gestureRecordId: cleanId,
          authStatus,
        });
        return;
      }
      if (inFlightGestureFetchRef.current === cleanId) {
        return;
      }
      if (!forceReload && handledReceivedParamRef.current === cleanId) {
        return;
      }
      inFlightGestureFetchRef.current = cleanId;
      handledReceivedParamRef.current = cleanId;
      setReceivedLoading(true);
      setReceivedError(null);

      console.info('[little-love] fetch_received_gesture', {
        gestureRecordId: cleanId,
        authStatus,
      });

      const res = await fetchLittleLoveGestureById(cleanId);
      inFlightGestureFetchRef.current = null;
      setReceivedLoading(false);

      if (!res.ok) {
        handledReceivedParamRef.current = null;
        console.warn('[little-love] fetch_received_gesture_failed', {
          gestureRecordId: cleanId,
          errorKey: res.errorKey,
        });
        setReceivedError({
          gestureRecordId: cleanId,
          message: t(`littleLove.errors.${res.errorKey}`),
        });
        return;
      }

      const fetched = res.data.gesture;
      setReceivedSpotlight(fetched);
      console.info('[little-love] received_gesture_displayed', {
        gestureRecordId: fetched.id,
        gestureId: fetched.gestureId,
        isRecipient: res.data.isRecipient,
      });

      await acknowledgePendingLittleLoveClick(fetched.id);

      if ((res.data.isRecipient || fetched.recipientId === user?.id) && !fetched.viewedAt) {
        void markLittleLoveViewed(fetched.id).then((viewRes) => {
          if (viewRes.ok) {
            setHistory((prev) =>
              prev.map((item) =>
                item.id === fetched.id ? { ...item, viewedAt: viewRes.data.viewedAt } : item,
              ),
            );
          }
        });
      }
    },
    [authStatus, isAuthReady, t, user?.id],
  );

  const loadAll = useCallback(async () => {
    if (!isAuthReady) {
      return;
    }

    const pendingPromise = readPendingLittleLoveClick();
    const capability = getPushCapabilityStatus();
    const endpoint = await getCurrentPushSubscriptionEndpoint();
    setPushCapability(capability);

    const pendingClick = await pendingPromise;
    const paramId =
      pendingClick?.gestureRecordId ||
      (typeof params.received === 'string' && params.received.trim()) ||
      (Platform.OS === 'web' && typeof window !== 'undefined'
        ? extractReceivedGestureIdFromUrl(window.location.search)
        : null);

    if (paramId) {
      void openReceivedGestureById(paramId, Boolean(pendingClick?.gestureRecordId));
    } else if (pendingClick) {
      await acknowledgePendingLittleLoveClick(null);
    }

    const [statusRes, historyRes] = await Promise.all([
      fetchLittleLoveStatus(endpoint),
      fetchLittleLoveHistory(),
    ]);

    if (statusRes.ok) {
      setStatusData(statusRes.data);
      setCooldownSeconds(statusRes.data.cooldownRemainingSeconds);
    }
    if (historyRes.ok) {
      setHistory(historyRes.data.history);
    }
    setLoading(false);
  }, [isAuthReady, openReceivedGestureById, params.received]);

  useEffect(() => {
    const paramId = typeof params.received === 'string' ? params.received.trim() : '';
    if (!paramId || !isAuthReady) {
      return;
    }
    const timer = setTimeout(() => {
      void openReceivedGestureById(paramId, false);
    }, 0);
    return () => clearTimeout(timer);
  }, [isAuthReady, openReceivedGestureById, params.received]);

  useFocusEffect(
    useCallback(() => {
      setIsScreenFocused(true);
      if (isAuthReady) {
        void loadAll();
      }
      return () => {
        setIsScreenFocused(false);
      };
    }, [isAuthReady, loadAll]),
  );

  // Listen for Service Worker notificationclick postMessage (iOS standalone PWA foreground/background)
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
      return;
    }
    const onSwMessage = (event: MessageEvent) => {
      const data = event.data as
        | { type?: string; gestureRecordId?: string | null; url?: string | null }
        | undefined;
      if (!data || data.type !== 'LITTLE_LOVE_NOTIFICATION_CLICK') {
        return;
      }
      const nextId =
        (typeof data.gestureRecordId === 'string' && data.gestureRecordId.trim()) ||
        extractReceivedGestureIdFromUrl(data.url);
      console.info('[little-love] screen_sw_message_received', {
        gestureRecordId: nextId,
        isAuthReady,
      });
      if (nextId && isAuthReady) {
        void openReceivedGestureById(nextId, true);
        void fetchLittleLoveHistory().then((historyRes) => {
          if (historyRes.ok) {
            setHistory(historyRes.data.history);
          }
        });
      }
    };
    navigator.serviceWorker.addEventListener('message', onSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', onSwMessage);
    };
  }, [isAuthReady, openReceivedGestureById]);

  // Refresh when returning from background (AppState / visibilitychange on iOS PWA)
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && isAuthReady && isScreenFocused) {
        void loadAll();
      }
    });
    const onVisibilityChange = () => {
      if (
        Platform.OS === 'web' &&
        typeof document !== 'undefined' &&
        document.visibilityState === 'visible' &&
        isAuthReady &&
        isScreenFocused
      ) {
        void loadAll();
      }
    };
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibilityChange);
    }
    return () => {
      sub.remove();
      if (Platform.OS === 'web' && typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
    };
  }, [isAuthReady, isScreenFocused, loadAll]);

  // Cooldown ticker
  useEffect(() => {
    if (cooldownSeconds <= 0) {
      return;
    }
    const timer = setInterval(() => {
      setCooldownSeconds((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldownSeconds]);

  const handleBack = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  }, [router]);

  const handleEnablePush = useCallback(async () => {
    const vapidKey = statusData?.vapidPublicKey;
    if (pushBusy || !vapidKey) {
      return;
    }
    setPushBusy(true);
    setPushFeedback(null);

    const browserSub = await subscribeBrowserToWebPush(vapidKey);
    if (!browserSub.ok) {
      setPushBusy(false);
      if (browserSub.reason === 'permission_denied') {
        setPushFeedback(t('littleLove.push.permissionDenied'));
      } else if (browserSub.reason === 'unsupported') {
        setPushFeedback(t('littleLove.push.unsupported'));
      } else {
        setPushFeedback(t('littleLove.push.registrationFailed'));
      }
      return;
    }

    const saveRes = await registerPushSubscription({
      endpoint: browserSub.endpoint,
      p256dh: browserSub.p256dh,
      auth: browserSub.auth,
      userAgent: browserSub.userAgent,
    });

    setPushBusy(false);
    if (saveRes.ok) {
      setPushFeedback(t('littleLove.push.enabledSuccess'));
      await loadAll();
    } else {
      setPushFeedback(t('littleLove.push.registrationFailed'));
    }
  }, [loadAll, pushBusy, statusData, t]);

  const handleDisablePush = useCallback(async () => {
    if (pushBusy) {
      return;
    }
    setPushBusy(true);
    setPushFeedback(null);

    const endpoint = await unsubscribeBrowserFromWebPush();
    await unregisterPushSubscription(endpoint);
    setPushBusy(false);
    setPushFeedback(t('littleLove.push.disabledSuccess'));
    await loadAll();
  }, [loadAll, pushBusy, t]);

  const handleSendGesture = useCallback(
    async (gesture: LittleLoveGestureDefinition) => {
      if (inFlightLockRef.current || cooldownSeconds > 0) {
        return;
      }
      inFlightLockRef.current = true;
      setSendingId(gesture.id);
      setSendError(null);
      setSentConfirmation(gesture);
      setReplyTargetName(null);

      console.info('[little-love] send_gesture_submit', {
        gestureId: gesture.id,
        isReply: Boolean(replyTargetName),
      });

      const res = await sendLittleLoveGesture({
        gestureId: gesture.id,
        clientRequestId: makeClientRequestId(),
      });

      inFlightLockRef.current = false;
      setSendingId(null);

      if (!res.ok) {
        console.warn('[little-love] send_gesture_failed', {
          gestureId: gesture.id,
          errorKey: res.errorKey,
        });
        setSentConfirmation(null);
        if (res.errorKey === 'cooldownActive') {
          setCooldownSeconds(res.retryAfterSeconds ?? LITTLE_LOVE_COOLDOWN_SECONDS);
          setSendError(
            t('littleLove.errors.cooldownActive', {
              seconds: res.retryAfterSeconds ?? LITTLE_LOVE_COOLDOWN_SECONDS,
            }),
          );
        } else {
          setSendError(t(`littleLove.errors.${res.errorKey}`));
        }
        return;
      }

      console.info('[little-love] send_gesture_success', {
        gestureRecordId: res.data.gesture.id,
        pushAttempted: res.data.pushAttempted,
        pushDelivered: res.data.pushDelivered,
      });

      setCooldownSeconds(res.data.cooldownSeconds || LITTLE_LOVE_COOLDOWN_SECONDS);
      await loadAll();
    },
    [cooldownSeconds, loadAll, replyTargetName, t],
  );

  const handleOpenReceivedItem = useCallback(
    (item: LittleLoveGestureRecord) => {
      setReceivedSpotlight(item);
      if (item.recipientId === user?.id && !item.viewedAt) {
        void markLittleLoveViewed(item.id).then((res) => {
          if (res.ok) {
            setHistory((prev) =>
              prev.map((entry) =>
                entry.id === item.id ? { ...entry, viewedAt: res.data.viewedAt } : entry,
              ),
            );
          }
        });
      }
    },
    [user?.id],
  );

  const partnerName = useMemo(() => {
    if (statusData?.partnerDisplayName) {
      return statusData.partnerDisplayName;
    }
    const partnerMember = coupleSnapshot?.members.find((m) => m.userId !== user?.id);
    return partnerMember?.profile?.displayName ?? t('littleLove.partnerFallback');
  }, [coupleSnapshot?.members, statusData?.partnerDisplayName, t, user?.id]);

  const handleSendOneBack = useCallback(() => {
    console.info('[little-love] send_one_back_tapped', {
      gestureRecordId: receivedSpotlight?.id ?? null,
      cooldownSeconds,
    });
    setReplyError(null);
    setReplySelectorOpen(true);
  }, [cooldownSeconds, receivedSpotlight]);

  const handleCloseReceivedModal = useCallback(() => {
    setReplySelectorOpen(false);
    setReplyError(null);
    setReceivedSpotlight(null);
  }, []);

  const handleSendReplyGesture = useCallback(
    async (gesture: LittleLoveGestureDefinition) => {
      if (inFlightLockRef.current || cooldownSeconds > 0) {
        return;
      }
      inFlightLockRef.current = true;
      setReplySendingId(gesture.id);
      setReplyError(null);
      setSendError(null);

      console.info('[little-love] reply_gesture_submit', {
        replyToRecordId: receivedSpotlight?.id ?? null,
        selectedGestureId: gesture.id,
      });

      const res = await sendLittleLoveGesture({
        gestureId: gesture.id,
        clientRequestId: makeClientRequestId(),
      });

      inFlightLockRef.current = false;
      setReplySendingId(null);

      if (!res.ok) {
        console.warn('[little-love] reply_gesture_failed', {
          selectedGestureId: gesture.id,
          errorKey: res.errorKey,
          retryAfterSeconds: res.retryAfterSeconds ?? null,
        });
        if (res.errorKey === 'cooldownActive') {
          const secs = res.retryAfterSeconds ?? LITTLE_LOVE_COOLDOWN_SECONDS;
          setCooldownSeconds(secs);
          setReplyError(t('littleLove.errors.cooldownActive', { seconds: secs }));
        } else {
          setReplyError(t(`littleLove.errors.${res.errorKey}`));
        }
        return;
      }

      console.info('[little-love] reply_gesture_success', {
        gestureRecordId: res.data.gesture.id,
        pushStatus: res.data.pushStatus ?? null,
        pushDelivered: res.data.pushDelivered,
      });

      setCooldownSeconds(res.data.cooldownSeconds || LITTLE_LOVE_COOLDOWN_SECONDS);
      setReplySelectorOpen(false);
      setReplyError(null);
      setReceivedSpotlight(null);
      setReplyTargetName(null);
      setSentConfirmation(gesture);
      await loadAll();
    },
    [cooldownSeconds, loadAll, receivedSpotlight?.id, t],
  );

  const isDeviceSubscribed = Boolean(statusData?.hasCurrentDeviceSubscribed);
  const spotlightGesture = receivedSpotlight
    ? getLittleLoveGestureById(receivedSpotlight.gestureId)
    : null;

  return (
    <View style={styles.root}>
      <HomeCelestialBackdrop />
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={[
            styles.scrollContent,
            isNarrow && styles.scrollContentNarrow,
            { paddingBottom: layout.bottomNavClearance + insets.bottom + spacing.md },
          ]}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.innerColumn}>
            {/* Top Navigation Bar */}
            <View style={styles.topBar}>
              <Pressable
                onPress={handleBack}
                accessibilityRole="button"
                accessibilityLabel={t('littleLove.backAccessibility')}
                style={({ pressed }) => [styles.pillButton, pressed && styles.pressed]}
              >
                <Text style={styles.pillButtonText}>← {t('littleLove.backLabel')}</Text>
              </Pressable>

              <View style={styles.topRight}>
                <AmbientMusicButton />
                <Pressable
                  onPress={() => void loadAll()}
                  accessibilityRole="button"
                  style={({ pressed }) => [styles.pillButton, pressed && styles.pressed]}
                >
                  <Text style={styles.pillButtonText}>↻</Text>
                </Pressable>
              </View>
            </View>

            {/* Hero Quote */}
            <View style={styles.hero}>
              <Text style={styles.heroBadge}>✦ {t('littleLove.badge')} ✦</Text>
              <Text style={styles.heroTitle} accessibilityRole="header">
                {t('littleLove.title')}
              </Text>
              <Text style={styles.heroQuote}>
                “{t('littleLove.quote')}”
              </Text>
            </View>

            {/* Sender Confirmation + Custom Animation Banner */}
            {sentConfirmation ? (
              <View
                ref={confirmationCardRef}
                onLayout={measureConfirmationCard}
                style={styles.confirmationWrapper}
              >
                <CelestialCard highlighted style={styles.confirmationCard}>
                  <View style={styles.confirmationAnimationBox}>
                    <LittleLoveAnimation
                      gestureId={sentConfirmation.id}
                      size={112}
                      isActive={isScreenFocused}
                    />
                  </View>
                  <View style={styles.confirmationTextBlock}>
                    <Text style={styles.confirmationTitle}>
                      {t('littleLove.confirmationBanner')}
                    </Text>
                    <Text style={styles.confirmationSub}>
                      {sentConfirmation.name} · {t('littleLove.toPartner', { name: partnerName })}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => {
                      setSentConfirmation(null);
                      setConfirmationZone(null);
                    }}
                    accessibilityRole="button"
                    style={({ pressed }) => [styles.dismissPill, pressed && styles.pressed]}
                  >
                    <Text style={styles.dismissPillText}>{t('littleLove.dismiss')}</Text>
                  </Pressable>
                </CelestialCard>
              </View>
            ) : null}

            {/* Push Notification Setup Card */}
            <CelestialCard style={styles.pushCard}>
              <View style={styles.pushHeaderRow}>
                <View style={styles.pushTitleWrap}>
                  <Text style={styles.pushTitle}>{t('littleLove.push.title')}</Text>
                  <Text style={styles.pushBody}>
                    {pushCapability === 'ios_requires_home_screen'
                      ? t('littleLove.push.iosHomeScreenRequired')
                      : pushCapability === 'unsupported'
                        ? t('littleLove.push.unsupported')
                        : isDeviceSubscribed
                          ? t('littleLove.push.enabledBody', {
                              count: statusData?.subscriptionCount ?? 1,
                            })
                          : t('littleLove.push.disabledBody')}
                  </Text>
                </View>

                {pushCapability === 'supported' && statusData?.pushConfigured ? (
                  <Pressable
                    onPress={() => void (isDeviceSubscribed ? handleDisablePush() : handleEnablePush())}
                    disabled={pushBusy}
                    accessibilityRole="button"
                    style={({ pressed }) => [
                      styles.pushActionPill,
                      isDeviceSubscribed && styles.pushActionPillActive,
                      pressed && styles.pressed,
                    ]}
                  >
                    {pushBusy ? (
                      <ActivityIndicator size="small" color={colors.accent.starlight} />
                    ) : (
                      <Text
                        style={[
                          styles.pushActionText,
                          isDeviceSubscribed && styles.pushActionTextActive,
                        ]}
                      >
                        {isDeviceSubscribed
                          ? t('littleLove.push.disableButton')
                          : t('littleLove.push.enableButton')}
                      </Text>
                    )}
                  </Pressable>
                ) : null}
              </View>

              {pushFeedback ? <Text style={styles.pushFeedback}>{pushFeedback}</Text> : null}
            </CelestialCard>

            {/* Loading or Error while opening a received notification */}
            {receivedLoading ? (
              <CelestialCard style={styles.receivedStatusCard}>
                <ActivityIndicator size="small" color={colors.accent.starlight} />
                <Text style={styles.receivedStatusText}>{t('littleLove.received.loading')}</Text>
              </CelestialCard>
            ) : null}

            {receivedError ? (
              <CelestialCard style={styles.receivedErrorCard}>
                <Text style={styles.errorText}>{receivedError.message}</Text>
                <View style={styles.receivedErrorActions}>
                  <Pressable
                    onPress={() => void openReceivedGestureById(receivedError.gestureRecordId, true)}
                    accessibilityRole="button"
                    style={({ pressed }) => [styles.dismissPill, pressed && styles.pressed]}
                  >
                    <Text style={styles.dismissPillText}>{t('littleLove.received.retry')}</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => setReceivedError(null)}
                    accessibilityRole="button"
                    style={({ pressed }) => [styles.dismissPill, pressed && styles.pressed]}
                  >
                    <Text style={styles.dismissPillText}>{t('littleLove.dismiss')}</Text>
                  </Pressable>
                </View>
              </CelestialCard>
            ) : null}

            {/* Partner Missing Notice or Cooldown Status */}
            {statusData && !statusData.hasPartner ? (
              <CelestialCard style={styles.noticeCard}>
                <Text style={styles.noticeText}>{t('littleLove.errors.partnerRequired')}</Text>
                <CelestialButton
                  label={t('littleLove.openCoupleSpace')}
                  onPress={() => router.push('/couple')}
                  variant="secondary"
                />
              </CelestialCard>
            ) : null}

            {cooldownSeconds > 0 ? (
              <View style={styles.cooldownBanner}>
                <Text style={styles.cooldownText}>
                  ✦ {t('littleLove.cooldownStatus', { seconds: cooldownSeconds })}
                </Text>
              </View>
            ) : null}

            {sendError ? (
              <View style={styles.errorBanner}>
                <Text style={styles.errorText}>{sendError}</Text>
              </View>
            ) : null}

            {/* 10 Gestures Grid */}
            <View
              onLayout={(e) => {
                gestureSectionYRef.current = e.nativeEvent.layout.y;
              }}
            >
              {replyTargetName ? (
                <View style={styles.replyBanner}>
                  <Text style={styles.replyBannerText}>
                    💞 {t('littleLove.received.replyPrompt', { name: replyTargetName })}
                  </Text>
                  {cooldownSeconds > 0 ? (
                    <Text style={styles.replyCooldownText}>
                      {t('littleLove.received.replyCooldownHint', { seconds: cooldownSeconds })}
                    </Text>
                  ) : null}
                </View>
              ) : null}

              <Text style={styles.sectionTitle} accessibilityRole="header">
                {t('littleLove.sendSectionTitle', { name: partnerName })}
              </Text>
            </View>

            <View style={styles.gestureGrid}>
              {LITTLE_LOVE_GESTURES.map((gesture) => {
                const isSendingThis = sendingId === gesture.id;
                const disabled =
                  Boolean(sendingId) ||
                  cooldownSeconds > 0 ||
                  Boolean(statusData && !statusData.hasPartner);

                return (
                  <Pressable
                    key={gesture.id}
                    onPress={() => void handleSendGesture(gesture)}
                    disabled={disabled}
                    accessibilityRole="button"
                    accessibilityLabel={`${t(`littleLove.gestures.${gesture.id}.name`)}. ${t(`littleLove.gestures.${gesture.id}.message`)}`}
                    style={({ pressed }) => [
                      styles.gestureCard,
                      gridColumns === 3 ? styles.gestureCardThreeCol : styles.gestureCardTwoCol,
                      {
                        borderColor: gesture.accentColor,
                        backgroundColor: gesture.surfaceTint,
                      },
                      disabled && styles.gestureCardDisabled,
                      pressed && !disabled && styles.pressed,
                    ]}
                  >
                    <View
                      style={[
                        styles.emojiOrbit,
                        {
                          borderColor: gesture.accentColor,
                          backgroundColor: gesture.glowColor,
                        },
                      ]}
                    >
                      <Text style={styles.gestureEmoji}>{gesture.emoji}</Text>
                    </View>

                    <Text style={styles.gestureName} numberOfLines={2}>
                      {t(`littleLove.gestures.${gesture.id}.name`)}
                    </Text>

                    <Text style={styles.gestureMessage} numberOfLines={3}>
                      {t(`littleLove.gestures.${gesture.id}.message`)}
                    </Text>

                    <View style={[styles.sendChip, { borderColor: gesture.accentColor }]}>
                      {isSendingThis ? (
                        <ActivityIndicator size="small" color={gesture.accentColor} />
                      ) : (
                        <Text style={[styles.sendChipText, { color: gesture.accentColor }]}>
                          {cooldownSeconds > 0
                            ? `${cooldownSeconds}s`
                            : t('littleLove.sendButton')}
                        </Text>
                      )}
                    </View>
                  </Pressable>
                );
              })}
            </View>

            {/* Recent Gestures History */}
            <View style={styles.historySection}>
              <Text style={styles.sectionTitle} accessibilityRole="header">
                {t('littleLove.history.title')}
              </Text>

              {loading ? (
                <ActivityIndicator size="small" color={colors.accent.starlight} />
              ) : history.length === 0 ? (
                <CelestialCard style={styles.historyEmptyCard}>
                  <Text style={styles.historyEmptyText}>{t('littleLove.history.empty')}</Text>
                </CelestialCard>
              ) : (
                <View style={styles.historyList}>
                  {history.slice(0, 12).map((item) => {
                    const gesture = getLittleLoveGestureById(item.gestureId);
                    if (!gesture) {
                      return null;
                    }
                    const isIncoming = item.recipientId === user?.id;
                    const senderLabel = isIncoming
                      ? item.senderName || partnerName
                      : t('littleLove.history.you');

                    return (
                      <Pressable
                        key={item.id}
                        onPress={() => {
                          if (isIncoming) {
                            handleOpenReceivedItem(item);
                          }
                        }}
                        accessibilityRole={isIncoming ? 'button' : 'none'}
                        style={({ pressed }) => [
                          styles.historyRow,
                          isIncoming && !item.viewedAt && styles.historyRowUnread,
                          pressed && isIncoming && styles.pressed,
                        ]}
                      >
                        <Text style={styles.historyEmoji}>{gesture.emoji}</Text>
                        <View style={styles.historyInfo}>
                          <Text style={styles.historyTitle}>
                            {senderLabel} · {t(`littleLove.gestures.${gesture.id}.name`)}
                          </Text>
                          <Text style={styles.historyMeta}>
                            {formatGestureTime(item.createdAt)}
                            {item.viewedAt
                              ? ` · ${t('littleLove.history.viewed')}`
                              : isIncoming
                                ? ` · ${t('littleLove.history.tapToOpen')}`
                                : ''}
                          </Text>
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              )}
            </View>
          </View>
        </ScrollView>
      </SafeAreaView>

      {/* Received Gesture Celebration & Reply Selector Modal */}
      <Modal
        visible={Boolean(receivedSpotlight && spotlightGesture)}
        transparent
        animationType="fade"
        onRequestClose={handleCloseReceivedModal}
      >
        <View style={styles.modalBackdrop}>
          <CelestialCard
            highlighted
            style={[styles.modalCard, replySelectorOpen && styles.replyModalCard]}
          >
            {spotlightGesture && receivedSpotlight ? (
              replySelectorOpen ? (
                <>
                  <View style={styles.replyModalHeader}>
                    <Pressable
                      onPress={() => {
                        setReplySelectorOpen(false);
                        setReplyError(null);
                      }}
                      accessibilityRole="button"
                      style={({ pressed }) => [styles.dismissPill, pressed && styles.pressed]}
                    >
                      <Text style={styles.dismissPillText}>
                        {t('littleLove.received.backToReceived')}
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={handleCloseReceivedModal}
                      accessibilityRole="button"
                      style={({ pressed }) => [styles.dismissPill, pressed && styles.pressed]}
                    >
                      <Text style={styles.dismissPillText}>{t('littleLove.dismiss')}</Text>
                    </Pressable>
                  </View>

                  <Text style={styles.modalFrom}>
                    {t('littleLove.received.replyingHeader', {
                      name: receivedSpotlight.senderName || partnerName,
                    })}{' '}
                    · {spotlightGesture.emoji} {t(`littleLove.gestures.${spotlightGesture.id}.name`)}
                  </Text>

                  <Text style={styles.replyModalPrompt}>
                    {t('littleLove.received.replyPrompt', {
                      name: receivedSpotlight.senderName || partnerName,
                    })}
                  </Text>

                  {cooldownSeconds > 0 ? (
                    <View style={styles.replyModalBanner}>
                      <Text style={styles.replyCooldownText}>
                        ✦ {t('littleLove.received.replyCooldownHint', { seconds: cooldownSeconds })}
                      </Text>
                    </View>
                  ) : null}

                  {replyError ? (
                    <View style={styles.errorBanner}>
                      <Text style={styles.errorText}>{replyError}</Text>
                    </View>
                  ) : null}

                  <ScrollView
                    style={styles.replyModalScroll}
                    contentContainerStyle={styles.replyModalGrid}
                    showsVerticalScrollIndicator={false}
                  >
                    {LITTLE_LOVE_GESTURES.map((gesture) => {
                      const isSendingReply = replySendingId === gesture.id;
                      const replyDisabled = Boolean(replySendingId) || cooldownSeconds > 0;
                      return (
                        <Pressable
                          key={gesture.id}
                          onPress={() => void handleSendReplyGesture(gesture)}
                          disabled={replyDisabled}
                          accessibilityRole="button"
                          accessibilityLabel={`${t(`littleLove.gestures.${gesture.id}.name`)}. ${t(`littleLove.gestures.${gesture.id}.message`)}`}
                          style={({ pressed }) => [
                            styles.replyGestureTile,
                            {
                              borderColor: gesture.accentColor,
                              backgroundColor: gesture.surfaceTint,
                            },
                            replyDisabled && styles.gestureCardDisabled,
                            pressed && !replyDisabled && styles.pressed,
                          ]}
                        >
                          <Text style={styles.replyTileEmoji}>{gesture.emoji}</Text>
                          <Text style={styles.replyTileName} numberOfLines={2}>
                            {t(`littleLove.gestures.${gesture.id}.name`)}
                          </Text>
                          {isSendingReply ? (
                            <ActivityIndicator size="small" color={gesture.accentColor} />
                          ) : (
                            <Text style={[styles.sendChipText, { color: gesture.accentColor }]}>
                              {cooldownSeconds > 0
                                ? `${cooldownSeconds}s`
                                : t('littleLove.sendButton')}
                            </Text>
                          )}
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                </>
              ) : (
                <>
                  <Text style={styles.modalFrom}>
                    {t('littleLove.received.from', {
                      name: receivedSpotlight.senderName || partnerName,
                    })}
                  </Text>

                  <LittleLoveAnimation
                    gestureId={spotlightGesture.id}
                    size={150}
                    isActive={Boolean(receivedSpotlight)}
                  />

                  <Text style={styles.modalTitle}>
                    {spotlightGesture.emoji} {t(`littleLove.gestures.${spotlightGesture.id}.name`)}
                  </Text>

                  <Text style={styles.modalMessage}>
                    “{t(`littleLove.gestures.${spotlightGesture.id}.message`)}”
                  </Text>

                  <View style={styles.modalActions}>
                    <CelestialButton
                      label={t('littleLove.received.sendOneBack')}
                      onPress={handleSendOneBack}
                      variant="primary"
                    />
                    <CelestialButton
                      label={t('littleLove.dismiss')}
                      onPress={handleCloseReceivedModal}
                      variant="subtle"
                    />
                  </View>
                </>
              )
            ) : null}
          </CelestialCard>
        </View>
      </Modal>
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
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: layout.bottomNavClearance,
    alignItems: 'center',
  },
  scrollContentNarrow: {
    paddingHorizontal: spacing.md,
  },
  innerColumn: {
    width: '100%',
    maxWidth: layout.maxContentWidth,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  topRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  pillButton: {
    minHeight: 38,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: colors.surface.pill,
    borderWidth: 1,
    borderColor: colors.border.subtle,
    justifyContent: 'center',
    alignItems: 'center',
  },
  pillButtonText: {
    ...typography.caption,
    color: colors.text.primary,
    fontWeight: '600',
  },
  hero: {
    alignItems: 'center',
    marginBottom: spacing.lg,
    paddingHorizontal: spacing.sm,
  },
  heroBadge: {
    ...typography.caption,
    color: colors.accent.starlight,
    letterSpacing: 1.4,
    textTransform: 'uppercase',
    marginBottom: 4,
  },
  heroTitle: {
    ...typography.heroTitle,
    fontSize: 28,
    lineHeight: 34,
    color: colors.text.primary,
    textAlign: 'center',
    marginBottom: 6,
  },
  heroQuote: {
    ...typography.body,
    color: colors.text.secondary,
    fontStyle: 'italic',
    textAlign: 'center',
    maxWidth: 360,
  },
  confirmationWrapper: {
    marginBottom: spacing.lg,
  },
  confirmationCard: {
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.md,
  },
  confirmationAnimationBox: {
    width: 124,
    height: 124,
    borderRadius: 62,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    backgroundColor: 'rgba(12, 18, 42, 0.45)',
  },
  confirmationTextBlock: {
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.xs,
  },
  confirmationTitle: {
    ...typography.cardTitle,
    color: colors.accent.starlight,
    textAlign: 'center',
  },
  confirmationSub: {
    ...typography.caption,
    color: colors.text.secondary,
    textAlign: 'center',
  },
  dismissPill: {
    marginTop: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: 5,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border.subtle,
  },
  dismissPillText: {
    ...typography.caption,
    color: colors.text.secondary,
  },
  pushCard: {
    marginBottom: spacing.md,
    gap: spacing.xs,
  },
  pushHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  pushTitleWrap: {
    flex: 1,
    gap: 3,
  },
  pushTitle: {
    ...typography.body,
    color: colors.text.primary,
    fontWeight: '600',
  },
  pushBody: {
    ...typography.caption,
    color: colors.text.secondary,
    lineHeight: 17,
  },
  pushActionPill: {
    minHeight: 36,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(247, 208, 138, 0.16)',
    borderWidth: 1,
    borderColor: colors.accent.starlight,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  pushActionPillActive: {
    backgroundColor: 'rgba(110, 231, 183, 0.14)',
    borderColor: '#6EE7B7',
  },
  pushActionText: {
    ...typography.caption,
    color: colors.accent.starlight,
    fontWeight: '700',
  },
  pushActionTextActive: {
    color: '#6EE7B7',
  },
  pushFeedback: {
    ...typography.caption,
    color: colors.accent.starlight,
  },
  noticeCard: {
    marginBottom: spacing.md,
    gap: spacing.sm,
  },
  noticeText: {
    ...typography.body,
    color: colors.text.secondary,
  },
  cooldownBanner: {
    paddingVertical: 8,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(247, 208, 138, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(247, 208, 138, 0.36)',
    alignSelf: 'center',
    marginBottom: spacing.md,
  },
  cooldownText: {
    ...typography.caption,
    color: colors.accent.starlight,
    fontWeight: '600',
  },
  errorBanner: {
    padding: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: 'rgba(239, 68, 68, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.45)',
    marginBottom: spacing.md,
  },
  errorText: {
    ...typography.caption,
    color: '#FCA5A5',
    textAlign: 'center',
  },
  receivedStatusCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  receivedStatusText: {
    ...typography.caption,
    color: colors.accent.starlight,
  },
  receivedErrorCard: {
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.md,
    borderColor: 'rgba(239, 68, 68, 0.45)',
  },
  receivedErrorActions: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  replyBanner: {
    padding: spacing.sm + 2,
    borderRadius: radius.md,
    backgroundColor: 'rgba(232, 121, 249, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(232, 121, 249, 0.45)',
    marginBottom: spacing.sm,
    gap: 4,
  },
  replyBannerText: {
    ...typography.body,
    fontSize: 13.5,
    color: colors.text.primary,
    fontWeight: '600',
    textAlign: 'center',
  },
  replyCooldownText: {
    ...typography.caption,
    color: colors.accent.starlight,
    textAlign: 'center',
  },
  sectionTitle: {
    ...typography.cardTitle,
    color: colors.text.primary,
    marginBottom: spacing.sm,
  },
  gestureGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginBottom: spacing.xl,
  },
  gestureCard: {
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: spacing.md,
    alignItems: 'center',
    gap: 6,
  },
  gestureCardTwoCol: {
    width: '48.5%',
  },
  gestureCardThreeCol: {
    width: '32%',
  },
  gestureCardDisabled: {
    opacity: 0.6,
  },
  emojiOrbit: {
    width: 50,
    height: 50,
    borderRadius: 25,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  gestureEmoji: {
    fontSize: 24,
  },
  gestureName: {
    ...typography.body,
    fontSize: 14.5,
    color: colors.text.primary,
    fontWeight: '700',
    textAlign: 'center',
  },
  gestureMessage: {
    ...typography.caption,
    fontSize: 11.5,
    color: colors.text.secondary,
    textAlign: 'center',
    lineHeight: 16,
    minHeight: 32,
  },
  sendChip: {
    marginTop: 4,
    paddingHorizontal: spacing.md,
    paddingVertical: 5,
    borderRadius: radius.pill,
    borderWidth: 1,
    backgroundColor: 'rgba(7, 11, 26, 0.55)',
    minWidth: 74,
    alignItems: 'center',
  },
  sendChipText: {
    ...typography.caption,
    fontSize: 11.5,
    fontWeight: '700',
  },
  historySection: {
    gap: spacing.xs,
  },
  historyEmptyCard: {
    alignItems: 'center',
    paddingVertical: spacing.md,
  },
  historyEmptyText: {
    ...typography.caption,
    color: colors.text.secondary,
    textAlign: 'center',
  },
  historyList: {
    gap: spacing.xs,
  },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.sm + 2,
    borderRadius: radius.md,
    backgroundColor: 'rgba(13, 18, 42, 0.68)',
    borderWidth: 1,
    borderColor: colors.border.subtle,
  },
  historyRowUnread: {
    borderColor: colors.accent.starlight,
    backgroundColor: 'rgba(247, 208, 138, 0.10)',
  },
  historyEmoji: {
    fontSize: 22,
  },
  historyInfo: {
    flex: 1,
    gap: 2,
  },
  historyTitle: {
    ...typography.body,
    fontSize: 13.5,
    color: colors.text.primary,
    fontWeight: '600',
  },
  historyMeta: {
    ...typography.caption,
    color: colors.text.muted,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(5, 8, 20, 0.84)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  modalCard: {
    width: '100%',
    maxWidth: 380,
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.xl,
  },
  modalFrom: {
    ...typography.caption,
    color: colors.accent.starlight,
    textTransform: 'uppercase',
    letterSpacing: 1.2,
  },
  modalTitle: {
    ...typography.screenTitle,
    fontSize: 22,
    color: colors.text.primary,
    textAlign: 'center',
  },
  modalMessage: {
    ...typography.body,
    color: colors.text.secondary,
    fontStyle: 'italic',
    textAlign: 'center',
    marginBottom: spacing.sm,
  },
  modalActions: {
    width: '100%',
    gap: spacing.sm,
  },
  replyModalCard: {
    maxWidth: 440,
    maxHeight: '86%',
    padding: spacing.lg,
  },
  replyModalHeader: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  replyModalPrompt: {
    ...typography.body,
    fontSize: 14,
    color: colors.text.primary,
    fontWeight: '600',
    textAlign: 'center',
  },
  replyModalBanner: {
    paddingVertical: 6,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(247, 208, 138, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(247, 208, 138, 0.4)',
  },
  replyModalScroll: {
    width: '100%',
    maxHeight: 380,
  },
  replyModalGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: spacing.xs + 2,
    paddingBottom: spacing.sm,
  },
  replyGestureTile: {
    width: '48.5%',
    borderRadius: radius.md,
    borderWidth: 1,
    padding: spacing.sm + 2,
    alignItems: 'center',
    gap: 4,
  },
  replyTileEmoji: {
    fontSize: 24,
  },
  replyTileName: {
    ...typography.caption,
    color: colors.text.primary,
    fontWeight: '700',
    textAlign: 'center',
  },
  pressed: {
    opacity: 0.84,
    transform: [{ scale: 0.98 }],
  },
});
