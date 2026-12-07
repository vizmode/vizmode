-- What the story did of costly work and has not yet reported to its
-- person's object in vizmode-auth: kept here first, so a report lost
-- on its way is sent again, and numbered, so one sent twice counts once.
CREATE TABLE UsageOutbox (
  storyId TEXT NOT NULL,
  seq INTEGER NOT NULL,
  kind TEXT NOT NULL,
  amount INTEGER NOT NULL,
  at INTEGER NOT NULL,
  hold TEXT,
  release INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (storyId, seq)
);

-- The next entry's number, which never goes back, even once every
-- entry before it has been reported and forgotten.
CREATE TABLE UsageSequence (
  storyId TEXT PRIMARY KEY,
  nextSeq INTEGER NOT NULL
);
