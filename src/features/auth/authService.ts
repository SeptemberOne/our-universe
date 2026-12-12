import type { Session } from '@supabase/supabase-js';

import type { PreferredLanguage } from '@/features/couple/types';
import {
  cloudflareApiRequest,
  ensureFreshCloudflareSession,
  getStoredCloudflareSession,
  saveCloudflareSession,
  subscribeCloudflareSession,
  type CloudflareSession,
} from '@/lib/cloudflare/client';
import { isCloudflareBackendEnabled } from '@/lib/cloudflare/config';
import { getSupabaseClient } from '@/lib/supabase';
import {
  executeSignUpWithClient,
  type SignUpFlowResult,
  type SignUpOutcome as GenericSignUpOutcome,
} from './signUpFlow';
import { mapAuthErrorToKey, type AuthErrorKey } from './validation';

function toSupabaseCompatibleSession(cf: CloudflareSession): Session {
  return {
    access_token: cf.accessToken,
    refresh_token: cf.refreshToken,
    expires_in: 900,
    token_type: 'bearer',
    user: {
      id: cf.user.id,
      email: cf.user.email,
      app_metadata: {},
      user_metadata: {
        display_name: cf.user.displayName,
        preferred_language: cf.user.preferredLanguage,
      },
      aud: 'authenticated',
      created_at: '',
    },
  } as Session;
}

export type AuthServiceResult<T> =
  | { readonly ok: true; readonly data: T }
  | { readonly ok: false; readonly errorKey: AuthErrorKey };

export type SignUpOutcome = GenericSignUpOutcome<Session>;

function requireConfiguredClient() {
  return getSupabaseClient();
}

export async function getInitialSession(): Promise<AuthServiceResult<Session | null>> {
  if (isCloudflareBackendEnabled()) {
    console.info('[auth] session_restoration_in_progress');
    const stored = await getStoredCloudflareSession();
    if (!stored) {
      return { ok: true, data: null };
    }

    const fresh = await ensureFreshCloudflareSession();
    if (!fresh.ok) {
      if (fresh.reason === 'revoked') {
        return { ok: true, data: null };
      }
      // Temporary network or 5xx error: keep the user signed in with their persisted session
      // and let foreground/online recovery refresh automatically once connectivity returns.
      console.info('[auth] session_restored_offline');
      return { ok: true, data: toSupabaseCompatibleSession(stored) };
    }

    const activeSession = fresh.session;
    const me = await cloudflareApiRequest<{ user: CloudflareSession['user'] }>('/api/auth/me');
    if (!me.ok || !me.data?.user) {
      if (me.status === 401 || me.status === 403) {
        console.warn('[auth] session_revoked_or_expired', { status: me.status });
        await saveCloudflareSession(null);
        return { ok: true, data: null };
      }
      console.info('[auth] session_restored_offline', { status: me.status });
      return { ok: true, data: toSupabaseCompatibleSession(activeSession) };
    }

    const updated: CloudflareSession = { ...activeSession, user: me.data.user };
    await saveCloudflareSession(updated);
    console.info('[auth] session_restored');
    return { ok: true, data: toSupabaseCompatibleSession(updated) };
  }

  const client = requireConfiguredClient();
  if (!client) {
    return { ok: true, data: null };
  }

  try {
    const { data, error } = await client.auth.getSession();
    if (error) {
      return { ok: false, errorKey: mapAuthErrorToKey(error.message) };
    }
    return { ok: true, data: data.session };
  } catch (error) {
    const message = error instanceof Error ? error.message : undefined;
    return { ok: false, errorKey: mapAuthErrorToKey(message) };
  }
}

