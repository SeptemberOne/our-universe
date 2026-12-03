import * as Crypto from 'expo-crypto';

import { cloudflareApiRequest } from '@/lib/cloudflare/client';
import { isCloudflareBackendEnabled } from '@/lib/cloudflare/config';
import { getSupabaseClient } from '@/lib/supabase';
import {
  buildPhotoStoragePath,
  filterListedPhotoObjects,
  isPathScopedToCouple,
  isValidUuid,
  mapPhotoErrorToKey,
  validatePhotoCandidate,
} from './photoLogic';
import {
  COUPLE_PHOTOS_BUCKET,
  SIGNED_URL_TTL_SECONDS,
  type PhotoErrorKey,
  type PhotoLibraryItem,
} from './types';

export type PhotoServiceResult<T> =
  | { readonly ok: true; readonly data: T }
  | { readonly ok: false; readonly errorKey: PhotoErrorKey };

export interface UploadPhotoInput {
  readonly coupleId: string;
  readonly uri: string;
  readonly mimeType?: string | null;
  readonly fileName?: string | null;
  readonly fileSizeBytes?: number | null;
}

const PHOTO_LIST_PAGE_SIZE = 100;
const MAX_LIST_PAGES = 20;
const PHOTO_LIST_CACHE_TTL_MS = 60_000;
const SIGNED_URL_REFRESH_BUFFER_MS = 300_000;

interface CachedSignedUrlEntry {
  readonly signedUrl: string;
  readonly expiresAtMs: number;
}

interface CachedPhotoListEntry {
  readonly items: readonly PhotoLibraryItem[];
  readonly cachedAtMs: number;
}

const signedUrlCache = new Map<string, CachedSignedUrlEntry>();
const photoListCache = new Map<string, CachedPhotoListEntry>();
const inFlightListRequests = new Map<string, Promise<PhotoServiceResult<PhotoLibraryItem[]>>>();

function getSignedUrlCacheKey(coupleKey: string, path: string): string {
  return `${coupleKey}:${path}`;
}

function isSignedUrlFresh(entry: CachedSignedUrlEntry | undefined, nowMs: number): entry is CachedSignedUrlEntry {
  return Boolean(entry && entry.expiresAtMs - nowMs > SIGNED_URL_REFRESH_BUFFER_MS);
}

export function clearCouplePhotoCache(coupleId?: string): void {
  if (!coupleId) {
    signedUrlCache.clear();
    photoListCache.clear();
    return;
  }
  const key = coupleId.trim().toLowerCase();
  if (!key) {
    return;
  }
  photoListCache.delete(key);
  const prefix = `${key}:`;
  for (const cacheKey of signedUrlCache.keys()) {
    if (cacheKey.startsWith(prefix)) {
      signedUrlCache.delete(cacheKey);
    }
  }
}

export interface ListCouplePhotosOptions {
  readonly forceRefresh?: boolean;
}

type PhotoChangeListener = () => void;
const photoChangeListeners = new Map<string, Set<PhotoChangeListener>>();

export function subscribeCouplePhotoChanges(
  coupleId: string,
  listener: PhotoChangeListener,
): () => void {
  const key = coupleId.trim().toLowerCase();
  if (!key) {
    return () => {};
  }
  let listeners = photoChangeListeners.get(key);
  if (!listeners) {
    listeners = new Set();
    photoChangeListeners.set(key, listeners);
  }
  listeners.add(listener);
  return () => {
    const current = photoChangeListeners.get(key);
    if (!current) {
      return;
    }
    current.delete(listener);
    if (current.size === 0) {
      photoChangeListeners.delete(key);
    }
  };
}

function emitCouplePhotoChange(coupleId: string): void {
  const key = coupleId.trim().toLowerCase();
  const listeners = photoChangeListeners.get(key);
  if (!listeners) {
    return;
  }
  for (const listener of listeners) {
    try {
      listener();
    } catch {
      // Keep notifications resilient if a subscriber unmounts mid-dispatch.
    }
  }
}

