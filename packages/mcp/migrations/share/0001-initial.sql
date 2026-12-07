-- Share links: one at most for a story, by an id made only to be
-- unguessable. Unsharing deletes the row, so the id names nothing
-- after; sharing again makes a new one.
CREATE TABLE Share (
  shareId TEXT PRIMARY KEY,
  storyId TEXT NOT NULL UNIQUE,
  studioId TEXT NOT NULL,
  sharedAt INTEGER NOT NULL
);
