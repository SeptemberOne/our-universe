-- Phase 4 — Guess the Memory (MVP): Couple-scoped memory prompts and RLS.
-- References private photos strictly by lowercase UUID storage path (<couple_id>/<photo_uuid>.<ext>);
-- never stores public URLs or signed URLs.

CREATE TABLE IF NOT EXISTS public.memory_prompts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  couple_id uuid NOT NULL REFERENCES public.couples(id) ON DELETE CASCADE,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  photo_path text NOT NULL,
  question text NOT NULL CHECK (char_length(btrim(question)) BETWEEN 1 AND 280),
  answer text NOT NULL CHECK (char_length(btrim(answer)) BETWEEN 1 AND 400),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT memory_prompts_photo_path_no_traversal CHECK (photo_path NOT LIKE '%..%'),
  CONSTRAINT memory_prompts_photo_path_no_url CHECK (photo_path NOT LIKE '%://%'),
  CONSTRAINT memory_prompts_photo_path_format CHECK (
    photo_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp|heic|heif)$'
  ),
  CONSTRAINT memory_prompts_photo_path_couple_prefix CHECK (
    split_part(photo_path, '/', 1) = couple_id::text
  )
);

CREATE INDEX IF NOT EXISTS memory_prompts_couple_created_idx
  ON public.memory_prompts (couple_id, created_at DESC);

DROP TRIGGER IF EXISTS memory_prompts_set_updated_at ON public.memory_prompts;
CREATE TRIGGER memory_prompts_set_updated_at
  BEFORE UPDATE ON public.memory_prompts
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.prevent_memory_prompt_immutable_changes()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id
    OR NEW.couple_id IS DISTINCT FROM OLD.couple_id
    OR NEW.created_by IS DISTINCT FROM OLD.created_by
    OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'immutable_memory_prompt_columns' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.prevent_memory_prompt_immutable_changes() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS memory_prompts_immutable_columns ON public.memory_prompts;
CREATE TRIGGER memory_prompts_immutable_columns
  BEFORE UPDATE ON public.memory_prompts
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_memory_prompt_immutable_changes();

ALTER TABLE public.memory_prompts ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.memory_prompts FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON TABLE public.memory_prompts TO authenticated;
GRANT INSERT (couple_id, created_by, photo_path, question, answer)
  ON TABLE public.memory_prompts TO authenticated;
GRANT UPDATE (photo_path, question, answer)
  ON TABLE public.memory_prompts TO authenticated;

DROP POLICY IF EXISTS memory_prompts_select_member ON public.memory_prompts;
CREATE POLICY memory_prompts_select_member
  ON public.memory_prompts
  FOR SELECT
  TO authenticated
  USING (couple_id = (SELECT private.current_user_couple_id()));

DROP POLICY IF EXISTS memory_prompts_insert_member ON public.memory_prompts;
CREATE POLICY memory_prompts_insert_member
  ON public.memory_prompts
  FOR INSERT
  TO authenticated
  WITH CHECK (
    couple_id = (SELECT private.current_user_couple_id())
    AND created_by = (SELECT auth.uid())
  );

DROP POLICY IF EXISTS memory_prompts_update_member ON public.memory_prompts;
CREATE POLICY memory_prompts_update_member
  ON public.memory_prompts
  FOR UPDATE
  TO authenticated
  USING (couple_id = (SELECT private.current_user_couple_id()))
  WITH CHECK (couple_id = (SELECT private.current_user_couple_id()));

DROP POLICY IF EXISTS memory_prompts_delete_member ON public.memory_prompts;
CREATE POLICY memory_prompts_delete_member
  ON public.memory_prompts
  FOR DELETE
  TO authenticated
  USING (couple_id = (SELECT private.current_user_couple_id()));
