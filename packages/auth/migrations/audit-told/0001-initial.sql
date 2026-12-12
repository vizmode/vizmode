-- In a PersonDomain: the last entry of its ledger the directory's
-- audit log holds (src/audit/audit.ts), so it tells only what follows.
-- One row, once anything was told.
CREATE TABLE AuditTold (
  ledger TEXT PRIMARY KEY,
  seq INTEGER NOT NULL,
  hash TEXT NOT NULL
);
