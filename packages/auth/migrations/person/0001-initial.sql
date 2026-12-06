-- A person: one row, as their provider last described them.
CREATE TABLE Person (
  personId TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  subject TEXT NOT NULL,
  email TEXT NOT NULL,
  name TEXT,
  createdAt INTEGER NOT NULL,
  signedInAt INTEGER NOT NULL
);
