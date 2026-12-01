-- Phase 6 — Love Letters 2-Star Reward System.
-- Classifies pre-existing letters as 'legacy_open' (awarded 2 stars once per user on first open)
-- and newly created letters as 'create' (awarded 2 stars once to the author on creation; never on open).
-- All star awards execute through an atomic SECURITY DEFINER RPC; clients have SELECT-only access
-- to the reward ledger and cannot modify reward_mode or star balances directly.

-- 1. Add immutable reward_mode classification to love_letters.
-- Existing rows receive 'legacy_open'; future inserts automatically default to 'create'.
ALTER TABLE public.love_letters
  ADD COLUMN IF NOT EXISTS reward_mode text NOT NULL DEFAULT 'legacy_open'
  CHECK (reward_mode IN ('legacy_open', 'create'));

ALTER TABLE public.love_letters
  ALTER COLUMN reward_mode SET DEFAULT 'create';

-- Harden immutable column trigger so reward_mode can never be altered after creation.
CREATE OR REPLACE FUNCTION public.prevent_love_letter_immutable_changes()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id
    OR NEW.couple_id IS DISTINCT FROM OLD.couple_id
    OR NEW.author_id IS DISTINCT FROM OLD.author_id
    OR NEW.created_at IS DISTINCT FROM OLD.created_at
    OR NEW.reward_mode IS DISTINCT FROM OLD.reward_mode THEN
    RAISE EXCEPTION 'immutable_love_letter_columns' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.prevent_love_letter_immutable_changes() FROM PUBLIC, anon, authenticated;

-- 2. Idempotent per-letter, per-user star reward ledger.
-- UNIQUE (letter_id, user_id) guarantees a letter can never produce both a creation reward
-- and an opening reward (or duplicate rewards) for the same user.
CREATE TABLE IF NOT EXISTS public.letter_star_reward_claims (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  couple_id uuid NOT NULL REFERENCES public.couples(id) ON DELETE CASCADE,
  letter_id uuid NOT NULL REFERENCES public.love_letters(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  reward_type text NOT NULL CHECK (reward_type IN ('legacy_open', 'create')),
  stars_awarded integer NOT NULL CHECK (stars_awarded = 2),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT letter_star_reward_claims_unique_letter_user UNIQUE (letter_id, user_id)
);

CREATE INDEX IF NOT EXISTS letter_star_reward_claims_couple_created_idx
  ON public.letter_star_reward_claims (couple_id, created_at DESC);

CREATE INDEX IF NOT EXISTS letter_star_reward_claims_user_letter_idx
  ON public.letter_star_reward_claims (user_id, letter_id);

ALTER TABLE public.letter_star_reward_claims ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.letter_star_reward_claims FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.letter_star_reward_claims TO authenticated;

CREATE POLICY letter_star_reward_claims_select_member
  ON public.letter_star_reward_claims
  FOR SELECT
  TO authenticated
  USING (couple_id = (SELECT private.current_user_couple_id()));

-- 3. Atomic, idempotent server-side RPC to claim a 2-star love letter reward.
CREATE OR REPLACE FUNCTION public.claim_letter_star_reward(
  p_letter_id uuid,
  p_trigger text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_couple_id uuid;
  v_letter_couple_id uuid;
  v_letter_author_id uuid;
  v_reward_mode text;
  v_reward_type text;
  v_claim_id uuid;
  v_balance integer;
  v_lifetime integer;
  v_stars constant integer := 2;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  v_couple_id := private.current_user_couple_id();
  IF v_couple_id IS NULL THEN
    RAISE EXCEPTION 'couple_required' USING ERRCODE = 'P0001';
  END IF;

  IF p_letter_id IS NULL THEN
    RAISE EXCEPTION 'invalid_letter_id' USING ERRCODE = '22023';
  END IF;

  IF p_trigger IS NULL OR p_trigger NOT IN ('open', 'create') THEN
    RAISE EXCEPTION 'invalid_reward_trigger' USING ERRCODE = '22023';
  END IF;

  SELECT couple_id, author_id, reward_mode
  INTO v_letter_couple_id, v_letter_author_id, v_reward_mode
  FROM public.love_letters
  WHERE id = p_letter_id;

  IF v_letter_couple_id IS NULL OR v_letter_couple_id IS DISTINCT FROM v_couple_id THEN
    RAISE EXCEPTION 'letter_not_found' USING ERRCODE = '42501';
  END IF;

  -- Ensure wallet exists and serialize concurrent reward claims for this couple.
  INSERT INTO public.couple_star_wallets (couple_id, star_balance, lifetime_stars)
  VALUES (v_couple_id, 0, 0)
  ON CONFLICT (couple_id) DO NOTHING;

  SELECT star_balance, lifetime_stars
  INTO v_balance, v_lifetime
  FROM public.couple_star_wallets
  WHERE couple_id = v_couple_id
  FOR UPDATE;

  -- Determine eligibility based on immutable letter reward_mode and trigger.
  IF p_trigger = 'open' THEN
    IF v_reward_mode <> 'legacy_open' THEN
      RETURN jsonb_build_object(
        'awarded', false,
        'alreadyClaimed', false,
        'eligible', false,
        'starsAwarded', 0,
        'starBalance', v_balance,
        'lifetimeStars', v_lifetime,
        'letterId', p_letter_id::text,
        'rewardType', NULL
      );
    END IF;
    v_reward_type := 'legacy_open';
  ELSE
    -- p_trigger = 'create'
    IF v_reward_mode <> 'create' OR v_letter_author_id IS DISTINCT FROM v_user_id THEN
      RETURN jsonb_build_object(
        'awarded', false,
        'alreadyClaimed', false,
        'eligible', false,
        'starsAwarded', 0,
        'starBalance', v_balance,
        'lifetimeStars', v_lifetime,
        'letterId', p_letter_id::text,
        'rewardType', NULL
      );
    END IF;
    v_reward_type := 'create';
  END IF;

  -- Atomic idempotent claim insert protected by UNIQUE (letter_id, user_id).
  INSERT INTO public.letter_star_reward_claims (
    couple_id,
    letter_id,
    user_id,
    reward_type,
    stars_awarded
  )
  VALUES (v_couple_id, p_letter_id, v_user_id, v_reward_type, v_stars)
  ON CONFLICT (letter_id, user_id) DO NOTHING
  RETURNING id INTO v_claim_id;

  IF v_claim_id IS NULL THEN
    RETURN jsonb_build_object(
      'awarded', false,
      'alreadyClaimed', true,
      'eligible', false,
      'starsAwarded', 0,
      'starBalance', v_balance,
      'lifetimeStars', v_lifetime,
      'letterId', p_letter_id::text,
      'rewardType', v_reward_type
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
    'eligible', true,
    'starsAwarded', v_stars,
    'starBalance', v_balance,
    'lifetimeStars', v_lifetime,
    'letterId', p_letter_id::text,
    'rewardType', v_reward_type
  );
END;
$$;

REVOKE ALL ON FUNCTION public.claim_letter_star_reward(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_letter_star_reward(uuid, text) TO authenticated;
