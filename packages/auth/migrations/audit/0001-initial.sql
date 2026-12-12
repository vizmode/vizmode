-- The billing audit trail, in the DirectoryDomain (src/audit/audit.ts).
--
-- The log: every ledger entry told, in the order told, and every
-- ledger closed, each row linked to the one before by its hash. An
-- entry is kept whole, under its ledger's pseudonym, so the log can
-- check its hash and reconcile it; nothing in it names a person.
-- Append-only: no row is ever changed or deleted.
CREATE TABLE AuditLog (
  n INTEGER PRIMARY KEY,
  toldAt INTEGER NOT NULL,
  event TEXT NOT NULL,
  ledger TEXT NOT NULL,
  seq INTEGER NOT NULL,
  at INTEGER NOT NULL,
  kind TEXT NOT NULL,
  pot TEXT NOT NULL,
  month TEXT NOT NULL,
  chars INTEGER NOT NULL,
  cents INTEGER,
  paymentIntent TEXT,
  note TEXT,
  lot TEXT,
  expiresAt INTEGER,
  prevHash TEXT NOT NULL,
  hash TEXT NOT NULL,
  logPrev TEXT NOT NULL,
  logHash TEXT NOT NULL
);

-- One row per entry of a ledger, however many times it is told.
CREATE UNIQUE INDEX AuditLogEntry ON AuditLog (ledger, seq)
  WHERE event = 'entry';
CREATE INDEX AuditLogByIntent ON AuditLog (paymentIntent)
  WHERE paymentIntent IS NOT NULL;
CREATE INDEX AuditLogByAt ON AuditLog (at);

-- What each part of the daily run last did, by day: the anchor, and
-- reconciliation with Stripe and with ElevenLabs.
CREATE TABLE AuditRun (
  day TEXT NOT NULL,
  part TEXT NOT NULL,
  at INTEGER NOT NULL,
  state TEXT NOT NULL,
  detail TEXT NOT NULL,
  PRIMARY KEY (day, part)
);

-- What did not agree, for the maintainer: recorded, never acted on.
CREATE TABLE AuditDiscrepancy (
  id INTEGER PRIMARY KEY,
  foundAt INTEGER NOT NULL,
  source TEXT NOT NULL,
  day TEXT,
  subject TEXT,
  detail TEXT NOT NULL
);

-- One finding per day, source, subject and detail: a run repeated
-- records nothing twice.
CREATE UNIQUE INDEX AuditDiscrepancyOnce
  ON AuditDiscrepancy (source, ifnull(day, ''), ifnull(subject, ''), detail);
