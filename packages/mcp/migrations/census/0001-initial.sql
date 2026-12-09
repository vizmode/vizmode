-- The census's totals (@vizmode/auth/census): a bare number by name and
-- period (a day, a month, or '' for all time). No row names a person
-- or anything of theirs; a total that falls to nothing is deleted.
CREATE TABLE Census (
  name TEXT NOT NULL,
  period TEXT NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY (name, period)
);

-- When a backfill last reached every object of a family, after which
-- the family's totals are exact: one row a family, once it has.
CREATE TABLE CensusBackfill (
  family TEXT PRIMARY KEY,
  backfilledAt INTEGER NOT NULL
);
