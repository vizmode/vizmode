-- What visitors play of a story shared by link: a snapshot its
-- StoryDomain keeps in R2 as the story changes (shared/), never the
-- story as it stands. `revision` is the snapshot's digest (its
-- content's and public form's, as a submission's is), `about` what its
-- page shows besides the story, as JSON (share.ts's About). Both null
-- until the first snapshot of the story shared is kept, and again once
-- it is unshared.
ALTER TABLE Share ADD COLUMN revision TEXT;
ALTER TABLE Share ADD COLUMN about TEXT;
