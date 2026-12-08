-- A person's series (series/): their own stories in an order, with a
-- title, a description, a shelf and a cover (one of its stories, whose
-- poster it shows). The studio is the authority for which stories a
-- series holds and in what order; the PublicDomain mirrors that for a
-- series shared or submitted (series-page/).
--
-- Who last set the title and description: 'model' or 'person'. The
-- person's choices win, as they do for a story's title.
CREATE TABLE Series (
  studioId TEXT NOT NULL,
  seriesId TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  category TEXT,
  coverStoryId TEXT,
  titleBy TEXT NOT NULL,
  descriptionBy TEXT,
  createdAt INTEGER NOT NULL,
  updatedAt INTEGER NOT NULL,
  PRIMARY KEY (studioId, seriesId)
);

-- A series is named by its title among the person's own: the model
-- names one as it names a story's, and the first time a title is named
-- the series is made.
CREATE UNIQUE INDEX SeriesTitle ON Series (studioId, title COLLATE NOCASE);

-- The person's list of their series, newest first.
CREATE INDEX SeriesNewest ON Series (studioId, createdAt, seriesId);

-- Each story in a series, at its place from 1. A story is in one
-- series at most (the primary key). Places are written afresh on any
-- reorder, in one transaction: a series holds 100 stories at most.
-- Who placed it: 'model' or 'person'.
CREATE TABLE SeriesStory (
  studioId TEXT NOT NULL,
  storyId TEXT NOT NULL,
  seriesId TEXT NOT NULL,
  position INTEGER NOT NULL,
  placedBy TEXT NOT NULL,
  PRIMARY KEY (studioId, storyId)
);

CREATE INDEX SeriesStoryOrder ON SeriesStory (studioId, seriesId, position);
