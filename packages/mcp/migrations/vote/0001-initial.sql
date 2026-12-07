-- Votes: a thumbs up (1) or down (-1), one per person per story, on a
-- story they may see and is not theirs (vote-ops.ts). A new vote
-- replaces theirs; withdrawing deletes the row. Kept by the story's own
-- id, never its page's or gallery's, so a vote outlives the story being
-- unshared, or taken out of the gallery and put back, and goes only
-- when the story is deleted, or the account of whoever cast it.
CREATE TABLE Vote (
  storyId TEXT NOT NULL,
  personId TEXT NOT NULL,
  vote INTEGER NOT NULL CHECK (vote IN (-1, 1)),
  votedAt INTEGER NOT NULL,
  PRIMARY KEY (storyId, personId)
);

-- A person's votes, as deleting their account finds them.
CREATE INDEX VoteByPerson ON Vote (personId, storyId);

-- Each story's totals, changed in the same step as each vote, so they
-- are always exactly its Vote rows' counts: what its author is shown,
-- and what the gallery is ranked by. A story with no votes has no row.
CREATE TABLE VoteTally (
  storyId TEXT PRIMARY KEY,
  up INTEGER NOT NULL,
  down INTEGER NOT NULL
);
