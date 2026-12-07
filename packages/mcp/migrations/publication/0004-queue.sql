-- Review's lists, a page at a time: each state's submissions in the
-- order they were submitted, with the story to settle ties, so a
-- cursor keeps its place while submissions come and go.
CREATE INDEX PublicationQueue ON Publication (state, submittedAt, storyId);
