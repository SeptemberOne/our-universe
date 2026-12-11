import type {
  LittleLoveErrorKey,
  LittleLoveGestureDefinition,
  LittleLoveGestureId,
} from './types';

export const LITTLE_LOVE_COOLDOWN_SECONDS = 30;

export const LITTLE_LOVE_GESTURES: readonly LittleLoveGestureDefinition[] = [
  {
    id: 'thinking_of_you',
    name: 'Thinking of You',
    emoji: '❤️',
    message: 'I have you on my mind.',
    accentColor: '#FF7B9C',
    glowColor: 'rgba(255, 123, 156, 0.34)',
    surfaceTint: 'rgba(255, 123, 156, 0.14)',
    notificationPreview: 'Someone is thinking of you ❤️',
  },
  {
    id: 'sending_a_kiss',
    name: 'Sending a Kiss',
    emoji: '😘',
    message: 'A little kiss from far away.',
    accentColor: '#F472B6',
    glowColor: 'rgba(244, 114, 182, 0.34)',
    surfaceTint: 'rgba(244, 114, 182, 0.14)',
    notificationPreview: "You've received a little kiss 😘",
  },
  {
    id: 'need_a_hug',
    name: 'Need a Hug?',
    emoji: '🤗',
    message: 'Sending you the biggest hug.',
    accentColor: '#F7B267',
    glowColor: 'rgba(247, 178, 103, 0.34)',
    surfaceTint: 'rgba(247, 178, 103, 0.14)',
    notificationPreview: 'Someone is sending you a big hug 🤗',
  },
  {
    id: 'goodnight',
    name: 'Goodnight',
    emoji: '🌙',
    message: 'Wish I could fall asleep beside you.',
    accentColor: '#B8A9FF',
    glowColor: 'rgba(184, 169, 255, 0.36)',
    surfaceTint: 'rgba(184, 169, 255, 0.14)',
    notificationPreview: 'Someone wishes you a beautiful night 🌙',
  },
  {
    id: 'little_surprise',
    name: 'A Little Surprise',
    emoji: '✨',
    message: "Just because you're special.",
    accentColor: '#F7D08A',
    glowColor: 'rgba(247, 208, 138, 0.38)',
    surfaceTint: 'rgba(247, 208, 138, 0.15)',
    notificationPreview: 'has a little surprise for you ✨',
  },
  {
    id: 'i_miss_you',
    name: 'I Miss You',
    emoji: '🥺',
    message: 'I wish you were here with me.',
    accentColor: '#9ED2FF',
    glowColor: 'rgba(158, 210, 255, 0.34)',
    surfaceTint: 'rgba(158, 210, 255, 0.14)',
    notificationPreview: 'Someone misses you 🥺',
  },
  {
    id: 'proud_of_you',
    name: "I'm Proud of You",
    emoji: '🌟',
    message: 'You make me proud every day.',
    accentColor: '#FDE047',
    glowColor: 'rgba(253, 224, 71, 0.34)',
    surfaceTint: 'rgba(253, 224, 71, 0.13)',
    notificationPreview: 'Someone is proud of you 🌟',
  },
  {
    id: 'you_make_me_smile',
    name: 'You Make Me Smile',
    emoji: '😊',
    message: 'Just thinking about you makes me happy.',
    accentColor: '#FB923C',
    glowColor: 'rgba(251, 146, 60, 0.34)',
    surfaceTint: 'rgba(251, 146, 60, 0.14)',
    notificationPreview: 'Someone is thinking about your smile 😊',
  },
  {
    id: 'im_here_for_you',
    name: "I'm Here for You",
    emoji: '🫶',
    message: "Whatever happens, we're in this together.",
    accentColor: '#6EE7B7',
    glowColor: 'rgba(110, 231, 183, 0.32)',
    surfaceTint: 'rgba(110, 231, 183, 0.13)',
    notificationPreview: 'wants you to know they are here for you 🫶',
  },
  {
    id: 'cant_wait_to_see_you',
    name: "Can't Wait to See You",
    emoji: '💞',
    message: "Counting the moments until we're together.",
    accentColor: '#E879F9',
    glowColor: 'rgba(232, 121, 249, 0.34)',
    surfaceTint: 'rgba(232, 121, 249, 0.14)',
    notificationPreview: "Someone can't wait to see you 💞",
  },
];

const GESTURE_MAP = new Map<string, LittleLoveGestureDefinition>(
  LITTLE_LOVE_GESTURES.map((g) => [g.id, g]),
);

export function isValidLittleLoveGestureId(value: unknown): value is LittleLoveGestureId {
  return typeof value === 'string' && GESTURE_MAP.has(value);
}

export function getLittleLoveGestureById(
  id: string | null | undefined,
): LittleLoveGestureDefinition | null {
  if (!id) {
    return null;
  }
  return GESTURE_MAP.get(id) ?? null;
}

