-- The explainer's poster as last drawn into R2, and whether a change
-- since may have changed it. `stamp` digests what the picture shows,
-- so a change that leaves the poster as it was draws nothing; `stale`
-- counts the changes not yet looked at, so one made while a poster is
-- being drawn is not lost when the drawing is saved.
CREATE TABLE Poster (
  storyId TEXT PRIMARY KEY,
  stamp TEXT,
  beat TEXT,
  at TEXT,
  bytes INTEGER,
  drawn INTEGER,
  stale INTEGER NOT NULL DEFAULT 0
);
