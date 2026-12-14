import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import {
  LITTLE_LOVE_COOLDOWN_SECONDS,
  LITTLE_LOVE_GESTURES,
  buildLittleLoveNotificationPayload,
  computeCooldownRemainingSeconds,
  extractReceivedGestureIdFromUrl,
  getLittleLoveGestureById,
  isValidLittleLoveGestureId,
  mapLittleLoveErrorToKey,
} from '../src/features/littleLove/littleLoveLogic.ts';
import {
  ALLOWED_LITTLE_LOVE_GESTURES,
  buildLittleLovePushMessage,
  handleLittleLoveRoutes,
} from '../cloudflare-backend/dist/handlers/littleLove.js';
import {
  createVapidAuthorizationHeader,
  encryptWebPushPayload,
  sendWebPushNotification,
} from '../cloudflare-backend/dist/webPush.js';
import { en } from '../src/i18n/locales/en.ts';
import { zhCN } from '../src/i18n/locales/zh-CN.ts';

function createMockLittleLoveDb() {
  const profiles = new Map([
    ['user-a', { id: 'user-a', display_name: 'Alice' }],
    ['user-b', { id: 'user-b', display_name: 'Bob' }],
    ['user-c', { id: 'user-c', display_name: 'Charlie' }],
  ]);
  const coupleMembers = new Map([
    ['user-a', { couple_id: 'couple-1', user_id: 'user-a' }],
    ['user-b', { couple_id: 'couple-1', user_id: 'user-b' }],
    ['user-c', { couple_id: 'couple-2', user_id: 'user-c' }],
  ]);
  const subscriptions = new Map();
  const gestures = [];

  const db = {
    prepare(sql) {
      let bound = [];
      const stmt = {
        bind(...args) {
          bound = args;
          return stmt;
        },
        async first() {
          if (sql.includes('SELECT couple_id FROM couple_members WHERE user_id = ?')) {
            return coupleMembers.get(bound[0]) ?? null;
          }
          if (sql.includes('SELECT COUNT(*) AS count FROM push_subscriptions')) {
            const count = [...subscriptions.values()].filter((s) => s.user_id === bound[0]).length;
            return { count };
          }
          if (sql.includes('SELECT id FROM push_subscriptions WHERE user_id = ? AND endpoint = ?')) {
            const found = [...subscriptions.values()].find(
              (s) => s.user_id === bound[0] && s.endpoint === bound[1],
            );
            return found ? { id: found.id } : null;
          }
          if (sql.includes('SELECT created_at FROM little_love_gestures WHERE sender_id = ?')) {
            const latest = gestures
              .filter((g) => g.sender_id === bound[0])
              .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
            return latest ? { created_at: latest.created_at } : null;
          }
          if (sql.includes('SELECT COUNT(*) AS count FROM little_love_gestures')) {
            const count = gestures.filter(
              (g) => g.couple_id === bound[0] && g.recipient_id === bound[1] && !g.viewed_at,
            ).length;
            return { count };
          }
          if (sql.includes('FROM couple_members cm') && sql.includes('cm.user_id != ?')) {
            const partner = [...coupleMembers.values()].find(
              (m) => m.couple_id === bound[0] && m.user_id !== bound[1],
            );
            if (!partner) return null;
            const profile = profiles.get(partner.user_id);
            return { user_id: partner.user_id, display_name: profile?.display_name ?? '' };
          }
          if (sql.includes('SELECT user_id FROM couple_members WHERE couple_id = ? AND user_id != ?')) {
            const partner = [...coupleMembers.values()].find(
              (m) => m.couple_id === bound[0] && m.user_id !== bound[1],
            );
            return partner ? { user_id: partner.user_id } : null;
          }
          if (sql.includes('SELECT display_name FROM profiles WHERE id = ?')) {
            return profiles.get(bound[0]) ?? null;
          }
          if (sql.includes('WHERE g.sender_id = ? AND g.client_request_id = ?')) {
            return (
              gestures.find(
                (g) => g.sender_id === bound[0] && g.client_request_id === bound[1],
              ) ?? null
            );
          }
          if (sql.includes('FROM little_love_gestures g') && sql.includes('WHERE g.id = ?')) {
            const g = gestures.find((item) => item.id === bound[0]);
            if (!g) return null;
            return {
              ...g,
              sender_name: profiles.get(g.sender_id)?.display_name ?? '',
              recipient_name: profiles.get(g.recipient_id)?.display_name ?? '',
            };
          }
          if (sql.includes('SELECT id, couple_id, recipient_id, viewed_at FROM little_love_gestures')) {
            return gestures.find((g) => g.id === bound[0]) ?? null;
          }
          return null;
        },
        async all() {
          if (sql.includes('SELECT id, endpoint, p256dh, auth FROM push_subscriptions')) {
            return {
              results: [...subscriptions.values()].filter((s) => s.user_id === bound[0]),
              success: true,
              meta: {},
            };
          }
          if (sql.includes('FROM little_love_gestures g') && sql.includes('WHERE g.couple_id = ?')) {
            const results = gestures
              .filter((g) => g.couple_id === bound[0])
              .sort((a, b) => b.created_at.localeCompare(a.created_at))
              .map((g) => ({
                ...g,
                sender_name: profiles.get(g.sender_id)?.display_name ?? '',
                recipient_name: profiles.get(g.recipient_id)?.display_name ?? '',
              }));
            return { results, success: true, meta: {} };
          }
          return { results: [], success: true, meta: {} };
        },
        async run() {
          if (sql.includes('INSERT INTO push_subscriptions')) {
            const [id, user_id, endpoint, p256dh, auth, user_agent, created_at, updated_at] = bound;
            const existingKey = `${user_id}:${endpoint}`;
            subscriptions.set(existingKey, {
              id,
              user_id,
              endpoint,
              p256dh,
              auth,
              user_agent,
              created_at,
              updated_at,
              last_success_at: null,
              last_failure_at: null,
            });
            return { results: [], success: true, meta: { changes: 1 } };
          }
          if (sql.includes('DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?')) {
            subscriptions.delete(`${bound[0]}:${bound[1]}`);
            return { results: [], success: true, meta: { changes: 1 } };
          }
          if (sql.includes('DELETE FROM push_subscriptions WHERE user_id = ?')) {
            for (const [k, v] of subscriptions.entries()) {
              if (v.user_id === bound[0]) subscriptions.delete(k);
            }
            return { results: [], success: true, meta: { changes: 1 } };
          }
          if (sql.includes('INSERT INTO little_love_gestures')) {
            const [id, couple_id, sender_id, recipient_id, gesture_id, client_request_id, created_at] =
              bound;
            gestures.push({
              id,
              couple_id,
              sender_id,
              recipient_id,
              gesture_id,
              client_request_id,
              created_at,
              viewed_at: null,
              push_attempted: 0,
              push_delivered: 0,
            });
            return { results: [], success: true, meta: { changes: 1 } };
          }
          if (sql.includes('UPDATE little_love_gestures SET viewed_at = ?')) {
            const g = gestures.find((item) => item.id === bound[1]);
            if (g) g.viewed_at = bound[0];
            return { results: [], success: true, meta: { changes: 1 } };
          }
          if (sql.includes('UPDATE little_love_gestures SET push_attempted = ?')) {
            const g = gestures.find((item) => item.id === bound[2]);
            if (g) {
              g.push_attempted = bound[0];
              g.push_delivered = bound[1];
            }
            return { results: [], success: true, meta: { changes: 1 } };
          }
          if (sql.includes('DELETE FROM push_subscriptions WHERE id = ?')) {
            for (const [k, v] of subscriptions.entries()) {
              if (v.id === bound[0]) subscriptions.delete(k);
            }
            return { results: [], success: true, meta: { changes: 1 } };
          }
          return { results: [], success: true, meta: { changes: 0 } };
        },
      };
      return stmt;
    },
    async batch(statements) {
      const results = [];
      for (const s of statements) {
        results.push(await s.run());
      }
      return results;
    },
  };

  return { db, subscriptions, gestures };
}

