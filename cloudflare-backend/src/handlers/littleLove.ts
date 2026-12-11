import {
  errorResponse,
  getMemberCoupleId,
  jsonResponse,
  readJsonBody,
} from '../http.js';
import type { AuthContext, Env } from '../types.js';
import { sendWebPushNotification, type PushSubscriptionRecord } from '../webPush.js';

export const LITTLE_LOVE_COOLDOWN_SECONDS = 30;

export const ALLOWED_LITTLE_LOVE_GESTURES: Readonly<
  Record<
    string,
    {
      readonly title: string;
      readonly emoji: string;
      readonly notificationBody: string;
    }
  >
> = {
  thinking_of_you: {
    title: 'Thinking of You',
    emoji: '❤️',
    notificationBody: 'is thinking of you ❤️',
  },
  sending_a_kiss: {
    title: 'Sending a Kiss',
    emoji: '😘',
    notificationBody: 'sent you a little kiss 😘',
  },
  need_a_hug: {
    title: 'Need a Hug?',
    emoji: '🤗',
    notificationBody: 'is sending you a big hug 🤗',
  },
  goodnight: {
    title: 'Goodnight',
    emoji: '🌙',
    notificationBody: 'wishes you a beautiful night 🌙',
  },
  little_surprise: {
    title: 'A Little Surprise',
    emoji: '✨',
    notificationBody: 'has a little surprise for you ✨',
  },
  i_miss_you: {
    title: 'I Miss You',
    emoji: '🥺',
    notificationBody: 'misses you 🥺',
  },
  proud_of_you: {
    title: "I'm Proud of You",
    emoji: '🌟',
    notificationBody: 'is proud of you 🌟',
  },
  you_make_me_smile: {
    title: 'You Make Me Smile',
    emoji: '😊',
    notificationBody: 'is thinking about your smile 😊',
  },
  im_here_for_you: {
    title: "I'm Here for You",
    emoji: '🫶',
    notificationBody: 'wants you to know they are here for you 🫶',
  },
  cant_wait_to_see_you: {
    title: "Can't Wait to See You",
    emoji: '💞',
    notificationBody: "can't wait to see you 💞",
  },
};

export function buildLittleLovePushMessage(input: {
  readonly gestureId: string;
  readonly senderName: string;
  readonly senderGender?: string | null;
}): { readonly title: string; readonly body: string } {
  const gestureMeta = ALLOWED_LITTLE_LOVE_GESTURES[input.gestureId];
  const cleanName = input.senderName.trim() || 'Your partner';
  if (!gestureMeta) {
    return {
      title: 'Our Universe',
      body: `${cleanName} is thinking of you ❤️`,
    };
  }

  if (input.gestureId === 'im_here_for_you') {
    const normalizedGender = (input.senderGender ?? '').trim().toLowerCase();
    if (normalizedGender === 'male') {
      return {
        title: 'Our Universe',
        body: `${cleanName} wants you to know he is here for you 🫶`,
      };
    }
    if (normalizedGender === 'female') {
      return {
        title: 'Our Universe',
        body: `${cleanName} wants you to know she is here for you 🫶`,
      };
    }
    return {
      title: 'Our Universe',
      body: `${cleanName} wants you to know they are here for you 🫶`,
    };
  }

  return {
    title: 'Our Universe',
    body: `${cleanName} ${gestureMeta.notificationBody}`,
  };
}

function isValidPushEndpoint(endpoint: string): boolean {
  try {
    const parsed = new URL(endpoint);
    return parsed.protocol === 'https:' && parsed.hostname.length > 0 && endpoint.length <= 2048;
  } catch {
    return false;
  }
}

