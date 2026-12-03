import {
  hashPasswordPbkdf2,
  randomHex,
  sha256Hex,
  signAccessToken,
  signPhotoAccessToken,
  verifyAccessToken,
  verifyPasswordPbkdf2,
  verifyPhotoAccessToken,
} from './crypto.js';
import type { AuthContext, Env } from './types.js';

const ACCESS_TOKEN_TTL_SECONDS = 900; // 15 minutes
const SESSION_TTL_DAYS = 30;
const PHOTO_SIGNED_URL_TTL_SECONDS = 3600; // 1 hour
const MAX_PHOTO_BYTES = 10 * 1024 * 1024;

const ALLOWED_MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'image/heif': 'heif',
};

function json(data: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...extraHeaders,
    },
  });
}

function errorJson(code: string, message: string, status: number): Response {
  return json({ error: { code, message } }, status);
}

async function readJsonBody<T>(request: Request): Promise<T | null> {
  try {
    return (await request.json()) as T;
  } catch {
    return null;
  }
}

function getPbkdf2Iterations(env: Env): number {
  const parsed = Number.parseInt(env.PBKDF2_ITERATIONS ?? '10000', 10);
  if (!Number.isFinite(parsed) || parsed < 1000) {
    return 10000;
  }
  return Math.min(parsed, 100000);
}

async function authenticateRequest(request: Request, env: Env): Promise<AuthContext | null> {
  const authHeader = request.headers.get('authorization') ?? '';
  if (!authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return null;
  }

  const payload = await verifyAccessToken(token, env.AUTH_SIGNING_SECRET);
  if (!payload) {
    return null;
  }

  // Verify the session is still active and not revoked in D1.
  const nowIso = new Date().toISOString();
  const session = await env.DB.prepare(
    'SELECT id FROM sessions WHERE id = ? AND user_id = ? AND revoked_at IS NULL AND expires_at > ? LIMIT 1',
  )
    .bind(payload.sid, payload.sub, nowIso)
    .first<{ id: string }>();

  if (!session) {
    return null;
  }

  return {
    userId: payload.sub,
    sessionId: payload.sid,
    email: payload.email,
  };
}

async function getMemberCoupleId(env: Env, userId: string): Promise<string | null> {
  const row = await env.DB.prepare('SELECT couple_id FROM couple_members WHERE user_id = ? LIMIT 1')
    .bind(userId)
    .first<{ couple_id: string }>();
  return row?.couple_id ?? null;
}

