import { cloudflareApiRequest } from '@/lib/cloudflare/client';
import { isCloudflareBackendEnabled } from '@/lib/cloudflare/config';
import { getSupabaseClient } from '@/lib/supabase';
import { assembleCoupleSnapshot, mapCoupleRpcErrorToKey } from './coupleLogic';
import type {
  CoupleErrorKey,
  CoupleMemberRecord,
  CoupleSnapshot,
  CoupleSummary,
  GeneratedInvitation,
  PendingInvitationSummary,
  ProfileSummary,
} from './types';

export type CoupleServiceResult<T> =
  | { readonly ok: true; readonly data: T }
  | { readonly ok: false; readonly errorKey: CoupleErrorKey };

export async function fetchCoupleSnapshot(
  userId: string,
): Promise<CoupleServiceResult<CoupleSnapshot>> {
  if (isCloudflareBackendEnabled()) {
    const res = await cloudflareApiRequest<{
      couple: { id: string; title: string; created_by: string; created_at: string } | null;
      members: Array<{
        couple_id: string;
        user_id: string;
        member_slot: number;
        role: string;
        joined_at: string;
      }>;
      profiles: Array<{
        id: string;
        display_name: string | null;
        preferred_language: string;
      }>;
      invitations: Array<{
        id: string;
        couple_id: string;
        invited_by: string;
        status: string;
        expires_at: string;
        created_at: string;
      }>;
    }>('/api/couple');

    if (!res.ok || !res.data) {
      return { ok: false, errorKey: mapCoupleRpcErrorToKey(res.errorMessage ?? undefined) };
    }

    const profiles: ProfileSummary[] = res.data.profiles.map((row) => ({
      id: row.id,
      displayName: row.display_name,
      preferredLanguage: row.preferred_language === 'zh-CN' ? 'zh-CN' : 'en',
    }));
    const members: CoupleMemberRecord[] = res.data.members.map((row) => ({
      coupleId: row.couple_id,
      userId: row.user_id,
      memberSlot: row.member_slot === 2 ? 2 : 1,
      role: row.role === 'creator' || row.role === 'owner' ? 'creator' : 'partner',
      joinedAt: row.joined_at,
    }));
    const couple: CoupleSummary | null = res.data.couple
      ? {
          id: res.data.couple.id,
          title: res.data.couple.title,
          createdBy: res.data.couple.created_by,
          createdAt: res.data.couple.created_at,
        }
      : null;
    const invitations: PendingInvitationSummary[] = res.data.invitations.map((row) => ({
      id: row.id,
      coupleId: row.couple_id,
      invitedBy: row.invited_by,
      status: row.status as PendingInvitationSummary['status'],
      expiresAt: row.expires_at,
      createdAt: row.created_at,
    }));

    return {
      ok: true,
      data: assembleCoupleSnapshot({ userId, couple, members, profiles, invitations }),
    };
  }

  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, errorKey: 'notConfigured' };
  }

  try {
    const [membersRes, profilesRes] = await Promise.all([
      client
        .from('couple_members')
        .select('couple_id, user_id, member_slot, role, joined_at')
        .order('member_slot', { ascending: true }),
      client
        .from('profiles')
        .select('id, display_name, preferred_language'),
    ]);

    if (membersRes.error) {
      return { ok: false, errorKey: mapCoupleRpcErrorToKey(membersRes.error.message) };
    }
    if (profilesRes.error) {
      return { ok: false, errorKey: mapCoupleRpcErrorToKey(profilesRes.error.message) };
    }

    const profiles: ProfileSummary[] = (profilesRes.data ?? []).map((row) => ({
      id: row.id,
      displayName: row.display_name,
      preferredLanguage: row.preferred_language,
    }));

    const members: CoupleMemberRecord[] = (membersRes.data ?? []).map((row) => ({
      coupleId: row.couple_id,
      userId: row.user_id,
      memberSlot: row.member_slot,
      role: row.role,
      joinedAt: row.joined_at,
    }));

    const primaryMember = members[0];
    if (!primaryMember) {
      return {
        ok: true,
        data: assembleCoupleSnapshot({
          userId,
          couple: null,
          members: [],
          profiles,
          invitations: [],
        }),
      };
    }

    const [coupleRes, invitationsRes] = await Promise.all([
      client
        .from('couples')
        .select('id, title, created_by, created_at')
        .eq('id', primaryMember.coupleId)
        .maybeSingle(),
      // Explicit column list omits token_hash (never readable by clients).
      client
        .from('couple_invitations')
        .select('id, couple_id, invited_by, status, expires_at, created_at')
        .eq('couple_id', primaryMember.coupleId)
        .eq('status', 'pending')
        .order('created_at', { ascending: false })
        .limit(5),
    ]);

    if (coupleRes.error) {
      return { ok: false, errorKey: mapCoupleRpcErrorToKey(coupleRes.error.message) };
    }
    if (invitationsRes.error) {
      return { ok: false, errorKey: mapCoupleRpcErrorToKey(invitationsRes.error.message) };
    }

    const couple: CoupleSummary | null = coupleRes.data
      ? {
          id: coupleRes.data.id,
          title: coupleRes.data.title,
          createdBy: coupleRes.data.created_by,
          createdAt: coupleRes.data.created_at,
        }
      : null;

    const invitations: PendingInvitationSummary[] = (invitationsRes.data ?? []).map((row) => ({
      id: row.id,
      coupleId: row.couple_id,
      invitedBy: row.invited_by,
      status: row.status,
      expiresAt: row.expires_at,
      createdAt: row.created_at,
    }));

    return {
      ok: true,
      data: assembleCoupleSnapshot({
        userId,
        couple,
        members,
        profiles,
        invitations,
      }),
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : undefined;
    return { ok: false, errorKey: mapCoupleRpcErrorToKey(message) };
  }
}

