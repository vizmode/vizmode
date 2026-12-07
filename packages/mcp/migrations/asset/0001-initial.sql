-- One shard of the asset registry (src/asset/asset.ts): the asset keys
-- it knows, and which stories hold each.

-- A key the shard knows: every key a story holds, and a key no story
-- holds only while its objects are being deleted (condemned). legacy
-- marks one R2 had before the shard first knew of it, while unsealed:
-- a story made before the registry may hold it unannounced, so it is
-- never deleted until the seal clears the mark.
CREATE TABLE AssetKey (
  key TEXT PRIMARY KEY,
  legacy INTEGER NOT NULL,
  condemned INTEGER NOT NULL DEFAULT 0,
  since INTEGER NOT NULL
);

-- A story holding a key: it stored the asset, may read it, or names it.
CREATE TABLE AssetHold (
  key TEXT NOT NULL,
  storyId TEXT NOT NULL,
  since INTEGER NOT NULL,
  PRIMARY KEY (key, storyId)
);

CREATE INDEX AssetHoldByStory ON AssetHold (storyId);

-- When the shard was sealed: from then on every holder of every key is
-- known (the maintainer's backfill ran first), so nothing is legacy.
-- One row at most.
CREATE TABLE AssetSeal (
  one INTEGER PRIMARY KEY CHECK (one = 1),
  sealedAt INTEGER NOT NULL
);
