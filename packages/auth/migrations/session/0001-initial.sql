-- A person's signed-in browsers: one row per cookie, on one origin
-- (the audience), stored as the digest of its token, never the token.
CREATE TABLE Session (
  tokenHash TEXT PRIMARY KEY,
  personId TEXT NOT NULL,
  audience TEXT NOT NULL,
  createdAt INTEGER NOT NULL,
  expiresAt INTEGER NOT NULL
);

-- Sign-in handed to a viewer's origin: a code that works once, for a
-- minute, for the browser holding the verifier of its challenge.
CREATE TABLE Handoff (
  codeHash TEXT PRIMARY KEY,
  personId TEXT NOT NULL,
  audience TEXT NOT NULL,
  challenge TEXT NOT NULL,
  expiresAt INTEGER NOT NULL
);
