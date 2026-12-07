-- The gallery ranked, in snapshots (rank-ops.ts): each a moment at
-- which every published story was given its place in Popular and in
-- Top (the site's ranking.ts), so that a visitor pages through one
-- order that holds still while votes and views move. A snapshot is
-- taken every few minutes while anything changed, and at once when a
-- story joins the gallery; one superseded is kept a while for the
-- cursors still reading it (`supersededAt`), then deleted.
CREATE TABLE RankSnapshot (
  snapshot INTEGER PRIMARY KEY,
  takenAt INTEGER NOT NULL,
  supersededAt INTEGER
);

CREATE INDEX RankSnapshotSuperseded ON RankSnapshot (supersededAt)
  WHERE supersededAt IS NOT NULL;

-- Each published story's places in a snapshot, from 1: by `popular`,
-- the order Popular shows; by `top`, Top's. Each is unique within its
-- snapshot, so a place is a keyset of its own.
CREATE TABLE RankEntry (
  snapshot INTEGER NOT NULL,
  storyId TEXT NOT NULL,
  popular INTEGER NOT NULL,
  top INTEGER NOT NULL,
  PRIMARY KEY (snapshot, storyId)
);

CREATE UNIQUE INDEX RankByPopular ON RankEntry (snapshot, popular);

CREATE UNIQUE INDEX RankByTop ON RankEntry (snapshot, top);

CREATE INDEX RankByStory ON RankEntry (storyId);

-- What changed since the newest snapshot, by name: 'scores', a vote
-- or views counted, which the alarm ranks again within minutes;
-- 'members', a story that joined the gallery, which the next page of
-- the gallery ranks again before it is read. 1 when changed.
CREATE TABLE RankState (
  name TEXT PRIMARY KEY,
  value INTEGER NOT NULL
);
