-- Views: a story started playing, counted once per browser per story
-- per day (UTC), with nothing kept that names anyone (view-ops.ts).
--
-- ViewSalt holds each day's secret, 32 random bytes in hex, made as
-- the day's first view comes, and deleted once the day is over, with
-- the day's digests. Without it, no digest can be matched to an
-- address again.
CREATE TABLE ViewSalt (
  day TEXT PRIMARY KEY,
  salt TEXT NOT NULL
);

-- The day's views, one row each, by digest (HMAC-SHA-256 under the
-- day's salt, in hex): `visitor` of the story, the browser's address and its
-- user agent, which says one browser saw one story that day; `address`
-- of the story and the address alone, which caps how many browsers one
-- address may count for one story a day. Both name the story, so a
-- browser's rows for two stories can't be told to be one browser's.
-- `counted` is set once the view is added to ViewCount, in a batch;
-- the rows of a day go when the day does.
CREATE TABLE ViewSeen (
  visitor TEXT PRIMARY KEY,
  address TEXT NOT NULL,
  storyId TEXT NOT NULL,
  day TEXT NOT NULL,
  counted INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX ViewSeenByAddress ON ViewSeen (address);

CREATE INDEX ViewSeenByStory ON ViewSeen (storyId);

CREATE INDEX ViewSeenByDay ON ViewSeen (day);

CREATE INDEX ViewSeenUncounted ON ViewSeen (storyId) WHERE counted = 0;

-- Each story's views, as the gallery and its author are shown them:
-- the ViewSeen rows added in batches, every few minutes.
CREATE TABLE ViewCount (
  storyId TEXT PRIMARY KEY,
  views INTEGER NOT NULL
);
