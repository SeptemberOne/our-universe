import { Platform } from 'react-native';

export type PushCapabilityStatus =
  | 'supported'
  | 'ios_requires_home_screen'
  | 'unsupported';

export function isIosWebBrowser(): boolean {
  if (Platform.OS !== 'web' || typeof navigator === 'undefined') {
    return false;
  }
  const ua = navigator.userAgent || '';
  const isIPhoneOrIPad = /iPhone|iPad|iPod/i.test(ua);
  const isIPadOsDesktopUa =
    /Macintosh/i.test(ua) && typeof document !== 'undefined' && 'ontouchend' in document;
  return isIPhoneOrIPad || isIPadOsDesktopUa;
}

export function isStandalonePwa(): boolean {
  if (Platform.OS !== 'web' || typeof window === 'undefined') {
    return false;
  }
  const nav = window.navigator as Navigator & { standalone?: boolean };
  const displayStandalone =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;
  return Boolean(nav.standalone || displayStandalone);
}

export function getPushCapabilityStatus(): PushCapabilityStatus {
  if (Platform.OS !== 'web' || typeof window === 'undefined') {
    return 'unsupported';
  }
  if (isIosWebBrowser() && !isStandalonePwa()) {
    return 'ios_requires_home_screen';
  }
  const hasPush =
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window;
  return hasPush ? 'supported' : 'unsupported';
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function arrayBufferToBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export async function getCurrentPushSubscriptionEndpoint(): Promise<string | null> {
  if (getPushCapabilityStatus() !== 'supported') {
    return null;
  }
  try {
    const registration = await navigator.serviceWorker.ready;
    const sub = await registration.pushManager.getSubscription();
    return sub?.endpoint ?? null;
  } catch {
    return null;
  }
}

export async function subscribeBrowserToWebPush(vapidPublicKey: string): Promise<
  | {
      readonly ok: true;
      readonly endpoint: string;
      readonly p256dh: string;
      readonly auth: string;
      readonly userAgent: string;
    }
  | {
      readonly ok: false;
      readonly reason: 'unsupported' | 'permission_denied' | 'subscription_failed';
    }
> {
  if (getPushCapabilityStatus() !== 'supported') {
    return { ok: false, reason: 'unsupported' };
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return { ok: false, reason: 'permission_denied' };
  }

  try {
    const registration = await navigator.serviceWorker.ready;
    let subscription = await registration.pushManager.getSubscription();

    if (!subscription) {
      const keyBytes = urlBase64ToUint8Array(vapidPublicKey);
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: keyBytes.buffer as ArrayBuffer,
      });
    }

    const p256dhBuf = subscription.getKey('p256dh');
    const authBuf = subscription.getKey('auth');
    if (!p256dhBuf || !authBuf) {
      return { ok: false, reason: 'subscription_failed' };
    }

    return {
      ok: true,
      endpoint: subscription.endpoint,
      p256dh: arrayBufferToBase64Url(p256dhBuf),
      auth: arrayBufferToBase64Url(authBuf),
      userAgent: navigator.userAgent.slice(0, 240),
    };
  } catch {
    return { ok: false, reason: 'subscription_failed' };
  }
}

export async function unsubscribeBrowserFromWebPush(): Promise<string | null> {
  if (getPushCapabilityStatus() !== 'supported') {
    return null;
  }
  try {
    const registration = await navigator.serviceWorker.ready;
    const sub = await registration.pushManager.getSubscription();
    if (!sub) {
      return null;
    }
    const endpoint = sub.endpoint;
    await sub.unsubscribe();
    return endpoint;
  } catch {
    return null;
  }
}
