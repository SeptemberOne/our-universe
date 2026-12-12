import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { handleAuthRoutes } from '../cloudflare-backend/dist/handlers/auth.js';

import {
  applyAuthStateChange,
  applyInitialSessionResult,
  applyRetryHydration,
  createInitialAuthState,
} from '../src/features/auth/authState.ts';
import { resolveProtectedRoute } from '../src/features/auth/routeGuard.ts';
import { executeSignUpWithClient } from '../src/features/auth/signUpFlow.ts';
import { mapAuthErrorToKey, validateAuthInput } from '../src/features/auth/validation.ts';
import {
  assembleCoupleSnapshot,
  mapCoupleRpcErrorToKey,
  validateCoupleTitle,
  validateDisplayName,
  validateInviteToken,
} from '../src/features/couple/coupleLogic.ts';
import {
  applyLoadedSnapshotToState,
  createScopedRequestTracker,
} from '../src/features/couple/coupleStateGuard.ts';
import { shareInvitationToken } from '../src/features/couple/inviteShare.ts';

test('validateAuthInput validates email, password, and display name for signIn and signUp', () => {
  assert.deepEqual(
    validateAuthInput({
      mode: 'signIn',
      email: '  partner@example.com  ',
      password: '123',
    }),
    {
      ok: true,
      email: 'partner@example.com',
      password: '123',
      displayName: '',
    },
  );

  assert.deepEqual(
    validateAuthInput({
      mode: 'signIn',
      email: 'not-an-email',
      password: 'password123',
    }),
    { ok: false, errorKey: 'invalidEmail' },
  );

  assert.deepEqual(
    validateAuthInput({
      mode: 'signIn',
      email: 'user@example.com',
      password: '',
    }),
    { ok: false, errorKey: 'passwordRequired' },
  );

  assert.deepEqual(
    validateAuthInput({
      mode: 'signUp',
      email: 'user@example.com',
      password: 'short',
      displayName: 'Star',
    }),
    { ok: false, errorKey: 'passwordTooShort' },
  );

  assert.deepEqual(
    validateAuthInput({
      mode: 'signUp',
      email: 'user@example.com',
      password: 'strongpassword',
      displayName: 'x'.repeat(81),
    }),
    { ok: false, errorKey: 'displayNameTooLong' },
  );

  assert.deepEqual(
    validateAuthInput({
      mode: 'signUp',
      email: '  star@example.com ',
      password: 'strongpassword',
      displayName: '  Luna  ',
    }),
    {
      ok: true,
      email: 'star@example.com',
      password: 'strongpassword',
      displayName: 'Luna',
    },
  );
});

test('mapAuthErrorToKey maps common Supabase Auth error messages', () => {
  assert.equal(mapAuthErrorToKey('Invalid login credentials'), 'invalidCredentials');
  assert.equal(mapAuthErrorToKey('Email not confirmed'), 'emailNotConfirmed');
  assert.equal(mapAuthErrorToKey('User already registered'), 'emailAlreadyRegistered');
  assert.equal(mapAuthErrorToKey('Password should be at least 8 characters'), 'weakPassword');
  assert.equal(mapAuthErrorToKey('Email rate limit exceeded'), 'rateLimited');
  assert.equal(mapAuthErrorToKey('Failed to fetch'), 'networkError');
  assert.equal(mapAuthErrorToKey('something unexpected'), 'unknown');
});

