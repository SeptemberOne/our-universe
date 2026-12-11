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
 * Reads and consumes a pending Little Love notification click persisted by the
 * Service Worker in Cache Storage. Guarantees reliable delivery across iOS
 * standalone PWA cold starts, suspended windows, and failed client.navigate() calls.
 */
export async function consumePendingLittleLoveClick(): Promise<PendingLittleLoveClick | null> {
  if (Platform.OS !== 'web' || typeof caches === 'undefined') {
    return null;
  }

  try {
    const cache = await caches.open(PENDING_CLICK_CACHE);
    const match = await cache.match(PENDING_CLICK_URL);
    if (!match) {
      return null;
    }

    await cache.delete(PENDING_CLICK_URL);

    const parsed = (await match.json()) as Partial<PendingLittleLoveClick> | null;
    if (!parsed || typeof parsed !== 'object') {
      return null;
    }

    const clickedAt = typeof parsed.clickedAt === 'number' ? parsed.clickedAt : 0;
    if (clickedAt > 0 && Date.now() - clickedAt > MAX_PENDING_AGE_MS) {
      return null;
    }

    const gestureRecordId =
      (typeof parsed.gestureRecordId === 'string' && parsed.gestureRecordId.trim()) ||
      extractReceivedGestureIdFromUrl(parsed.url);

    return {
      gestureRecordId: gestureRecordId || null,
      gestureId: typeof parsed.gestureId === 'string' ? parsed.gestureId : null,
      url: typeof parsed.url === 'string' ? parsed.url : null,
      clickedAt,
    };
  } catch {
    return null;
  }
}
