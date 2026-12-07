-- Submit answers as soon as a submission is recorded; its story keeps
-- its snapshot (publication-r2.ts) a moment later, in the background
-- (freeze/). `prepared` says whether it has: review reads, and decides
-- on, only a submission that is. One that could not be prepared is
-- held, still unprepared, with the reason for its author, who submits
-- it again.
--
-- Every row before this was kept as it was submitted.
ALTER TABLE Publication ADD COLUMN prepared INTEGER NOT NULL DEFAULT 1;
ALTER TABLE PublicationChange ADD COLUMN prepared INTEGER NOT NULL DEFAULT 1;

-- What waits to be prepared, oldest first, which PublicDomain's alarm
-- asks its story about again should the first ask be lost.
CREATE INDEX PublicationPreparing ON Publication (submittedAt)
  WHERE prepared = 0;
CREATE INDEX PublicationChangePreparing ON PublicationChange (submittedAt)
  WHERE prepared = 0;
