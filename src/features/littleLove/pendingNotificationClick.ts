import { Platform } from 'react-native';

import { extractReceivedGestureIdFromUrl } from './littleLoveLogic';

const PENDING_CLICK_CACHE = 'our-universe-pending-click-v1';
const PENDING_CLICK_URL = '/__pending_little_love_click__';
const MAX_PENDING_AGE_MS = 5 * 60_000;

export interface PendingLittleLoveClick {
  readonly gestureRecordId: string | null;
  readonly gestureId: string | null;
  readonly url: string | null;
  readonly clickedAt: number;
}

/**
 * Reads a pending Little Love notification click persisted by the Service Worker
 * in Cache Storage WITHOUT deleting it. The caller must call
 * `acknowledgePendingLittleLoveClick` only after the gesture has been retrieved
 * and displayed to the user.
 */
export async function readPendingLittleLoveClick(): Promise<PendingLittleLoveClick | null> {
  if (Platform.OS !== 'web' || typeof caches === 'undefined') {
    return null;
  }

  try {
    const cache = await caches.open(PENDING_CLICK_CACHE);
    const match = await cache.match(PENDING_CLICK_URL);
    if (!match) {
      console.info('[little-love] pending_cache_read', { found: false });
      return null;
    }

    const parsed = (await match.json()) as Partial<PendingLittleLoveClick> | null;
    if (!parsed || typeof parsed !== 'object') {
      await cache.delete(PENDING_CLICK_URL);
      console.info('[little-love] pending_cache_read', { found: false, reason: 'invalid_json' });
      return null;
    }

    const clickedAt = typeof parsed.clickedAt === 'number' ? parsed.clickedAt : 0;
    const ageMs = clickedAt > 0 ? Date.now() - clickedAt : 0;
    if (clickedAt > 0 && ageMs > MAX_PENDING_AGE_MS) {
      await cache.delete(PENDING_CLICK_URL);
      console.info('[little-love] pending_cache_expired', { ageMs });
      return null;
    }

    const gestureRecordId =
      (typeof parsed.gestureRecordId === 'string' && parsed.gestureRecordId.trim()) ||
      extractReceivedGestureIdFromUrl(parsed.url);

    console.info('[little-love] pending_cache_read', {
      found: true,
      gestureRecordId: gestureRecordId || null,
      ageMs,
    });

    return {
      gestureRecordId: gestureRecordId || null,
      gestureId: typeof parsed.gestureId === 'string' ? parsed.gestureId : null,
      url: typeof parsed.url === 'string' ? parsed.url : null,
      clickedAt,
    };
  } catch (err) {
    console.warn('[little-love] pending_cache_read_failed', {
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}

/**
 * Clears the pending Little Love notification click from Cache Storage only
 * after application-level processing has succeeded. If `expectedGestureRecordId`
 * is provided, a newer pending record with a different ID is preserved.
 */
export async function acknowledgePendingLittleLoveClick(
  expectedGestureRecordId?: string | null,
): Promise<void> {
  if (Platform.OS !== 'web' || typeof caches === 'undefined') {
    return;
  }

  try {
    const cache = await caches.open(PENDING_CLICK_CACHE);
    if (expectedGestureRecordId) {
      const match = await cache.match(PENDING_CLICK_URL);
      if (!match) {
        return;
      }
      const parsed = (await match.json().catch(() => null)) as Partial<PendingLittleLoveClick> | null;
      const cachedId =
        (typeof parsed?.gestureRecordId === 'string' && parsed.gestureRecordId.trim()) ||
        extractReceivedGestureIdFromUrl(parsed?.url);
      if (cachedId && cachedId !== expectedGestureRecordId.trim()) {
        console.info('[little-love] pending_cache_ack_skipped_newer', {
          expectedGestureRecordId,
          cachedId,
        });
        return;
      }
    }

    await cache.delete(PENDING_CLICK_URL);
    console.info('[little-love] pending_cache_acknowledged', {
      gestureRecordId: expectedGestureRecordId ?? null,
    });
  } catch (err) {
    console.warn('[little-love] pending_cache_ack_failed', {
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
