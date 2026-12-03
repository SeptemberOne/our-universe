import { signPhotoAccessToken, verifyPhotoAccessToken } from '../crypto.js';
import {
  authenticateRequest,
  buildCorsHeaders,
  errorResponse,
  getMemberCoupleId,
  jsonResponse,
} from '../http.js';
import type { Env } from '../types.js';

const PHOTO_SIGNED_URL_TTL_SECONDS = 3600;
const MAX_PHOTO_BYTES = 10 * 1024 * 1024;

const ALLOWED_MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'image/heif': 'heif',
};

export async function handlePhotoRoutes(
  request: Request,
  env: Env,
  path: string,
): Promise<Response | null> {
  const url = new URL(request.url);
  const method = request.method.toUpperCase();

  // Private photo streaming endpoint (Bearer auth OR short-lived HMAC signed URL)
  const photoFileMatch = path.match(/^\/api\/photos\/([0-9a-f-]+)$/i);
  if (method === 'GET' && photoFileMatch?.[1]) {
    const photoId = photoFileMatch[1];
    const photo = await env.DB.prepare(
      'SELECT id, couple_id, r2_key, mime_type, size_bytes FROM photo_objects WHERE id = ? LIMIT 1',
    )
      .bind(photoId)
      .first<{
        id: string;
        couple_id: string;
        r2_key: string;
        mime_type: string;
        size_bytes: number;
      }>();

    if (!photo) {
      return errorResponse(request, env, 'NOT_FOUND', 'Photo not found.', 404);
    }

    let authorized = false;
    const expParam = url.searchParams.get('exp');
    const sigParam = url.searchParams.get('sig');
    if (expParam && sigParam) {
      const exp = Number.parseInt(expParam, 10);
      if (Number.isFinite(exp)) {
        authorized = await verifyPhotoAccessToken(
          { photoId: photo.id, coupleId: photo.couple_id, exp, sig: sigParam },
          env.PHOTO_URL_SIGNING_SECRET,
        );
      }
    } else {
      const auth = await authenticateRequest(request, env);
      if (auth) {
        const callerCoupleId = await getMemberCoupleId(env, auth.userId);
        authorized = callerCoupleId === photo.couple_id;
      }
    }

    if (!authorized) {
      return errorResponse(request, env, 'FORBIDDEN', 'Unauthorized photo access.', 403);
    }

    const object = await env.PHOTOS_BUCKET.get(photo.r2_key);
    if (!object || !object.body) {
      return errorResponse(request, env, 'NOT_FOUND', 'Photo missing from storage.', 404);
    }

    return new Response(object.body, {
      status: 200,
      headers: {
        'content-type': photo.mime_type,
        'content-length': String(photo.size_bytes),
        'cache-control': 'private, max-age=3600',
        ...buildCorsHeaders(request, env),
      },
    });
  }

  if (!path.startsWith('/api/photos')) {
    return null;
  }

  const auth = await authenticateRequest(request, env);
  if (!auth) {
    return errorResponse(request, env, 'UNAUTHORIZED', 'Authentication required.', 401);
  }

  const coupleId = await getMemberCoupleId(env, auth.userId);
  if (!coupleId) {
    if (method === 'GET' && path === '/api/photos') {
      return jsonResponse(request, env, { photos: [], version: 'empty' });
    }
    return errorResponse(request, env, 'COUPLE_REQUIRED', 'Couple membership required.', 400);
  }

  if (method === 'GET' && path === '/api/photos/version') {
    const stats = await env.DB.prepare(
      'SELECT COUNT(*) AS cnt, COALESCE(MAX(created_at), \'\') AS latest FROM photo_objects WHERE couple_id = ?',
    )
      .bind(coupleId)
      .first<{ cnt: number; latest: string }>();
    return jsonResponse(request, env, {
      version: `${stats?.cnt ?? 0}:${stats?.latest ?? ''}`,
    });
  }

  if (method === 'GET' && path === '/api/photos') {
    const rows = await env.DB.prepare(
      `SELECT id, couple_id, uploaded_by, r2_key, mime_type, size_bytes, created_at
       FROM photo_objects
       WHERE couple_id = ?
       ORDER BY created_at DESC`,
    )
      .bind(coupleId)
      .all<{
        id: string;
        couple_id: string;
        uploaded_by: string;
        r2_key: string;
        mime_type: string;
        size_bytes: number;
        created_at: string;
      }>();

    const exp = Math.floor(Date.now() / 1000) + PHOTO_SIGNED_URL_TTL_SECONDS;
    const photos = await Promise.all(
      rows.results.map(async (row) => {
        const sig = await signPhotoAccessToken(
          { photoId: row.id, coupleId: row.couple_id, exp },
          env.PHOTO_URL_SIGNING_SECRET,
        );
        return {
          id: row.id,
          path: row.r2_key,
          name: row.r2_key.split('/').pop() ?? row.id,
          coupleId: row.couple_id,
          uploadedBy: row.uploaded_by,
          mimeType: row.mime_type,
          sizeBytes: row.size_bytes,
          createdAt: row.created_at,
          signedUrl: `${url.origin}/api/photos/${row.id}?exp=${exp}&sig=${sig}`,
        };
      }),
    );

    return jsonResponse(request, env, {
      photos,
      version: `${photos.length}:${photos[0]?.createdAt ?? ''}`,
    });
  }

  if (method === 'POST' && path === '/api/photos') {
    const contentType =
      (request.headers.get('content-type') ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
    const ext = ALLOWED_MIME_TO_EXT[contentType];
    if (!ext) {
      return errorResponse(request, env, 'UNSUPPORTED_MIME', 'Unsupported image MIME type.', 400);
    }

    const bytes = await request.arrayBuffer();
    if (bytes.byteLength === 0) {
      return errorResponse(request, env, 'EMPTY_FILE', 'Uploaded file is empty.', 400);
    }
    if (bytes.byteLength > MAX_PHOTO_BYTES) {
      return errorResponse(request, env, 'FILE_TOO_LARGE', 'File exceeds 10 MiB limit.', 413);
    }

    const photoId = crypto.randomUUID();
    const r2Key = `${coupleId}/${photoId}.${ext}`;
    const nowIso = new Date().toISOString();

    await env.PHOTOS_BUCKET.put(r2Key, bytes, {
      httpMetadata: {
        contentType,
        cacheControl: 'private, max-age=3600',
      },
    });

    try {
      await env.DB.prepare(
        `INSERT INTO photo_objects (id, couple_id, uploaded_by, r2_key, mime_type, size_bytes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
        .bind(photoId, coupleId, auth.userId, r2Key, contentType, bytes.byteLength, nowIso)
        .run();
    } catch (err) {
      await env.PHOTOS_BUCKET.delete(r2Key);
      throw err;
    }

    return jsonResponse(
      request,
      env,
      { id: photoId, path: r2Key, coupleId, mimeType: contentType, sizeBytes: bytes.byteLength },
      201,
    );
  }

  if (method === 'DELETE' && photoFileMatch?.[1]) {
    const photoId = photoFileMatch[1];
    const photo = await env.DB.prepare(
      'SELECT id, couple_id, r2_key FROM photo_objects WHERE id = ? LIMIT 1',
    )
      .bind(photoId)
      .first<{ id: string; couple_id: string; r2_key: string }>();

    if (!photo) {
      return errorResponse(request, env, 'NOT_FOUND', 'Photo not found.', 404);
    }
    if (photo.couple_id !== coupleId) {
      return errorResponse(request, env, 'FORBIDDEN', 'Cannot delete another couple photo.', 403);
    }

    await env.PHOTOS_BUCKET.delete(photo.r2_key);
    await env.DB.prepare('DELETE FROM photo_objects WHERE id = ? AND couple_id = ?')
      .bind(photoId, coupleId)
      .run();

    return jsonResponse(request, env, { ok: true, deletedId: photoId });
  }

  return null;
}