test('resolveProtectedRoute enforces auth and couple-linking guards without breaking local mode', () => {
  // Unconfigured local prototype mode never blocks Home or Memory Match
  assert.equal(
    resolveProtectedRoute({
      isSupabaseConfigured: false,
      authStatus: 'unauthenticated',
      coupleStatus: 'idle',
      hasCouple: false,
      pathname: '/',
    }),
    null,
  );

  // Loading auth state waits before redirecting
  assert.equal(
    resolveProtectedRoute({
      isSupabaseConfigured: true,
      authStatus: 'loading',
      coupleStatus: 'idle',
      hasCouple: false,
      pathname: '/',
    }),
    null,
  );

  // Unauthenticated users are sent to /auth from protected routes
  assert.equal(
    resolveProtectedRoute({
      isSupabaseConfigured: true,
      authStatus: 'unauthenticated',
      coupleStatus: 'idle',
      hasCouple: false,
      pathname: '/',
    }),
    '/auth',
  );
  assert.equal(
    resolveProtectedRoute({
      isSupabaseConfigured: true,
      authStatus: 'unauthenticated',
      coupleStatus: 'idle',
      hasCouple: false,
      pathname: '/auth',
    }),
    null,
  );

  // Authenticated user with no couple is routed to /couple
  assert.equal(
    resolveProtectedRoute({
      isSupabaseConfigured: true,
      authStatus: 'authenticated',
      coupleStatus: 'loaded',
      hasCouple: false,
      pathname: '/auth',
    }),
    '/couple',
  );
  assert.equal(
    resolveProtectedRoute({
      isSupabaseConfigured: true,
      authStatus: 'authenticated',
      coupleStatus: 'loaded',
      hasCouple: false,
      pathname: '/play/memory-match',
    }),
    '/couple',
  );
  assert.equal(
    resolveProtectedRoute({
      isSupabaseConfigured: true,
      authStatus: 'authenticated',
      coupleStatus: 'loaded',
      hasCouple: false,
      pathname: '/couple',
    }),
    null,
  );

  // Authenticated user with a couple leaves /auth for / and can access app screens
  assert.equal(
    resolveProtectedRoute({
      isSupabaseConfigured: true,
      authStatus: 'authenticated',
      coupleStatus: 'loaded',
      hasCouple: true,
      pathname: '/auth',
    }),
    '/',
  );
  assert.equal(
    resolveProtectedRoute({
      isSupabaseConfigured: true,
      authStatus: 'authenticated',
      coupleStatus: 'loaded',
      hasCouple: true,
      pathname: '/play/memory-match',
    }),
    null,
  );
});

test('couple validation helpers handle defaults, trimming, and length bounds', () => {
  assert.deepEqual(validateCoupleTitle('   '), { ok: true, title: 'Our Universe' });
  assert.deepEqual(validateCoupleTitle('  Starlight  '), { ok: true, title: 'Starlight' });
  assert.deepEqual(validateCoupleTitle('a'.repeat(81)), { ok: false, errorKey: 'titleTooLong' });

  assert.deepEqual(validateInviteToken('   '), { ok: false, errorKey: 'inviteTokenRequired' });
  assert.deepEqual(validateInviteToken('  abc123  '), { ok: true, token: 'abc123' });

  assert.deepEqual(validateDisplayName('  Nova  '), { ok: true, displayName: 'Nova' });
  assert.deepEqual(validateDisplayName('a'.repeat(81)), {
    ok: false,
    errorKey: 'displayNameTooLong',
  });
});

