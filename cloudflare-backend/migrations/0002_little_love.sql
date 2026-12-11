-- Little Love: Web Push subscriptions and romantic gesture history
-- Preserves all existing tables and user data.

CREATE TABLE IF NOT EXISTS push_subscriptions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  user_agent TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  last_success_at TEXT,
  last_failure_at TEXT,
  UNIQUE (user_id, endpoint)
);

CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user
  ON push_subscriptions(user_id);

CREATE TABLE IF NOT EXISTS little_love_gestures (
  id TEXT PRIMARY KEY,
  couple_id TEXT NOT NULL REFERENCES couples(id) ON DELETE CASCADE,
  sender_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  recipient_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  gesture_id TEXT NOT NULL CHECK (
    gesture_id IN (
      'thinking_of_you',
      'sending_a_kiss',
      'need_a_hug',
      'goodnight',
      'little_surprise',
      'i_miss_you',
      'proud_of_you',
      'you_make_me_smile',
      'im_here_for_you',
      'cant_wait_to_see_you'
    )
  ),
  client_request_id TEXT,
  created_at TEXT NOT NULL,
  viewed_at TEXT,
  push_attempted INTEGER NOT NULL DEFAULT 0,
  push_delivered INTEGER NOT NULL DEFAULT 0,
  UNIQUE (sender_id, client_request_id)
);

CREATE INDEX IF NOT EXISTS idx_little_love_couple_created
  ON little_love_gestures(couple_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_little_love_sender_created
  ON little_love_gestures(sender_id, created_at DESC);
