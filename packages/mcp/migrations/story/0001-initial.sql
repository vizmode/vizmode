-- An explainer: one row, and the record core's Session keeps of it.
-- Beats, library versions, edits and pictures are JSON as core writes
-- them, a row each, so a commit rewrites what changed and not the rest.
CREATE TABLE Story (
  storyId TEXT PRIMARY KEY,
  studioId TEXT NOT NULL,
  created TEXT NOT NULL,
  title TEXT,
  description TEXT,
  poster TEXT,
  eventsSeen INTEGER NOT NULL DEFAULT 0,
  replies TEXT
);

CREATE TABLE Beat (
  storyId TEXT NOT NULL,
  position INTEGER NOT NULL,
  beatId TEXT NOT NULL,
  entry TEXT NOT NULL,
  PRIMARY KEY (storyId, position)
);

CREATE TABLE Library (
  storyId TEXT NOT NULL,
  version INTEGER NOT NULL,
  sources TEXT NOT NULL,
  compiled TEXT NOT NULL,
  PRIMARY KEY (storyId, version)
);

CREATE TABLE Edit (
  storyId TEXT NOT NULL,
  position INTEGER NOT NULL,
  beatId TEXT NOT NULL,
  kind TEXT NOT NULL,
  at TEXT NOT NULL,
  PRIMARY KEY (storyId, position)
);

CREATE TABLE Image (
  storyId TEXT NOT NULL,
  name TEXT NOT NULL,
  entry TEXT NOT NULL,
  PRIMARY KEY (storyId, name)
);

-- What viewers did, appended; Claude reads those past eventsSeen.
CREATE TABLE Event (
  storyId TEXT NOT NULL,
  position INTEGER NOT NULL,
  event TEXT NOT NULL,
  PRIMARY KEY (storyId, position)
);