test('Little Love defines all 10 romantic gestures with English & Chinese parity', () => {
  assert.equal(LITTLE_LOVE_GESTURES.length, 10);
  assert.equal(Object.keys(ALLOWED_LITTLE_LOVE_GESTURES).length, 10);

  const expectedIds = [
    'thinking_of_you',
    'sending_a_kiss',
    'need_a_hug',
    'goodnight',
    'little_surprise',
    'i_miss_you',
    'proud_of_you',
    'you_make_me_smile',
    'im_here_for_you',
    'cant_wait_to_see_you',
  ];

  for (const id of expectedIds) {
    assert.equal(isValidLittleLoveGestureId(id), true);
    const def = getLittleLoveGestureById(id);
    assert.ok(def);
    assert.ok(def.emoji.length > 0);
    assert.ok(en.littleLove.gestures[id].name.length > 0);
    assert.ok(zhCN.littleLove.gestures[id].name.length > 0);
    assert.ok(en.littleLove.gestures[id].message.length > 0);
    assert.ok(zhCN.littleLove.gestures[id].message.length > 0);
  }

  assert.equal(isValidLittleLoveGestureId('unknown_gesture'), false);
  assert.equal(getLittleLoveGestureById('unknown_gesture'), null);
});

test('Little Love notification payload, cooldown helper, and SW click navigation are valid', () => {
  const payload = buildLittleLoveNotificationPayload({
    gestureId: 'goodnight',
    gestureRecordId: 'rec-123',
    senderName: 'Alice',
  });
  assert.equal(payload.title, 'Our Universe');
  assert.equal(payload.body, 'Alice wishes you a beautiful night 🌙');
  assert.equal(payload.url, '/little-love?received=rec-123');

  const now = Date.parse('2026-12-11T12:00:30.000Z');
  assert.equal(
    computeCooldownRemainingSeconds('2026-12-11T12:00:15.000Z', now, LITTLE_LOVE_COOLDOWN_SECONDS),
    15,
  );
  assert.equal(
    computeCooldownRemainingSeconds('2026-12-11T11:59:59.000Z', now, LITTLE_LOVE_COOLDOWN_SECONDS),
    0,
  );

  assert.equal(mapLittleLoveErrorToKey({ code: 'COOLDOWN_ACTIVE' }), 'cooldownActive');
  assert.equal(mapLittleLoveErrorToKey({ code: 'PARTNER_REQUIRED' }), 'partnerRequired');

  const swSource = fs.readFileSync(path.resolve('public/sw.js'), 'utf8');
  assert.match(swSource, /addEventListener\('push'/);
  assert.match(swSource, /addEventListener\('notificationclick'/);
  assert.match(swSource, /LITTLE_LOVE_NOTIFICATION_CLICK/);
  assert.match(swSource, /recentNotificationClicks/);
  assert.match(swSource, /our-universe-pending-click-v1/);
  assert.match(swSource, /push_received/);
  assert.match(swSource, /notificationclick_handled/);
  assert.match(swSource, /\/little-love/);

  assert.equal(extractReceivedGestureIdFromUrl('?received=abc-123'), 'abc-123');
  assert.equal(
    extractReceivedGestureIdFromUrl('https://preview-cloudflare.our-universe-1vq.pages.dev/little-love?received=rec_99'),
    'rec_99',
  );
  assert.equal(extractReceivedGestureIdFromUrl('/little-love'), null);
  assert.equal(extractReceivedGestureIdFromUrl(''), null);
});

test('Little Love notification wording uses Our Universe title, exact 10 messages, and sender-based pronouns', () => {
  const expectedBodies = {
    thinking_of_you: 'George is thinking of you ❤️',
    sending_a_kiss: 'George sent you a little kiss 😘',
    need_a_hug: 'George is sending you a big hug 🤗',
    goodnight: 'George wishes you a beautiful night 🌙',
    little_surprise: 'George has a little surprise for you ✨',
    i_miss_you: 'George misses you 🥺',
    proud_of_you: 'George is proud of you 🌟',
    you_make_me_smile: 'George is thinking about your smile 😊',
    im_here_for_you: 'George wants you to know they are here for you 🫶',
    cant_wait_to_see_you: "George can't wait to see you 💞",
  };

  for (const [gestureId, expectedBody] of Object.entries(expectedBodies)) {
    const clientMsg = buildLittleLoveNotificationPayload({
      gestureId,
      gestureRecordId: `rec-${gestureId}`,
      senderName: 'George',
    });
    const workerMsg = buildLittleLovePushMessage({
      gestureId,
      senderName: 'George',
    });

    assert.equal(clientMsg.title, 'Our Universe');
    assert.equal(workerMsg.title, 'Our Universe');
    assert.equal(clientMsg.body, expectedBody);
    assert.equal(workerMsg.body, expectedBody);
    assert.equal(clientMsg.body.includes('from Our Universe'), false);
    assert.equal(workerMsg.body.includes('from Our Universe'), false);
  }

  // Masculine pronoun for male sender profile
  assert.equal(
    buildLittleLovePushMessage({
      gestureId: 'im_here_for_you',
      senderName: 'George',
      senderGender: 'male',
    }).body,
    'George wants you to know he is here for you 🫶',
  );
  assert.equal(
    buildLittleLoveNotificationPayload({
      gestureId: 'im_here_for_you',
      gestureRecordId: 'rec-m',
      senderName: 'George',
      senderGender: 'male',
    }).body,
    'George wants you to know he is here for you 🫶',
  );

  // Feminine pronoun for female sender profile
  assert.equal(
    buildLittleLovePushMessage({
      gestureId: 'im_here_for_you',
      senderName: 'Yuexia',
      senderGender: 'female',
    }).body,
    'Yuexia wants you to know she is here for you 🫶',
  );
  assert.equal(
    buildLittleLoveNotificationPayload({
      gestureId: 'im_here_for_you',
      gestureRecordId: 'rec-f',
      senderName: 'Yuexia',
      senderGender: 'female',
    }).body,
    'Yuexia wants you to know she is here for you 🫶',
  );

  // Neutral wording when gender is unspecified
  assert.equal(
    buildLittleLovePushMessage({
      gestureId: 'im_here_for_you',
      senderName: 'Yuexia',
      senderGender: null,
    }).body,
    'Yuexia wants you to know they are here for you 🫶',
  );
});

test('Web Push VAPID JWT signing, RFC 8291 encryption, and expired 410 handling work cleanly', async () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const pubJwk = publicKey.export({ format: 'jwk' });
  const privJwk = privateKey.export({ format: 'jwk' });
  const b64uToBuf = (s) =>
    Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4), 'base64');
  const vapidPublicKey = Buffer.concat([
    Buffer.from([0x04]),
    b64uToBuf(pubJwk.x),
    b64uToBuf(pubJwk.y),
  ]).toString('base64url');
  const vapidPrivateKey = b64uToBuf(privJwk.d).toString('base64url');

  const authHeader = await createVapidAuthorizationHeader({
    endpoint: 'https://web.push.apple.com/QBb123',
    vapidPublicKey,
    vapidPrivateKey,
    subject: 'mailto:hello@ravenfall.uk',
  });
  assert.match(authHeader, /^vapid t=[^.]+\.[^.]+\.[^,]+, k=/);

  const deviceKeys = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const devicePubJwk = deviceKeys.publicKey.export({ format: 'jwk' });
  const p256dh = Buffer.concat([
    Buffer.from([0x04]),
    b64uToBuf(devicePubJwk.x),
    b64uToBuf(devicePubJwk.y),
  ]).toString('base64url');
  const authSecret = crypto.randomBytes(16).toString('base64url');

  const encrypted = await encryptWebPushPayload(
    JSON.stringify({ title: 'Our Universe', body: 'Thinking of you' }),
    p256dh,
    authSecret,
  );
  assert.ok(encrypted.byteLength > 86);

  const expiredRes = await sendWebPushNotification({
    subscription: { id: 'sub-1', endpoint: 'https://web.push.apple.com/expired', p256dh, auth: authSecret },
    payload: { title: 'Test', body: 'Test' },
    vapidPublicKey,
    vapidPrivateKey,
    vapidSubject: 'mailto:hello@ravenfall.uk',
    fetchImpl: async () => new Response(null, { status: 410 }),
  });
  assert.equal(expiredRes.ok, false);
  assert.equal(expiredRes.expired, true);
});

