-- The gallery's full-text search, and the order stories were published
-- in, which its pages follow.
--
-- PublicationSearch indexes every published story, and only those: a
-- row is written as a story is approved, rewritten as its card changes
-- while published, and deleted as it leaves the gallery (held,
-- declined, sent back to review by a new revision, or withdrawn). Its
-- rowid is the Publication row's. Contentless (content=''): it keeps
-- the index alone, never a copy of the text, and contentless_delete
-- lets a row be deleted by its rowid. The text is folded, and stripped
-- of words no query searches for, before it is written
-- (prepareFtsContent, util/fts.ts), so no trigger writes it. A match
-- is scored by the columns its terms are found in, weighted as the
-- site's search.ts says (title 8, description 4, category 2, sources
-- 2, narration 1), never by bm25, whose scores move with the rest of
-- the gallery and would move a search's pages with them.
CREATE VIRTUAL TABLE PublicationSearch USING fts5(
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

-- Each approval's place in the order of publishing: a number that only
-- grows, set as a story is approved and cleared as it leaves the
-- gallery. Newest first is this, descending; a page's cursor names the
-- highest at its first page, so nothing approved since joins its later
-- pages. Times can tie, and this cannot.
ALTER TABLE Publication ADD COLUMN publishedSeq INTEGER;

CREATE UNIQUE INDEX PublicationBySeq ON Publication (publishedSeq)
  WHERE publishedSeq IS NOT NULL;

CREATE INDEX PublicationByCategory ON Publication (category, publishedSeq)
  WHERE publishedSeq IS NOT NULL;

-- Counters that only grow, by name: 'published' is the last place
-- given in the order of publishing, kept apart from the rows so a
-- story withdrawn never gives its place to the next one approved.
CREATE TABLE PublicationSequence (
  name TEXT PRIMARY KEY,
  value INTEGER NOT NULL
);

-- Stories published before this migration take their places in the
-- order they were published; their index rows are written on the
-- PublicDomain's next wake (PublicationOps.reindex), since the text
-- must be prepared before it is indexed.
UPDATE Publication SET publishedSeq = (
  SELECT count(*) FROM Publication AS p
  WHERE p.state = 'published' AND (
    p.publishedAt < Publication.publishedAt OR
    (p.publishedAt = Publication.publishedAt AND p.storyId <= Publication.storyId)
  )
) WHERE state = 'published';

INSERT INTO PublicationSequence (name, value)
  SELECT 'published', count(*) FROM Publication WHERE state = 'published';
