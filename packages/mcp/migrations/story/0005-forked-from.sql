-- Where a story forked from another came from (core's ForkOrigin), as
-- JSON, so the gallery can credit the original; null for a story begun
-- here.
ALTER TABLE Story ADD COLUMN forkedFrom TEXT;