test('Little Love API enforces couple isolation, multi-device subscriptions, 30s cooldown, idempotency, and history', async () => {
  const { db, subscriptions, gestures } = createMockLittleLoveDb();
  const env = {
    DB: db,
    PHOTOS_BUCKET: {},
    AUTH_SIGNING_SECRET: 'test',
    PHOTO_URL_SIGNING_SECRET: 'test',
  };

  const authAlice = { userId: 'user-a', sessionId: 's1', email: 'alice@example.com' };
  const authBob = { userId: 'user-b', sessionId: 's2', email: 'bob@example.com' };
  const authCharlie = { userId: 'user-c', sessionId: 's3', email: 'charlie@example.com' };

  // Register 2 devices for Bob
  for (const idx of [1, 2]) {
    const req = new Request('https://api.test/api/little-love/subscriptions', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        endpoint: `https://web.push.apple.com/bob-device-${idx}`,
        keys: {
          p256dh: 'B'.repeat(87),
          auth: 'A'.repeat(22),
        },
      }),
    });
    const res = await handleLittleLoveRoutes(req, env, '/api/little-love/subscriptions', authBob);
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.equal(json.subscriptionCount, idx);
  }
  assert.equal(subscriptions.size, 2);

  // Invalid gesture rejected
  const badGestureRes = await handleLittleLoveRoutes(
    new Request('https://api.test/api/little-love/send', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ gestureId: 'not_real' }),
    }),
    env,
    '/api/little-love/send',
    authAlice,
  );
  assert.equal(badGestureRes.status, 400);

  // Charlie (couple-2, no partner) cannot send
  const noPartnerRes = await handleLittleLoveRoutes(
    new Request('https://api.test/api/little-love/send', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ gestureId: 'thinking_of_you' }),
    }),
    env,
    '/api/little-love/send',
    authCharlie,
  );
  assert.equal(noPartnerRes.status, 409);

  // Alice sends a valid gesture with clientRequestId
  const sendRes = await handleLittleLoveRoutes(
    new Request('https://api.test/api/little-love/send', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ gestureId: 'thinking_of_you', clientRequestId: 'req-1' }),
    }),
    env,
    '/api/little-love/send',
    authAlice,
  );
  assert.equal(sendRes.status, 201);
  const sendJson = await sendRes.json();
  assert.equal(sendJson.gesture.recipientId, 'user-b');

  // Duplicate clientRequestId is deduplicated cleanly
  const dupRes = await handleLittleLoveRoutes(
    new Request('https://api.test/api/little-love/send', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ gestureId: 'thinking_of_you', clientRequestId: 'req-1' }),
    }),
    env,
    '/api/little-love/send',
    authAlice,
  );
  assert.equal(dupRes.status, 200);
  const dupJson = await dupRes.json();
  assert.equal(dupJson.deduplicated, true);
  assert.equal(gestures.length, 1);

  // Second gesture within 30s triggers server-side 429 cooldown
  const cooldownRes = await handleLittleLoveRoutes(
    new Request('https://api.test/api/little-love/send', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ gestureId: 'goodnight', clientRequestId: 'req-2' }),
    }),
    env,
    '/api/little-love/send',
    authAlice,
  );
  assert.equal(cooldownRes.status, 429);
  assert.ok(Number(cooldownRes.headers.get('retry-after')) >= 1);

  // Cross-couple isolation: Charlie cannot mark Alice->Bob's gesture as viewed
  const crossCoupleView = await handleLittleLoveRoutes(
    new Request(`https://api.test/api/little-love/gestures/${sendJson.gesture.id}/view`, {
      method: 'POST',
    }),
    env,
    `/api/little-love/gestures/${sendJson.gesture.id}/view`,
    authCharlie,
  );
  assert.equal(crossCoupleView.status, 404);

  // Bob fetches the single received gesture by ID (recipient-verified)
  const bobGetSingle = await handleLittleLoveRoutes(
    new Request(`https://api.test/api/little-love/gestures/${sendJson.gesture.id}`),
    env,
    `/api/little-love/gestures/${sendJson.gesture.id}`,
    authBob,
  );
  assert.equal(bobGetSingle.status, 200);
  const bobSingleJson = await bobGetSingle.json();
  assert.equal(bobSingleJson.isRecipient, true);
  assert.equal(bobSingleJson.gesture.senderName, 'Alice');
  assert.equal(bobSingleJson.gesture.gestureId, 'thinking_of_you');

  // Cross-couple isolation on single gesture GET: Charlie gets 404
  const charlieGetSingle = await handleLittleLoveRoutes(
    new Request(`https://api.test/api/little-love/gestures/${sendJson.gesture.id}`),
    env,
    `/api/little-love/gestures/${sendJson.gesture.id}`,
    authCharlie,
  );
  assert.equal(charlieGetSingle.status, 404);

  // Missing gesture ID returns 404
  const missingGetSingle = await handleLittleLoveRoutes(
    new Request('https://api.test/api/little-love/gestures/non-existent-id'),
    env,
    '/api/little-love/gestures/non-existent-id',
    authBob,
  );
  assert.equal(missingGetSingle.status, 404);

  // Bob views the gesture and fetches history
  const bobView = await handleLittleLoveRoutes(
    new Request(`https://api.test/api/little-love/gestures/${sendJson.gesture.id}/view`, {
      method: 'POST',
    }),
    env,
    `/api/little-love/gestures/${sendJson.gesture.id}/view`,
    authBob,
  );
  assert.equal(bobView.status, 200);
  const bobViewJson = await bobView.json();
  assert.ok(bobViewJson.viewedAt);

  // Bob sends a reply ("Send one back") to Alice -> Alice is recipient, Bob gets 30s cooldown on immediate retry
  const bobReplyRes = await handleLittleLoveRoutes(
    new Request('https://api.test/api/little-love/send', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ gestureId: 'sending_a_kiss', clientRequestId: 'reply-1' }),
    }),
    env,
    '/api/little-love/send',
    authBob,
  );
  assert.equal(bobReplyRes.status, 201);
  const bobReplyJson = await bobReplyRes.json();
  assert.equal(bobReplyJson.gesture.recipientId, 'user-a');

  const bobReplyCooldown = await handleLittleLoveRoutes(
    new Request('https://api.test/api/little-love/send', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ gestureId: 'goodnight', clientRequestId: 'reply-2' }),
    }),
    env,
    '/api/little-love/send',
    authBob,
  );
  assert.equal(bobReplyCooldown.status, 429);

  const historyRes = await handleLittleLoveRoutes(
    new Request('https://api.test/api/little-love/gestures'),
    env,
    '/api/little-love/gestures',
    authBob,
  );
  assert.equal(historyRes.status, 200);
  const historyJson = await historyRes.json();
  assert.equal(historyJson.incoming.length, 1);
  assert.ok(historyJson.incoming[0].viewedAt);

  // Remove 1 device for Bob -> 1 remains
  const delRes = await handleLittleLoveRoutes(
    new Request('https://api.test/api/little-love/subscriptions', {
      method: 'DELETE',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ endpoint: 'https://web.push.apple.com/bob-device-1' }),
    }),
    env,
    '/api/little-love/subscriptions',
    authBob,
  );
  assert.equal(delRes.status, 200);
  const delJson = await delRes.json();
  assert.equal(delJson.subscriptionCount, 1);
});