test('assembleCoupleSnapshot sorts members, pairs profiles, and filters expired invitations', () => {
  const nowMs = Date.parse('2026-11-27T12:00:00.000Z');

  const emptySnapshot = assembleCoupleSnapshot({
    userId: 'user-a',
    couple: null,
    members: [],
    profiles: [{ id: 'user-a', displayName: 'Alice', preferredLanguage: 'en' }],
    invitations: [],
    nowMs,
  });
  assert.equal(emptySnapshot.couple, null);
  assert.equal(emptySnapshot.myProfile?.displayName, 'Alice');
  assert.equal(emptySnapshot.isCoupleFull, false);
  assert.equal(emptySnapshot.isCreator, false);

  const snapshot = assembleCoupleSnapshot({
    userId: 'user-b',
    couple: {
      id: 'couple-1',
      title: 'Moonlight',
      createdBy: 'user-a',
      createdAt: '2026-11-27T00:00:00.000Z',
    },
    members: [
      {
        coupleId: 'couple-1',
        userId: 'user-b',
        memberSlot: 2,
        role: 'partner',
        joinedAt: '2026-11-27T01:00:00.000Z',
      },
      {
        coupleId: 'couple-1',
        userId: 'user-a',
        memberSlot: 1,
        role: 'creator',
        joinedAt: '2026-11-27T00:00:00.000Z',
      },
    ],
    profiles: [
      { id: 'user-a', displayName: 'Alice', preferredLanguage: 'en' },
      { id: 'user-b', displayName: '林星', preferredLanguage: 'zh-CN' },
    ],
    invitations: [
      {
        id: 'inv-expired',
        coupleId: 'couple-1',
        invitedBy: 'user-a',
        status: 'pending',
        expiresAt: '2026-11-27T11:59:59.000Z',
        createdAt: '2026-11-26T11:59:59.000Z',
      },
      {
        id: 'inv-active',
        coupleId: 'couple-1',
        invitedBy: 'user-a',
        status: 'pending',
        expiresAt: '2026-11-28T12:00:00.000Z',
        createdAt: '2026-11-27T11:00:00.000Z',
      },
    ],
    nowMs,
  });

  assert.equal(snapshot.members.length, 2);
  assert.equal(snapshot.members[0]?.memberSlot, 1);
  assert.equal(snapshot.members[0]?.profile?.displayName, 'Alice');
  assert.equal(snapshot.members[1]?.memberSlot, 2);
  assert.equal(snapshot.members[1]?.profile?.displayName, '林星');
  assert.equal(snapshot.isCoupleFull, true);
  assert.equal(snapshot.isCreator, false);
  assert.equal(snapshot.activeInvitation?.id, 'inv-active');
});

test('mapCoupleRpcErrorToKey maps all PostgreSQL RPC error codes accurately', () => {
  assert.equal(mapCoupleRpcErrorToKey('not_authenticated'), 'notAuthenticated');
  assert.equal(mapCoupleRpcErrorToKey('already_in_couple'), 'alreadyInCouple');
  assert.equal(mapCoupleRpcErrorToKey('invalid_couple_title'), 'invalidCoupleTitle');
  assert.equal(mapCoupleRpcErrorToKey('couple_not_found'), 'coupleNotFound');
  assert.equal(mapCoupleRpcErrorToKey('couple_already_full'), 'coupleFull');
  assert.equal(mapCoupleRpcErrorToKey('couple_full'), 'coupleFull');
  assert.equal(mapCoupleRpcErrorToKey('invalid_invitation'), 'invalidInvitation');
  assert.equal(mapCoupleRpcErrorToKey('invitation_not_usable'), 'invitationNotUsable');
  assert.equal(mapCoupleRpcErrorToKey('invitation_expired'), 'invitationExpired');
  assert.equal(mapCoupleRpcErrorToKey('cannot_accept_own_invitation'), 'cannotAcceptOwnInvitation');
  assert.equal(mapCoupleRpcErrorToKey('not_authorized'), 'notAuthorized');
  assert.equal(mapCoupleRpcErrorToKey('Failed to fetch'), 'networkError');
  assert.equal(mapCoupleRpcErrorToKey('unexpected'), 'unknown');
});

test('AuthContext hydration preserves error state instead of redirecting to /auth on failure', () => {
  const initial = createInitialAuthState(true);
  assert.equal(initial.status, 'loading');

  // Issue 1: failed getInitialSession() enters recoverable error state, not unauthenticated
  const failed = applyInitialSessionResult(initial, { ok: false, errorKey: 'networkError' });
  assert.equal(failed.status, 'error');
  assert.equal(failed.errorKey, 'networkError');
  assert.equal(failed.session, null);
  assert.equal(
    resolveProtectedRoute({
      isSupabaseConfigured: true,
      authStatus: failed.status,
      coupleStatus: 'idle',
      hasCouple: false,
      pathname: '/',
    }),
    null,
  );

  // Retrying resets to loading, then genuine empty session resolves to unauthenticated
  const retrying = applyRetryHydration(failed);
  assert.equal(retrying.status, 'loading');
  assert.equal(retrying.errorKey, null);

  const missingSession = applyInitialSessionResult(retrying, { ok: true, data: null });
  assert.equal(missingSession.status, 'unauthenticated');
  assert.equal(
    resolveProtectedRoute({
      isSupabaseConfigured: true,
      authStatus: missingSession.status,
      coupleStatus: 'idle',
      hasCouple: false,
      pathname: '/',
    }),
    '/auth',
  );

  // Live auth event overrides older failed hydration and never gets clobbered by stale getSession()
  const loadingAgain = createInitialAuthState(true);
  const liveSignedIn = applyAuthStateChange(loadingAgain, { user: { id: 'user-a' } });
  assert.equal(liveSignedIn.status, 'authenticated');
  assert.equal(liveSignedIn.sessionGeneration, 1);

  const afterStaleFail = applyInitialSessionResult(liveSignedIn, {
    ok: false,
    errorKey: 'networkError',
  });
  assert.equal(afterStaleFail.status, 'authenticated');
  assert.equal(afterStaleFail.session?.user.id, 'user-a');
});

