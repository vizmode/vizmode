-- Every issuer the maintainer registered, for listing them.
CREATE TABLE Listing (
  issuer TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  tenant TEXT,
  registeredAt INTEGER NOT NULL
);
-- Every account an assertion made, by a digest of its email, so the
-- maintainer can find the account a person writes about.
CREATE TABLE Member (
  personId TEXT PRIMARY KEY,
  issuer TEXT NOT NULL,
  emailHash TEXT NOT NULL,
  createdAt INTEGER NOT NULL
);
CREATE INDEX MemberByEmail ON Member (emailHash);
