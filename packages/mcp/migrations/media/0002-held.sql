-- Whether the asset registry (src/asset/) knows every key this story's
-- Asset index holds: set as a story is made from now on, and by the
-- maintainer's backfill, or the story's own deletion, for one made
-- before the registry was. One row at most.
CREATE TABLE AssetsHeld (
  storyId TEXT PRIMARY KEY,
  since INTEGER NOT NULL
);
