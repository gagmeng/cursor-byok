-- Group icon shown before the group title in the model page and the grouped
-- model selects. NULL means no explicit icon; the UI falls back to detecting
-- the vendor from base_url, then to a monogram.
ALTER TABLE model_configs ADD COLUMN icon TEXT;
