-- Phase 4 — Automatic Love Letter Translation: Couple-scoped cached translations and RLS.
-- Original letters in public.love_letters are never modified; translations are stored separately.
-- No public or anonymous access; immutable ownership and letter-couple integrity enforced via grants and trigger.

CREATE TABLE IF NOT EXISTS public.love_letter_translations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  letter_id uuid NOT NULL REFERENCES public.love_letters(id) ON DELETE CASCADE,
  couple_id uuid NOT NULL REFERENCES public.couples(id) ON DELETE CASCADE,
  target_language text NOT NULL CHECK (target_language IN ('en', 'zh-CN')),
  translated_title text NOT NULL CHECK (char_length(btrim(translated_title)) BETWEEN 1 AND 240),
  translated_body text NOT NULL CHECK (char_length(btrim(translated_body)) BETWEEN 1 AND 10000),
  translated_custom_occasion text CHECK (
    translated_custom_occasion IS NULL
    OR char_length(btrim(translated_custom_occasion)) BETWEEN 1 AND 240
  ),
  source_hash text NOT NULL CHECK (source_hash ~ '^[0-9a-f]{64}$'),
  source_updated_at timestamptz NOT NULL,
  provider text NOT NULL CHECK (char_length(btrim(provider)) BETWEEN 1 AND 60),
  model text NOT NULL CHECK (char_length(btrim(model)) BETWEEN 1 AND 120),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT love_letter_translations_unique_letter_lang UNIQUE (letter_id, target_language)
);

CREATE INDEX IF NOT EXISTS love_letter_translations_couple_letter_idx
  ON public.love_letter_translations (couple_id, letter_id);

CREATE TRIGGER love_letter_translations_set_updated_at
  BEFORE UPDATE ON public.love_letter_translations
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.enforce_love_letter_translation_integrity()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_letter_couple_id uuid;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.id IS DISTINCT FROM OLD.id
      OR NEW.letter_id IS DISTINCT FROM OLD.letter_id
      OR NEW.couple_id IS DISTINCT FROM OLD.couple_id
      OR NEW.target_language IS DISTINCT FROM OLD.target_language
      OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'immutable_love_letter_translation_columns' USING ERRCODE = '42501';
    END IF;
  END IF;

  SELECT l.couple_id
  INTO v_letter_couple_id
  FROM public.love_letters l
  WHERE l.id = NEW.letter_id;

  IF v_letter_couple_id IS NULL OR v_letter_couple_id IS DISTINCT FROM NEW.couple_id THEN
    RAISE EXCEPTION 'love_letter_couple_mismatch' USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_love_letter_translation_integrity() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER love_letter_translations_integrity
  BEFORE INSERT OR UPDATE ON public.love_letter_translations
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_love_letter_translation_integrity();

ALTER TABLE public.love_letter_translations ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.love_letter_translations FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON TABLE public.love_letter_translations TO authenticated;
GRANT INSERT (
  letter_id,
  couple_id,
  target_language,
  translated_title,
  translated_body,
  translated_custom_occasion,
  source_hash,
  source_updated_at,
  provider,
  model
) ON TABLE public.love_letter_translations TO authenticated;
GRANT UPDATE (
  translated_title,
  translated_body,
  translated_custom_occasion,
  source_hash,
  source_updated_at,
  provider,
  model
) ON TABLE public.love_letter_translations TO authenticated;

CREATE POLICY love_letter_translations_select_member
  ON public.love_letter_translations
  FOR SELECT
  TO authenticated
  USING (couple_id = (SELECT private.current_user_couple_id()));

CREATE POLICY love_letter_translations_insert_member
  ON public.love_letter_translations
  FOR INSERT
  TO authenticated
  WITH CHECK (
    couple_id = (SELECT private.current_user_couple_id())
    AND EXISTS (
      SELECT 1
      FROM public.love_letters l
      WHERE l.id = letter_id
        AND l.couple_id = (SELECT private.current_user_couple_id())
    )
  );

CREATE POLICY love_letter_translations_update_member
  ON public.love_letter_translations
  FOR UPDATE
  TO authenticated
  USING (couple_id = (SELECT private.current_user_couple_id()))
  WITH CHECK (couple_id = (SELECT private.current_user_couple_id()));

CREATE POLICY love_letter_translations_delete_member
  ON public.love_letter_translations
  FOR DELETE
  TO authenticated
  USING (couple_id = (SELECT private.current_user_couple_id()));
