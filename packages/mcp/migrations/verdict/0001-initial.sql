-- The gallery's review agent (notebooks/review-agent.md), beside the
-- submissions it reviews in the PublicDomain, so a verdict and its
-- decision commit in one step, and the monthly ledger is exact.

-- Every verdict on a submission: the agent's, and the maintainer's
-- decisions beside them, kept when they disagree, since those are the
-- calibration set. `decision` is what the decision table came to (or
-- the maintainer decided); `applied` says whether it changed the
-- submission, which a shadow verdict never does. `digest` names exactly
-- what the agent was sent (the input, the content, the standards, the
-- prompt and the model), so an unchanged story is never paid for twice.
-- `verdict` is the model's whole answer, as JSON.
CREATE TABLE Verdict (
  verdictId INTEGER PRIMARY KEY AUTOINCREMENT,
  galleryId TEXT NOT NULL,
  storyId TEXT NOT NULL,
  studioId TEXT NOT NULL,
  target TEXT NOT NULL,
  revision TEXT NOT NULL,
  digest TEXT,
  source TEXT NOT NULL,
  mode TEXT,
  model TEXT,
  standardsVersion TEXT,
  promptVersion TEXT,
  recommendation TEXT,
  confidence TEXT,
  decision TEXT NOT NULL,
  applied INTEGER NOT NULL,
  reason TEXT,
  verdict TEXT,
  holds TEXT,
  injection INTEGER NOT NULL DEFAULT 0,
  urgent INTEGER NOT NULL DEFAULT 0,
  failure TEXT,
  error TEXT,
  inputTokens INTEGER NOT NULL DEFAULT 0,
  outputTokens INTEGER NOT NULL DEFAULT 0,
  cacheReadTokens INTEGER NOT NULL DEFAULT 0,
  cacheWriteTokens INTEGER NOT NULL DEFAULT 0,
  costMicros INTEGER NOT NULL DEFAULT 0,
  pictures INTEGER NOT NULL DEFAULT 0,
  decidedAt INTEGER NOT NULL
);

CREATE INDEX VerdictOfGallery ON Verdict (galleryId, verdictId);
CREATE INDEX VerdictOfStory ON Verdict (storyId);
CREATE INDEX VerdictOfStudio ON Verdict (studioId);
CREATE INDEX VerdictByDigest ON Verdict (digest) WHERE digest IS NOT NULL;
CREATE INDEX VerdictUrgent ON Verdict (urgent, verdictId) WHERE urgent = 1;

-- A submission waiting for the agent: written as it is submitted, and
-- swept by the alarm into a Workflow instance (`startedAt`), named
-- `instanceId`, so each revision is reviewed once. Gone once a verdict
-- is recorded, or the story is.
CREATE TABLE ReviewTask (
  storyId TEXT PRIMARY KEY,
  galleryId TEXT NOT NULL,
  studioId TEXT NOT NULL,
  target TEXT NOT NULL,
  revision TEXT NOT NULL,
  instanceId TEXT NOT NULL,
  rerun INTEGER NOT NULL DEFAULT 0,
  requestedAt INTEGER NOT NULL,
  startedAt INTEGER
);

CREATE INDEX ReviewTaskWaiting ON ReviewTask (requestedAt)
  WHERE startedAt IS NULL;

-- What the agent spent, a month at a time (YYYY-MM, UTC), in
-- micro-dollars: the worst case is reserved before each call and
-- settled to the actual usage after.
CREATE TABLE ReviewSpend (
  month TEXT PRIMARY KEY,
  reservedMicros INTEGER NOT NULL,
  spentMicros INTEGER NOT NULL,
  reviews INTEGER NOT NULL
);

-- How many agent reviews a person had in a day (YYYY-MM-DD, UTC).
CREATE TABLE ReviewDaily (
  studioId TEXT NOT NULL,
  day TEXT NOT NULL,
  reviews INTEGER NOT NULL,
  PRIMARY KEY (studioId, day)
);

-- The maintainer's settings: the mode and the monthly ceiling. No row
-- until they set one; then the defaults (reviewer.ts) no longer apply.
CREATE TABLE ReviewSettings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  mode TEXT NOT NULL,
  ceilingMicros INTEGER NOT NULL,
  updatedAt INTEGER NOT NULL
);
