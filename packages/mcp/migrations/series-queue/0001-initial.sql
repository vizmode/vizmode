-- A series' stories waiting their turn for review (series-queue/): its
-- owner published the series, and these were to go to review with it,
-- but the agent had reviewed as many of the person's stories as it
-- does in a day. Each is submitted on its own, under what the owner
-- chose for the series (`license`, `credit`, and their word on
-- `pictures`; `category` the series' shelf, for a story with none),
-- once there is room: the studio's alarm asks.
--
-- A story waits for the series it was published with: taken out of
-- it, or the series deleted or unpublished, it no longer waits.
-- `attempts` counts submissions that failed for want of an answer.
CREATE TABLE SeriesQueue (
  studioId TEXT NOT NULL,
  storyId TEXT NOT NULL,
  seriesId TEXT NOT NULL,
  license TEXT NOT NULL,
  credit TEXT NOT NULL,
  pictures INTEGER NOT NULL,
  category TEXT,
  queuedAt INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (studioId, storyId)
);

CREATE INDEX SeriesQueueOfSeries ON SeriesQueue (studioId, seriesId);