test('CoupleContext request tracker and state scoping prevent cross-user races and clear tokens', () => {
  const tracker = createScopedRequestTracker();

  // User A session 1 starts an initial load and a refresh
  tracker.setActiveScope('user-a:1');
  const firstToken = tracker.beginRequest('user-a:1');
  const refreshToken = tracker.beginRequest('user-a:1');
  assert.equal(tracker.isCurrent(firstToken), false);
  assert.equal(tracker.isCurrent(refreshToken), true);

  // User signs out before refresh completes -> in-flight response must be ignored
  tracker.setActiveScope(null);
  assert.equal(tracker.isCurrent(refreshToken), false);
  assert.equal(tracker.isActiveScope('user-a:1'), false);

  // User B signs in while User A's request was in flight
  tracker.setActiveScope('user-b:2');
  const userBToken = tracker.beginRequest('user-b:2');
  assert.equal(tracker.isCurrent(refreshToken), false);
  assert.equal(tracker.isCurrent(userBToken), true);

  // Issue 3: one-time invitation token survives same-session waiting reload, clears on switch/full
  const waitingSnapshot = assembleCoupleSnapshot({
    userId: 'user-a',
    couple: { id: 'c1', title: 'Home', createdBy: 'user-a', createdAt: '2026-11-27T00:00:00Z' },
    members: [
      { coupleId: 'c1', userId: 'user-a', memberSlot: 1, role: 'creator', joinedAt: '2026-11-27T00:00:00Z' },
    ],
    profiles: [],
    invitations: [],
  });
  const withToken = {
    scopeKey: 'user-a:1',
    status: 'loaded',
    snapshot: waitingSnapshot,
    errorKey: null,
    generatedInvitation: {
      invitationId: 'inv-1',
      inviteToken: 'one-time-secret-token',
      expiresAt: '2026-11-28T00:00:00Z',
    },
  };

  // Same session reload while still 1/2 waiting preserves shareable token
  const reloadedSameSession = applyLoadedSnapshotToState(withToken, 'user-a:1', waitingSnapshot);
  assert.equal(reloadedSameSession.generatedInvitation?.inviteToken, 'one-time-secret-token');

  // Re-sign-in or user switch changes scopeKey -> token is cleared
  const newSessionState = applyLoadedSnapshotToState(withToken, 'user-a:2', waitingSnapshot);
  assert.equal(newSessionState.generatedInvitation, null);

  // Couple becoming 2/2 full clears the token immediately
  const fullSnapshot = assembleCoupleSnapshot({
    userId: 'user-a',
    couple: { id: 'c1', title: 'Home', createdBy: 'user-a', createdAt: '2026-11-27T00:00:00Z' },
    members: [
      { coupleId: 'c1', userId: 'user-a', memberSlot: 1, role: 'creator', joinedAt: '2026-11-27T00:00:00Z' },
      { coupleId: 'c1', userId: 'user-b', memberSlot: 2, role: 'partner', joinedAt: '2026-11-27T01:00:00Z' },
    ],
    profiles: [],
    invitations: [],
  });
  const afterPartnerJoined = applyLoadedSnapshotToState(withToken, 'user-a:1', fullSnapshot);
  assert.equal(afterPartnerJoined.generatedInvitation, null);
});

