-- The index of the scene_feedback reports filed on the hosted service,
-- for triage (feedback-ops.ts). A report's content is one object in R2,
-- `feedback/<reportId>.json`; its row here says whose it is and where
-- it stands, and stays once the content is deleted, as the record of
-- how the report was disposed of.
--
-- - new: nobody has taken it up;
-- - acknowledged: a triage run has (`acknowledgedAt`);
-- - escalated: it needs the maintainer (`escalatedAt`,
--   `escalatedReason`), and its content is kept until they clear it;
-- - cleared (`clearedAt`, `disposition`, and `issue` or `reason`): its
--   content is deleted, and so is `personId`, so the record names
--   neither the report's words nor whose it was.
--
-- `disposition` is `issue`, `dismissed`, or `deleted` for a report
-- whose person deleted their account before it was triaged. The id is
-- the time the report was filed, then 8 hex digits, so ids sort as the
-- reports were filed.
CREATE TABLE Feedback (
  reportId TEXT PRIMARY KEY,
  personId TEXT,
  filedAt INTEGER NOT NULL,
  state TEXT NOT NULL,
  acknowledgedAt INTEGER,
  escalatedAt INTEGER,
  escalatedReason TEXT,
  clearedAt INTEGER,
  disposition TEXT,
  issue TEXT,
  reason TEXT
);

-- Triage's lists, a page at a time: each state's reports in the order
-- they were filed (FeedbackSql.listByState), and the dispositions.
CREATE INDEX FeedbackQueue ON Feedback (state, reportId);

-- The reports of a person whose account is being deleted.
CREATE INDEX FeedbackOfPerson ON Feedback (personId)
  WHERE personId IS NOT NULL;

-- When the backfill indexed every report R2 held before the index
-- existed (FeedbackOps.backfill): one row, once it has.
CREATE TABLE FeedbackBackfill (
  backfilledAt INTEGER NOT NULL
);
