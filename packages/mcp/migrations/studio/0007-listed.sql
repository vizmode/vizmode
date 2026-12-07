-- When each explainer first had a beat to show: when the person's list
-- begins to show it, newest first by this. Null while nothing was ever
-- shown in it, as for one a conversation began and never used, which
-- the list never shows and the clean-up discards. Once shown, a story
-- stays listed, though a reset takes its beats away. Those listed
-- before keep their place, by when they were begun.
ALTER TABLE Explainer ADD COLUMN listedAt INTEGER;
UPDATE Explainer SET listedAt = createdAt WHERE beats > 0;
CREATE INDEX ExplainerListed ON Explainer (studioId, listedAt, storyId);

-- What an untitled story says first: its first line of narration,
-- trimmed, which its owner's list shows until it has a title; '' for a
-- story with no narration, and null until the story next tells its
-- studio, for those listed before.
ALTER TABLE Explainer ADD COLUMN opening TEXT;