test('Little Love reply stores gesture even if push delivery fails or subscription is expired', async () => {
  const { db, subscriptions, gestures } = createMockLittleLoveDb();
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const pubJwk = publicKey.export({ format: 'jwk' });
  const privJwk = privateKey.export({ format: 'jwk' });
  const b64uToBuf = (s) =>
    Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4), 'base64');

  const env = {
    DB: db,
    PHOTOS_BUCKET: {},
    AUTH_SIGNING_SECRET: 'test',
    PHOTO_URL_SIGNING_SECRET: 'test',
    VAPID_PUBLIC_KEY: Buffer.concat([
      Buffer.from([0x04]),
      b64uToBuf(pubJwk.x),
      b64uToBuf(pubJwk.y),
    ]).toString('base64url'),
    VAPID_PRIVATE_KEY: b64uToBuf(privJwk.d).toString('base64url'),
    VAPID_SUBJECT: 'mailto:hello@ravenfall.uk',
  };

  const authAlice = { userId: 'user-a', sessionId: 's1', email: 'alice@example.com' };
  const authBob = { userId: 'user-b', sessionId: 's2', email: 'bob@example.com' };

  // Register an unreachable/expired push subscription for Alice
  const deviceKeys = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const devicePubJwk = deviceKeys.publicKey.export({ format: 'jwk' });
  const p256dh = Buffer.concat([
    Buffer.from([0x04]),
    b64uToBuf(devicePubJwk.x),
    b64uToBuf(devicePubJwk.y),
  ]).toString('base64url');

  await handleLittleLoveRoutes(
    new Request('https://api.test/api/little-love/subscriptions', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        endpoint: 'https://invalid-unreachable-push.test/sub-1',
        keys: { p256dh, auth: crypto.randomBytes(16).toString('base64url') },
      }),
    }),
    env,
    '/api/little-love/subscriptions',
    authAlice,
  );
  assert.equal(subscriptions.size, 1);

  // Bob sends a reply; even if push fetch fails, gestureStored is true and 201 is returned
  const replyRes = await handleLittleLoveRoutes(
    new Request('https://api.test/api/little-love/send', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ gestureId: 'cant_wait_to_see_you', clientRequestId: 'reply-fail-push' }),
    }),
    env,
    '/api/little-love/send',
    authBob,
  );
  assert.equal(replyRes.status, 201);
  const replyJson = await replyRes.json();
  assert.equal(replyJson.gestureStored, true);
  assert.equal(replyJson.gesture.senderId, 'user-b');
  assert.equal(replyJson.gesture.recipientId, 'user-a');
  assert.equal(replyJson.pushStatus, 'delivery_failed');
  assert.equal(gestures.length, 1);
});

