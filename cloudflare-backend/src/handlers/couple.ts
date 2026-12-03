import { randomHex, sha256Hex } from '../crypto.js';
import {
  errorResponse,
  getMemberCoupleId,
  jsonResponse,
  readJsonBody,
} from '../http.js';
import type { AuthContext, Env } from '../types.js';

export async function handleCoupleRoutes(
  request: Request,
  env: Env,
  path: string,
  auth: AuthContext,
): Promise<Response | null> {
  const method = request.method.toUpperCase();

  if (method === 'PATCH' && path === '/api/couple/profile') {
    const body = await readJsonBody<{ displayName?: string; preferredLanguage?: string }>(request);
    const updates: string[] = [];
    const values: unknown[] = [];

    if (typeof body?.displayName === 'string') {
      const cleanName = body.displayName.trim();
      if (cleanName.length < 1 || cleanName.length > 60) {
        return errorResponse(request, env, 'INVALID_INPUT', 'Display name must be 1-60 chars.', 400);
      }
      updates.push('display_name = ?');
      values.push(cleanName);
    }

    if (body?.preferredLanguage === 'en' || body?.preferredLanguage === 'zh-CN') {
      updates.push('preferred_language = ?');
      values.push(body.preferredLanguage);
    }

    if (updates.length === 0) {
      return errorResponse(request, env, 'INVALID_INPUT', 'No valid profile fields provided.', 400);
    }

    updates.push('updated_at = ?');
    values.push(new Date().toISOString(), auth.userId);

    await env.DB.prepare(`UPDATE profiles SET ${updates.join(', ')} WHERE id = ?`)
      .bind(...values)
      .run();

    return jsonResponse(request, env, { ok: true });
  }

  if (method === 'POST' && path === '/api/couple') {
    const existingCouple = await getMemberCoupleId(env, auth.userId);
    if (existingCouple) {
      return errorResponse(request, env, 'ALREADY_IN_COUPLE', 'Already in a couple space.', 409);
    }

    const body = await readJsonBody<{ title?: string }>(request);
    const title = body?.title?.trim() || 'Our Universe';
    if (title.length < 1 || title.length > 80) {
      return errorResponse(request, env, 'INVALID_INPUT', 'Couple title must be 1-80 chars.', 400);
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
      env.DB.prepare(
        'INSERT OR IGNORE INTO couple_star_wallets (couple_id, star_balance, lifetime_stars, updated_at) VALUES (?, 0, 0, ?)',
      ).bind(coupleId, nowIso),
    ]);

    return jsonResponse(request, env, { coupleId, title }, 201);
  }

  if (method === 'GET' && path === '/api/couple') {
    const coupleId = await getMemberCoupleId(env, auth.userId);
    if (!coupleId) {
      const ownProfile = await env.DB.prepare(
        'SELECT id, display_name, preferred_language FROM profiles WHERE id = ? LIMIT 1',
      )
        .bind(auth.userId)
        .first<{ id: string; display_name: string; preferred_language: string }>();

      return jsonResponse(request, env, {
        couple: null,
        members: [],
        profiles: ownProfile ? [ownProfile] : [],
        invitations: [],
      });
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
        .all<{
          couple_id: string;
          user_id: string;
          member_slot: number;
          role: string;
          joined_at: string;
          display_name: string;
          preferred_language: string;
        }>(),
      env.DB.prepare(
        `SELECT id, couple_id, invited_by, status, expires_at, created_at
         FROM couple_invitations
         WHERE couple_id = ? AND status = 'pending' AND expires_at > ?
         ORDER BY created_at DESC
         LIMIT 5`,
      )
        .bind(coupleId, new Date().toISOString())
        .all(),
    ]);

    return jsonResponse(request, env, {
      couple,
      members: membersRes.results.map((m) => ({
        couple_id: m.couple_id,
        user_id: m.user_id,
        member_slot: m.member_slot,
        role: m.role,
        joined_at: m.joined_at,
      })),
      profiles: membersRes.results.map((m) => ({
        id: m.user_id,
        display_name: m.display_name,
        preferred_language: m.preferred_language,
      })),
      invitations: invitationsRes.results,
    });
  }

  if (method === 'POST' && path === '/api/couple/invitations') {
    const coupleId = await getMemberCoupleId(env, auth.userId);
    if (!coupleId) {
      return errorResponse(request, env, 'COUPLE_REQUIRED', 'Create a couple space first.', 400);
    }

    const memberCount = await env.DB.prepare(
      'SELECT COUNT(*) AS cnt FROM couple_members WHERE couple_id = ?',
    )
      .bind(coupleId)
      .first<{ cnt: number }>();
    if ((memberCount?.cnt ?? 0) >= 2) {
      return errorResponse(request, env, 'COUPLE_FULL', 'This couple already has two members.', 409);
    }

    const body = await readJsonBody<{ ttlHours?: number }>(request);
    const ttlHours =
      typeof body?.ttlHours === 'number' && Number.isFinite(body.ttlHours) ? body.ttlHours : 24;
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

    return jsonResponse(request, env, { invitationId, token: plaintextToken, expiresAt }, 201);
  }

  if (method === 'POST' && path === '/api/couple/invitations/revoke') {
    const coupleId = await getMemberCoupleId(env, auth.userId);
    if (!coupleId) {
      return errorResponse(request, env, 'COUPLE_REQUIRED', 'No couple space found.', 400);
    }

    const body = await readJsonBody<{ invitationId?: string }>(request);
    const invitationId = body?.invitationId?.trim() ?? '';
    if (!invitationId) {
      return errorResponse(request, env, 'INVALID_INPUT', 'invitationId is required.', 400);
    }

    const res = await env.DB.prepare(
      `UPDATE couple_invitations
       SET status = 'revoked', revoked_at = ?
       WHERE id = ? AND couple_id = ? AND status = 'pending'`,
    )
      .bind(new Date().toISOString(), invitationId, coupleId)
      .run();

    if ((res.meta.changes ?? 0) === 0) {
      return errorResponse(request, env, 'NOT_FOUND', 'Pending invitation not found.', 404);
    }
    return jsonResponse(request, env, { ok: true, revoked: true });
  }

  if (method === 'POST' && path === '/api/couple/invitations/accept') {
    const callerCoupleId = await getMemberCoupleId(env, auth.userId);
    if (callerCoupleId) {
      return errorResponse(request, env, 'ALREADY_IN_COUPLE', 'Already in a couple space.', 409);
    }

    const body = await readJsonBody<{ token?: string }>(request);
    const plaintextToken = body?.token?.trim() ?? '';
    if (!plaintextToken) {
      return errorResponse(request, env, 'INVALID_INPUT', 'Invitation token is required.', 400);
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
      return errorResponse(request, env, 'INVALID_INVITATION', 'Invitation token is invalid.', 404);
    }
    if (invitation.invited_by === auth.userId) {
      return errorResponse(request, env, 'SELF_INVITE', 'Cannot accept your own invitation.', 403);
    }
    if (invitation.status !== 'pending') {
      return errorResponse(request, env, 'INVITATION_USED', `Invitation is ${invitation.status}.`, 409);
    }

    const nowIso = new Date().toISOString();
    if (invitation.expires_at <= nowIso) {
      return errorResponse(request, env, 'INVITATION_EXPIRED', 'Invitation has expired.', 410);
    }

    const countRow = await env.DB.prepare(
      'SELECT COUNT(*) AS cnt FROM couple_members WHERE couple_id = ?',
    )
      .bind(invitation.couple_id)
      .first<{ cnt: number }>();
    if ((countRow?.cnt ?? 0) >= 2) {
      return errorResponse(request, env, 'COUPLE_FULL', 'This couple already has two members.', 409);
    }

    try {
      const batchRes = await env.DB.batch([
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

      if ((batchRes[0]?.meta.changes ?? 0) !== 1) {
        return errorResponse(request, env, 'INVITATION_RACE', 'Invitation already redeemed.', 409);
      }
    } catch {
      return errorResponse(request, env, 'COUPLE_FULL', 'This couple already has two members.', 409);
    }

    return jsonResponse(request, env, { coupleId: invitation.couple_id, memberSlot: 2 });
  }

  return null;
}
