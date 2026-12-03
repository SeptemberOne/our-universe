import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { useAuth } from '@/features/auth/AuthContext';
import type { CoupleLoadStatus } from '@/features/auth/routeGuard';
import { useCouple } from '@/features/couple/CoupleContext';
import { createScopedRequestTracker } from '@/features/couple/coupleStateGuard';
import { listCouplePhotos, subscribeCouplePhotoChanges } from '@/features/photos/photoService';
import type { PhotoErrorKey, PhotoLibraryItem } from '@/features/photos/types';
import { cloudflareApiRequest } from '@/lib/cloudflare/client';
import { isCloudflareBackendEnabled } from '@/lib/cloudflare/config';
import { getSupabaseClient } from '@/lib/supabase';

import {
  applyRefreshedSignedUrls,
  mergeSyncedPhotos,
  sortPhotosForAlbum,
} from './albumLayout';

export type AlbumSyncState = 'idle' | 'syncing' | 'live' | 'reconnecting';

const SIGNED_URL_REFRESH_MS = 3_300_000; // Refresh before 3600s Supabase signed-URL expiry.
const REALTIME_DEBOUNCE_MS = 280;

interface ScopedAlbumState {
  readonly scopeKey: string;
  readonly status: CoupleLoadStatus;
  readonly photos: readonly PhotoLibraryItem[];
  readonly errorKey: PhotoErrorKey | null;
}

function isPayloadRelevantToCouple(
  payload: { readonly new?: Record<string, unknown>; readonly old?: Record<string, unknown> },
  coupleFolderPrefix: string,
): boolean {
  const newName = typeof payload.new?.name === 'string' ? payload.new.name.toLowerCase() : null;
  const oldName = typeof payload.old?.name === 'string' ? payload.old.name.toLowerCase() : null;
  if (!newName && !oldName) {
    // Delete payloads without REPLICA IDENTITY FULL only carry id/old; resync safely.
    return true;
  }
  return (
    Boolean(newName?.startsWith(coupleFolderPrefix)) ||
    Boolean(oldName?.startsWith(coupleFolderPrefix))
  );
}

/**
 * Synchronizes Our Memories automatically with the couple's private Photo Library:
 * - Loads all existing photos across pages cleanly
 * - Subscribes to Supabase Realtime storage object changes + in-app upload/delete signals
 * - Refreshes expiring signed URLs automatically without resetting current page
 * - Surfaces loading, empty, error, and reconnecting states gracefully
 */
