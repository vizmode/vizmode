-- A series' page (series-page/): the one id its address is known by,
-- made for it once, the first time its page is asked for, shared or
-- submitted, and kept for its life, as a story's page is. `shared`
-- says whether anyone holding the id may see it.
--
-- While the series is shared or submitted, the page keeps what its
-- studio last told of it (series/'s Mirror): its live title,
-- description, shelf and cover, and, in SeriesListing, its stories in
-- order. Otherwise those are null and the listing empty: the studio
-- alone holds a private series.
CREATE TABLE SeriesPage (
  pageId TEXT PRIMARY KEY,
  studioId TEXT NOT NULL,
  seriesId TEXT NOT NULL,
  shared INTEGER NOT NULL DEFAULT 0,
  sharedAt INTEGER,
  createdAt INTEGER NOT NULL,
  title TEXT,
  description TEXT,
  category TEXT,
  coverStoryId TEXT,
  UNIQUE (studioId, seriesId)
);

-- Each story of a shared or submitted series, at its place. A story is
-- in one series at most, so it is the key. A place is only an order:
-- what a viewer sees is numbered from 1 among what they may see.
CREATE TABLE SeriesListing (
  storyId TEXT PRIMARY KEY,
  pageId TEXT NOT NULL,
  position INTEGER NOT NULL
);

CREATE INDEX SeriesListingOrder ON SeriesListing (pageId, position);

-- A series submitted to the gallery: its title and description as
-- review saw them (`entry`, JSON), under `revision`, their digest. The
-- states and rules are a story's (series-page.ts): in review until a
-- decision; held, declined, or published. New words for a published
-- series wait as its change, in review, held or declined, while the
-- gallery keeps the approved ones. Its shelf, cover and stories never
-- wait: they carry no words of the author's.
CREATE TABLE SeriesSubmission (
  pageId TEXT PRIMARY KEY,
  studioId TEXT NOT NULL,
  state TEXT NOT NULL,
  entry TEXT NOT NULL,
  revision TEXT NOT NULL,
  submittedAt INTEGER NOT NULL,
  decidedAt INTEGER,
  publishedAt INTEGER,
  reason TEXT,
  change TEXT,
  changeRevision TEXT,
  changeState TEXT,
  changeSubmittedAt INTEGER,
  changeDecidedAt INTEGER,
  changeReason TEXT
);

-- Review's queues: a state's own submissions, and the changes waiting.
CREATE INDEX SeriesSubmissionQueue ON SeriesSubmission (state, submittedAt);
CREATE INDEX SeriesChangeQueue ON SeriesSubmission (changeState, changeSubmittedAt)
  WHERE changeState IS NOT NULL;
