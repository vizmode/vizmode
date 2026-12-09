-- A top-up's charge Stripe answered as still processing (a bank debit
-- can take days): 1 until its webhook says it succeeded or failed.
-- While it is, no other top-up starts, so charges never pile up past
-- the person's monthly ceiling before any of them is credited.
ALTER TABLE CreditAccount ADD COLUMN topUpProcessing INTEGER NOT NULL DEFAULT 0;
