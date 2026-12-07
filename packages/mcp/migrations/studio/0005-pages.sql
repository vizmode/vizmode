-- The orders a person's explainers are read in, a page at a time.
-- Their list, newest first: by when each was begun, which nothing
-- changes, with its name to settle ties, so a page's cursor keeps its
-- place while stories are added, changed or deleted (studio-ops.ts).
CREATE INDEX ExplainerNewest ON Explainer (studioId, createdAt, storyId);

-- By when each last changed: the latest with something to show, and
-- the clean-up's walk over those nothing was made in.
CREATE INDEX ExplainerChanged ON Explainer (studioId, updatedAt, storyId);
