-- A story's page: its row is now made before it is shared and kept
-- after, so the id names the story's one page for good, and `shared`
-- says whether anyone with the id may watch. Every row so far is a
-- live link, since unsharing deleted the row.
ALTER TABLE Share ADD COLUMN shared INTEGER NOT NULL DEFAULT 1;
