-- Phase 8b — Enchanted Mahjong Tutorial Completion Persistence.
-- Adds tutorial_completed to couple-scoped public.mahjong_stats and an atomic RPC
-- so returning players are not forced to repeat the beginner tutorial.

ALTER TABLE public.mahjong_stats
  ADD COLUMN IF NOT EXISTS tutorial_completed boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.set_mahjong_tutorial_completed(
  p_completed boolean DEFAULT true
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_couple_id uuid;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  v_couple_id := private.current_user_couple_id();
  IF v_couple_id IS NULL THEN
    RAISE EXCEPTION 'couple_required' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.mahjong_stats (
    user_id,
    couple_id,
    tutorial_completed
  )
  VALUES (
    v_user_id,
    v_couple_id,
    COALESCE(p_completed, true)
  )
  ON CONFLICT (user_id) DO UPDATE
  SET
    couple_id = v_couple_id,
    tutorial_completed = COALESCE(p_completed, true);

  RETURN COALESCE(p_completed, true);
END;
$$;

REVOKE ALL ON FUNCTION public.set_mahjong_tutorial_completed(boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_mahjong_tutorial_completed(boolean) TO authenticated;
