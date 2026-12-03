import AsyncStorage from '@react-native-async-storage/async-storage';

import { readCloudflareBackendConfig } from './config';

const SESSION_STORAGE_KEY = 'our_universe_cf_session_v1';

export interface CloudflareUser {
  readonly id: string;
  readonly email: string;
  readonly displayName: string;
  readonly preferredLanguage: 'en' | 'zh-CN';
}

export interface CloudflareSession {
  readonly accessToken: string;
  readonly refreshToken: string;
  readonly expiresAt: string;
  readonly user: CloudflareUser;
}

type SessionListener = (session: CloudflareSession | null) => void;
const sessionListeners = new Set<SessionListener>();
let inMemorySession: CloudflareSession | null = null;
let refreshPromise: Promise<CloudflareSession | null> | null = null;

function notifySessionListeners(session: CloudflareSession | null): void {
  for (const listener of sessionListeners) {
    try {
      listener(session);
    } catch {
      // Ignore listener errors on unmount.
    }
  }
}

export function subscribeCloudflareSession(listener: SessionListener): () => void {
  sessionListeners.add(listener);
  return () => {
    sessionListeners.delete(listener);
  };
}

export async function getStoredCloudflareSession(): Promise<CloudflareSession | null> {
  if (inMemorySession) {
    return inMemorySession;
  }
  try {
    const raw = await AsyncStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as CloudflareSession;
    if (!parsed?.accessToken || !parsed?.refreshToken || !parsed?.user?.id) {
      return null;
    }
    inMemorySession = parsed;
    return parsed;
  } catch {
    return null;
  }
}

export async function saveCloudflareSession(session: CloudflareSession | null): Promise<void> {
  inMemorySession = session;
  try {
    if (session) {
      await AsyncStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
    } else {
      await AsyncStorage.removeItem(SESSION_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors.
  }
  notifySessionListeners(session);
}

async function refreshCloudflareSession(): Promise<CloudflareSession | null> {
  if (refreshPromise) {
    return refreshPromise;
  }
  refreshPromise = (async () => {
    const current = await getStoredCloudflareSession();
    const { apiBaseUrl } = readCloudflareBackendConfig();
    if (!current?.refreshToken || !apiBaseUrl) {
      return null;
    }

    try {
      const res = await fetch(`${apiBaseUrl}/api/auth/refresh`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ refreshToken: current.refreshToken }),
      });
      if (!res.ok) {
        await saveCloudflareSession(null);
        return null;
      }
      const data = (await res.json()) as { accessToken?: string; refreshToken?: string };
      if (!data.accessToken || !data.refreshToken) {
        await saveCloudflareSession(null);
        return null;
      }
      const next: CloudflareSession = {
        ...current,
        accessToken: data.accessToken,
        refreshToken: data.refreshToken,
      };
      await saveCloudflareSession(next);
      return next;
    } catch {
      return null;
    }
  })();

  try {
    return await refreshPromise;
  } finally {
    refreshPromise = null;
  }
}

export interface CloudflareApiResponse<T> {
  readonly ok: boolean;
  readonly status: number;
  readonly data: T | null;
  readonly errorCode: string | null;
  readonly errorMessage: string | null;
}

export async function cloudflareApiRequest<T>(
  path: string,
  init: RequestInit = {},
  options?: { readonly skipAuth?: boolean },
): Promise<CloudflareApiResponse<T>> {
  const { apiBaseUrl } = readCloudflareBackendConfig();
  if (!apiBaseUrl) {
    return {
      ok: false,
      status: 0,
      data: null,
      errorCode: 'NOT_CONFIGURED',
      errorMessage: 'Cloudflare API URL is not configured.',
    };
  }

  const doFetch = async (accessToken: string | null): Promise<Response> => {
    const headers = new Headers(init.headers);
    if (accessToken && !options?.skipAuth) {
      headers.set('authorization', `Bearer ${accessToken}`);
    }
    return fetch(`${apiBaseUrl}${path}`, { ...init, headers });
  };

  let session = options?.skipAuth ? null : await getStoredCloudflareSession();
  let res = await doFetch(session?.accessToken ?? null);

  if (res.status === 401 && !options?.skipAuth && session?.refreshToken) {
    const refreshed = await refreshCloudflareSession();
    if (refreshed) {
      session = refreshed;
      res = await doFetch(refreshed.accessToken);
    }
  }

  let parsed: unknown = null;
  try {
    parsed = await res.json();
  } catch {
    parsed = null;
  }

  if (!res.ok) {
    const errObj =
      parsed && typeof parsed === 'object' && 'error' in parsed
        ? (parsed as { error?: { code?: string; message?: string } }).error
        : null;
    return {
      ok: false,
      status: res.status,
      data: null,
      errorCode: errObj?.code ?? null,
      errorMessage: errObj?.message ?? null,
    };
  }

  return {
    ok: true,
    status: res.status,
    data: parsed as T,
    errorCode: null,
    errorMessage: null,
  };
}
