-- The assertions an issuer's object has exchanged, by a digest of
-- their jti, each kept until it could no longer be accepted anyway.
CREATE TABLE Spent (
  jtiHash TEXT PRIMARY KEY,
  expiresAt INTEGER NOT NULL
);
CREATE INDEX SpentByExpiry ON Spent (expiresAt);
