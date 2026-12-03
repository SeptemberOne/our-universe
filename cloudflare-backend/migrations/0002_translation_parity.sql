-- Align love_letter_translations columns with client TRANSLATION_COLUMNS
ALTER TABLE love_letter_translations ADD COLUMN translated_custom_occasion TEXT;
ALTER TABLE love_letter_translations ADD COLUMN source_hash TEXT;
ALTER TABLE love_letter_translations ADD COLUMN provider TEXT;
ALTER TABLE love_letter_translations ADD COLUMN model TEXT;
