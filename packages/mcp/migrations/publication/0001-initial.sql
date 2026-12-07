-- Stories submitted to the gallery, one row each while submitted: in
-- review, held, published or declined. Withdrawing deletes the row.
-- What review saw is kept as it was submitted: the gallery's fields in
-- `entry` (JSON: title, description, audience, beats, durationSeconds,
-- sources, narration), and the page and poster in R2 under the story
-- and the `revision` they show (publication-r2.ts), so a story changed
-- after review never reaches the gallery unreviewed.
CREATE TABLE Publication (
  storyId TEXT PRIMARY KEY,
  galleryId TEXT NOT NULL UNIQUE,
  studioId TEXT NOT NULL,
  state TEXT NOT NULL,
  category TEXT NOT NULL,
  submittedAt INTEGER NOT NULL,
  decidedAt INTEGER,
  publishedAt INTEGER,
  reason TEXT,
  revision TEXT NOT NULL,
  entry TEXT NOT NULL
);

CREATE INDEX PublicationByState ON Publication (state, publishedAt);
