import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

import { readCloudflareBackendConfig } from './config';

const SESSION_STORAGE_KEY = 'our_universe_cf_session_v1';
const IDB_NAME = 'our_universe_auth_db';
const IDB_STORE = 'sessions';
const IDB_KEY = 'current';
const ACCESS_TOKEN_REFRESH_SKEW_MS = 60_000;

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

export type RefreshSessionOutcome =
  | { readonly ok: true; readonly session: CloudflareSession }
  | { readonly ok: false; readonly reason: 'no_session' | 'revoked' | 'network' };

type SessionListener = (session: CloudflareSession | null) => void;
const sessionListeners = new Set<SessionListener>();
let inMemorySession: CloudflareSession | null = null;
let refreshOutcomePromise: Promise<RefreshSessionOutcome> | null = null;
let persistenceRequested = false;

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

function isValidSessionShape(parsed: unknown): parsed is CloudflareSession {
  if (!parsed || typeof parsed !== 'object') {
    return false;
  }
  const s = parsed as Partial<CloudflareSession>;
  return Boolean(s.accessToken && s.refreshToken && s.user?.id);
}

function requestPersistentWebStorage(): void {
  if (persistenceRequested || Platform.OS !== 'web' || typeof navigator === 'undefined') {
    return;
  }
  persistenceRequested = true;
  try {
    const storage = navigator.storage as { persist?: () => Promise<boolean> } | undefined;
    if (storage && typeof storage.persist === 'function') {
      void storage.persist().catch(() => undefined);
    }
  } catch {
    // Ignore unsupported storage.persist().
  }
}