export function useOurMemoriesAlbum() {
  const { isConfigured, status: authStatus, user, sessionGeneration } = useAuth();
  const { snapshot } = useCouple();
  const coupleId = snapshot?.couple?.id ?? null;

  const activeScopeKey =
    isConfigured && authStatus === 'authenticated' && user?.id && coupleId
      ? `${user.id}:${sessionGeneration}:${coupleId}`
      : null;

  const [scopedState, setScopedState] = useState<ScopedAlbumState | null>(null);
  const [syncState, setSyncState] = useState<AlbumSyncState>('idle');

  const trackerRef = useRef(createScopedRequestTracker());
  const inFlightSyncRef = useRef<Promise<void> | null>(null);
  const lastSignedRefreshAtRef = useRef<number>(0);

  const syncAlbum = useCallback(
    async (
      targetCoupleId: string,
      scopeKey: string,
      mode: 'initial' | 'incremental' | 'urls_only',
    ) => {
      if (inFlightSyncRef.current && mode !== 'initial') {
        return inFlightSyncRef.current;
      }

      const token = trackerRef.current.beginRequest(scopeKey);
      if (!token) {
        return;
      }

      if (mode === 'initial') {
        setScopedState((prev) => ({
          scopeKey,
          status: 'loading',
          photos: prev?.scopeKey === scopeKey ? prev.photos : [],
          errorKey: null,
        }));
      }

      setSyncState((prev) => (prev === 'reconnecting' ? 'reconnecting' : 'syncing'));

      const work = (async () => {
        const result = await listCouplePhotos(targetCoupleId, {
          forceRefresh: mode === 'incremental',
        });
        if (!trackerRef.current.isCurrent(token)) {
          return;
        }

        if (result.ok) {
          lastSignedRefreshAtRef.current = Date.now();
          setScopedState((prev) => {
            const prevPhotos = prev?.scopeKey === scopeKey ? prev.photos : [];
            const nextPhotos =
              mode === 'urls_only' && prevPhotos.length > 0 && result.data.length === prevPhotos.length
                ? applyRefreshedSignedUrls(prevPhotos, result.data)
                : prevPhotos.length > 0
                  ? mergeSyncedPhotos(prevPhotos, result.data)
                  : sortPhotosForAlbum(result.data);

            return {
              scopeKey,
              status: 'loaded',
              photos: nextPhotos,
              errorKey: null,
            };
          });
          setSyncState('live');
        } else {
          setScopedState((prev) => ({
            scopeKey,
            status: prev?.scopeKey === scopeKey && prev.photos.length > 0 ? 'loaded' : 'error',
            photos: prev?.scopeKey === scopeKey ? prev.photos : [],
            errorKey: result.errorKey,
          }));
          setSyncState(result.errorKey === 'networkError' ? 'reconnecting' : 'live');
        }
      })();

      inFlightSyncRef.current = work;
      try {
        await work;
      } finally {
        if (inFlightSyncRef.current === work) {
          inFlightSyncRef.current = null;
        }
      }
    },
    [],
  );

  // Initial load + scope cleanup on account/couple change.
  useEffect(() => {
    const tracker = trackerRef.current;
    tracker.setActiveScope(activeScopeKey);

    if (!coupleId || !activeScopeKey) {
      return () => {
        tracker.setActiveScope(null);
      };
    }

    const timerId = setTimeout(() => {
      void syncAlbum(coupleId, activeScopeKey, 'initial');
    }, 0);

    return () => {
      clearTimeout(timerId);
      tracker.setActiveScope(null);
    };
  }, [activeScopeKey, coupleId, syncAlbum]);

  // Real-time storage DB changes + local upload/delete notifications + signed URL refresh timer.
  useEffect(() => {
    if (!coupleId || !activeScopeKey) {
      return;
    }

    const client = isCloudflareBackendEnabled() ? null : getSupabaseClient();
    const couplePrefix = `${coupleId.trim().toLowerCase()}/`;
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;

    const scheduleIncrementalSync = (mode: 'incremental' | 'urls_only' = 'incremental') => {
      if (debounceTimer !== null) {
        clearTimeout(debounceTimer);
      }
      debounceTimer = setTimeout(() => {
        debounceTimer = null;
        void syncAlbum(coupleId, activeScopeKey, mode);
      }, REALTIME_DEBOUNCE_MS);
    };

    const unsubscribeLocal = subscribeCouplePhotoChanges(coupleId, () => {
      scheduleIncrementalSync('incremental');
    });

    const urlRefreshInterval = setInterval(() => {
      void syncAlbum(coupleId, activeScopeKey, 'urls_only');
    }, SIGNED_URL_REFRESH_MS);

    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        const ageMs = Date.now() - lastSignedRefreshAtRef.current;
        if (ageMs > SIGNED_URL_REFRESH_MS) {
          scheduleIncrementalSync('urls_only');
        }
      }
    });

    const channel = client
      ? client
          .channel(`our-memories:${coupleId}:${sessionGeneration}`)
          .on(
            'postgres_changes',
            {
              event: '*',
              schema: 'storage',
              table: 'objects',
              filter: 'bucket_id=eq.couple-photos',
            },
            (payload) => {
              if (
                isPayloadRelevantToCouple(
                  payload as {
                    readonly new?: Record<string, unknown>;
                    readonly old?: Record<string, unknown>;
                  },
                  couplePrefix,
                )
              ) {
                scheduleIncrementalSync('incremental');
              }
            },
          )
          .subscribe((status) => {
            if (status === 'SUBSCRIBED') {
              setSyncState((prev) => (prev === 'reconnecting' ? 'live' : prev));
            } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
              setSyncState('reconnecting');
            }
          })
      : null;

    let lastVersion: string | null = null;
    const cfPollInterval = isCloudflareBackendEnabled()
      ? setInterval(() => {
          void cloudflareApiRequest<{ version: string }>('/api/photos/version').then((res) => {
            if (res.ok && res.data?.version) {
              if (lastVersion !== null && lastVersion !== res.data.version) {
                scheduleIncrementalSync('incremental');
              }
              lastVersion = res.data.version;
            }
          });
        }, 30_000)
      : null;

    return () => {
      if (cfPollInterval !== null) {
        clearInterval(cfPollInterval);
      }
      if (debounceTimer !== null) {
        clearTimeout(debounceTimer);
      }
      clearInterval(urlRefreshInterval);
      unsubscribeLocal();
      appStateSub.remove();
      if (client && channel) {
        void client.removeChannel(channel);
      }
    };
  }, [activeScopeKey, coupleId, sessionGeneration, syncAlbum]);

  const refresh = useCallback(async () => {
    if (!coupleId || !activeScopeKey) {
      return;
    }
    await syncAlbum(coupleId, activeScopeKey, 'incremental');
  }, [activeScopeKey, coupleId, syncAlbum]);

  const refreshSignedUrls = useCallback(() => {
    if (!coupleId || !activeScopeKey) {
      return;
    }
    const elapsed = Date.now() - lastSignedRefreshAtRef.current;
    if (elapsed < 60_000) {
      return;
    }
    void syncAlbum(coupleId, activeScopeKey, 'urls_only');
  }, [activeScopeKey, coupleId, syncAlbum]);

  const scoped = scopedState && scopedState.scopeKey === activeScopeKey ? scopedState : null;

  return useMemo(
    () => ({
      coupleId,
      status: scoped?.status ?? (activeScopeKey ? 'loading' : 'idle'),
      photos: scoped?.photos ?? [],
      errorKey: scoped?.errorKey ?? null,
      syncState: activeScopeKey ? syncState : 'idle',
      refresh,
      refreshSignedUrls,
    }),
    [activeScopeKey, coupleId, refresh, refreshSignedUrls, scoped, syncState],
  );
}