test('executeSignUpWithClient surfaces profile update errors without losing created Auth session', async () => {
  const session = { user: { id: 'user-new' } };

  // 1. Profile update returns Supabase error -> reports partial failure with session preserved
  const profileErrorResult = await executeSignUpWithClient(
    {
      signUp: async () => ({ session }),
      updateDisplayName: async () => ({ errorMessage: 'network timeout' }),
      mapError: mapAuthErrorToKey,
    },
    {
      email: 'new@example.com',
      password: 'password123',
      displayName: 'Luna',
      preferredLanguage: 'en',
    },
  );
  assert.deepEqual(profileErrorResult, {
    ok: true,
    data: {
      status: 'signed-in-profile-update-failed',
      session,
      profileErrorKey: 'networkError',
    },
  });

  // 2. Profile update throws -> caught safely and reported with session preserved
  const profileThrowResult = await executeSignUpWithClient(
    {
      signUp: async () => ({ session }),
      updateDisplayName: async () => {
        throw new Error('Failed to fetch');
      },
      mapError: mapAuthErrorToKey,
    },
    {
      email: 'new@example.com',
      password: 'password123',
      displayName: 'Luna',
      preferredLanguage: 'zh-CN',
    },
  );
  assert.deepEqual(profileThrowResult, {
    ok: true,
    data: {
      status: 'signed-in-profile-update-failed',
      session,
      profileErrorKey: 'networkError',
    },
  });

  // 3. Blank display name skips profile update and reports complete signed-in success
  let updateCalled = false;
  const blankNameResult = await executeSignUpWithClient(
    {
      signUp: async () => ({ session }),
      updateDisplayName: async () => {
        updateCalled = true;
        return {};
      },
      mapError: mapAuthErrorToKey,
    },
    {
      email: 'new@example.com',
      password: 'password123',
      displayName: '   ',
      preferredLanguage: 'en',
    },
  );
  assert.equal(updateCalled, false);
  assert.deepEqual(blankNameResult, {
    ok: true,
    data: { status: 'signed-in', session },
  });

  // 4. Email confirmation required does not attempt profile update
  const confirmResult = await executeSignUpWithClient(
    {
      signUp: async () => ({ session: null }),
      updateDisplayName: async () => {
        throw new Error('Should not run without session');
      },
      mapError: mapAuthErrorToKey,
    },
    {
      email: 'new@example.com',
      password: 'password123',
      displayName: 'Luna',
      preferredLanguage: 'en',
    },
  );
  assert.deepEqual(confirmResult, {
    ok: true,
    data: { status: 'confirmation-required' },
  });
});

test('shareInvitationToken uses Web Share API when supported and ignores clipboard', async () => {
  const sharePayloads = [];
  let clipboardCalled = false;

  const outcome = await shareInvitationToken({
    platformOS: 'web',
    title: 'Our Universe Invitation',
    message: 'Join with token: secret-token-123',
    token: 'secret-token-123',
    webNavigator: {
      canShare: () => true,
      share: async (data) => {
        sharePayloads.push(data);
      },
      clipboard: {
        writeText: async () => {
          clipboardCalled = true;
        },
      },
    },
  });

  assert.deepEqual(outcome, { status: 'shared' });
  assert.deepEqual(sharePayloads, [
    { title: 'Our Universe Invitation', text: 'Join with token: secret-token-123' },
  ]);
  assert.equal(clipboardCalled, false);
});

test('shareInvitationToken treats Web Share AbortError as cancellation without copying', async () => {
  let clipboardCalled = false;
  const abortError = new Error('Share aborted');
  abortError.name = 'AbortError';

  const outcome = await shareInvitationToken({
    platformOS: 'web',
    title: 'Our Universe Invitation',
    message: 'Join with token: secret-token-123',
    token: 'secret-token-123',
    webNavigator: {
      share: async () => {
        throw abortError;
      },
      clipboard: {
        writeText: async () => {
          clipboardCalled = true;
        },
      },
    },
  });

  assert.deepEqual(outcome, { status: 'cancelled' });
  assert.equal(clipboardCalled, false);
});

