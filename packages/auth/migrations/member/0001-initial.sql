-- The bucket on the accounts an issuer's assertions make: one row.
CREATE TABLE AccountBucket (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  tokens REAL NOT NULL,
  updatedAt INTEGER NOT NULL
);
