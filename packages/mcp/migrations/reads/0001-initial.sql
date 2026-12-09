-- The read model (global D1, the `reads` binding): what the site's
-- pages read, so that no read of a public page reaches a Durable
-- Object. The PublicDomain is its only writer, and mirrors its own
-- rows here after each change it commits (mirror/), table for table,
-- with the same names and columns, so the gallery's queries
-- (publication-sql.ts, rank-sql.ts, series-page-sql.ts) run here as
-- they run there. Its constraints are looser than the writer's: the
-- writer enforces them, and a mirror written key by key must never
-- refuse a row the writer holds.
--
-- Every statement is idempotent, as the PublicDomain applies this as
-- it wakes (mirror-d1.ts), however often; statements end with a
-- semicolon and a newline, which is how the file is split.

CREATE TABLE IF NOT EXISTS ReadsSchema (
  version INTEGER PRIMARY KEY,
  appliedAt INTEGER NOT NULL
);

-- Stories' pages (share/): who may see a story by its page's id. For
-- a story shared by link, `revision` and `about` name the snapshot of
-- it visitors play (shared/ in R2) and what its page shows besides.
CREATE TABLE IF NOT EXISTS Share (
  shareId TEXT PRIMARY KEY,
  storyId TEXT NOT NULL,
  studioId TEXT NOT NULL,
  sharedAt INTEGER NOT NULL,
  shared INTEGER NOT NULL,
  revision TEXT,
  about TEXT
);

CREATE INDEX IF NOT EXISTS ShareByStory ON Share (storyId);

CREATE INDEX IF NOT EXISTS ShareByStudio ON Share (studioId, shared);

-- The gallery's submissions (publication/), every state: visitors'
-- queries read only `state = 'published'`, owners' their own rows.
CREATE TABLE IF NOT EXISTS Publication (
  storyId TEXT PRIMARY KEY,
  galleryId TEXT NOT NULL,
  studioId TEXT NOT NULL,
  state TEXT NOT NULL,
  category TEXT NOT NULL,
  submittedAt INTEGER NOT NULL,
  decidedAt INTEGER,
  publishedAt INTEGER,
  publishedSeq INTEGER,
  reason TEXT,
  revision TEXT NOT NULL,
  content TEXT,
  entry TEXT NOT NULL,
  forkedFrom TEXT,
  license TEXT,
  licenseVersion TEXT,
  credit TEXT,
  licensedAt INTEGER,
  picturesAt INTEGER,
  origin TEXT,
  prepared INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS PublicationByGallery ON Publication (galleryId);

CREATE INDEX IF NOT EXISTS PublicationBySeq ON Publication (publishedSeq)
  WHERE publishedSeq IS NOT NULL;

CREATE INDEX IF NOT EXISTS PublicationByCategory
  ON Publication (category, publishedSeq) WHERE publishedSeq IS NOT NULL;

CREATE INDEX IF NOT EXISTS PublicationByStudio
  ON Publication (studioId, publishedSeq) WHERE publishedSeq IS NOT NULL;

CREATE TABLE IF NOT EXISTS PublicationChange (
  storyId TEXT PRIMARY KEY,
  state TEXT NOT NULL,
  submittedAt INTEGER NOT NULL,
  decidedAt INTEGER,
  reason TEXT,
  revision TEXT NOT NULL,
  entry TEXT NOT NULL,
  forkedFrom TEXT,
  license TEXT,
  licenseVersion TEXT,
  credit TEXT,
  licensedAt INTEGER,
  picturesAt INTEGER,
  origin TEXT,
  prepared INTEGER NOT NULL
);

-- The gallery's full-text index, as the writer's (publication/0003):
-- published stories only, by this table's own Publication rowids.
CREATE VIRTUAL TABLE IF NOT EXISTS PublicationSearch USING fts5(
  title,
  description,
  category,
  sources,
  narration,
  content='',
  contentless_delete=1,
  tokenize='porter unicode61 remove_diacritics 2',
  prefix='2 3'
);

-- The gallery's ranking snapshots (rank/).
CREATE TABLE IF NOT EXISTS RankSnapshot (
  snapshot INTEGER PRIMARY KEY,
  takenAt INTEGER NOT NULL,
  supersededAt INTEGER
);

CREATE TABLE IF NOT EXISTS RankEntry (
  snapshot INTEGER NOT NULL,
  storyId TEXT NOT NULL,
  popular INTEGER NOT NULL,
  top INTEGER NOT NULL,
  PRIMARY KEY (snapshot, storyId)
);

CREATE INDEX IF NOT EXISTS RankByPopular ON RankEntry (snapshot, popular);

CREATE INDEX IF NOT EXISTS RankByTop ON RankEntry (snapshot, top);

CREATE INDEX IF NOT EXISTS RankByStory ON RankEntry (storyId);

-- Series' pages, listings and submissions (series-page/).
CREATE TABLE IF NOT EXISTS SeriesPage (
  pageId TEXT PRIMARY KEY,
  studioId TEXT NOT NULL,
  seriesId TEXT NOT NULL,
  shared INTEGER NOT NULL,
  sharedAt INTEGER,
  createdAt INTEGER NOT NULL,
  title TEXT,
  description TEXT,
  category TEXT,
  coverStoryId TEXT
);

CREATE INDEX IF NOT EXISTS SeriesPageOf ON SeriesPage (studioId, seriesId);

CREATE TABLE IF NOT EXISTS SeriesListing (
  storyId TEXT PRIMARY KEY,
  pageId TEXT NOT NULL,
  position INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS SeriesListingOrder ON SeriesListing (pageId, position);

CREATE TABLE IF NOT EXISTS SeriesSubmission (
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

-- Handles (handle/): bylines, profiles and their redirects.
CREATE TABLE IF NOT EXISTS Handle (
  handle TEXT PRIMARY KEY,
  personId TEXT,
  claimedAt INTEGER NOT NULL,
  releasedAt INTEGER,
  heldUntil INTEGER
);

CREATE INDEX IF NOT EXISTS HandleOfPerson ON Handle (personId, releasedAt);

-- Votes and their totals (vote/), and view counts (view/): a person's
-- own vote on a page, owners' totals, and the gallery's counts.
CREATE TABLE IF NOT EXISTS Vote (
  storyId TEXT NOT NULL,
  personId TEXT NOT NULL,
  vote INTEGER NOT NULL,
  votedAt INTEGER NOT NULL,
  PRIMARY KEY (storyId, personId)
);

CREATE TABLE IF NOT EXISTS VoteTally (
  storyId TEXT PRIMARY KEY,
  up INTEGER NOT NULL,
  down INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS ViewCount (
  storyId TEXT PRIMARY KEY,
  views INTEGER NOT NULL
);