export async function listCouplePhotos(
  coupleId: string,
  options?: ListCouplePhotosOptions,
): Promise<PhotoServiceResult<PhotoLibraryItem[]>> {
  if (isCloudflareBackendEnabled()) {
    const folder = coupleId.trim().toLowerCase();
    const forceRefresh = Boolean(options?.forceRefresh);
    const nowMs = Date.now();
    if (!forceRefresh) {
      const cachedList = photoListCache.get(folder);
      if (
        cachedList &&
        nowMs - cachedList.cachedAtMs < PHOTO_LIST_CACHE_TTL_MS &&
        cachedList.items.every((item) =>
          isSignedUrlFresh(signedUrlCache.get(getSignedUrlCacheKey(folder, item.path)), nowMs),
        )
      ) {
        return { ok: true, data: [...cachedList.items] };
      }
    }

    const res = await cloudflareApiRequest<{
      photos: Array<{
        id: string;
        path: string;
        name: string;
        mimeType: string;
        sizeBytes: number;
        createdAt: string;
        signedUrl: string;
      }>;
    }>('/api/photos');

    if (!res.ok || !res.data) {
      return { ok: false, errorKey: mapPhotoErrorToKey(res.errorMessage ?? undefined) };
    }

    const expiresAtMs = Date.now() + SIGNED_URL_TTL_SECONDS * 1000;
    const items: PhotoLibraryItem[] = res.data.photos.map((p) => {
      const existing = signedUrlCache.get(getSignedUrlCacheKey(folder, p.path));
      const signedUrl = isSignedUrlFresh(existing, Date.now()) ? existing.signedUrl : p.signedUrl;
      if (!isSignedUrlFresh(existing, Date.now())) {
        signedUrlCache.set(getSignedUrlCacheKey(folder, p.path), { signedUrl, expiresAtMs });
      }
      return {
        path: p.path,
        name: p.name,
        createdAt: p.createdAt,
        sizeBytes: p.sizeBytes,
        mimeType: p.mimeType as PhotoLibraryItem['mimeType'],
        signedUrl,
      };
    });

    photoListCache.set(folder, { items, cachedAtMs: Date.now() });
    return { ok: true, data: [...items] };
  }

  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, errorKey: 'notConfigured' };
  }

  if (!isValidUuid(coupleId)) {
    return { ok: false, errorKey: 'invalidPath' };
  }

  const folder = coupleId.trim().toLowerCase();
  const forceRefresh = Boolean(options?.forceRefresh);
  const nowMs = Date.now();

  if (!forceRefresh) {
    const cachedList = photoListCache.get(folder);
    if (
      cachedList &&
      nowMs - cachedList.cachedAtMs < PHOTO_LIST_CACHE_TTL_MS &&
      cachedList.items.every((item) =>
        isSignedUrlFresh(signedUrlCache.get(getSignedUrlCacheKey(folder, item.path)), nowMs),
      )
    ) {
      return { ok: true, data: [...cachedList.items] };
    }
  }

  const inFlightKey = `${folder}:${forceRefresh ? 'force' : 'cached'}`;
  const existingRequest = inFlightListRequests.get(inFlightKey);
  if (existingRequest) {
    return existingRequest;
  }

  const requestPromise = (async (): Promise<PhotoServiceResult<PhotoLibraryItem[]>> => {
    try {
      type RawStorageEntry = Parameters<typeof filterListedPhotoObjects>[0][number];
      const rawObjects: RawStorageEntry[] = [];

      for (let page = 0; page < MAX_LIST_PAGES; page += 1) {
        const offset = page * PHOTO_LIST_PAGE_SIZE;
        const { data: listed, error: listError } = await client.storage
          .from(COUPLE_PHOTOS_BUCKET)
          .list(folder, {
            limit: PHOTO_LIST_PAGE_SIZE,
            offset,
            sortBy: { column: 'created_at', order: 'desc' },
          });

        if (listError) {
          return { ok: false, errorKey: mapPhotoErrorToKey(listError.message) };
        }

        const batch = listed ?? [];
        rawObjects.push(...batch);
        if (batch.length < PHOTO_LIST_PAGE_SIZE) {
          break;
        }
      }

      const objects = filterListedPhotoObjects(rawObjects, folder);
      if (objects.length === 0) {
        clearCouplePhotoCache(folder);
        photoListCache.set(folder, { items: [], cachedAtMs: Date.now() });
        return { ok: true, data: [] };
      }

      const currentTimeMs = Date.now();
      const activePaths = new Set(objects.map((item) => item.path));
      const folderPrefix = `${folder}:`;
      for (const cacheKey of signedUrlCache.keys()) {
        if (cacheKey.startsWith(folderPrefix)) {
          const cachedPath = cacheKey.slice(folderPrefix.length);
          if (!activePaths.has(cachedPath)) {
            signedUrlCache.delete(cacheKey);
          }
        }
      }

      const signedUrlByPath = new Map<string, string>();
      const pathsToSign: string[] = [];

      for (const item of objects) {
        const cached = signedUrlCache.get(getSignedUrlCacheKey(folder, item.path));
        if (isSignedUrlFresh(cached, currentTimeMs)) {
          signedUrlByPath.set(item.path, cached.signedUrl);
        } else {
          pathsToSign.push(item.path);
        }
      }

      const expiresAtMs = currentTimeMs + SIGNED_URL_TTL_SECONDS * 1000;
      for (let start = 0; start < pathsToSign.length; start += PHOTO_LIST_PAGE_SIZE) {
        const pathBatch = pathsToSign.slice(start, start + PHOTO_LIST_PAGE_SIZE);
        const { data: signedEntries, error: signError } = await client.storage
          .from(COUPLE_PHOTOS_BUCKET)
          .createSignedUrls(pathBatch, SIGNED_URL_TTL_SECONDS);

        if (signError || !signedEntries) {
          return { ok: false, errorKey: mapPhotoErrorToKey(signError?.message) };
        }

        for (const entry of signedEntries) {
          if (entry.path && entry.signedUrl && !entry.error) {
            signedUrlByPath.set(entry.path, entry.signedUrl);
            signedUrlCache.set(getSignedUrlCacheKey(folder, entry.path), {
              signedUrl: entry.signedUrl,
              expiresAtMs,
            });
          }
        }
      }

      const items: PhotoLibraryItem[] = [];
      for (const item of objects) {
        const signedUrl = signedUrlByPath.get(item.path);
        if (signedUrl) {
          items.push({ ...item, signedUrl });
        }
      }

      photoListCache.set(folder, { items, cachedAtMs: Date.now() });
      return { ok: true, data: [...items] };
    } catch (error) {
      const message = error instanceof Error ? error.message : undefined;
      return { ok: false, errorKey: mapPhotoErrorToKey(message) };
    } finally {
      inFlightListRequests.delete(inFlightKey);
    }
  })();

  inFlightListRequests.set(inFlightKey, requestPromise);
  return requestPromise;
}

