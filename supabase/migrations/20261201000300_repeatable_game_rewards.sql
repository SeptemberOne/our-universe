-- Phase 7 — Repeatable Game Star Rewards (no daily limit/cooldown).
-- Removes the daily unique constraint on public.star_reward_claims,
-- adds per-completion idempotency via completion_id (preventing duplicate claims
-- from network retries or repeated callbacks), and retires guess_the_memory rewards.

-- 1. Drop legacy daily limit constraint and add per-completion idempotency key.
ALTER TABLE public.star_reward_claims
  DROP CONSTRAINT IF EXISTS star_reward_claims_unique_daily;

ALTER TABLE public.star_reward_claims
  ADD COLUMN IF NOT EXISTS completion_id uuid;

CREATE UNIQUE INDEX IF NOT EXISTS star_reward_claims_unique_user_completion_idx
  ON public.star_reward_claims (user_id, completion_id)
  WHERE completion_id IS NOT NULL;

-- 2. Replace claim_game_star_reward with repeatable completion-idempotent RPC.
DROP FUNCTION IF EXISTS public.claim_game_star_reward(text);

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
