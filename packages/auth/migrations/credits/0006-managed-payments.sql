-- Billing under Stripe's Managed Payments (notebooks/costs.md,
-- 2026-12-12): nothing is ever charged without the person there, so
-- auto top-up goes, with the card it kept, its settings, its numbered
-- attempts and its notices. Billing was never on in production, so no
-- row holds a card, and no entry was an auto top-up's.
ALTER TABLE CreditAccount DROP COLUMN paymentMethod;
ALTER TABLE CreditAccount DROP COLUMN autoTopUp;
ALTER TABLE CreditAccount DROP COLUMN autoPack;
ALTER TABLE CreditAccount DROP COLUMN autoCeilingCents;
ALTER TABLE CreditAccount DROP COLUMN topUpAttempt;
ALTER TABLE CreditAccount DROP COLUMN topUpStartedAt;
ALTER TABLE CreditAccount DROP COLUMN topUpProcessing;
ALTER TABLE CreditAccount DROP COLUMN notice;
ALTER TABLE CreditAccount DROP COLUMN noticeAt;
ALTER TABLE CreditEntry DROP COLUMN auto;

-- The idempotency key the person's Stripe customer is made under:
-- random, never a personal identifier, kept until a customer is
-- linked, and made afresh after an hour or once the account forgets
-- its billing, so a customer deleted with an account is never the one
-- an account made again gets.
ALTER TABLE CreditAccount ADD COLUMN customerKey TEXT;
ALTER TABLE CreditAccount ADD COLUMN customerKeyAt INTEGER;

-- What an early fraud warning refunded of a payment, once: the share
-- of it left unspent when the warning came, the random key the refund
-- is asked under, and, once Stripe answered, the refund's id.
CREATE TABLE FraudRefund (
  personId TEXT NOT NULL,
  paymentIntent TEXT NOT NULL,
  cents INTEGER NOT NULL,
  idempotencyKey TEXT NOT NULL,
  createdAt INTEGER NOT NULL,
  refundId TEXT,
  doneAt INTEGER,
  PRIMARY KEY (personId, paymentIntent)
);