export async function uploadCouplePhoto(
  input: UploadPhotoInput,
): Promise<PhotoServiceResult<string>> {
  const client = isCloudflareBackendEnabled() ? null : getSupabaseClient();
  if (!isCloudflareBackendEnabled() && !client) {
    return { ok: false, errorKey: 'notConfigured' };
  }

  if (!isValidUuid(input.coupleId)) {
    return { ok: false, errorKey: 'invalidPath' };
  }

  const preValidation = validatePhotoCandidate({
    mimeType: input.mimeType,
    fileName: input.fileName,
    fileSizeBytes: input.fileSizeBytes,
  });
  if (!preValidation.ok) {
    return { ok: false, errorKey: preValidation.errorKey };
  }

  let arrayBuffer: ArrayBuffer;
  try {
    const response = await fetch(input.uri);
    if (!response.ok) {
      return { ok: false, errorKey: 'readFailed' };
    }
    arrayBuffer = await response.arrayBuffer();
  } catch {
    return { ok: false, errorKey: 'readFailed' };
  }

  const byteValidation = validatePhotoCandidate({
    mimeType: preValidation.mimeType,
    fileName: input.fileName,
    fileSizeBytes: arrayBuffer.byteLength,
  });
  if (!byteValidation.ok) {
    return { ok: false, errorKey: byteValidation.errorKey };
  }

  const photoId = Crypto.randomUUID();
  const storagePath = buildPhotoStoragePath({
    coupleId: input.coupleId,
    photoId,
    mimeType: byteValidation.mimeType,
  });
  if (!storagePath) {
    return { ok: false, errorKey: 'invalidPath' };
  }

  try {
    if (isCloudflareBackendEnabled()) {
      const uploadRes = await cloudflareApiRequest<{ path: string }>('/api/photos', {
        method: 'POST',
        headers: { 'content-type': byteValidation.mimeType },
        body: arrayBuffer,
      });
      if (!uploadRes.ok || !uploadRes.data) {
        return { ok: false, errorKey: mapPhotoErrorToKey(uploadRes.errorMessage ?? undefined) };
      }
      photoListCache.delete(input.coupleId.trim().toLowerCase());
      emitCouplePhotoChange(input.coupleId);
      return { ok: true, data: uploadRes.data.path };
    }

    const { error } = await client!.storage
      .from(COUPLE_PHOTOS_BUCKET)
      .upload(storagePath, arrayBuffer, {
        contentType: byteValidation.mimeType,
        upsert: false,
        cacheControl: '3600',
      });

    if (error) {
      return { ok: false, errorKey: mapPhotoErrorToKey(error.message) };
    }

    photoListCache.delete(input.coupleId.trim().toLowerCase());
    emitCouplePhotoChange(input.coupleId);
    return { ok: true, data: storagePath };
  } catch (error) {
    const message = error instanceof Error ? error.message : undefined;
    return { ok: false, errorKey: mapPhotoErrorToKey(message) };
  }
}

