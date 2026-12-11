import { isCloudflareBackendEnabled } from '@/lib/cloudflare/config';
import { cloudflareApiRequest } from '@/lib/cloudflare/client';

import { mapLittleLoveErrorToKey } from './littleLoveLogic';
import type {
  LittleLoveErrorKey,
  LittleLoveGestureId,
  LittleLoveHistory,
  LittleLoveSendOutcome,
  LittleLoveSingleGestureResponse,
  LittleLoveStatus,
} from './types';

export type LittleLoveResult<T> =
  | { readonly ok: true; readonly data: T }
  | {
      readonly ok: false;
      readonly errorKey: LittleLoveErrorKey;
      readonly retryAfterSeconds?: number;
    };

export async function fetchLittleLoveStatus(
  currentEndpoint?: string | null,
): Promise<LittleLoveResult<LittleLoveStatus>> {
  if (!isCloudflareBackendEnabled()) {
    return { ok: false, errorKey: 'notConfigured' };
  }
  const query = currentEndpoint
    ? `?endpoint=${encodeURIComponent(currentEndpoint)}`
    : '';
  const res = await cloudflareApiRequest<LittleLoveStatus>(`/api/little-love/status${query}`);
  if (!res.ok || !res.data) {
    return {
      ok: false,
      errorKey: mapLittleLoveErrorToKey({
        code: res.errorCode ?? undefined,
        message: res.errorMessage ?? undefined,
      }),
    };
  }
  return { ok: true, data: res.data };
}

export async function registerPushSubscription(input: {
  readonly endpoint: string;
  readonly p256dh: string;
  readonly auth: string;
  readonly userAgent?: string;
}): Promise<LittleLoveResult<{ readonly registered: boolean; readonly subscriptionCount: number }>> {
  if (!isCloudflareBackendEnabled()) {
    return { ok: false, errorKey: 'notConfigured' };
  }
  const res = await cloudflareApiRequest<{
    readonly registered: boolean;
    readonly subscriptionCount: number;
  }>('/api/little-love/subscriptions', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      endpoint: input.endpoint,
      keys: {
        p256dh: input.p256dh,
        auth: input.auth,
      },
      userAgent: input.userAgent,
    }),
  });
  if (!res.ok || !res.data) {
    return {
      ok: false,
      errorKey: mapLittleLoveErrorToKey({
        code: res.errorCode ?? undefined,
        message: res.errorMessage ?? undefined,
      }),
    };
  }
  return { ok: true, data: res.data };
}

export async function unregisterPushSubscription(
  endpoint?: string | null,
): Promise<LittleLoveResult<{ readonly removed: boolean; readonly subscriptionCount: number }>> {
  if (!isCloudflareBackendEnabled()) {
    return { ok: false, errorKey: 'notConfigured' };
  }
  const res = await cloudflareApiRequest<{
    readonly removed: boolean;
    readonly subscriptionCount: number;
  }>('/api/little-love/subscriptions', {
    method: 'DELETE',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(endpoint ? { endpoint } : {}),
  });
  if (!res.ok || !res.data) {
    return {
      ok: false,
      errorKey: mapLittleLoveErrorToKey({
        code: res.errorCode ?? undefined,
        message: res.errorMessage ?? undefined,
      }),
    };
  }
  return { ok: true, data: res.data };
}

export async function sendLittleLoveGesture(input: {
  readonly gestureId: LittleLoveGestureId;
  readonly clientRequestId: string;
}): Promise<LittleLoveResult<LittleLoveSendOutcome>> {
  if (!isCloudflareBackendEnabled()) {
    return { ok: false, errorKey: 'notConfigured' };
  }
  const endpoint = '/api/little-love/send';
  console.info('[little-love] http_request', {
    method: 'POST',
    endpoint,
    gestureId: input.gestureId,
    clientRequestId: input.clientRequestId,
  });
  const res = await cloudflareApiRequest<LittleLoveSendOutcome>(endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      gestureId: input.gestureId,
      clientRequestId: input.clientRequestId,
    }),
  });
  console.info('[little-love] http_response', {
    method: 'POST',
    endpoint,
    status: res.status,
    ok: res.ok,
    errorCode: res.errorCode,
    gestureId: res.data?.gesture?.gestureId ?? input.gestureId,
    pushStatus: res.data?.pushStatus ?? null,
    pushDelivered: res.data?.pushDelivered ?? null,
  });
  if (!res.ok || !res.data) {
    const match = /\b(\d+)s\b/.exec(res.errorMessage ?? '');
    return {
      ok: false,
      errorKey: mapLittleLoveErrorToKey({
        code: res.errorCode ?? undefined,
        message: res.errorMessage ?? undefined,
      }),
      retryAfterSeconds: match ? Number(match[1]) : undefined,
    };
  }
  return { ok: true, data: res.data };
}

export async function fetchLittleLoveHistory(): Promise<LittleLoveResult<LittleLoveHistory>> {
  if (!isCloudflareBackendEnabled()) {
    return { ok: false, errorKey: 'notConfigured' };
  }
  const res = await cloudflareApiRequest<LittleLoveHistory>('/api/little-love/gestures');
  if (!res.ok || !res.data) {
    return {
      ok: false,
      errorKey: mapLittleLoveErrorToKey({
        code: res.errorCode ?? undefined,
        message: res.errorMessage ?? undefined,
      }),
    };
  }
  return { ok: true, data: res.data };
}

export async function fetchLittleLoveGestureById(
  gestureRecordId: string,
): Promise<LittleLoveResult<LittleLoveSingleGestureResponse>> {
  if (!isCloudflareBackendEnabled()) {
    return { ok: false, errorKey: 'notConfigured' };
  }
  const cleanId = gestureRecordId.trim();
  if (!cleanId) {
    return { ok: false, errorKey: 'notFound' };
  }
  const res = await cloudflareApiRequest<LittleLoveSingleGestureResponse>(
    `/api/little-love/gestures/${encodeURIComponent(cleanId)}`,
  );
  if (!res.ok || !res.data) {
    return {
      ok: false,
      errorKey: mapLittleLoveErrorToKey({
        code: res.errorCode ?? undefined,
        message: res.errorMessage ?? undefined,
      }),
    };
  }
  return { ok: true, data: res.data };
}

export async function markLittleLoveViewed(
  gestureRecordId: string,
): Promise<LittleLoveResult<{ readonly id: string; readonly viewedAt: string }>> {
  if (!isCloudflareBackendEnabled()) {
    return { ok: false, errorKey: 'notConfigured' };
  }
  const res = await cloudflareApiRequest<{ readonly id: string; readonly viewedAt: string }>(
    `/api/little-love/gestures/${encodeURIComponent(gestureRecordId)}/view`,
    { method: 'POST' },
  );
  if (!res.ok || !res.data) {
    return {
      ok: false,
      errorKey: mapLittleLoveErrorToKey({
        code: res.errorCode ?? undefined,
        message: res.errorMessage ?? undefined,
      }),
    };
  }
  return { ok: true, data: res.data };
}
