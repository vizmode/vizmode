-- A person's uses of promo codes (src/redemption/redemption.ts), as
-- their own object decides them: pending while the code's object holds
-- a use for it, then committed (minutes granted, or a discounted pack
-- paid for) or released. Each leaves pending once, so the person's
-- object is where a use is decided.
CREATE TABLE PromoRedemption (
  personId TEXT NOT NULL,
  useId TEXT NOT NULL,
  code TEXT NOT NULL,
  purpose TEXT NOT NULL,
  state TEXT NOT NULL,
  -- The page's own name for the attempt, so one sent again after its
  -- answer was lost is answered again rather than redeemed twice.
  attempt TEXT,
  why TEXT,
  startedAt INTEGER NOT NULL,
  decidedAt INTEGER,
  -- A checkout's: its Stripe session, when that ends, and its pack.
  session TEXT,
  sessionEndsAt INTEGER,
  pack TEXT,
  cents INTEGER,
  PRIMARY KEY (personId, useId)
);

CREATE INDEX PromoRedemptionByCode ON PromoRedemption (personId, code, state);
CREATE INDEX PromoRedemptionByAttempt ON PromoRedemption (personId, attempt);
