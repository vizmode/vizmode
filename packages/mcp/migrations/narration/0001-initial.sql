-- Narration the story voices again on its own (narration-ops.ts): a row
-- while lines whose speech failed for a reason that may pass wait to be
-- voiced. `since` is when the run of failures began, which sets how long
-- the story waits between tries (core's voiceRetryDelay) and when it
-- stops; `due` is when the alarm next voices them, null while it does.
CREATE TABLE NarrationRetry (
  storyId TEXT PRIMARY KEY,
  since INTEGER NOT NULL,
  due INTEGER
);
