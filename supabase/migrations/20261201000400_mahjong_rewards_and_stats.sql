-- Phase 8 — Enchanted Mahjong Rewards & Private Couple Statistics.
-- Extends repeatable game star rewards to support 'mahjong' (+5 stars per completion)
-- and adds couple-scoped mahjong_stats updated via atomic SECURITY DEFINER RPC.

-- 1. Extend star_reward_claims game_type constraint to include 'mahjong'.
ALTER TABLE public.star_reward_claims
  DROP CONSTRAINT IF EXISTS star_reward_claims_game_type_check;

ALTER TABLE public.star_reward_claims
  ADD CONSTRAINT star_reward_claims_game_type_check
  CHECK (game_type IN ('memory_match', 'guess_the_memory', 'photo_jigsaw', 'mahjong'));

-- 2. Update claim_game_star_reward RPC to award +5 stars for 'mahjong'.
CREATE OR REPLACE FUNCTION public.claim_game_star_reward(
  p_game_type text,
  p_completion_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_couple_id uuid;
  v_stars integer;
  v_today date := (now() AT TIME ZONE 'UTC')::date;
  v_completion_id uuid := COALESCE(p_completion_id, gen_random_uuid());
  v_claim_id uuid;
  v_balance integer;
  v_lifetime integer;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  v_couple_id := private.current_user_couple_id();
  IF v_couple_id IS NULL THEN
    RAISE EXCEPTION 'couple_required' USING ERRCODE = 'P0001';
  END IF;

  v_stars := CASE p_game_type
    WHEN 'memory_match' THEN 5
    WHEN 'photo_jigsaw' THEN 5
    WHEN 'mahjong' THEN 5
    ELSE NULL
  END;

  IF v_stars IS NULL THEN
    RAISE EXCEPTION 'invalid_game_type' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.couple_star_wallets (couple_id, star_balance, lifetime_stars)
  VALUES (v_couple_id, 0, 0)
  ON CONFLICT (couple_id) DO NOTHING;

  SELECT star_balance, lifetime_stars
  INTO v_balance, v_lifetime
  FROM public.couple_star_wallets
  WHERE couple_id = v_couple_id
  FOR UPDATE;

  INSERT INTO public.star_reward_claims (
    couple_id,
    user_id,
    game_type,
    reward_date,
    completion_id,
    stars_awarded
  )
  VALUES (
    v_couple_id,
    v_user_id,
    p_game_type,
    v_today,
    v_completion_id,
    v_stars
  )
  ON CONFLICT (user_id, completion_id) WHERE completion_id IS NOT NULL DO NOTHING
  RETURNING id INTO v_claim_id;

  IF v_claim_id IS NULL THEN
    RETURN jsonb_build_object(
      'awarded', false,
      'alreadyClaimed', true,
      'starsAwarded', 0,
      'starBalance', v_balance,
      'lifetimeStars', v_lifetime,
      'gameType', p_game_type,
      'rewardDate', v_today::text
    );
  END IF;

  UPDATE public.couple_star_wallets
  SET
    star_balance = star_balance + v_stars,
    lifetime_stars = lifetime_stars + v_stars
  WHERE couple_id = v_couple_id
  RETURNING star_balance, lifetime_stars
  INTO v_balance, v_lifetime;

  RETURN jsonb_build_object(
    'awarded', true,
    'alreadyClaimed', false,
    'starsAwarded', v_stars,
    'starBalance', v_balance,
    'lifetimeStars', v_lifetime,
    'gameType', p_game_type,
    'rewardDate', v_today::text
  );
END;
$$;

REVOKE ALL ON FUNCTION public.claim_game_star_reward(text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_game_star_reward(text, uuid) TO authenticated;

-- 3. Private per-member couple-scoped Mahjong statistics (no board state stored).
CREATE TABLE IF NOT EXISTS public.mahjong_stats (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  couple_id uuid NOT NULL REFERENCES public.couples(id) ON DELETE CASCADE,
  games_played integer NOT NULL DEFAULT 0 CHECK (games_played >= 0),
  games_completed integer NOT NULL DEFAULT 0 CHECK (games_completed >= 0),
  wins_vs_spirit integer NOT NULL DEFAULT 0 CHECK (wins_vs_spirit >= 0),
  best_time_seconds integer CHECK (best_time_seconds IS NULL OR best_time_seconds >= 0),
  highest_score integer NOT NULL DEFAULT 0 CHECK (highest_score >= 0),
  last_difficulty text NOT NULL DEFAULT 'clever' CHECK (last_difficulty IN ('gentle', 'clever', 'master')),
  last_bot_score integer NOT NULL DEFAULT 0 CHECK (last_bot_score >= 0),
  last_bot_completed boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS mahjong_stats_couple_idx
  ON public.mahjong_stats (couple_id);

CREATE TRIGGER mahjong_stats_set_updated_at
  BEFORE UPDATE ON public.mahjong_stats
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.mahjong_stats ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.mahjong_stats FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.mahjong_stats TO authenticated;

CREATE POLICY mahjong_stats_select_member
  ON public.mahjong_stats
  FOR SELECT
  TO authenticated
  USING (couple_id = (SELECT private.current_user_couple_id()));

CREATE OR REPLACE FUNCTION public.record_mahjong_result(
  p_completed boolean,
  p_beat_spirit boolean,
  p_time_seconds integer,
  p_score integer,
  p_difficulty text,
  p_bot_score integer,
  p_bot_completed boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_couple_id uuid;
  v_row public.mahjong_stats%ROWTYPE;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  v_couple_id := private.current_user_couple_id();
  IF v_couple_id IS NULL THEN
    RAISE EXCEPTION 'couple_required' USING ERRCODE = 'P0001';
  END IF;

  IF p_difficulty NOT IN ('gentle', 'clever', 'master') THEN
    RAISE EXCEPTION 'invalid_difficulty' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.mahjong_stats (
    user_id,
    couple_id,
    games_played,
    games_completed,
    wins_vs_spirit,
    best_time_seconds,
    highest_score,
    last_difficulty,
    last_bot_score,
    last_bot_completed
  )
  VALUES (
    v_user_id,
    v_couple_id,
    1,
    CASE WHEN p_completed THEN 1 ELSE 0 END,
    CASE WHEN p_completed AND p_beat_spirit THEN 1 ELSE 0 END,
    CASE WHEN p_completed AND p_time_seconds >= 0 THEN p_time_seconds ELSE NULL END,
    GREATEST(0, p_score),
    p_difficulty,
    GREATEST(0, p_bot_score),
    p_bot_completed
  )
  ON CONFLICT (user_id) DO UPDATE
  SET
    couple_id = v_couple_id,
    games_played = public.mahjong_stats.games_played + 1,
    games_completed = public.mahjong_stats.games_completed + CASE WHEN p_completed THEN 1 ELSE 0 END,
    wins_vs_spirit = public.mahjong_stats.wins_vs_spirit + CASE WHEN p_completed AND p_beat_spirit THEN 1 ELSE 0 END,
    best_time_seconds = CASE
      WHEN NOT p_completed OR p_time_seconds < 0 THEN public.mahjong_stats.best_time_seconds
      WHEN public.mahjong_stats.best_time_seconds IS NULL THEN p_time_seconds
      ELSE LEAST(public.mahjong_stats.best_time_seconds, p_time_seconds)
    END,
    highest_score = GREATEST(public.mahjong_stats.highest_score, GREATEST(0, p_score)),
    last_difficulty = p_difficulty,
    last_bot_score = GREATEST(0, p_bot_score),
    last_bot_completed = p_bot_completed
  RETURNING * INTO v_row;

  RETURN jsonb_build_object(
    'gamesPlayed', v_row.games_played,
    'gamesCompleted', v_row.games_completed,
    'winsVsSpirit', v_row.wins_vs_spirit,
    'bestTimeSeconds', v_row.best_time_seconds,
    'highestScore', v_row.highest_score,
    'lastDifficulty', v_row.last_difficulty,
    'lastBotScore', v_row.last_bot_score,
    'lastBotCompleted', v_row.last_bot_completed
  );
END;
$$;

REVOKE ALL ON FUNCTION public.record_mahjong_result(boolean, boolean, integer, integer, text, integer, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_mahjong_result(boolean, boolean, integer, integer, text, integer, boolean) TO authenticated;