export async function deleteCouplePhoto(params: {
  readonly coupleId: string;
  readonly path: string;
}): Promise<PhotoServiceResult<null>> {
  if (isCloudflareBackendEnabled()) {
    if (!isPathScopedToCouple(params.path, params.coupleId)) {
      return { ok: false, errorKey: 'invalidPath' };
    }
    const fileName = params.path.split('/').pop() ?? '';
    const photoId = fileName.replace(/\.[^.]+$/, '');
    const res = await cloudflareApiRequest(`/api/photos/${encodeURIComponent(photoId)}`, {
      method: 'DELETE',
    });
    if (!res.ok) {
      return { ok: false, errorKey: mapPhotoErrorToKey(res.errorMessage ?? undefined) };
    }
    const folderKey = params.coupleId.trim().toLowerCase();
    photoListCache.delete(folderKey);
    signedUrlCache.delete(getSignedUrlCacheKey(folderKey, params.path));
    emitCouplePhotoChange(params.coupleId);
    return { ok: true, data: null };
  }

  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, errorKey: 'notConfigured' };
  }

  if (!isPathScopedToCouple(params.path, params.coupleId)) {
    return { ok: false, errorKey: 'invalidPath' };
  }

  try {
    const { data, error } = await client.storage
      .from(COUPLE_PHOTOS_BUCKET)
      .remove([params.path]);

    if (error) {
      return { ok: false, errorKey: mapPhotoErrorToKey(error.message) };
    }

    if (!Array.isArray(data) || data.length === 0) {
      return { ok: false, errorKey: 'notAuthorized' };
    }

    const folderKey = params.coupleId.trim().toLowerCase();
    photoListCache.delete(folderKey);
    signedUrlCache.delete(getSignedUrlCacheKey(folderKey, params.path));
    emitCouplePhotoChange(params.coupleId);
    return { ok: true, data: null };
  } catch (error) {
    const message = error instanceof Error ? error.message : undefined;
    return { ok: false, errorKey: mapPhotoErrorToKey(message) };
  }
}
