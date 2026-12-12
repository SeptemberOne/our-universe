import {
  fromHex,
  hashPasswordPbkdf2,
  randomHex,
  sha256Hex,
  signAccessToken,
  timingSafeEqual,
  verifyPasswordPbkdf2,
} from '../crypto.js';
import {
  authenticateRequest,
  checkRateLimit,
  clearAuthRateLimit,
  errorResponse,
  jsonResponse,
  readJsonBody,
  recordFailedAuthAttempt,
} from '../http.js';
import type { Env } from '../types.js';

const ACCESS_TOKEN_TTL_SECONDS = 900; // 15 minutes
const SESSION_TTL_DAYS = 365; // 1-year sliding refresh session (renewed on every refresh)
const ROTATION_GRACE_MS = 120_000; // 2-minute grace window for dropped responses / concurrent refreshes
const RESET_TOKEN_TTL_MINUTES = 15;

function getPbkdf2Iterations(env: Env): number {
  const parsed = Number.parseInt(env.PBKDF2_ITERATIONS ?? '100000', 10);
  if (!Number.isFinite(parsed) || parsed < 10000) {
    return 100000;
  }
  return Math.min(parsed, 100000);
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

export async function handleAuthRoutes(
  request: Request,
  env: Env,
  path: string,
): Promise<Response | null> {
  const method = request.method.toUpperCase();
  const clientIp = request.headers.get('cf-connecting-ip') ?? 'unknown';

  if (method === 'POST' && path === '/api/auth/register') {
    const rateKey = `register:${clientIp}`;
    const rate = await checkRateLimit(env, rateKey);
    if (!rate.allowed) {
      return errorResponse(
        request,
        env,
        'RATE_LIMITED',
        'Too many attempts. Please try again later.',
        429,
        { 'retry-after': String(rate.retryAfterSeconds ?? 900) },
      );
    }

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
      return errorResponse(
        request,
        env,
        'INVALID_INPUT',
        'Valid email and password (>= 8 characters) are required.',
        400,
      );
    }
    if (displayName.length < 1 || displayName.length > 60) {
      return errorResponse(request, env, 'INVALID_INPUT', 'Display name must be 1-60 chars.', 400);
    }

    const existing = await env.DB.prepare('SELECT id FROM users WHERE email = ? LIMIT 1')
      .bind(email)
      .first<{ id: string }>();
    if (existing) {
      await recordFailedAuthAttempt(env, rateKey);
      return errorResponse(request, env, 'EMAIL_TAKEN', 'Email already registered.', 409);
    }

    const userId = crypto.randomUUID();
    const saltHex = randomHex(16);
    const iterations = getPbkdf2Iterations(env);
    const passwordHash = await hashPasswordPbkdf2(password, saltHex, iterations);
    const nowIso = new Date().toISOString();

    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO users (id, email, email_verified, password_hash, password_salt, password_iterations, must_reset_password, created_at, updated_at)
         VALUES (?, ?, 0, ?, ?, ?, 0, ?, ?)`,
      ).bind(userId, email, passwordHash, saltHex, iterations, nowIso, nowIso),
      env.DB.prepare(
        'INSERT INTO profiles (id, display_name, preferred_language, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
      ).bind(userId, displayName, preferredLanguage, nowIso, nowIso),
    ]);

    const tokens = await createSessionTokens(env, { id: userId, email });
    return jsonResponse(
      request,
      env,
      {
        user: { id: userId, email, displayName, preferredLanguage },
        ...tokens,
      },
      201,
    );
  }

  if (method === 'POST' && path === '/api/auth/login') {
    const body = await readJsonBody<{ email?: string; password?: string }>(request);
    const email = body?.email?.trim().toLowerCase() ?? '';
    const password = body?.password ?? '';
    if (!email || !password) {
      return errorResponse(request, env, 'INVALID_INPUT', 'Email and password are required.', 400);
    }

    const rateKey = `login:${clientIp}:${email}`;
    const rate = await checkRateLimit(env, rateKey);
    if (!rate.allowed) {
      return errorResponse(
        request,
        env,
        'RATE_LIMITED',
        'Too many failed login attempts. Please wait before trying again.',
        429,
        { 'retry-after': String(rate.retryAfterSeconds ?? 900) },
      );
    }

    const user = await env.DB.prepare(
      `SELECT id, email, password_hash, password_salt, password_iterations, must_reset_password
       FROM users WHERE email = ? LIMIT 1`,
    )
      .bind(email)
      .first<{
        id: string;
        email: string;
        password_hash: string;
        password_salt: string;
        password_iterations: number;
        must_reset_password: number;
      }>();

    if (!user) {
      await recordFailedAuthAttempt(env, rateKey);
      return errorResponse(request, env, 'INVALID_CREDENTIALS', 'Invalid email or password.', 401);
    }

    if (user.must_reset_password === 1) {
      return errorResponse(
        request,
        env,
        'PASSWORD_RESET_REQUIRED',
        'Account migration requires setting a new password via recovery.',
        403,
      );
    }

    const ok = await verifyPasswordPbkdf2(
      password,
      user.password_salt,
      user.password_iterations,
      user.password_hash,
    );
    if (!ok) {
      await recordFailedAuthAttempt(env, rateKey);
      return errorResponse(request, env, 'INVALID_CREDENTIALS', 'Invalid email or password.', 401);
    }

    await clearAuthRateLimit(env, rateKey);

    const profile = await env.DB.prepare(
      'SELECT display_name, preferred_language FROM profiles WHERE id = ? LIMIT 1',
    )
      .bind(user.id)
      .first<{ display_name: string; preferred_language: string }>();

    const tokens = await createSessionTokens(env, { id: user.id, email: user.email });
    return jsonResponse(request, env, {
      user: {
        id: user.id,
        email: user.email,
        displayName: profile?.display_name ?? email,
        preferredLanguage: profile?.preferred_language ?? 'en',
      },
      ...tokens,
    });
  }

  if (method === 'POST' && path === '/api/auth/refresh') {
    const body = await readJsonBody<{ refreshToken?: string }>(request);
    const refreshToken = body?.refreshToken?.trim() ?? '';
    if (!refreshToken) {
      return errorResponse(request, env, 'INVALID_TOKEN', 'Refresh token is required.', 400);
    }

    const tokenHash = await sha256Hex(refreshToken);
    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    const graceCutoffIso = new Date(now - ROTATION_GRACE_MS).toISOString();

    const row = await env.DB.prepare(
      `SELECT s.id AS session_id, s.user_id, s.token_hash AS current_token_hash, u.email
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE (s.token_hash = ? OR (s.previous_token_hash = ? AND s.rotated_at > ?))
         AND s.revoked_at IS NULL
         AND s.expires_at > ?
       LIMIT 1`,
    )
      .bind(tokenHash, tokenHash, graceCutoffIso, nowIso)
      .first<{
        session_id: string;
        user_id: string;
        current_token_hash: string;
        email: string;
      }>();

    if (!row) {
      return errorResponse(request, env, 'SESSION_REVOKED', 'Session is invalid or revoked.', 401);
    }

    const nextRefreshToken = randomHex(32);
    const nextRefreshHash = await sha256Hex(nextRefreshToken);
    const nextExpiresAt = new Date(now + SESSION_TTL_DAYS * 86400_000).toISOString();
    const previousHashToKeep = row.current_token_hash === tokenHash ? tokenHash : tokenHash;

    await env.DB.prepare(
      `UPDATE sessions
       SET token_hash = ?,
           previous_token_hash = ?,
           rotated_at = ?,
           expires_at = ?
       WHERE id = ? AND revoked_at IS NULL`,
    )
      .bind(nextRefreshHash, previousHashToKeep, nowIso, nextExpiresAt, row.session_id)
      .run();

    const accessToken = await signAccessToken(
      {
        sub: row.user_id,
        sid: row.session_id,
        email: row.email,
        exp: Math.floor(now / 1000) + ACCESS_TOKEN_TTL_SECONDS,
      },
      env.AUTH_SIGNING_SECRET,
    );

    return jsonResponse(request, env, {
      accessToken,
      refreshToken: nextRefreshToken,
      expiresAt: nextExpiresAt,
    });
  }

  if (method === 'POST' && path === '/api/auth/logout') {
    const auth = await authenticateRequest(request, env);
    if (!auth) {
      return errorResponse(request, env, 'UNAUTHORIZED', 'Authentication required.', 401);
    }
    await env.DB.prepare(
      'UPDATE sessions SET revoked_at = ?, previous_token_hash = NULL WHERE id = ?',
    )
      .bind(new Date().toISOString(), auth.sessionId)
      .run();
    return jsonResponse(request, env, { ok: true, revokedSessionId: auth.sessionId });
  }

  if (method === 'GET' && path === '/api/auth/me') {
    const auth = await authenticateRequest(request, env);
    if (!auth) {
      return errorResponse(request, env, 'UNAUTHORIZED', 'Authentication required.', 401);
    }
    const profile = await env.DB.prepare(
      'SELECT id, display_name, preferred_language FROM profiles WHERE id = ? LIMIT 1',
    )
      .bind(auth.userId)
      .first<{ id: string; display_name: string; preferred_language: string }>();
    return jsonResponse(request, env, {
      user: {
        id: auth.userId,
        email: auth.email,
        displayName: profile?.display_name ?? auth.email,
        preferredLanguage: profile?.preferred_language ?? 'en',
      },
    });
  }

  // Admin-issued one-time recovery token for account migration or forgotten password (zero external email provider needed)
  if (method === 'POST' && path === '/api/auth/password-reset/issue') {
    const adminSecret = env.RECOVERY_ADMIN_SECRET?.trim() ?? '';
    const providedSecret = request.headers.get('x-recovery-admin-secret')?.trim() ?? '';
    if (!adminSecret || !providedSecret) {
      return errorResponse(request, env, 'FORBIDDEN', 'Recovery admin secret required.', 403);
    }
    const a = new TextEncoder().encode(adminSecret);
    const b = new TextEncoder().encode(providedSecret);
    if (!timingSafeEqual(a, b)) {
      return errorResponse(request, env, 'FORBIDDEN', 'Invalid recovery admin secret.', 403);
    }

    const body = await readJsonBody<{ email?: string }>(request);
    const email = body?.email?.trim().toLowerCase() ?? '';
    if (!email) {
      return errorResponse(request, env, 'INVALID_INPUT', 'Email is required.', 400);
    }

    const user = await env.DB.prepare('SELECT id FROM users WHERE email = ? LIMIT 1')
      .bind(email)
      .first<{ id: string }>();
    if (!user) {
      return errorResponse(request, env, 'NOT_FOUND', 'User not found.', 404);
    }

    const resetToken = `rst_${randomHex(24)}`;
    const tokenHash = await sha256Hex(resetToken);
    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    const expiresAt = new Date(now + RESET_TOKEN_TTL_MINUTES * 60_000).toISOString();

    await env.DB.prepare(
      `INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at, used_at, created_at)
       VALUES (?, ?, ?, ?, NULL, ?)`,
    )
      .bind(crypto.randomUUID(), user.id, tokenHash, expiresAt, nowIso)
      .run();

    return jsonResponse(request, env, { resetToken, expiresAt }, 201);
  }

  if (method === 'POST' && path === '/api/auth/password-reset/confirm') {
    const rateKey = `reset:${clientIp}`;
    const rate = await checkRateLimit(env, rateKey);
    if (!rate.allowed) {
      return errorResponse(
        request,
        env,
        'RATE_LIMITED',
        'Too many password reset attempts.',
        429,
        { 'retry-after': String(rate.retryAfterSeconds ?? 900) },
      );
    }

    const body = await readJsonBody<{ token?: string; newPassword?: string }>(request);
    const token = body?.token?.trim() ?? '';
    const newPassword = body?.newPassword ?? '';
    if (!token || newPassword.length < 8) {
      return errorResponse(
        request,
        env,
        'INVALID_INPUT',
        'Reset token and newPassword (>= 8 chars) are required.',
        400,
      );
    }

    const tokenHash = await sha256Hex(token);
    const nowIso = new Date().toISOString();
    const row = await env.DB.prepare(
      `SELECT id, user_id, expires_at, used_at
       FROM password_reset_tokens
       WHERE token_hash = ?
       LIMIT 1`,
    )
      .bind(tokenHash)
      .first<{ id: string; user_id: string; expires_at: string; used_at: string | null }>();

    if (!row || row.used_at || row.expires_at <= nowIso) {
      await recordFailedAuthAttempt(env, rateKey);
      return errorResponse(
        request,
        env,
        'INVALID_RESET_TOKEN',
        'Reset token is invalid or expired.',
        400,
      );
    }

    const saltHex = randomHex(16);
    const iterations = getPbkdf2Iterations(env);
    const passwordHash = await hashPasswordPbkdf2(newPassword, saltHex, iterations);

    const batchRes = await env.DB.batch([
      env.DB.prepare(
        'UPDATE password_reset_tokens SET used_at = ? WHERE id = ? AND used_at IS NULL',
      ).bind(nowIso, row.id),
      env.DB.prepare(
        `UPDATE users
         SET password_hash = ?, password_salt = ?, password_iterations = ?, must_reset_password = 0, updated_at = ?
         WHERE id = ?`,
      ).bind(passwordHash, saltHex, iterations, nowIso, row.user_id),
      // Revoke all existing sessions on password reset
      env.DB.prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL').bind(
        nowIso,
        row.user_id,
      ),
    ]);

    if ((batchRes[0]?.meta.changes ?? 0) !== 1) {
      return errorResponse(request, env, 'INVALID_RESET_TOKEN', 'Reset token already used.', 409);
    }

    await clearAuthRateLimit(env, rateKey);
    return jsonResponse(request, env, { ok: true, passwordUpdated: true });
  }

  void fromHex;
  return null;
}
