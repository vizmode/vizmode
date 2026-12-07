-- The gallery id of the story a submission was forked from, when that
-- story was in the gallery as the fork was submitted; the gallery
-- credits it while it is still there.
ALTER TABLE Publication ADD COLUMN forkedFrom TEXT;