async function createSessionTokens(
  env: Env,
  user: { readonly id: string; readonly email: string },
): Promise<{
  readonly accessToken: string;
  readonly refreshToken: string;
  readonly expiresAt: string;
}> {
  const sessionId = crypto.randomUUID();
  const refreshToken = randomHex(32);
  const refreshTokenHash = await sha256Hex(refreshToken);
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const sessionExpiresAt = new Date(now + SESSION_TTL_DAYS * 86400_000).toISOString();

  await env.DB.prepare(
    'INSERT INTO sessions (id, user_id, token_hash, expires_at, revoked_at, created_at) VALUES (?, ?, ?, ?, NULL, ?)',
  )
    .bind(sessionId, user.id, refreshTokenHash, sessionExpiresAt, nowIso)
    .run();

  const accessToken = await signAccessToken(
    {
      sub: user.id,
      sid: sessionId,
      email: user.email,
      exp: Math.floor(now / 1000) + ACCESS_TOKEN_TTL_SECONDS,
    },
    env.AUTH_SIGNING_SECRET,
  );

  return { accessToken, refreshToken, expiresAt: sessionExpiresAt };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method.toUpperCase();

    if (method === 'GET' && path === '/api/health') {
      return json({ ok: true, service: 'our-universe-poc-api' });
    }

    // 1. CPU Benchmark for WebCrypto PBKDF2 in Workers
    if (method === 'GET' && path === '/api/benchmark/pbkdf2') {
      const salt = randomHex(16);
      const results: Record<string, number> = {};
      for (const iterations of [10000, 25000, 50000, 100000]) {
        const start = performance.now();
        await hashPasswordPbkdf2('benchmark-password-123!', salt, iterations);
        results[`iterations_${iterations}_ms`] = Number((performance.now() - start).toFixed(2));
      }
      return json({ ok: true, pbkdf2WallMs: results });
    }

    // 2. Auth: Register
    if (method === 'POST' && path === '/api/auth/register') {
      const body = await readJsonBody<{
        email?: string;
        password?: string;
        displayName?: string;
        preferredLanguage?: string;
      }>(request);
      const email = body?.email?.trim().toLowerCase() ?? '';
      const password = body?.password ?? '';
      const displayName = body?.displayName?.trim() || email.split('@')[0] || 'Starlight';
      const preferredLanguage = body?.preferredLanguage === 'zh-CN' ? 'zh-CN' : 'en';

      if (!email || !email.includes('@') || password.length < 8) {
        return errorJson('INVALID_INPUT', 'Valid email and password (>= 8 chars) are required.', 400);
      }
      if (displayName.length < 1 || displayName.length > 60) {
        return errorJson('INVALID_INPUT', 'Display name must be 1-60 characters.', 400);
      }

      const existing = await env.DB.prepare('SELECT id FROM users WHERE email = ? LIMIT 1')
        .bind(email)
        .first<{ id: string }>();
      if (existing) {
        return errorJson('EMAIL_TAKEN', 'An account with this email already exists.', 409);
      }

      const userId = crypto.randomUUID();
      const saltHex = randomHex(16);
      const iterations = getPbkdf2Iterations(env);
      const passwordHash = await hashPasswordPbkdf2(password, saltHex, iterations);
      const nowIso = new Date().toISOString();

      await env.DB.batch([
        env.DB.prepare(
          'INSERT INTO users (id, email, password_hash, password_salt, password_iterations, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        ).bind(userId, email, passwordHash, saltHex, iterations, nowIso, nowIso),
        env.DB.prepare(
          'INSERT INTO profiles (id, display_name, preferred_language, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
        ).bind(userId, displayName, preferredLanguage, nowIso, nowIso),
      ]);

      const tokens = await createSessionTokens(env, { id: userId, email });
      return json(
        {
          user: { id: userId, email, displayName, preferredLanguage },
          ...tokens,
        },
        201,
      );
    }

    // 3. Auth: Login
    if (method === 'POST' && path === '/api/auth/login') {
      const body = await readJsonBody<{ email?: string; password?: string }>(request);
      const email = body?.email?.trim().toLowerCase() ?? '';
      const password = body?.password ?? '';
      if (!email || !password) {
        return errorJson('INVALID_INPUT', 'Email and password are required.', 400);
      }

      const user = await env.DB.prepare(
        'SELECT id, email, password_hash, password_salt, password_iterations FROM users WHERE email = ? LIMIT 1',
      )
        .bind(email)
        .first<{
          id: string;
          email: string;
          password_hash: string;
          password_salt: string;
          password_iterations: number;
        }>();

      if (!user) {
        return errorJson('INVALID_CREDENTIALS', 'Invalid email or password.', 401);
      }

      const ok = await verifyPasswordPbkdf2(
        password,
        user.password_salt,
        user.password_iterations,
        user.password_hash,
      );
      if (!ok) {
        return errorJson('INVALID_CREDENTIALS', 'Invalid email or password.', 401);
      }

      const profile = await env.DB.prepare(
        'SELECT display_name, preferred_language FROM profiles WHERE id = ? LIMIT 1',
      )
        .bind(user.id)
        .first<{ display_name: string; preferred_language: string }>();

      const tokens = await createSessionTokens(env, { id: user.id, email: user.email });
      return json({
        user: {
          id: user.id,
          email: user.email,
          displayName: profile?.display_name ?? email,
          preferredLanguage: profile?.preferred_language ?? 'en',
        },
        ...tokens,
      });
    }

    // 4. Auth: Refresh session
    if (method === 'POST' && path === '/api/auth/refresh') {
      const body = await readJsonBody<{ refreshToken?: string }>(request);
      const refreshToken = body?.refreshToken?.trim() ?? '';
      if (!refreshToken) {
        return errorJson('INVALID_TOKEN', 'Refresh token is required.', 400);
      }
      const tokenHash = await sha256Hex(refreshToken);
      const nowIso = new Date().toISOString();

      const row = await env.DB.prepare(
        `SELECT s.id AS session_id, s.user_id, u.email
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ? AND s.revoked_at IS NULL AND s.expires_at > ?
         LIMIT 1`,
      )
        .bind(tokenHash, nowIso)
        .first<{ session_id: string; user_id: string; email: string }>();

      if (!row) {
        return errorJson('SESSION_REVOKED', 'Session is invalid or revoked.', 401);
      }

      // Rotate refresh token on use
      const nextRefreshToken = randomHex(32);
      const nextRefreshHash = await sha256Hex(nextRefreshToken);
      await env.DB.prepare('UPDATE sessions SET token_hash = ? WHERE id = ?')
        .bind(nextRefreshHash, row.session_id)
        .run();

      const accessToken = await signAccessToken(
        {
          sub: row.user_id,
          sid: row.session_id,
          email: row.email,
          exp: Math.floor(Date.now() / 1000) + ACCESS_TOKEN_TTL_SECONDS,
        },
        env.AUTH_SIGNING_SECRET,
      );

      return json({ accessToken, refreshToken: nextRefreshToken });
    }

    // 5. Auth: Logout (revoke session)
    if (method === 'POST' && path === '/api/auth/logout') {
      const auth = await authenticateRequest(request, env);
      if (!auth) {
        return errorJson('UNAUTHORIZED', 'Authentication required.', 401);
      }
      await env.DB.prepare('UPDATE sessions SET revoked_at = ? WHERE id = ?')
        .bind(new Date().toISOString(), auth.sessionId)
        .run();
      return json({ ok: true, revokedSessionId: auth.sessionId });
    }

    // 6. Auth: Me
    if (method === 'GET' && path === '/api/auth/me') {
      const auth = await authenticateRequest(request, env);
      if (!auth) {
        return errorJson('UNAUTHORIZED', 'Authentication required.', 401);
      }
      const profile = await env.DB.prepare(
        'SELECT id, display_name, preferred_language FROM profiles WHERE id = ? LIMIT 1',
      )
        .bind(auth.userId)
        .first<{ id: string; display_name: string; preferred_language: string }>();
      return json({
        user: {
          id: auth.userId,
          email: auth.email,
          displayName: profile?.display_name ?? auth.email,
          preferredLanguage: profile?.preferred_language ?? 'en',
        },
      });
    }

    // 7. Signed Photo Download (works with either Bearer token OR short-lived HMAC-signed URL)
    const photoFileMatch = path.match(/^\/api\/photos\/([0-9a-f-]+)$/i);
    if (method === 'GET' && photoFileMatch) {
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
        return errorJson('NOT_FOUND', 'Photo not found.', 404);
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
        return errorJson('FORBIDDEN', 'You do not have access to this private photo.', 403);
      }

      const object = await env.PHOTOS_BUCKET.get(photo.r2_key);
      if (!object || !object.body) {
        return errorJson('NOT_FOUND', 'Photo binary missing from R2 storage.', 404);
      }

      return new Response(object.body, {
        status: 200,
        headers: {
          'content-type': photo.mime_type,
          'content-length': String(photo.size_bytes),
          'cache-control': 'private, max-age=3600',
        },
      });
    }

    // All remaining routes require Bearer authentication
    const auth = await authenticateRequest(request, env);
    if (!auth) {
      return errorJson('UNAUTHORIZED', 'Authentication required.', 401);
    }

    // 8. Couple: Create Space (Slot 1)
    if (method === 'POST' && path === '/api/couple') {
      const existingCouple = await getMemberCoupleId(env, auth.userId);
      if (existingCouple) {
        return errorJson('ALREADY_IN_COUPLE', 'User already belongs to a couple space.', 409);
      }

      const body = await readJsonBody<{ title?: string }>(request);
      const title = body?.title?.trim() || 'Our Universe';
      if (title.length < 1 || title.length > 80) {
        return errorJson('INVALID_INPUT', 'Couple title must be 1-80 characters.', 400);
      }

      const coupleId = crypto.randomUUID();
      const nowIso = new Date().toISOString();

      await env.DB.batch([
        env.DB.prepare('INSERT INTO couples (id, title, created_by, created_at) VALUES (?, ?, ?, ?)').bind(
          coupleId,
          title,
          auth.userId,
          nowIso,
        ),
        env.DB.prepare(
          "INSERT INTO couple_members (couple_id, user_id, member_slot, role, joined_at) VALUES (?, ?, 1, 'owner', ?)",
        ).bind(coupleId, auth.userId, nowIso),
      ]);

      return json({ coupleId, title }, 201);
    }

    // 9. Couple: Get Snapshot
    if (method === 'GET' && path === '/api/couple') {
      const coupleId = await getMemberCoupleId(env, auth.userId);
      if (!coupleId) {
        return json({ couple: null, members: [], invitations: [] });
      }

      const [couple, membersRes, invitationsRes] = await Promise.all([
        env.DB.prepare('SELECT id, title, created_by, created_at FROM couples WHERE id = ? LIMIT 1')
          .bind(coupleId)
          .first<{ id: string; title: string; created_by: string; created_at: string }>(),
        env.DB.prepare(
          `SELECT cm.couple_id, cm.user_id, cm.member_slot, cm.role, cm.joined_at, p.display_name, p.preferred_language
           FROM couple_members cm
           JOIN profiles p ON p.id = cm.user_id
           WHERE cm.couple_id = ?
           ORDER BY cm.member_slot ASC`,
        )
          .bind(coupleId)
          .all(),
        env.DB.prepare(
          `SELECT id, couple_id, invited_by, status, expires_at, created_at
           FROM couple_invitations
           WHERE couple_id = ? AND status = 'pending' AND expires_at > ?
           ORDER BY created_at DESC`,
        )
          .bind(coupleId, new Date().toISOString())
          .all(),
      ]);

      return json({
        couple,
        members: membersRes.results,
        invitations: invitationsRes.results,
      });
    }

    // 10. Couple: Create Invitation (hashed token stored, plaintext returned once)
    if (method === 'POST' && path === '/api/couple/invitations') {
      const coupleId = await getMemberCoupleId(env, auth.userId);
      if (!coupleId) {
        return errorJson('COUPLE_REQUIRED', 'Create a couple space before inviting a partner.', 400);
      }

      const memberCount = await env.DB.prepare(
        'SELECT COUNT(*) AS cnt FROM couple_members WHERE couple_id = ?',
      )
        .bind(coupleId)
        .first<{ cnt: number }>();
      if ((memberCount?.cnt ?? 0) >= 2) {
        return errorJson('COUPLE_FULL', 'This couple space already has two members.', 409);
      }

      const body = await readJsonBody<{ ttlHours?: number }>(request);
      const ttlHours =
        typeof body?.ttlHours === 'number' && Number.isFinite(body.ttlHours)
          ? body.ttlHours
          : 24;
      const now = Date.now();
      const nowIso = new Date(now).toISOString();
      const expiresAt = new Date(now + ttlHours * 3600_000).toISOString();
      const invitationId = crypto.randomUUID();
      const plaintextToken = `ou_${randomHex(24)}`;
      const tokenHash = await sha256Hex(plaintextToken);

      await env.DB.prepare(
        `INSERT INTO couple_invitations (id, couple_id, invited_by, token_hash, status, expires_at, created_at)
         VALUES (?, ?, ?, ?, 'pending', ?, ?)`,
      )
        .bind(invitationId, coupleId, auth.userId, tokenHash, expiresAt, nowIso)
        .run();

      return json({ invitationId, token: plaintextToken, expiresAt }, 201);
    }

    // 11. Couple: Revoke Invitation
    if (method === 'POST' && path === '/api/couple/invitations/revoke') {
      const coupleId = await getMemberCoupleId(env, auth.userId);
      if (!coupleId) {
        return errorJson('COUPLE_REQUIRED', 'No couple space found.', 400);
      }

      const body = await readJsonBody<{ invitationId?: string }>(request);
      const invitationId = body?.invitationId?.trim() ?? '';
      if (!invitationId) {
        return errorJson('INVALID_INPUT', 'invitationId is required.', 400);
      }

      const res = await env.DB.prepare(
        `UPDATE couple_invitations
         SET status = 'revoked', revoked_at = ?
         WHERE id = ? AND couple_id = ? AND status = 'pending'`,
      )
        .bind(new Date().toISOString(), invitationId, coupleId)
        .run();

      if ((res.meta.changes ?? 0) === 0) {
        return errorJson('INVITATION_NOT_FOUND', 'Pending invitation not found.', 404);
      }
      return json({ ok: true, revoked: true });
    }

    // 12. Couple: Accept Invitation (atomic 2-member limit, no self-invite, single-use)
    if (method === 'POST' && path === '/api/couple/invitations/accept') {
      const callerCoupleId = await getMemberCoupleId(env, auth.userId);
      if (callerCoupleId) {
        return errorJson('ALREADY_IN_COUPLE', 'You already belong to a couple space.', 409);
      }

      const body = await readJsonBody<{ token?: string }>(request);
      const plaintextToken = body?.token?.trim() ?? '';
      if (!plaintextToken) {
        return errorJson('INVALID_INPUT', 'Invitation token is required.', 400);
      }

      const tokenHash = await sha256Hex(plaintextToken);
      const invitation = await env.DB.prepare(
        `SELECT id, couple_id, invited_by, status, expires_at
         FROM couple_invitations
         WHERE token_hash = ?
         LIMIT 1`,
      )
        .bind(tokenHash)
        .first<{
          id: string;
          couple_id: string;
          invited_by: string;
          status: string;
          expires_at: string;
        }>();

      if (!invitation) {
        return errorJson('INVALID_INVITATION', 'Invitation token is invalid.', 404);
      }
      if (invitation.invited_by === auth.userId) {
        return errorJson('SELF_INVITE_FORBIDDEN', 'You cannot accept your own invitation.', 403);
      }
      if (invitation.status !== 'pending') {
        return errorJson('INVITATION_USED_OR_REVOKED', `Invitation is ${invitation.status}.`, 409);
      }
      const nowIso = new Date().toISOString();
      if (invitation.expires_at <= nowIso) {
        return errorJson('INVITATION_EXPIRED', 'Invitation token has expired.', 410);
      }

      // Check existing member count before atomic batch; PRIMARY KEY (couple_id, member_slot)
      // and slot=2 also guarantee at the SQLite constraint layer that a 3rd member cannot join.
      const countRow = await env.DB.prepare(
        'SELECT COUNT(*) AS cnt FROM couple_members WHERE couple_id = ?',
      )
        .bind(invitation.couple_id)
        .first<{ cnt: number }>();

      if ((countRow?.cnt ?? 0) >= 2) {
        return errorJson('COUPLE_FULL', 'This couple space already has two members.', 409);
      }

      try {
        const batchResults = await env.DB.batch([
          env.DB.prepare(
            `UPDATE couple_invitations
             SET status = 'accepted', accepted_by = ?, accepted_at = ?
             WHERE id = ? AND status = 'pending' AND expires_at > ?`,
          ).bind(auth.userId, nowIso, invitation.id, nowIso),
          env.DB.prepare(
            `INSERT INTO couple_members (couple_id, user_id, member_slot, role, joined_at)
             VALUES (?, ?, 2, 'member', ?)`,
          ).bind(invitation.couple_id, auth.userId, nowIso),
        ]);

        if ((batchResults[0]?.meta.changes ?? 0) !== 1) {
          return errorJson('INVITATION_RACE', 'Invitation could not be redeemed.', 409);
        }
      } catch {
        return errorJson('COUPLE_FULL', 'This couple space already has two members.', 409);
      }

      return json({ coupleId: invitation.couple_id, memberSlot: 2 });
    }

    // 13. Photos: Upload to Private R2 Bucket
    if (method === 'POST' && path === '/api/photos') {
      const coupleId = await getMemberCoupleId(env, auth.userId);
      if (!coupleId) {
        return errorJson('COUPLE_REQUIRED', 'Join a couple space before uploading photos.', 400);
      }

      const contentType =
        (request.headers.get('content-type') ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
      const ext = ALLOWED_MIME_TO_EXT[contentType];
      if (!ext) {
        return errorJson('UNSUPPORTED_MIME', 'Unsupported image MIME type.', 400);
      }

      const bytes = await request.arrayBuffer();
      if (bytes.byteLength === 0) {
        return errorJson('EMPTY_FILE', 'Uploaded file is empty.', 400);
      }
      if (bytes.byteLength > MAX_PHOTO_BYTES) {
        return errorJson('FILE_TOO_LARGE', 'File exceeds 10 MiB limit.', 413);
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

      return json({ id: photoId, coupleId, mimeType: contentType, sizeBytes: bytes.byteLength }, 201);
    }

    // 14. Photos: List Couple Photos with Signed Worker URLs
    if (method === 'GET' && path === '/api/photos') {
      const coupleId = await getMemberCoupleId(env, auth.userId);
      if (!coupleId) {
        return json({ photos: [] });
      }

      const rows = await env.DB.prepare(
        `SELECT id, couple_id, uploaded_by, mime_type, size_bytes, created_at
         FROM photo_objects
         WHERE couple_id = ?
         ORDER BY created_at DESC`,
      )
        .bind(coupleId)
        .all<{
          id: string;
          couple_id: string;
          uploaded_by: string;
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
            coupleId: row.couple_id,
            uploadedBy: row.uploaded_by,
            mimeType: row.mime_type,
            sizeBytes: row.size_bytes,
            createdAt: row.created_at,
            signedUrl: `${url.origin}/api/photos/${row.id}?exp=${exp}&sig=${sig}`,
          };
        }),
      );

      return json({ photos });
    }

    // 15. Photos: Delete
    if (method === 'DELETE' && photoFileMatch?.[1]) {
      const photoId = photoFileMatch[1];
      const coupleId = await getMemberCoupleId(env, auth.userId);
      if (!coupleId) {
        return errorJson('FORBIDDEN', 'No couple space found.', 403);
      }

      const photo = await env.DB.prepare(
        'SELECT id, couple_id, r2_key FROM photo_objects WHERE id = ? LIMIT 1',
      )
        .bind(photoId)
        .first<{ id: string; couple_id: string; r2_key: string }>();

      if (!photo) {
        return errorJson('NOT_FOUND', 'Photo not found.', 404);
      }
      if (photo.couple_id !== coupleId) {
        return errorJson('FORBIDDEN', 'Cannot delete another couple photo.', 403);
      }

      await env.PHOTOS_BUCKET.delete(photo.r2_key);
      await env.DB.prepare('DELETE FROM photo_objects WHERE id = ? AND couple_id = ?')
        .bind(photoId, coupleId)
        .run();

      return json({ ok: true, deletedId: photoId });
    }

    return errorJson('NOT_FOUND', 'Route not found.', 404);
  },
};
