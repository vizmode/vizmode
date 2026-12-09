-- A promo code's own object (src/promo/promo.ts): its definition, one
-- row, and every use of it. A use is reserved before it is given, so
-- concurrent redemptions count against the limit at once; it is then
-- committed, or released and no longer counted.
CREATE TABLE PromoCode (
  code TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  amount INTEGER NOT NULL,
  maxUses INTEGER NOT NULL,
  maxPerAccount INTEGER NOT NULL,
  startsAt INTEGER,
  endsAt INTEGER,
  work INTEGER NOT NULL DEFAULT 0,
  note TEXT,
  minutesExpireDays INTEGER,
  paused INTEGER NOT NULL DEFAULT 0,
  createdAt INTEGER NOT NULL,
  updatedAt INTEGER NOT NULL
);

CREATE TABLE PromoUse (
  useId TEXT PRIMARY KEY,
  personId TEXT NOT NULL,
  purpose TEXT NOT NULL,
  state TEXT NOT NULL,
  reservedAt INTEGER NOT NULL,
  holdUntil INTEGER NOT NULL,
  decidedAt INTEGER
);

CREATE INDEX PromoUseByPerson ON PromoUse (personId, state);
CREATE INDEX PromoUseUndecided ON PromoUse (state, holdUntil);
