-- A person's voice minutes (src/credits/credits.ts): their billing and
-- auto top-up, and the ledger every change to their minutes is
-- appended to. Runs after the plan aspect's first migration, so the
-- Plan table exists here, empty for anyone new, and its rows are
-- carried over; the plan aspect's second migration then drops it.
CREATE TABLE CreditAccount (
  personId TEXT PRIMARY KEY,
  customerId TEXT,
  paymentMethod TEXT,
  autoTopUp INTEGER NOT NULL DEFAULT 0,
  autoPack TEXT,
  autoCeilingCents INTEGER,
  topUpAttempt INTEGER NOT NULL DEFAULT 0,
  topUpStartedAt INTEGER,
  notice TEXT,
  noticeAt INTEGER,
  updatedAt INTEGER NOT NULL
);

-- Append-only: an entry is never changed once written. `chars` is
-- signed: a grant or purchase adds, a spend or refund takes. Free
-- entries count only in their month; bought ones never expire.
CREATE TABLE CreditEntry (
  seq INTEGER PRIMARY KEY,
  personId TEXT NOT NULL,
  at INTEGER NOT NULL,
  kind TEXT NOT NULL,
  pot TEXT NOT NULL,
  month TEXT NOT NULL,
  chars INTEGER NOT NULL,
  cents INTEGER,
  paymentIntent TEXT,
  auto INTEGER NOT NULL DEFAULT 0,
  note TEXT
);

CREATE INDEX CreditEntryByPot ON CreditEntry (personId, pot, month);

-- One purchase per payment, however many events say it was paid.
CREATE UNIQUE INDEX CreditPurchaseOnce ON CreditEntry (personId, paymentIntent)
  WHERE kind = 'purchase';

-- One free grant per month.
CREATE UNIQUE INDEX CreditFreeGrantOnce ON CreditEntry (personId, month)
  WHERE kind = 'grant' AND pot = 'free';

-- The plan's Stripe customer carries over, so deleting the account
-- still deletes it. A subscription never ran in production (billing
-- was off); any status is dropped with the plan.
INSERT INTO CreditAccount (personId, customerId, updatedAt)
  SELECT personId, customerId, updatedAt FROM Plan;

-- A paid plan the maintainer granted by hand becomes the characters
-- its fair-use ceiling held for a month (150,000, about 174 minutes),
-- as bought minutes, which never expire.
INSERT INTO CreditEntry (personId, at, kind, pot, month, chars, note)
  SELECT personId, updatedAt, 'grant', 'bought',
    strftime('%Y-%m', updatedAt / 1000, 'unixepoch'), 150000,
    'carried over from a paid plan VizMode granted'
  FROM Plan WHERE grantedPlan = 'paid';