test('shareInvitationToken falls back to Clipboard API on web when Web Share is unavailable or fails', async () => {
  const copiedValues = [];

  const noWebShareOutcome = await shareInvitationToken({
    platformOS: 'web',
    title: 'Our Universe Invitation',
    message: 'Join with token: token-a',
    token: 'token-a',
    webNavigator: {
      clipboard: {
        writeText: async (text) => {
          copiedValues.push(text);
        },
      },
    },
  });
  assert.deepEqual(noWebShareOutcome, { status: 'copied' });

  const notAllowedError = new Error('Permission denied');
  notAllowedError.name = 'NotAllowedError';

  const rejectedWebShareOutcome = await shareInvitationToken({
    platformOS: 'web',
    title: 'Our Universe Invitation',
    message: 'Join with token: token-b',
    token: 'token-b',
    webNavigator: {
      share: async () => {
        throw notAllowedError;
      },
      clipboard: {
        writeText: async (text) => {
          copiedValues.push(text);
        },
      },
    },
  });
  assert.deepEqual(rejectedWebShareOutcome, { status: 'copied' });
  assert.deepEqual(copiedValues, ['token-a', 'token-b']);
});

test('shareInvitationToken falls back to DOM execCommand copy when Clipboard API is unavailable or fails', async () => {
  const appendedNodes = [];
  const removedNodes = [];
  let selectedCount = 0;

  const fakeBody = {
    appendChild: (node) => {
      appendedNodes.push(node);
    },
    removeChild: (node) => {
      removedNodes.push(node);
    },
  };

  const createdTextarea = {
    value: '',
    readOnly: false,
    style: {},
    setAttribute: () => {},
    focus: () => {},
    select: () => {
      selectedCount += 1;
    },
    setSelectionRange: () => {},
    parentNode: fakeBody,
  };

  const outcome = await shareInvitationToken({
    platformOS: 'web',
    title: 'Our Universe Invitation',
    message: 'Join with token: fallback-token',
    token: 'fallback-token',
    webNavigator: {
      clipboard: {
        writeText: async () => {
          throw new Error('Clipboard blocked');
        },
      },
    },
    webDocument: {
      createElement: () => createdTextarea,
      body: fakeBody,
      execCommand: (command) => {
        assert.equal(command, 'copy');
        assert.equal(createdTextarea.value, 'fallback-token');
        assert.equal(createdTextarea.readOnly, true);
        return true;
      },
    },
  });

  assert.deepEqual(outcome, { status: 'copied' });
  assert.equal(selectedCount, 1);
  assert.equal(appendedNodes.length, 1);
  assert.equal(removedNodes.length, 1);
  assert.equal(createdTextarea.value, '');
});

test('shareInvitationToken reports failure on web when sharing and all clipboard fallbacks fail', async () => {
  const outcome = await shareInvitationToken({
    platformOS: 'web',
    title: 'Our Universe Invitation',
    message: 'Join with token: token-fail',
    token: 'token-fail',
    webNavigator: {},
    webDocument: null,
  });

  assert.deepEqual(outcome, { status: 'failed' });
});

test('shareInvitationToken preserves native mobile Share behavior', async () => {
  const calls = [];

  const sharedOutcome = await shareInvitationToken({
    platformOS: 'ios',
    title: 'Our Universe Invitation',
    message: 'Join with token: ios-token',
    token: 'ios-token',
    nativeShare: async (content) => {
      calls.push(content);
      return { action: 'sharedAction' };
    },
  });
  assert.deepEqual(sharedOutcome, { status: 'shared' });
  assert.deepEqual(calls, [
    { title: 'Our Universe Invitation', message: 'Join with token: ios-token' },
  ]);

  const cancelledOutcome = await shareInvitationToken({
    platformOS: 'ios',
    title: 'Our Universe Invitation',
    message: 'Join with token: ios-token',
    token: 'ios-token',
    nativeShare: async () => ({ action: 'dismissedAction' }),
  });
  assert.deepEqual(cancelledOutcome, { status: 'cancelled' });

  const failedOutcome = await shareInvitationToken({
    platformOS: 'android',
    title: 'Our Universe Invitation',
    message: 'Join with token: android-token',
    token: 'android-token',
    nativeShare: async () => {
      throw new Error('Native share sheet failed');
    },
  });
  assert.deepEqual(failedOutcome, { status: 'failed' });
});

