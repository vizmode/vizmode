-- Review sees whatever the public sees of a story before the public
-- does, and nothing else holds a published story back.
--
-- `content` is the digest of the story as the public sees it and as a
-- fork copies it: its content and public form, with no category, and
-- nothing of the builds that play it (Publication.contentDigest). A
-- submission is judged the same as another by it, with its gallery
-- fields, license, credit and the credit to its original (publicKey),
-- so a deploy, which changes every story's exported page, sends no
-- story back to review, and a changed source, link or credit always
-- does. It is null on rows from before; a published one's is read from
-- the snapshot review approved, the first time it is compared.
--
-- PublicationChange holds what the author of a published story
-- submitted since, while review decides on it: one row per story, only
-- while it is published. The Publication row stays what review
-- approved, so the gallery, the story's page and every fork keep
-- showing that until review approves the change, which then takes its
-- place. Its columns are the Publication row's, of the change, its
-- revision always its content's digest; its state is in-review, held
-- or declined, its reason the author's to read. A story out of the gallery has no change: submitting it again
-- replaces its submission, as before.
--
-- Rows published before this keep everything they show as approved:
-- no row is changed, and none has a change waiting.
ALTER TABLE Publication ADD COLUMN content TEXT;

CREATE TABLE PublicationChange (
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
  origin TEXT
);

-- Review's lists read changes beside first submissions, in the order
-- they were submitted (PublicationQueue's).
CREATE INDEX PublicationChangeQueue
  ON PublicationChange (state, submittedAt, storyId);
