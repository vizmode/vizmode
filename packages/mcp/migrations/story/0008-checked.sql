-- The beat the story's latest check checked, which scene_beat with
-- "checked": true commits without the model sending it again (core's
-- CheckedBeat, as JSON). Kept here rather than in the object's memory,
-- which an eviction between a check and its commit would empty, as
-- Pending is.
CREATE TABLE Checked (
  storyId TEXT PRIMARY KEY,
  checked TEXT NOT NULL
);