export function computeCooldownRemainingSeconds(
  lastSentAtIso: string | null,
  nowMs: number = Date.now(),
  cooldownSeconds: number = LITTLE_LOVE_COOLDOWN_SECONDS,
): number {
  if (!lastSentAtIso) {
    return 0;
  }
  const sentMs = Date.parse(lastSentAtIso);
  if (!Number.isFinite(sentMs)) {
    return 0;
  }
  const elapsedMs = nowMs - sentMs;
  if (elapsedMs >= cooldownSeconds * 1000) {
    return 0;
  }
  return Math.max(1, Math.ceil((cooldownSeconds * 1000 - elapsedMs) / 1000));
}

export function buildLittleLoveNotificationPayload(input: {
  readonly gestureId: LittleLoveGestureId;
  readonly gestureRecordId: string;
  readonly senderName: string;
  readonly senderGender?: string | null;
}): {
  readonly title: string;
  readonly body: string;
  readonly url: string;
  readonly gestureId: LittleLoveGestureId;
  readonly gestureRecordId: string;
} {
  const cleanSender = input.senderName.trim() || 'Your partner';
  let body: string;

  switch (input.gestureId) {
    case 'thinking_of_you':
      body = `${cleanSender} is thinking of you ❤️`;
      break;
    case 'sending_a_kiss':
      body = `${cleanSender} sent you a little kiss 😘`;
      break;
    case 'need_a_hug':
      body = `${cleanSender} is sending you a big hug 🤗`;
      break;
    case 'goodnight':
      body = `${cleanSender} wishes you a beautiful night 🌙`;
      break;
    case 'little_surprise':
      body = `${cleanSender} has a little surprise for you ✨`;
      break;
    case 'i_miss_you':
      body = `${cleanSender} misses you 🥺`;
      break;
    case 'proud_of_you':
      body = `${cleanSender} is proud of you 🌟`;
      break;
    case 'you_make_me_smile':
      body = `${cleanSender} is thinking about your smile 😊`;
      break;
    case 'im_here_for_you': {
      const normalizedGender = (input.senderGender ?? '').trim().toLowerCase();
      if (normalizedGender === 'male') {
        body = `${cleanSender} wants you to know he is here for you 🫶`;
      } else if (normalizedGender === 'female') {
        body = `${cleanSender} wants you to know she is here for you 🫶`;
      } else {
        body = `${cleanSender} wants you to know they are here for you 🫶`;
      }
      break;
    }
    case 'cant_wait_to_see_you':
      body = `${cleanSender} can't wait to see you 💞`;
      break;
  }

  return {
    title: 'Our Universe',
    body,
    url: `/little-love?received=${encodeURIComponent(input.gestureRecordId)}`,
    gestureId: input.gestureId,
    gestureRecordId: input.gestureRecordId,
  };
}

export function extractReceivedGestureIdFromUrl(
  rawUrlOrSearch: string | null | undefined,
): string | null {
  if (!rawUrlOrSearch || typeof rawUrlOrSearch !== 'string') {
    return null;
  }
  const trimmed = rawUrlOrSearch.trim();
  if (!trimmed) {
    return null;
  }
  try {
    const queryPart = trimmed.includes('?') ? trimmed.slice(trimmed.indexOf('?')) : `?${trimmed}`;
    const params = new URLSearchParams(queryPart);
    const val = params.get('received')?.trim() ?? '';
    return val.length > 0 ? val : null;
  } catch {
    return null;
  }
}

export function mapLittleLoveErrorToKey(input: {
  readonly code?: string;
  readonly message?: string;
}): LittleLoveErrorKey {
  const code = (input.code ?? '').trim().toUpperCase();
  const message = (input.message ?? '').trim().toLowerCase();

  if (code === 'COOLDOWN_ACTIVE' || message.includes('wait')) {
    return 'cooldownActive';
  }
  if (code === 'PARTNER_REQUIRED') {
    return 'partnerRequired';
  }
  if (code === 'COUPLE_REQUIRED') {
    return 'coupleRequired';
  }
  if (code === 'INVALID_GESTURE') {
    return 'invalidGesture';
  }
  if (code === 'DUPLICATE_REQUEST') {
    return 'duplicateRequest';
  }
  if (code === 'INVALID_SUBSCRIPTION') {
    return 'invalidSubscription';
  }
  if (code === 'NOT_FOUND') {
    return 'notFound';
  }
  if (code === 'FORBIDDEN') {
    return 'forbidden';
  }
  if (code === 'UNAUTHORIZED') {
    return 'notAuthenticated';
  }
  if (message.includes('network') || message.includes('fetch')) {
    return 'networkError';
  }
  return 'unknown';
}
