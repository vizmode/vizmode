-- An issuer's registration by the maintainer: at most one row, in the
-- issuer's own object. Claude's issuers are trusted without one.
CREATE TABLE Registration (
  issuer TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  tenant TEXT,
  registeredAt INTEGER NOT NULL
);
