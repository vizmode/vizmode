-- What this object has told the census so far (@vizmode/auth/census), as
-- the same bare totals, so it tells only what changed: the object's
-- own counts, never anything that names it.
CREATE TABLE CensusSent (
  name TEXT NOT NULL,
  period TEXT NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY (name, period)
);