function openSessionIdb(): Promise<IDBDatabase | null> {
  if (Platform.OS !== 'web' || typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readSessionFromIdb(): Promise<CloudflareSession | null> {
  const db = await openSessionIdb();
  if (!db) {
    return null;
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(IDB_KEY);
      req.onsuccess = () => {
        db.close();
        resolve(isValidSessionShape(req.result) ? req.result : null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

async function writeSessionToIdb(session: CloudflareSession | null): Promise<void> {
  const db = await openSessionIdb();
  if (!db) {
    return;
  }
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      if (session) {
        store.put(session, IDB_KEY);
      } else {
        store.delete(IDB_KEY);
      }
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

function decodeBase64UrlJson(segment: string): Record<string, unknown> | null {
  try {
    if (typeof atob !== 'function') {
      return null;
    }
    const padded =
      segment.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((segment.length + 3) % 4);
    const jsonText = atob(padded);
    const parsed = JSON.parse(jsonText) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function isAccessTokenExpiringSoon(
  accessToken: string,
  skewMs = ACCESS_TOKEN_REFRESH_SKEW_MS,
): boolean {
  const parts = accessToken.split('.');
  if (parts.length !== 3 || !parts[1]) {
    return true;
  }
  const payload = decodeBase64UrlJson(parts[1]);
  const exp = typeof payload?.exp === 'number' ? payload.exp : 0;
  if (!exp) {
    return true;
  }
  return exp * 1000 - Date.now() <= skewMs;
}

export async function getStoredCloudflareSession(): Promise<CloudflareSession | null> {
  if (inMemorySession) {
    return inMemorySession;
  }
  try {
    const raw = await AsyncStorage.getItem(SESSION_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (isValidSessionShape(parsed)) {
        inMemorySession = parsed;
        return parsed;
      }
    }
  } catch {
    // Fall through to IndexedDB backup on web.
  }

  const idbBackup = await readSessionFromIdb();
  if (idbBackup) {
    inMemorySession = idbBackup;
    try {
      await AsyncStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(idbBackup));
    } catch {
      // Ignore AsyncStorage re-seed errors.
    }
    console.info('[auth] session_restored_from_idb_backup');
    return idbBackup;
  }

  return null;
}

export async function saveCloudflareSession(session: CloudflareSession | null): Promise<void> {
  inMemorySession = session;
  if (session) {
    requestPersistentWebStorage();
  }
  try {
    if (session) {
      await AsyncStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
    } else {
      await AsyncStorage.removeItem(SESSION_STORAGE_KEY);
    }
  } catch {
    // Ignore AsyncStorage errors; IndexedDB mirror remains available on web.
  }
  await writeSessionToIdb(session);
  notifySessionListeners(session);
}

export async function refreshCloudflareSessionOutcome(): Promise<RefreshSessionOutcome> {
  if (refreshOutcomePromise) {
    return refreshOutcomePromise;
  }

  refreshOutcomePromise = (async (): Promise<RefreshSessionOutcome> => {
    const current = await getStoredCloudflareSession();
    const { apiBaseUrl } = readCloudflareBackendConfig();
    if (!current?.refreshToken || !apiBaseUrl) {
      return { ok: false, reason: 'no_session' };
    }

    console.info('[auth] refresh_started');

    try {
      const res = await fetch(`${apiBaseUrl}/api/auth/refresh`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ refreshToken: current.refreshToken }),
      });

      if (res.status === 401 || res.status === 403) {
        console.warn('[auth] session_revoked_or_expired', { status: res.status });
        await saveCloudflareSession(null);
        return { ok: false, reason: 'revoked' };
      }

      if (!res.ok) {
        console.warn('[auth] refresh_failed_network', { status: res.status });
        return { ok: false, reason: 'network' };
      }

      const data = (await res.json()) as {
        accessToken?: string;
        refreshToken?: string;
        expiresAt?: string;
      };
      if (!data.accessToken || !data.refreshToken) {
        console.warn('[auth] refresh_failed_network', { reason: 'incomplete_payload' });
        return { ok: false, reason: 'network' };
      }

      const next: CloudflareSession = {
        ...current,
        accessToken: data.accessToken,
        refreshToken: data.refreshToken,
        expiresAt: data.expiresAt || current.expiresAt,
      };
      await saveCloudflareSession(next);
      console.info('[auth] refresh_succeeded');
      return { ok: true, session: next };
    } catch (err) {
      console.warn('[auth] refresh_failed_network', {
        error: err instanceof Error ? err.message : String(err),
      });
      return { ok: false, reason: 'network' };
    }
  })();

  try {
    return await refreshOutcomePromise;
  } finally {
    refreshOutcomePromise = null;
  }
}

export async function ensureFreshCloudflareSession(): Promise<RefreshSessionOutcome> {
  const stored = await getStoredCloudflareSession();
  if (!stored) {
    return { ok: false, reason: 'no_session' };
  }
  if (!isAccessTokenExpiringSoon(stored.accessToken)) {
    return { ok: true, session: stored };
  }
  console.info('[auth] access_token_expired_or_expiring');
  return refreshCloudflareSessionOutcome();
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
  if (!options?.skipAuth && session && isAccessTokenExpiringSoon(session.accessToken)) {
    console.info('[auth] access_token_expired_or_expiring');
    const proactive = await refreshCloudflareSessionOutcome();
    if (proactive.ok) {
      session = proactive.session;
    } else if (proactive.reason === 'revoked') {
      return {
        ok: false,
        status: 401,
        data: null,
        errorCode: 'SESSION_REVOKED',
        errorMessage: 'Session is invalid or revoked.',
      };
    }
  }

  let res: Response;
  try {
    res = await doFetch(session?.accessToken ?? null);
  } catch {
    return {
      ok: false,
      status: 0,
      data: null,
      errorCode: 'NETWORK_ERROR',
      errorMessage: 'Network request failed.',
    };
  }

  if (res.status === 401 && !options?.skipAuth && session?.refreshToken) {
    const outcome = await refreshCloudflareSessionOutcome();
    if (outcome.ok) {
      session = outcome.session;
      try {
        res = await doFetch(outcome.session.accessToken);
      } catch {
        return {
          ok: false,
          status: 0,
          data: null,
          errorCode: 'NETWORK_ERROR',
          errorMessage: 'Network request failed.',
        };
      }
    } else if (outcome.reason === 'network') {
      return {
        ok: false,
        status: 0,
        data: null,
        errorCode: 'NETWORK_ERROR',
        errorMessage: 'Unable to refresh session while offline.',
      };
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