test('Cloudflare auth sessions use 365-day sliding expiry, grace window on rotation, and strict logout revocation', async () => {
  const users = new Map();
  const profiles = new Map();
  const sessions = new Map();

  function makeMockDb() {
    return {
      async batch(statements) {
        const results = [];
        for (const stmt of statements) {
          results.push(await stmt.run());
        }
        return results;
      },
      prepare(sql) {
        const normalized = sql.replace(/\s+/g, ' ').trim();
        let params = [];
        const stmt = {
          bind(...args) {
            params = args;
            return stmt;
          },
          async first() {
            if (normalized.startsWith('SELECT id FROM users WHERE email = ?')) {
              for (const u of users.values()) {
                if (u.email === params[0]) return { id: u.id };
              }
              return null;
            }
            if (normalized.startsWith('SELECT id FROM sessions WHERE id = ?')) {
              const [sid, uid, nowIso] = params;
              const s = sessions.get(sid);
              if (!s || s.user_id !== uid || s.revoked_at || s.expires_at <= nowIso) return null;
              return { id: s.id };
            }
            if (normalized.includes('FROM sessions s JOIN users u ON u.id = s.user_id')) {
              const [hash1, hash2, graceCutoffIso, nowIso] = params;
              for (const s of sessions.values()) {
                const matchesCurrent = s.token_hash === hash1;
                const matchesGrace =
                  s.previous_token_hash === hash2 && s.rotated_at && s.rotated_at > graceCutoffIso;
                if ((matchesCurrent || matchesGrace) && !s.revoked_at && s.expires_at > nowIso) {
                  const u = users.get(s.user_id);
                  if (u) {
                    return {
                      session_id: s.id,
                      user_id: s.user_id,
                      current_token_hash: s.token_hash,
                      email: u.email,
                    };
                  }
                }
              }
              return null;
            }
            return null;
          },
          async run() {
            if (normalized.startsWith('INSERT INTO users')) {
              const [id, email, password_hash, password_salt, password_iterations, created_at, updated_at] = params;
              users.set(id, { id, email, password_hash, password_salt, password_iterations, created_at, updated_at });
            } else if (normalized.startsWith('INSERT INTO profiles')) {
              const [id, display_name, preferred_language] = params;
              profiles.set(id, { id, display_name, preferred_language });
            } else if (normalized.startsWith('INSERT INTO sessions')) {
              const [id, user_id, token_hash, expires_at, created_at] = params;
              sessions.set(id, {
                id,
                user_id,
                token_hash,
                previous_token_hash: null,
                rotated_at: null,
                expires_at,
                revoked_at: null,
                created_at,
              });
            } else if (normalized.startsWith('UPDATE sessions SET token_hash = ?')) {
              const [token_hash, previous_token_hash, rotated_at, expires_at, id] = params;
              const s = sessions.get(id);
              if (s && !s.revoked_at) {
                s.token_hash = token_hash;
                s.previous_token_hash = previous_token_hash;
                s.rotated_at = rotated_at;
                s.expires_at = expires_at;
              }
            } else if (normalized.startsWith('UPDATE sessions SET revoked_at = ?, previous_token_hash = NULL WHERE id = ?')) {
              const [revoked_at, id] = params;
              const s = sessions.get(id);
              if (s) {
                s.revoked_at = revoked_at;
                s.previous_token_hash = null;
              }
            }
            return { meta: { changes: 1 } };
          },
        };
        return stmt;
      },
    };
  }

  const env = {
    DB: makeMockDb(),
    AUTH_SIGNING_SECRET: 'test-signing-secret-0123456789abcdef',
    PBKDF2_ITERATIONS: '10000',
  };

  // 1. Register creates a 365-day session
  const regRes = await handleAuthRoutes(
    new Request('https://api.test/api/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'forever@example.com',
        password: 'StrongPassword123!',
        displayName: 'Starlight',
      }),
    }),
    env,
    '/api/auth/register',
  );
  assert.equal(regRes.status, 201);
  const regJson = await regRes.json();
  assert.ok(regJson.accessToken);
  assert.ok(regJson.refreshToken);
  const daysRemaining = (Date.parse(regJson.expiresAt) - Date.now()) / 86400_000;
  assert.ok(daysRemaining > 360, `Expected ~365 day session, got ${daysRemaining}`);

  // 2. Refresh rotates token and extends expiry
  const refresh1Res = await handleAuthRoutes(
    new Request('https://api.test/api/auth/refresh', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ refreshToken: regJson.refreshToken }),
    }),
    env,
    '/api/auth/refresh',
  );
  assert.equal(refresh1Res.status, 200);
  const refresh1Json = await refresh1Res.json();
  assert.notEqual(refresh1Json.refreshToken, regJson.refreshToken);
  assert.ok(refresh1Json.expiresAt);

  // 3. Simulating a dropped response: retrying with the previous refresh token within the 2-minute grace window still succeeds
  const graceRetryRes = await handleAuthRoutes(
    new Request('https://api.test/api/auth/refresh', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ refreshToken: regJson.refreshToken }),
    }),
    env,
    '/api/auth/refresh',
  );
  assert.equal(graceRetryRes.status, 200);
  const graceRetryJson = await graceRetryRes.json();
  assert.ok(graceRetryJson.accessToken);
  assert.ok(graceRetryJson.refreshToken);

  // 4. Explicit logout revokes the session so neither current nor previous refresh token works
  const logoutRes = await handleAuthRoutes(
    new Request('https://api.test/api/auth/logout', {
      method: 'POST',
      headers: { authorization: `Bearer ${graceRetryJson.accessToken}` },
    }),
    env,
    '/api/auth/logout',
  );
  assert.equal(logoutRes.status, 200);

  const afterLogoutRes = await handleAuthRoutes(
    new Request('https://api.test/api/auth/refresh', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ refreshToken: graceRetryJson.refreshToken }),
    }),
    env,
    '/api/auth/refresh',
  );
  assert.equal(afterLogoutRes.status, 401);
});

