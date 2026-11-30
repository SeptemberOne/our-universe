-- Phase 4 — Love Letters / "Open When...": Couple-scoped private letters and RLS.
-- No public or anonymous access; immutable ownership fields protected via grants and trigger.

CREATE TABLE IF NOT EXISTS public.love_letters (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  couple_id uuid NOT NULL REFERENCES public.couples(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 120),
  body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 5000),
  letter_type text NOT NULL CHECK (letter_type IN ('love_letter', 'open_when', 'love_note')),
  open_when_category text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT love_letters_open_when_consistency CHECK (
    (
      letter_type = 'open_when'
      AND open_when_category IS NOT NULL
      AND (
        open_when_category IN (
          'miss_me',
          'sad',
          'encouragement',
          'cannot_sleep',
          'lonely',
          'remember_love'
        )
        OR (
          open_when_category LIKE 'custom:%'
          AND char_length(btrim(substring(open_when_category FROM 8))) BETWEEN 1 AND 120
        )
      )
    )
    OR (letter_type <> 'open_when' AND open_when_category IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS love_letters_couple_created_idx
  ON public.love_letters (couple_id, created_at DESC);

CREATE INDEX IF NOT EXISTS love_letters_couple_type_idx
  ON public.love_letters (couple_id, letter_type, created_at DESC);

CREATE TRIGGER love_letters_set_updated_at
  BEFORE UPDATE ON public.love_letters
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.prevent_love_letter_immutable_changes()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id
    OR NEW.couple_id IS DISTINCT FROM OLD.couple_id
    OR NEW.author_id IS DISTINCT FROM OLD.author_id
    OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'immutable_love_letter_columns' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.prevent_love_letter_immutable_changes() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER love_letters_immutable_columns
  BEFORE UPDATE ON public.love_letters
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_love_letter_immutable_changes();

ALTER TABLE public.love_letters ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.love_letters FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON TABLE public.love_letters TO authenticated;
GRANT INSERT (couple_id, author_id, title, body, letter_type, open_when_category)
  ON TABLE public.love_letters TO authenticated;
GRANT UPDATE (title, body, letter_type, open_when_category)
  ON TABLE public.love_letters TO authenticated;

CREATE POLICY love_letters_select_member
  ON public.love_letters
  FOR SELECT
  TO authenticated
  USING (couple_id = (SELECT private.current_user_couple_id()));

CREATE POLICY love_letters_insert_member
  ON public.love_letters
  FOR INSERT
  TO authenticated
  WITH CHECK (
    couple_id = (SELECT private.current_user_couple_id())
    AND author_id = (SELECT auth.uid())
  );

CREATE POLICY love_letters_update_member
  ON public.love_letters
  FOR UPDATE
  TO authenticated
  USING (couple_id = (SELECT private.current_user_couple_id()))
  WITH CHECK (couple_id = (SELECT private.current_user_couple_id()));

CREATE POLICY love_letters_delete_member
  ON public.love_letters
  FOR DELETE
  TO authenticated
  USING (couple_id = (SELECT private.current_user_couple_id()));
