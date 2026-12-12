-- Add previous_token_hash and rotated_at to sessions so refresh-token rotation
-- survives dropped mobile responses and concurrent refresh requests without
-- invalidating the user's active session. Existing sessions remain intact.

ALTER TABLE sessions ADD COLUMN previous_token_hash TEXT;
ALTER TABLE sessions ADD COLUMN rotated_at TEXT;

CREATE INDEX IF NOT EXISTS idx_sessions_prev_token_hash ON sessions(previous_token_hash);
