-- When the alarm draws a poster that may have changed: a moment after
-- the last change (poster-ops.ts's POSTER_DELAY_MS), kept here so the
-- poster asks the story's one alarm for its time as every other concern
-- does, the earliest winning, instead of pushing the alarm itself.
-- Null on rows from before, which are due at once.
ALTER TABLE Poster ADD COLUMN due INTEGER;
