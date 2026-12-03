-- Complete Cloudflare D1 (SQLite) Schema for Our Universe
-- Supports: Auth, Sessions, Password Recovery, Rate Limiting, Profiles, Couples,
-- Invitations, Private R2 Photos, Memory Prompts, Love Letters & Translations,
-- Dream Garden & Star Rewards, and Mahjong Stats & Leaderboard.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  email_verified INTEGER NOT NULL DEFAULT 0 CHECK (email_verified IN (0, 1)),
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  password_iterations INTEGER NOT NULL CHECK (password_iterations >= 10000),
  must_reset_password INTEGER NOT NULL DEFAULT 0 CHECK (must_reset_password IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_token_hash ON sessions(token_hash);

CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_password_reset_user ON password_reset_tokens(user_id);

CREATE TABLE IF NOT EXISTS auth_rate_limits (
  rate_key TEXT PRIMARY KEY,
  attempts INTEGER NOT NULL DEFAULT 0,
  window_start TEXT NOT NULL,
  locked_until TEXT
);

CREATE TABLE IF NOT EXISTS profiles (
  id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL CHECK (length(trim(display_name)) BETWEEN 1 AND 60),
  preferred_language TEXT NOT NULL DEFAULT 'en' CHECK (preferred_language IN ('en', 'zh-CN')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS couples (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL DEFAULT 'Our Universe' CHECK (length(trim(title)) BETWEEN 1 AND 80),
  created_by TEXT NOT NULL REFERENCES profiles(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS couple_members (
  couple_id TEXT NOT NULL REFERENCES couples(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL UNIQUE REFERENCES profiles(id) ON DELETE CASCADE,
  member_slot INTEGER NOT NULL CHECK (member_slot IN (1, 2)),
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'member')),
  joined_at TEXT NOT NULL,
  PRIMARY KEY (couple_id, member_slot)
);

CREATE INDEX IF NOT EXISTS idx_couple_members_couple_id ON couple_members(couple_id);

CREATE TABLE IF NOT EXISTS couple_invitations (
  id TEXT PRIMARY KEY,
  couple_id TEXT NOT NULL REFERENCES couples(id) ON DELETE CASCADE,
  invited_by TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'revoked', 'expired')),
  expires_at TEXT NOT NULL,
  accepted_by TEXT REFERENCES profiles(id) ON DELETE SET NULL,
  accepted_at TEXT,
  revoked_at TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_couple_invitations_couple_status ON couple_invitations(couple_id, status);

CREATE TABLE IF NOT EXISTS photo_objects (
  id TEXT PRIMARY KEY,
  couple_id TEXT NOT NULL REFERENCES couples(id) ON DELETE CASCADE,
  uploaded_by TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  r2_key TEXT NOT NULL UNIQUE,
  mime_type TEXT NOT NULL CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif')),
  size_bytes INTEGER NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 10485760),
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_photo_objects_couple_created ON photo_objects(couple_id, created_at DESC);

CREATE TABLE IF NOT EXISTS memory_prompts (
  id TEXT PRIMARY KEY,
  couple_id TEXT NOT NULL REFERENCES couples(id) ON DELETE CASCADE,
  author_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  prompt_text TEXT NOT NULL,
  answer_text TEXT NOT NULL,
  photo_path TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_memory_prompts_couple_created ON memory_prompts(couple_id, created_at DESC);

CREATE TABLE IF NOT EXISTS love_letters (
  id TEXT PRIMARY KEY,
  couple_id TEXT NOT NULL REFERENCES couples(id) ON DELETE CASCADE,
  author_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 120),
  body TEXT NOT NULL CHECK (length(trim(body)) BETWEEN 1 AND 8000),
  letter_type TEXT NOT NULL DEFAULT 'love_letter',
  open_when_category TEXT,
  reward_mode TEXT NOT NULL DEFAULT 'none',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_love_letters_couple_created ON love_letters(couple_id, created_at DESC);

CREATE TABLE IF NOT EXISTS love_letter_translations (
  id TEXT PRIMARY KEY,
  letter_id TEXT NOT NULL REFERENCES love_letters(id) ON DELETE CASCADE,
  couple_id TEXT NOT NULL REFERENCES couples(id) ON DELETE CASCADE,
  source_language TEXT NOT NULL CHECK (source_language IN ('en', 'zh-CN')),
  target_language TEXT NOT NULL CHECK (target_language IN ('en', 'zh-CN')),
  translated_title TEXT NOT NULL,
  translated_body TEXT NOT NULL,
  source_updated_at TEXT NOT NULL,
  model_name TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (letter_id, target_language)
);

CREATE INDEX IF NOT EXISTS idx_love_letter_translations_lookup
  ON love_letter_translations(letter_id, couple_id, target_language);

CREATE TABLE IF NOT EXISTS letter_star_reward_claims (
  id TEXT PRIMARY KEY,
  couple_id TEXT NOT NULL REFERENCES couples(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  letter_id TEXT NOT NULL REFERENCES love_letters(id) ON DELETE CASCADE,
  reward_trigger TEXT NOT NULL CHECK (reward_trigger IN ('send', 'read_open_when')),
  stars_awarded INTEGER NOT NULL CHECK (stars_awarded > 0),
  created_at TEXT NOT NULL,
  UNIQUE (couple_id, user_id, letter_id, reward_trigger)
);

CREATE TABLE IF NOT EXISTS garden_decorations (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL CHECK (category IN ('nature', 'celestial', 'garden_features')),
  price INTEGER NOT NULL CHECK (price > 0),
  sort_order INTEGER NOT NULL
);

INSERT INTO garden_decorations (id, category, price, sort_order) VALUES
  ('small_flower', 'nature', 2, 1),
  ('glowing_flower', 'nature', 4, 2),
  ('rose_bush', 'nature', 7, 3),
  ('cherry_blossom_tree', 'nature', 15, 4),
  ('moonflower_tree', 'nature', 18, 5),
  ('star_lantern', 'celestial', 4, 6),
  ('crescent_moon_ornament', 'celestial', 8, 7),
  ('floating_constellation', 'celestial', 12, 8),
  ('shooting_star_fountain', 'celestial', 18, 9),
  ('small_pond', 'garden_features', 12, 10),
  ('moonlit_fountain', 'garden_features', 20, 11),
  ('stone_pathway', 'garden_features', 8, 12),
  ('magical_archway', 'garden_features', 16, 13)
ON CONFLICT (id) DO UPDATE SET price = excluded.price, category = excluded.category, sort_order = excluded.sort_order;

CREATE TABLE IF NOT EXISTS couple_star_wallets (
  couple_id TEXT PRIMARY KEY REFERENCES couples(id) ON DELETE CASCADE,
  star_balance INTEGER NOT NULL DEFAULT 0 CHECK (star_balance >= 0),
  lifetime_stars INTEGER NOT NULL DEFAULT 0 CHECK (lifetime_stars >= 0),
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS star_reward_claims (
  id TEXT PRIMARY KEY,
  couple_id TEXT NOT NULL REFERENCES couples(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  game_type TEXT NOT NULL CHECK (game_type IN ('memory_match', 'photo_jigsaw', 'mahjong')),
  reward_date TEXT NOT NULL,
  completion_id TEXT NOT NULL,
  stars_awarded INTEGER NOT NULL CHECK (stars_awarded > 0),
  created_at TEXT NOT NULL,
  UNIQUE (couple_id, game_type, completion_id)
);

CREATE INDEX IF NOT EXISTS idx_star_reward_claims_couple_created
  ON star_reward_claims(couple_id, created_at DESC);

CREATE TABLE IF NOT EXISTS garden_inventory (
  couple_id TEXT NOT NULL REFERENCES couples(id) ON DELETE CASCADE,
  decoration_id TEXT NOT NULL REFERENCES garden_decorations(id) ON DELETE RESTRICT,
  purchased_by TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  purchased_at TEXT NOT NULL,
  PRIMARY KEY (couple_id, decoration_id)
);

CREATE TABLE IF NOT EXISTS garden_placements (
  id TEXT PRIMARY KEY,
  couple_id TEXT NOT NULL REFERENCES couples(id) ON DELETE CASCADE,
  decoration_id TEXT NOT NULL REFERENCES garden_decorations(id) ON DELETE RESTRICT,
  grid_col INTEGER NOT NULL CHECK (grid_col >= 0 AND grid_col < 6),
  grid_row INTEGER NOT NULL CHECK (grid_row >= 0 AND grid_row < 5),
  updated_at TEXT NOT NULL,
  UNIQUE (couple_id, grid_col, grid_row),
  UNIQUE (couple_id, decoration_id)
);

CREATE TABLE IF NOT EXISTS mahjong_stats (
  user_id TEXT PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
  couple_id TEXT REFERENCES couples(id) ON DELETE SET NULL,
  games_played INTEGER NOT NULL DEFAULT 0,
  games_completed INTEGER NOT NULL DEFAULT 0,
  wins_vs_spirit INTEGER NOT NULL DEFAULT 0,
  best_time_seconds INTEGER,
  highest_score INTEGER NOT NULL DEFAULT 0,
  last_difficulty TEXT NOT NULL DEFAULT 'clever' CHECK (last_difficulty IN ('gentle', 'clever', 'master')),
  last_bot_score INTEGER NOT NULL DEFAULT 0,
  last_bot_completed INTEGER NOT NULL DEFAULT 0 CHECK (last_bot_completed IN (0, 1)),
  tutorial_completed INTEGER NOT NULL DEFAULT 0 CHECK (tutorial_completed IN (0, 1)),
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS mahjong_leaderboard (
  id TEXT PRIMARY KEY,
  couple_id TEXT NOT NULL REFERENCES couples(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  round_completion_id TEXT NOT NULL,
  player_name TEXT NOT NULL CHECK (length(trim(player_name)) BETWEEN 1 AND 32),
  score INTEGER NOT NULL CHECK (score >= 0),
  difficulty TEXT NOT NULL CHECK (difficulty IN ('gentle', 'clever', 'master')),
  time_seconds INTEGER NOT NULL CHECK (time_seconds >= 0),
  created_at TEXT NOT NULL,
  UNIQUE (couple_id, round_completion_id)
);

CREATE INDEX IF NOT EXISTS idx_mahjong_leaderboard_couple_score
  ON mahjong_leaderboard(couple_id, score DESC, created_at ASC);
