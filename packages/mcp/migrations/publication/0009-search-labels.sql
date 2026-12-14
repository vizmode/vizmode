-- The categories' labels PublicationSearch was written with: a story's
-- row holds its category's label (searchText), not its id, so that a
-- search for "medicine" finds the stories shelved under "Health and
-- medicine". When the labels change (core's categories.ts), the index
-- is written again from the stories, as the object wakes (reindex), and
-- so is the read model's, through the mirror. One row, or none before
-- the index was first written so.
CREATE TABLE PublicationSearchLabels (
  only INTEGER PRIMARY KEY CHECK (only = 1),
  labels TEXT NOT NULL
);
