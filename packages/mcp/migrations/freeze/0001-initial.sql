-- A submission's snapshot for the story to keep, in the background,
-- after Submit has answered (freeze-ops.ts): one row per revision, the
-- digest of what the submission shows, so a revision asked for twice
-- is kept once. `due` is when the alarm next tries it; `attempts`
-- counts the tries that failed. Once kept or given up (`outcome`,
-- "kept" or "failed", with the reason for the author), the row stays
-- until PublicDomain has been told, and then goes.
CREATE TABLE Freeze (
  storyId TEXT NOT NULL,
  revision TEXT NOT NULL,
  requestedAt INTEGER NOT NULL,
  due INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  outcome TEXT,
  reason TEXT,
  PRIMARY KEY (storyId, revision)
);
