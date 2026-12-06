-- What the story's engine has learned (core's remote.ts): library
-- manifests and hook answers, by keys that name the code they came from.
CREATE TABLE EngineMemo (
  memoKey TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