test('iOS notification click handoff is non-destructive until gesture is displayed and avoids conflicting navigate', () => {
  const swSource = fs.readFileSync(path.resolve('public/sw.js'), 'utf8');
  assert.match(swSource, /notificationclick_fired/);
  assert.match(swSource, /pending_cache_write/);
  assert.match(swSource, /notificationclick_handled/);
  assert.match(swSource, /skippedNavigate/);
  assert.equal(
    /await\s+primary\.navigate\(/.test(swSource),
    false,
    'SW should not call primary.navigate() on existing origin clients because it races with postMessage and Cache recovery on iOS PWA',
  );

  const pendingSource = fs.readFileSync(
    path.resolve('src/features/littleLove/pendingNotificationClick.ts'),
    'utf8',
  );
  assert.match(pendingSource, /export async function readPendingLittleLoveClick/);
  assert.match(pendingSource, /export async function acknowledgePendingLittleLoveClick/);
  assert.match(pendingSource, /pending_cache_read/);
  assert.match(pendingSource, /pending_cache_acknowledged/);
  assert.match(pendingSource, /pending_cache_ack_skipped_newer/);

  const layoutSource = fs.readFileSync(path.resolve('src/app/_layout.tsx'), 'utf8');
  assert.match(layoutSource, /readPendingLittleLoveClick/);
  assert.match(layoutSource, /layout_skip_nav_already_on_screen/);
  assert.match(layoutSource, /layout_skip_duplicate_nav/);
  assert.match(layoutSource, /layout_router_push/);

  const screenSource = fs.readFileSync(path.resolve('src/app/little-love.tsx'), 'utf8');
  assert.match(screenSource, /readPendingLittleLoveClick/);
  assert.match(screenSource, /acknowledgePendingLittleLoveClick/);
  assert.match(screenSource, /received_gesture_displayed/);
  assert.match(screenSource, /inFlightGestureFetchRef/);
  assert.match(screenSource, /history\.slice\(0, 10\)/);
});

test('Notification formatting regression: Worker payload and SW showNotification set title Our Universe without subtitle or from Our Universe', () => {
  const workerSource = fs.readFileSync(
    path.resolve('cloudflare-backend/src/handlers/littleLove.ts'),
    'utf8',
  );
  const swSource = fs.readFileSync(path.resolve('public/sw.js'), 'utf8');

  assert.equal(/from Our Universe/i.test(workerSource), false);
  assert.equal(/from Our Universe/i.test(swSource), false);
  assert.equal(/\bsubtitle\s*:/.test(workerSource), false);
  assert.equal(/\bsubtitle\s*:/.test(swSource), false);
  assert.match(swSource, /'Our Universe'/);
});

test('Send Love rename: UI labels use Send Love, footer replaces Letters with Send Love, and all tabs have golden outlines', () => {
  assert.equal(en.nav.sendingLove, 'Send Love');
  assert.equal(en.home.destinations.littleLove.title, 'Send Love');
  assert.equal(en.littleLove.title, 'Send Love');
  assert.equal(en.littleLove.history.title, 'Recent Send Love');
  assert.equal(zhCN.nav.sendingLove.length > 0, true);
  assert.equal(zhCN.littleLove.title, zhCN.home.destinations.littleLove.title);

  const navSource = fs.readFileSync(path.resolve('src/components/BottomNavBar.tsx'), 'utf8');
  assert.match(navSource, /id:\s*'sendingLove',\s*route:\s*'\/little-love'/);
  assert.equal(/id:\s*'letters'/.test(navSource), false);
  assert.match(navSource, /tabButton:\s*\{[\s\S]*?borderWidth:\s*1,\s*borderColor:\s*'rgba\(232,\s*214,\s*174,/);
  assert.equal(fs.existsSync(path.resolve('src/app/letters.tsx')), true);

  const coupleSource = fs.readFileSync(path.resolve('src/app/couple.tsx'), 'utf8');
  assert.match(coupleSource, /https:\/\/ravenfall\.uk/);
  assert.equal(en.couple.developer.label, 'Developer:');
  assert.equal(en.couple.developer.title, 'Ravenfall Technologies');

  const htmlSource = fs.readFileSync(path.resolve('src/app/+html.tsx'), 'utf8');
  assert.match(htmlSource, /apple-mobile-web-app-status-bar-style"\s+content="black"/);
});
