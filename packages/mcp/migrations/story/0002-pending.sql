-- Components a check compiled that no beat has committed yet, kept
-- here rather than in the object's memory, which an eviction between
-- a check and its commit would empty.
CREATE TABLE Pending (
  storyId TEXT NOT NULL,
  name TEXT NOT NULL,
  source TEXT NOT NULL,
  PRIMARY KEY (storyId, name)
);
