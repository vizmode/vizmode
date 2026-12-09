-- Promo codes tried from each address, by a digest of the address,
-- never the address (src/guard/guard.ts): a bucket that refills over an
-- hour, from which each try takes one and a try that named a real code
-- gives it back, so guessing is slow and a classroom on one address
-- isn't stopped.
CREATE TABLE PromoAttempt (
  addressHash TEXT PRIMARY KEY,
  tokens REAL NOT NULL,
  updatedAt INTEGER NOT NULL
);
CREATE INDEX PromoAttemptByAge ON PromoAttempt (updatedAt);