export async function handleLittleLoveRoutes(
  request: Request,
  env: Env,
  path: string,
  auth: AuthContext,
): Promise<Response | null> {
  if (!path.startsWith('/api/little-love')) {
    return null;
  }

  const method = request.method.toUpperCase();
  const coupleId = await getMemberCoupleId(env, auth.userId);
  if (!coupleId) {
    return errorResponse(request, env, 'COUPLE_REQUIRED', 'Couple membership required.', 403);
  }

  // 1. Check status, VAPID public key, cooldown, and subscription count
  if (method === 'GET' && path === '/api/little-love/status') {
    const endpointParam = new URL(request.url).searchParams.get('endpoint')?.trim() ?? '';

    const [subCountRow, currentEndpointRow, lastSentRow, unreadRow, partnerRow] =
      await Promise.all([
        env.DB.prepare('SELECT COUNT(*) AS count FROM push_subscriptions WHERE user_id = ?')
          .bind(auth.userId)
          .first<{ count: number }>(),
        endpointParam
          ? env.DB.prepare(
              'SELECT id FROM push_subscriptions WHERE user_id = ? AND endpoint = ? LIMIT 1',
            )
              .bind(auth.userId, endpointParam)
              .first<{ id: string }>()
          : Promise.resolve(null),
        env.DB.prepare(
          'SELECT created_at FROM little_love_gestures WHERE sender_id = ? ORDER BY created_at DESC LIMIT 1',
        )
          .bind(auth.userId)
          .first<{ created_at: string }>(),
        env.DB.prepare(
          'SELECT COUNT(*) AS count FROM little_love_gestures WHERE couple_id = ? AND recipient_id = ? AND viewed_at IS NULL',
        )
          .bind(coupleId, auth.userId)
          .first<{ count: number }>(),
        env.DB.prepare(
          `SELECT cm.user_id, p.display_name
           FROM couple_members cm
           JOIN profiles p ON p.id = cm.user_id
           WHERE cm.couple_id = ? AND cm.user_id != ?
           LIMIT 1`,
        )
          .bind(coupleId, auth.userId)
          .first<{ user_id: string; display_name: string }>(),
      ]);

    let cooldownRemainingSeconds = 0;
    if (lastSentRow?.created_at) {
      const elapsedMs = Date.now() - Date.parse(lastSentRow.created_at);
      if (Number.isFinite(elapsedMs) && elapsedMs < LITTLE_LOVE_COOLDOWN_SECONDS * 1000) {
        cooldownRemainingSeconds = Math.ceil(
          (LITTLE_LOVE_COOLDOWN_SECONDS * 1000 - elapsedMs) / 1000,
        );
      }
    }

    return jsonResponse(request, env, {
      vapidPublicKey: env.VAPID_PUBLIC_KEY ?? null,
      pushConfigured: Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY),
      subscriptionCount: Number(subCountRow?.count ?? 0),
      hasCurrentDeviceSubscribed: endpointParam ? Boolean(currentEndpointRow) : false,
      cooldownRemainingSeconds,
      lastSentAt: lastSentRow?.created_at ?? null,
      unreadCount: Number(unreadRow?.count ?? 0),
      hasPartner: Boolean(partnerRow),
      partnerDisplayName: partnerRow?.display_name ?? null,
    });
  }

  // 2. Register or update a push subscription for the current user
  if (method === 'POST' && path === '/api/little-love/subscriptions') {
    const body = await readJsonBody<{
      endpoint?: string;
      keys?: { p256dh?: string; auth?: string };
      userAgent?: string;
    }>(request);

    const endpoint = body?.endpoint?.trim() ?? '';
    const p256dh = body?.keys?.p256dh?.trim() ?? '';
    const authKey = body?.keys?.auth?.trim() ?? '';
    const userAgent = body?.userAgent?.trim().slice(0, 240) ?? null;

    if (!isValidPushEndpoint(endpoint) || p256dh.length < 40 || authKey.length < 16) {
      return errorResponse(
        request,
        env,
        'INVALID_SUBSCRIPTION',
        'Valid Web Push endpoint and encryption keys are required.',
        400,
      );
    }

    const nowIso = new Date().toISOString();
    const id = crypto.randomUUID();

    await env.DB.prepare(
      `INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth, user_agent, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (user_id, endpoint) DO UPDATE SET
         p256dh = excluded.p256dh,
         auth = excluded.auth,
         user_agent = excluded.user_agent,
         updated_at = excluded.updated_at,
         last_failure_at = NULL`,
    )
      .bind(id, auth.userId, endpoint, p256dh, authKey, userAgent, nowIso, nowIso)
      .run();

    const countRow = await env.DB.prepare(
      'SELECT COUNT(*) AS count FROM push_subscriptions WHERE user_id = ?',
    )
      .bind(auth.userId)
      .first<{ count: number }>();

    return jsonResponse(request, env, {
      registered: true,
      subscriptionCount: Number(countRow?.count ?? 1),
    });
  }

  // 3. Unregister a device's push subscription (or all for current user)
  if (method === 'DELETE' && path === '/api/little-love/subscriptions') {
    const body = await readJsonBody<{ endpoint?: string }>(request);
    const endpoint = body?.endpoint?.trim() ?? '';

    if (endpoint) {
      await env.DB.prepare(
        'DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?',
      )
        .bind(auth.userId, endpoint)
        .run();
    } else {
      await env.DB.prepare('DELETE FROM push_subscriptions WHERE user_id = ?')
        .bind(auth.userId)
        .run();
    }

    const countRow = await env.DB.prepare(
      'SELECT COUNT(*) AS count FROM push_subscriptions WHERE user_id = ?',
    )
      .bind(auth.userId)
      .first<{ count: number }>();

    return jsonResponse(request, env, {
      removed: true,
      subscriptionCount: Number(countRow?.count ?? 0),
    });
  }

  // 4. Send a Little Love gesture to the other member of the authenticated Couple Space
  if (method === 'POST' && path === '/api/little-love/send') {
    const body = await readJsonBody<{
      gestureId?: string;
      clientRequestId?: string;
    }>(request);

    const gestureId = body?.gestureId?.trim() ?? '';
    const gestureMeta = ALLOWED_LITTLE_LOVE_GESTURES[gestureId];
    if (!gestureMeta) {
      return errorResponse(request, env, 'INVALID_GESTURE', 'Unknown Little Love gesture.', 400);
    }

    const clientRequestId = body?.clientRequestId?.trim().slice(0, 128) || null;

    if (clientRequestId) {
      const existing = await env.DB.prepare(
        `SELECT g.id, g.couple_id, g.sender_id, g.recipient_id, g.gesture_id, g.created_at, g.viewed_at,
                g.push_attempted, g.push_delivered
         FROM little_love_gestures g
         WHERE g.sender_id = ? AND g.client_request_id = ?
         LIMIT 1`,
      )
        .bind(auth.userId, clientRequestId)
        .first<{
          id: string;
          couple_id: string;
          sender_id: string;
          recipient_id: string;
          gesture_id: string;
          created_at: string;
          viewed_at: string | null;
          push_attempted: number;
          push_delivered: number;
        }>();

      if (existing) {
        return jsonResponse(request, env, {
          gesture: {
            id: existing.id,
            coupleId: existing.couple_id,
            senderId: existing.sender_id,
            recipientId: existing.recipient_id,
            gestureId: existing.gesture_id,
            createdAt: existing.created_at,
            viewedAt: existing.viewed_at,
          },
          pushAttempted: existing.push_attempted,
          pushDelivered: existing.push_delivered,
          deduplicated: true,
          cooldownSeconds: LITTLE_LOVE_COOLDOWN_SECONDS,
        });
      }
    }

    // Verify partner exists in the same Couple Space (never accept recipientId from client)
    const [partnerRow, senderProfileRow, lastSentRow] = await Promise.all([
      env.DB.prepare(
        'SELECT user_id FROM couple_members WHERE couple_id = ? AND user_id != ? LIMIT 1',
      )
        .bind(coupleId, auth.userId)
        .first<{ user_id: string }>(),
      env.DB.prepare('SELECT display_name FROM profiles WHERE id = ? LIMIT 1')
        .bind(auth.userId)
        .first<{ display_name: string }>(),
      env.DB.prepare(
        'SELECT created_at FROM little_love_gestures WHERE sender_id = ? ORDER BY created_at DESC LIMIT 1',
      )
        .bind(auth.userId)
        .first<{ created_at: string }>(),
    ]);

    if (!partnerRow) {
      return errorResponse(
        request,
        env,
        'PARTNER_REQUIRED',
        'Invite your partner to your Couple Space before sending Little Love.',
        409,
      );
    }

    if (lastSentRow?.created_at) {
      const elapsedMs = Date.now() - Date.parse(lastSentRow.created_at);
      if (Number.isFinite(elapsedMs) && elapsedMs < LITTLE_LOVE_COOLDOWN_SECONDS * 1000) {
        const retryAfter = Math.max(
          1,
          Math.ceil((LITTLE_LOVE_COOLDOWN_SECONDS * 1000 - elapsedMs) / 1000),
        );
        return errorResponse(
          request,
          env,
          'COOLDOWN_ACTIVE',
          `Please wait ${retryAfter}s before sending another Little Love.`,
          429,
          { 'retry-after': String(retryAfter) },
        );
      }
    }

    const recordId = crypto.randomUUID();
    const nowIso = new Date().toISOString();
    const senderName = senderProfileRow?.display_name?.trim() || 'Your partner';

    try {
      await env.DB.prepare(
        `INSERT INTO little_love_gestures
         (id, couple_id, sender_id, recipient_id, gesture_id, client_request_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
        .bind(recordId, coupleId, auth.userId, partnerRow.user_id, gestureId, clientRequestId, nowIso)
        .run();
    } catch {
      return errorResponse(
        request,
        env,
        'DUPLICATE_REQUEST',
        'This gesture was already submitted.',
        409,
      );
    }

    let pushAttempted = 0;
    let pushDelivered = 0;
    let pushExpiredRemoved = 0;

    if (env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY) {
      try {
        const subsRes = await env.DB.prepare(
          'SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ?',
        )
          .bind(partnerRow.user_id)
          .all<PushSubscriptionRecord>();

        const pushMessage = buildLittleLovePushMessage({
          gestureId,
          senderName,
        });

        const pushPayload = {
          title: pushMessage.title,
          body: pushMessage.body,
          icon: '/icons/icon-192.png',
          badge: '/icons/icon-192.png',
          tag: `little-love-${recordId}`,
          data: {
            url: `/little-love?received=${encodeURIComponent(recordId)}`,
            gestureId,
            gestureRecordId: recordId,
            senderId: auth.userId,
            recipientId: partnerRow.user_id,
            senderName,
          },
        };

        const vapidSubject = env.VAPID_SUBJECT ?? 'mailto:hello@ravenfall.uk';
        const deliveryResults = await Promise.all(
          subsRes.results.map(async (sub) => {
            pushAttempted += 1;
            const res = await sendWebPushNotification({
              subscription: sub,
              payload: pushPayload,
              vapidPublicKey: env.VAPID_PUBLIC_KEY!,
              vapidPrivateKey: env.VAPID_PRIVATE_KEY!,
              vapidSubject,
            });
            return { sub, res };
          }),
        );

        const cleanupStatements = [];
        for (const { sub, res } of deliveryResults) {
          if (res.ok) {
            pushDelivered += 1;
            cleanupStatements.push(
              env.DB.prepare(
                'UPDATE push_subscriptions SET last_success_at = ?, last_failure_at = NULL WHERE id = ?',
              ).bind(nowIso, sub.id),
            );
          } else if (res.expired) {
            pushExpiredRemoved += 1;
            cleanupStatements.push(
              env.DB.prepare('DELETE FROM push_subscriptions WHERE id = ?').bind(sub.id),
            );
          } else {
            cleanupStatements.push(
              env.DB.prepare(
                'UPDATE push_subscriptions SET last_failure_at = ? WHERE id = ?',
              ).bind(nowIso, sub.id),
            );
          }
        }

        cleanupStatements.push(
          env.DB.prepare(
            'UPDATE little_love_gestures SET push_attempted = ?, push_delivered = ? WHERE id = ?',
          ).bind(pushAttempted, pushDelivered, recordId),
        );

        if (cleanupStatements.length > 0) {
          await env.DB.batch(cleanupStatements);
        }
      } catch (pushErr) {
        console.warn(
          '[little-love-worker] push_delivery_error_non_fatal',
          pushErr instanceof Error ? pushErr.message : String(pushErr),
        );
      }
    }

    const pushStatus =
      pushAttempted === 0
        ? 'no_subscriptions'
        : pushDelivered > 0
          ? 'delivered'
          : 'delivery_failed';

    console.info('[little-love-worker] gesture_sent', {
      recordId,
      gestureId,
      pushAttempted,
      pushDelivered,
      pushExpiredRemoved,
      pushStatus,
    });

    return jsonResponse(
      request,
      env,
      {
        gestureStored: true,
        gesture: {
          id: recordId,
          coupleId,
          senderId: auth.userId,
          recipientId: partnerRow.user_id,
          gestureId,
          createdAt: nowIso,
          viewedAt: null,
        },
        pushAttempted,
        pushDelivered,
        pushExpiredRemoved,
        pushStatus,
        cooldownSeconds: LITTLE_LOVE_COOLDOWN_SECONDS,
      },
      201,
    );
  }

  // 5. Retrieve recent incoming & outgoing gestures for the Couple Space
  if (method === 'GET' && path === '/api/little-love/gestures') {
    const res = await env.DB.prepare(
      `SELECT g.id, g.couple_id, g.sender_id, g.recipient_id, g.gesture_id, g.created_at, g.viewed_at,
              sp.display_name AS sender_name, rp.display_name AS recipient_name
       FROM little_love_gestures g
       JOIN profiles sp ON sp.id = g.sender_id
       JOIN profiles rp ON rp.id = g.recipient_id
       WHERE g.couple_id = ?
       ORDER BY g.created_at DESC
       LIMIT 40`,
    )
      .bind(coupleId)
      .all<{
        id: string;
        couple_id: string;
        sender_id: string;
        recipient_id: string;
        gesture_id: string;
        created_at: string;
        viewed_at: string | null;
        sender_name: string;
        recipient_name: string;
      }>();

    const mapped = res.results.map((row) => ({
      id: row.id,
      coupleId: row.couple_id,
      senderId: row.sender_id,
      recipientId: row.recipient_id,
      senderName: row.sender_name,
      recipientName: row.recipient_name,
      gestureId: row.gesture_id,
      createdAt: row.created_at,
      viewedAt: row.viewed_at,
    }));

    return jsonResponse(request, env, {
      incoming: mapped.filter((g) => g.recipientId === auth.userId),
      outgoing: mapped.filter((g) => g.senderId === auth.userId),
      history: mapped,
    });
  }

  // 5b. Retrieve a single gesture by ID (couple-scoped, recipient-verified)
  const singleMatch = /^\/api\/little-love\/gestures\/([^/]+)$/.exec(path);
  if (method === 'GET' && singleMatch) {
    const gestureRecordId = decodeURIComponent(singleMatch[1] ?? '').trim();
    if (!gestureRecordId) {
      return errorResponse(request, env, 'NOT_FOUND', 'Gesture not found.', 404);
    }

    const row = await env.DB.prepare(
      `SELECT g.id, g.couple_id, g.sender_id, g.recipient_id, g.gesture_id, g.created_at, g.viewed_at,
              sp.display_name AS sender_name, rp.display_name AS recipient_name
       FROM little_love_gestures g
       JOIN profiles sp ON sp.id = g.sender_id
       JOIN profiles rp ON rp.id = g.recipient_id
       WHERE g.id = ?
       LIMIT 1`,
    )
      .bind(gestureRecordId)
      .first<{
        id: string;
        couple_id: string;
        sender_id: string;
        recipient_id: string;
        gesture_id: string;
        created_at: string;
        viewed_at: string | null;
        sender_name: string;
        recipient_name: string;
      }>();

    if (!row || row.couple_id !== coupleId) {
      return errorResponse(request, env, 'NOT_FOUND', 'Gesture not found.', 404);
    }

    if (row.recipient_id !== auth.userId && row.sender_id !== auth.userId) {
      return errorResponse(
        request,
        env,
        'FORBIDDEN',
        'You do not have access to this gesture.',
        403,
      );
    }

    return jsonResponse(request, env, {
      gesture: {
        id: row.id,
        coupleId: row.couple_id,
        senderId: row.sender_id,
        recipientId: row.recipient_id,
        senderName: row.sender_name,
        recipientName: row.recipient_name,
        gestureId: row.gesture_id,
        createdAt: row.created_at,
        viewedAt: row.viewed_at,
      },
      isRecipient: row.recipient_id === auth.userId,
    });
  }

  // 6. Mark a received gesture as viewed by its recipient
  const viewMatch = /^\/api\/little-love\/gestures\/([^/]+)\/view$/.exec(path);
  if (method === 'POST' && viewMatch) {
    const gestureRecordId = decodeURIComponent(viewMatch[1] ?? '');
    const nowIso = new Date().toISOString();

    const existing = await env.DB.prepare(
      'SELECT id, couple_id, recipient_id, viewed_at FROM little_love_gestures WHERE id = ? LIMIT 1',
    )
      .bind(gestureRecordId)
      .first<{ id: string; couple_id: string; recipient_id: string; viewed_at: string | null }>();

    if (!existing || existing.couple_id !== coupleId) {
      return errorResponse(request, env, 'NOT_FOUND', 'Gesture not found.', 404);
    }
    if (existing.recipient_id !== auth.userId) {
      return errorResponse(
        request,
        env,
        'FORBIDDEN',
        'Only the recipient can mark a gesture as viewed.',
        403,
      );
    }

    const finalViewedAt = existing.viewed_at ?? nowIso;
    if (!existing.viewed_at) {
      await env.DB.prepare('UPDATE little_love_gestures SET viewed_at = ? WHERE id = ?')
        .bind(finalViewedAt, gestureRecordId)
        .run();
    }

    return jsonResponse(request, env, {
      id: gestureRecordId,
      viewedAt: finalViewedAt,
    });
  }

  return null;
}
