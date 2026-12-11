export type LittleLoveGestureId =
  | 'thinking_of_you'
  | 'sending_a_kiss'
  | 'need_a_hug'
  | 'goodnight'
  | 'little_surprise'
  | 'i_miss_you'
  | 'proud_of_you'
  | 'you_make_me_smile'
  | 'im_here_for_you'
  | 'cant_wait_to_see_you';

export interface LittleLoveGestureDefinition {
  readonly id: LittleLoveGestureId;
  readonly name: string;
  readonly emoji: string;
  readonly message: string;
  readonly accentColor: string;
  readonly glowColor: string;
  readonly surfaceTint: string;
  readonly notificationPreview: string;
}

export interface LittleLoveGestureRecord {
  readonly id: string;
  readonly coupleId: string;
  readonly senderId: string;
  readonly recipientId: string;
  readonly senderName?: string;
  readonly recipientName?: string;
  readonly gestureId: LittleLoveGestureId;
  readonly createdAt: string;
  readonly viewedAt: string | null;
}

export interface LittleLoveStatus {
  readonly vapidPublicKey: string | null;
  readonly pushConfigured: boolean;
  readonly subscriptionCount: number;
  readonly hasCurrentDeviceSubscribed: boolean;
  readonly cooldownRemainingSeconds: number;
  readonly lastSentAt: string | null;
  readonly unreadCount: number;
  readonly hasPartner: boolean;
  readonly partnerDisplayName: string | null;
}

export interface LittleLoveHistory {
  readonly incoming: readonly LittleLoveGestureRecord[];
  readonly outgoing: readonly LittleLoveGestureRecord[];
  readonly history: readonly LittleLoveGestureRecord[];
}

export interface LittleLoveSendOutcome {
  readonly gestureStored?: boolean;
  readonly gesture: LittleLoveGestureRecord;
  readonly pushAttempted: number;
  readonly pushDelivered: number;
  readonly pushExpiredRemoved?: number;
  readonly pushStatus?: 'no_subscriptions' | 'delivered' | 'delivery_failed';
  readonly cooldownSeconds: number;
  readonly deduplicated?: boolean;
}

export interface LittleLoveSingleGestureResponse {
  readonly gesture: LittleLoveGestureRecord;
  readonly isRecipient: boolean;
}

export type LittleLoveErrorKey =
  | 'notConfigured'
  | 'notAuthenticated'
  | 'coupleRequired'
  | 'partnerRequired'
  | 'invalidGesture'
  | 'cooldownActive'
  | 'duplicateRequest'
  | 'invalidSubscription'
  | 'notFound'
  | 'forbidden'
  | 'networkError'
  | 'unknown';
