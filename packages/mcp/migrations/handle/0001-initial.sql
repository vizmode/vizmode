-- Handles: each person's public name, and the one index of them all
-- (handle-ops.ts). One row per handle that is anyone's or held:
--
-- - a person's own: `personId` set, `releasedAt` and `heldUntil` null;
-- - one they gave up: `releasedAt` when they did, and `heldUntil`, the
--   end of the time it still leads to them and no one else may claim
--   it;
-- - one of a deleted account: `personId` null, held as long, leading
--   nowhere.
--
-- A handle is its own key, so no two rows hold one, and a person has
-- at most one of their own (HandleOfPerson). A hold past `heldUntil`
-- is no hold: it is free, and its row is deleted as the next claim or
-- sweep finds it.
CREATE TABLE Handle (
  handle TEXT PRIMARY KEY,
  personId TEXT,
  claimedAt INTEGER NOT NULL,
  releasedAt INTEGER,
  heldUntil INTEGER
);

CREATE UNIQUE INDEX HandleOfPerson ON Handle (personId)
  WHERE releasedAt IS NULL;

CREATE INDEX HandleHeldBy ON Handle (personId, heldUntil)
  WHERE releasedAt IS NOT NULL;

CREATE INDEX HandleHeldUntil ON Handle (heldUntil)
  WHERE heldUntil IS NOT NULL;

-- Everyone with a story anything public knows of, to be given a handle
-- as the PublicDomain next wakes (HandleOps.backfill), since a handle
-- is made from word lists a migration can't read. Emptied as it goes.
CREATE TABLE HandleBackfill (
  personId TEXT PRIMARY KEY
);

INSERT OR IGNORE INTO HandleBackfill (personId)
  SELECT studioId FROM Share
  UNION SELECT studioId FROM Publication;
