-- What a person used, by calendar month (UTC) and kind: characters
-- voiced, stories made, pages exported, stories published.
CREATE TABLE UsageMonth (
  personId TEXT NOT NULL,
  month TEXT NOT NULL,
  kind TEXT NOT NULL,
  amount INTEGER NOT NULL,
  PRIMARY KEY (personId, month, kind)
);

-- Voice admitted and not yet reported as voiced or given back: counted
-- against the allowance meanwhile, so two stories speaking at once
-- cannot both spend what is left. A hold no report closes expires.
CREATE TABLE UsageHold (
  personId TEXT NOT NULL,
  holdId TEXT NOT NULL,
  kind TEXT NOT NULL,
  month TEXT NOT NULL,
  amount INTEGER NOT NULL,
  expiresAt INTEGER NOT NULL,
  PRIMARY KEY (personId, holdId)
);

-- Each story that reports, and the last of its reports applied, so a
-- report sent again changes nothing twice; and whether it was counted
-- as a story made, which counts once.
CREATE TABLE UsageSource (
  personId TEXT NOT NULL,
  sourceId TEXT NOT NULL,
  appliedSeq INTEGER NOT NULL,
  storyCounted INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (personId, sourceId)
);

-- Token buckets on costly work, one per kind: what is left, and when
-- it was last counted.
CREATE TABLE LimitBucket (
  personId TEXT NOT NULL,
  kind TEXT NOT NULL,
  tokens REAL NOT NULL,
  updatedAt INTEGER NOT NULL,
  PRIMARY KEY (personId, kind)
);
