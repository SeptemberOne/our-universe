-- Phase 10 — Enchanted Mahjong Couple-Shared Top 10 Leaderboard.
-- Stores Top 10 human-victory scores per couple with server-side ranking,
-- Top 10 qualification enforcement, and per-round idempotency.

CREATE TABLE IF NOT EXISTS public.mahjong_leaderboard (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  couple_id uuid NOT NULL REFERENCES public.couples(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  round_completion_id uuid NOT NULL,
  player_name text NOT NULL CHECK (char_length(trim(player_name)) BETWEEN 1 AND 40),
  score integer NOT NULL CHECK (score >= 0),
  difficulty text NOT NULL DEFAULT 'clever' CHECK (difficulty IN ('gentle', 'clever', 'master')),
  time_seconds integer NOT NULL DEFAULT 0 CHECK (time_seconds >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT mahjong_leaderboard_unique_round UNIQUE (couple_id, round_completion_id)
);

CREATE INDEX IF NOT EXISTS mahjong_leaderboard_couple_score_idx
  ON public.mahjong_leaderboard (couple_id, score DESC, created_at ASC);

ALTER TABLE public.mahjong_leaderboard ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.mahjong_leaderboard FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.mahjong_leaderboard TO authenticated;

CREATE POLICY mahjong_leaderboard_select_member
  ON public.mahjong_leaderboard
  FOR SELECT
  TO authenticated
  USING (couple_id = (SELECT private.current_user_couple_id()));

CREATE OR REPLACE FUNCTION public.submit_mahjong_leaderboard_score(
  p_round_completion_id uuid,
  p_player_name text,
  p_score integer,
  p_difficulty text,
  p_time_seconds integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_couple_id uuid;
  v_clean_name text := left(trim(COALESCE(p_player_name, '')), 40);
  v_existing public.mahjong_leaderboard%ROWTYPE;
  v_inserted public.mahjong_leaderboard%ROWTYPE;
  v_top_count integer;
  v_tenth_score integer;
  v_rank integer := NULL;
  v_entries jsonb;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  v_couple_id := private.current_user_couple_id();
  IF v_couple_id IS NULL THEN
    RAISE EXCEPTION 'couple_required' USING ERRCODE = 'P0001';
  END IF;

  IF p_round_completion_id IS NULL THEN
    RAISE EXCEPTION 'invalid_round_id' USING ERRCODE = '22023';
  END IF;

  IF char_length(v_clean_name) < 1 THEN
    RAISE EXCEPTION 'invalid_player_name' USING ERRCODE = '22023';
  END IF;

  IF p_score IS NULL OR p_score < 0 THEN
    RAISE EXCEPTION 'invalid_score' USING ERRCODE = '22023';
  END IF;

  IF p_difficulty NOT IN ('gentle', 'clever', 'master') THEN
    RAISE EXCEPTION 'invalid_difficulty' USING ERRCODE = '22023';
  END IF;

  -- Serialize concurrent Top 10 updates for this couple.
  PERFORM pg_advisory_xact_lock(hashtext(v_couple_id::text || ':mahjong_leaderboard'));

  -- Idempotency: return existing submission if this round was already submitted.
  SELECT *
  INTO v_existing
  FROM public.mahjong_leaderboard
  WHERE couple_id = v_couple_id
    AND round_completion_id = p_round_completion_id;

  IF FOUND THEN
    SELECT pos INTO v_rank
    FROM (
      SELECT id, row_number() OVER (ORDER BY score DESC, created_at ASC) AS pos
      FROM public.mahjong_leaderboard
      WHERE couple_id = v_couple_id
    ) ranked
    WHERE id = v_existing.id;

    SELECT COALESCE(jsonb_agg(row_obj), '[]'::jsonb)
    INTO v_entries
    FROM (
      SELECT jsonb_build_object(
        'id', id,
        'playerName', player_name,
        'score', score,
        'difficulty', difficulty,
        'timeSeconds', time_seconds,
        'createdAt', created_at
      ) AS row_obj
      FROM public.mahjong_leaderboard
      WHERE couple_id = v_couple_id
      ORDER BY score DESC, created_at ASC
      LIMIT 10
    ) sub;

    RETURN jsonb_build_object(
      'qualified', v_rank IS NOT NULL AND v_rank <= 10,
      'duplicate', true,
      'rank', v_rank,
      'entries', v_entries
    );
  END IF;

  SELECT count(*), min(score)
  INTO v_top_count, v_tenth_score
  FROM (
    SELECT score
    FROM public.mahjong_leaderboard
    WHERE couple_id = v_couple_id
    ORDER BY score DESC, created_at ASC
    LIMIT 10
  ) top10;

  IF v_top_count >= 10 AND p_score <= v_tenth_score THEN
    SELECT COALESCE(jsonb_agg(row_obj), '[]'::jsonb)
    INTO v_entries
    FROM (
      SELECT jsonb_build_object(
        'id', id,
        'playerName', player_name,
        'score', score,
        'difficulty', difficulty,
        'timeSeconds', time_seconds,
        'createdAt', created_at
      ) AS row_obj
      FROM public.mahjong_leaderboard
      WHERE couple_id = v_couple_id
      ORDER BY score DESC, created_at ASC
      LIMIT 10
    ) sub;

    RETURN jsonb_build_object(
      'qualified', false,
      'duplicate', false,
      'rank', NULL,
      'entries', v_entries
    );
  END IF;

  INSERT INTO public.mahjong_leaderboard (
    couple_id,
    user_id,
    round_completion_id,
    player_name,
    score,
    difficulty,
    time_seconds
  )
  VALUES (
    v_couple_id,
    v_user_id,
    p_round_completion_id,
    v_clean_name,
    p_score,
    p_difficulty,
    GREATEST(0, COALESCE(p_time_seconds, 0))
  )
  RETURNING * INTO v_inserted;

  -- Prune any entries outside Top 10 for this couple.
  DELETE FROM public.mahjong_leaderboard
  WHERE couple_id = v_couple_id
    AND id NOT IN (
      SELECT id
      FROM public.mahjong_leaderboard
      WHERE couple_id = v_couple_id
      ORDER BY score DESC, created_at ASC
      LIMIT 10
    );

  SELECT pos INTO v_rank
  FROM (
    SELECT id, row_number() OVER (ORDER BY score DESC, created_at ASC) AS pos
    FROM public.mahjong_leaderboard
    WHERE couple_id = v_couple_id
  ) ranked
  WHERE id = v_inserted.id;

  SELECT COALESCE(jsonb_agg(row_obj), '[]'::jsonb)
  INTO v_entries
  FROM (
    SELECT jsonb_build_object(
      'id', id,
      'playerName', player_name,
      'score', score,
      'difficulty', difficulty,
      'timeSeconds', time_seconds,
      'createdAt', created_at
    ) AS row_obj
    FROM public.mahjong_leaderboard
    WHERE couple_id = v_couple_id
    ORDER BY score DESC, created_at ASC
    LIMIT 10
  ) sub;

  RETURN jsonb_build_object(
    'qualified', true,
    'duplicate', false,
    'rank', v_rank,
    'entries', v_entries
  );
END;
$$;

REVOKE ALL ON FUNCTION public.submit_mahjong_leaderboard_score(uuid, text, integer, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_mahjong_leaderboard_score(uuid, text, integer, text, integer) TO authenticated;
