import { verifyAccessToken } from './crypto.js';
import type { AuthContext, Env } from './types.js';

export function buildCorsHeaders(request: Request, env: Env): Record<string, string> {
  const origin = request.headers.get('origin') ?? '';
  const allowedRaw = (env.ALLOWED_ORIGINS ?? 'https://our-universe-1vq.pages.dev,http://localhost:8081')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  let allowOrigin = allowedRaw[0] ?? 'https://our-universe-1vq.pages.dev';
  if (origin) {
    const isPreview = /^https:\/\/[a-z0-9-]+\.our-universe-1vq\.pages\.dev$/i.test(origin);
    if (allowedRaw.includes(origin) || isPreview) {
      allowOrigin = origin;
    }
  }

  return {
    'access-control-allow-origin': allowOrigin,
    'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'access-control-allow-headers': 'authorization, content-type, x-recovery-admin-secret',
    'access-control-max-age': '86400',
    vary: 'Origin',
  };
}

export function jsonResponse(
  request: Request,
  env: Env,
  data: unknown,
  status = 200,
  extraHeaders?: Record<string, string>,
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...buildCorsHeaders(request, env),
      ...extraHeaders,
    },
  });
}

export function errorResponse(
  request: Request,
  env: Env,
  code: string,
  message: string,
  status: number,
  extraHeaders?: Record<string, string>,
): Response {
  return jsonResponse(request, env, { error: { code, message } }, status, extraHeaders);
}

export async function readJsonBody<T>(request: Request): Promise<T | null> {
  try {
    return (await request.json()) as T;
  } catch {
    return null;
  }
}

export async function authenticateRequest(request: Request, env: Env): Promise<AuthContext | null> {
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

export async function getMemberCoupleId(env: Env, userId: string): Promise<string | null> {
  const row = await env.DB.prepare('SELECT couple_id FROM couple_members WHERE user_id = ? LIMIT 1')
    .bind(userId)
    .first<{ couple_id: string }>();
  return row?.couple_id ?? null;
}

const RATE_LIMIT_WINDOW_MS = 15 * 60_000;
const RATE_LIMIT_MAX_ATTEMPTS = 5;

export async function checkRateLimit(
  env: Env,
  rateKey: string,
): Promise<{ readonly allowed: boolean; readonly retryAfterSeconds?: number }> {
  const now = Date.now();
  const row = await env.DB.prepare(
    'SELECT attempts, window_start, locked_until FROM auth_rate_limits WHERE rate_key = ? LIMIT 1',
  )
    .bind(rateKey)
    .first<{ attempts: number; window_start: string; locked_until: string | null }>();

  if (!row) {
    return { allowed: true };
  }

  if (row.locked_until) {
    const lockedUntilMs = Date.parse(row.locked_until);
    if (Number.isFinite(lockedUntilMs) && lockedUntilMs > now) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((lockedUntilMs - now) / 1000)),
      };
    }
  }

  const windowStartMs = Date.parse(row.window_start);
  if (Number.isFinite(windowStartMs) && now - windowStartMs > RATE_LIMIT_WINDOW_MS) {
    return { allowed: true };
  }

  if (row.attempts >= RATE_LIMIT_MAX_ATTEMPTS) {
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((windowStartMs + RATE_LIMIT_WINDOW_MS - now) / 1000),
    );
    return { allowed: false, retryAfterSeconds };
  }

  return { allowed: true };
}

export async function recordFailedAuthAttempt(env: Env, rateKey: string): Promise<void> {
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const row = await env.DB.prepare(
    'SELECT attempts, window_start FROM auth_rate_limits WHERE rate_key = ? LIMIT 1',
  )
    .bind(rateKey)
    .first<{ attempts: number; window_start: string }>();

  if (!row || now - Date.parse(row.window_start) > RATE_LIMIT_WINDOW_MS) {
    await env.DB.prepare(
      `INSERT INTO auth_rate_limits (rate_key, attempts, window_start, locked_until)
       VALUES (?, 1, ?, NULL)
       ON CONFLICT (rate_key) DO UPDATE SET attempts = 1, window_start = excluded.window_start, locked_until = NULL`,
    )
      .bind(rateKey, nowIso)
      .run();
    return;
  }

  const nextAttempts = row.attempts + 1;
  const lockedUntil =
    nextAttempts >= RATE_LIMIT_MAX_ATTEMPTS
      ? new Date(now + RATE_LIMIT_WINDOW_MS).toISOString()
      : null;

  await env.DB.prepare(
    'UPDATE auth_rate_limits SET attempts = ?, locked_until = ? WHERE rate_key = ?',
  )
    .bind(nextAttempts, lockedUntil, rateKey)
    .run();
}

export async function clearAuthRateLimit(env: Env, rateKey: string): Promise<void> {
  await env.DB.prepare('DELETE FROM auth_rate_limits WHERE rate_key = ?').bind(rateKey).run();
}
