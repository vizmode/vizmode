-- Whether the story is shared by link, as the PublicDomain tells it
-- (mirror-ops.ts's tell), and the snapshot visitors play of it while
-- it is (shared-ops.ts): `revision`, the digest of the newest kept, and
-- `told`, whether the PublicDomain heard of it. `due` is when the
-- alarm next looks (null: nothing to do), `attempts` failed tries.
CREATE TABLE Shared (
  storyId TEXT PRIMARY KEY,
  shared INTEGER NOT NULL,
  revision TEXT,
  told INTEGER NOT NULL DEFAULT 0,
  due INTEGER,
  attempts INTEGER NOT NULL DEFAULT 0
);
