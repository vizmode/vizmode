-- The person's stories they deleted: the name alone, and when, so that
-- a conversation still naming one is told it was deleted rather than
-- that it never was. Nothing of what the story held is kept here.
-- A conversation working on one keeps its row, pointing at the name,
-- until it starts a new story or opens another.
CREATE TABLE Deleted (
  studioId TEXT NOT NULL,
  storyId TEXT NOT NULL,
  deletedAt INTEGER NOT NULL,
  PRIMARY KEY (studioId, storyId)
);
