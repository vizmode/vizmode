-- What the clean-up of empty explainers reads (story-ops.ts): when a
-- client or a viewer last reached the explainer, and whether a beat
-- was ever committed to it, which a reset does not undo.
ALTER TABLE Story ADD COLUMN touched INTEGER;
ALTER TABLE Story ADD COLUMN everCommitted INTEGER NOT NULL DEFAULT 0;

UPDATE Story SET everCommitted = 1
WHERE EXISTS (SELECT 1 FROM Beat WHERE Beat.storyId = Story.storyId)
   OR EXISTS (SELECT 1 FROM Edit WHERE Edit.storyId = Story.storyId);