export async function signInWithPassword(params: {
  email: string;
  password: string;
}): Promise<AuthServiceResult<Session>> {
  if (isCloudflareBackendEnabled()) {
    const res = await cloudflareApiRequest<{
      user: CloudflareSession['user'];
      accessToken: string;
      refreshToken: string;
      expiresAt: string;
    }>(
      '/api/auth/login',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: params.email, password: params.password }),
      },
      { skipAuth: true },
    );

    if (!res.ok || !res.data) {
      return { ok: false, errorKey: mapAuthErrorToKey(res.errorMessage ?? undefined) };
    }

    const session: CloudflareSession = {
      accessToken: res.data.accessToken,
      refreshToken: res.data.refreshToken,
      expiresAt: res.data.expiresAt,
      user: res.data.user,
    };
    await saveCloudflareSession(session);
    return { ok: true, data: toSupabaseCompatibleSession(session) };
  }

  const client = requireConfiguredClient();
  if (!client) {
    return { ok: false, errorKey: 'notConfigured' };
  }

  try {
    const { data, error } = await client.auth.signInWithPassword({
      email: params.email,
      password: params.password,
    });

    if (error || !data.session) {
      return { ok: false, errorKey: mapAuthErrorToKey(error?.message) };
    }

    return { ok: true, data: data.session };
  } catch (error) {
    const message = error instanceof Error ? error.message : undefined;
    return { ok: false, errorKey: mapAuthErrorToKey(message) };
  }
}

export async function signUpWithPassword(params: {
  email: string;
  password: string;
  displayName: string;
  preferredLanguage: PreferredLanguage;
}): Promise<SignUpFlowResult<Session>> {
  if (isCloudflareBackendEnabled()) {
    const res = await cloudflareApiRequest<{
      user: CloudflareSession['user'];
      accessToken: string;
      refreshToken: string;
      expiresAt: string;
    }>(
      '/api/auth/register',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          email: params.email,
          password: params.password,
          displayName: params.displayName,
          preferredLanguage: params.preferredLanguage,
        }),
      },
      { skipAuth: true },
    );

    if (!res.ok || !res.data) {
      return { ok: false, errorKey: mapAuthErrorToKey(res.errorMessage ?? undefined) };
    }

    const session: CloudflareSession = {
      accessToken: res.data.accessToken,
      refreshToken: res.data.refreshToken,
      expiresAt: res.data.expiresAt,
      user: res.data.user,
    };
    await saveCloudflareSession(session);
    return {
      ok: true,
      data: { status: 'signed-in', session: toSupabaseCompatibleSession(session) },
    };
  }

  const client = requireConfiguredClient();
  if (!client) {
    return { ok: false, errorKey: 'notConfigured' };
  }

  return executeSignUpWithClient(
    {
      async signUp(input) {
        const { data, error } = await client.auth.signUp({
          email: input.email,
          password: input.password,
          options: {
            data: {
              preferred_language: input.preferredLanguage,
            },
          },
        });
        return {
          session: data.session,
          errorMessage: error?.message,
        };
      },
      async updateDisplayName(userId, displayName) {
        const { error } = await client
          .from('profiles')
          .update({ display_name: displayName })
          .eq('id', userId);
        return { errorMessage: error?.message };
      },
      mapError: mapAuthErrorToKey,
    },
    params,
  );
}

export async function refreshActiveCloudflareSession(): Promise<void> {
  if (!isCloudflareBackendEnabled()) {
    return;
  }
  await ensureFreshCloudflareSession();
}

export async function signOut(): Promise<AuthServiceResult<null>> {
  if (isCloudflareBackendEnabled()) {
    console.info('[auth] explicit_logout');
    await cloudflareApiRequest('/api/auth/logout', { method: 'POST' });
    await saveCloudflareSession(null);
    return { ok: true, data: null };
  }

  const client = requireConfiguredClient();
  if (!client) {
    return { ok: true, data: null };
  }

  try {
    const { error } = await client.auth.signOut();
    if (error) {
      return { ok: false, errorKey: mapAuthErrorToKey(error.message) };
    }
    return { ok: true, data: null };
  } catch (error) {
    const message = error instanceof Error ? error.message : undefined;
    return { ok: false, errorKey: mapAuthErrorToKey(message) };
  }
}

export function subscribeToAuthChanges(
  onSessionChange: (session: Session | null) => void,
): () => void {
  if (isCloudflareBackendEnabled()) {
    return subscribeCloudflareSession((cfSession) => {
      onSessionChange(cfSession ? toSupabaseCompatibleSession(cfSession) : null);
    });
  }

  const client = requireConfiguredClient();
  if (!client) {
    return () => undefined;
  }

  const { data } = client.auth.onAuthStateChange((_event, session) => {
    onSessionChange(session);
  });

  return () => {
    data.subscription.unsubscribe();
  };
}