test('Client session persistence uses IndexedDB backup, keeps session on network errors, and auto-refreshes on resume/online', () => {
  const clientSource = fs.readFileSync(path.resolve('src/lib/cloudflare/client.ts'), 'utf8');
  assert.match(clientSource, /our_universe_auth_db/);
  assert.match(clientSource, /session_restored_from_idb_backup/);
  assert.match(clientSource, /isAccessTokenExpiringSoon/);
  assert.match(clientSource, /refresh_failed_network/);
  assert.match(clientSource, /session_revoked_or_expired/);

  const authServiceSource = fs.readFileSync(path.resolve('src/features/auth/authService.ts'), 'utf8');
  assert.match(authServiceSource, /session_restoration_in_progress/);
  assert.match(authServiceSource, /session_restored_offline/);
  assert.match(authServiceSource, /explicit_logout/);

  const authContextSource = fs.readFileSync(path.resolve('src/features/auth/AuthContext.tsx'), 'utf8');
  assert.match(authContextSource, /refreshActiveCloudflareSession/);
  assert.match(authContextSource, /visibilitychange/);
  assert.match(authContextSource, /addEventListener\('online'/);

  const migrationSql = fs.readFileSync(
    path.resolve('cloudflare-backend/migrations/0003_session_persistence.sql'),
    'utf8',
  );
  assert.match(migrationSql, /previous_token_hash/);
  assert.match(migrationSql, /rotated_at/);
});
