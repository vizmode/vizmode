-- A story's change sets, oldest first (core's ChangeEntry, as JSON), a
-- row each: what each did, the order the beats had before it and every
-- beat entry it displaced, whole, so scene_beat's {"undo": true} takes
-- the latest back. Undo removes the last row.
CREATE TABLE Change (
  storyId TEXT NOT NULL,
  position INTEGER NOT NULL,
  change TEXT NOT NULL,
  PRIMARY KEY (storyId, position)
);