export async function createCoupleSpace(title: string): Promise<CoupleServiceResult<string>> {
  if (isCloudflareBackendEnabled()) {
    const res = await cloudflareApiRequest<{ coupleId: string }>('/api/couple', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title }),
    });
    if (!res.ok || !res.data) {
      return { ok: false, errorKey: mapCoupleRpcErrorToKey(res.errorMessage ?? undefined) };
    }
    return { ok: true, data: res.data.coupleId };
  }

  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, errorKey: 'notConfigured' };
  }

  try {
    const { data, error } = await client.rpc('create_couple_space', {
      p_title: title,
    });
    if (error || !data) {
      return { ok: false, errorKey: mapCoupleRpcErrorToKey(error?.message) };
    }
    return { ok: true, data };
  } catch (error) {
    const message = error instanceof Error ? error.message : undefined;
    return { ok: false, errorKey: mapCoupleRpcErrorToKey(message) };
  }
}

export async function createCoupleInvitation(
  ttlHours = 24,
): Promise<CoupleServiceResult<GeneratedInvitation>> {
  if (isCloudflareBackendEnabled()) {
    const res = await cloudflareApiRequest<{
      invitationId: string;
      token: string;
      expiresAt: string;
    }>('/api/couple/invitations', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ttlHours }),
    });
    if (!res.ok || !res.data) {
      return { ok: false, errorKey: mapCoupleRpcErrorToKey(res.errorMessage ?? undefined) };
    }
    return {
      ok: true,
      data: {
        invitationId: res.data.invitationId,
        inviteToken: res.data.token,
        expiresAt: res.data.expiresAt,
      },
    };
  }

  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, errorKey: 'notConfigured' };
  }

  try {
    const { data, error } = await client.rpc('create_couple_invitation', {
      p_ttl_hours: ttlHours,
    });
    const row = data?.[0];
    if (error || !row) {
      return { ok: false, errorKey: mapCoupleRpcErrorToKey(error?.message) };
    }
    return {
      ok: true,
      data: {
        invitationId: row.invitation_id,
        inviteToken: row.invite_token,
        expiresAt: row.expires_at,
      },
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : undefined;
    return { ok: false, errorKey: mapCoupleRpcErrorToKey(message) };
  }
}

export async function acceptCoupleInvitation(
  inviteToken: string,
): Promise<CoupleServiceResult<string>> {
  if (isCloudflareBackendEnabled()) {
    const res = await cloudflareApiRequest<{ coupleId: string }>('/api/couple/invitations/accept', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token: inviteToken }),
    });
    if (!res.ok || !res.data) {
      return { ok: false, errorKey: mapCoupleRpcErrorToKey(res.errorMessage ?? undefined) };
    }
    return { ok: true, data: res.data.coupleId };
  }

  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, errorKey: 'notConfigured' };
  }

  try {
    const { data, error } = await client.rpc('accept_couple_invitation', {
      p_invite_token: inviteToken,
    });
    if (error || !data) {
      return { ok: false, errorKey: mapCoupleRpcErrorToKey(error?.message) };
    }
    return { ok: true, data };
  } catch (error) {
    const message = error instanceof Error ? error.message : undefined;
    return { ok: false, errorKey: mapCoupleRpcErrorToKey(message) };
  }
}

export async function revokeCoupleInvitation(
  invitationId: string,
): Promise<CoupleServiceResult<boolean>> {
  if (isCloudflareBackendEnabled()) {
    const res = await cloudflareApiRequest<{ revoked: boolean }>('/api/couple/invitations/revoke', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ invitationId }),
    });
    if (!res.ok || !res.data) {
      return { ok: false, errorKey: mapCoupleRpcErrorToKey(res.errorMessage ?? undefined) };
    }
    return { ok: true, data: res.data.revoked };
  }

  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, errorKey: 'notConfigured' };
  }

  try {
    const { data, error } = await client.rpc('revoke_couple_invitation', {
      p_invitation_id: invitationId,
    });
    if (error) {
      return { ok: false, errorKey: mapCoupleRpcErrorToKey(error.message) };
    }
    return { ok: true, data: Boolean(data) };
  } catch (error) {
    const message = error instanceof Error ? error.message : undefined;
    return { ok: false, errorKey: mapCoupleRpcErrorToKey(message) };
  }
}

export async function updateOwnDisplayName(
  userId: string,
  displayName: string,
): Promise<CoupleServiceResult<null>> {
  if (isCloudflareBackendEnabled()) {
    const res = await cloudflareApiRequest('/api/couple/profile', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ displayName }),
    });
    if (!res.ok) {
      return { ok: false, errorKey: mapCoupleRpcErrorToKey(res.errorMessage ?? undefined) };
    }
    return { ok: true, data: null };
  }

  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, errorKey: 'notConfigured' };
  }

  try {
    const normalized = displayName.trim();
    const { error } = await client
      .from('profiles')
      .update({ display_name: normalized.length > 0 ? normalized : null })
      .eq('id', userId);
    if (error) {
      return { ok: false, errorKey: mapCoupleRpcErrorToKey(error.message) };
    }
    return { ok: true, data: null };
  } catch (error) {
    const message = error instanceof Error ? error.message : undefined;
    return { ok: false, errorKey: mapCoupleRpcErrorToKey(message) };
  }
}
