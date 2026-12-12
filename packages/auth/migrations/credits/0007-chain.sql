-- The ledger's hash chain (src/credits/credits-chain.ts, #183): each
-- entry's link to the one before it, and its own hash. The migration's
-- step in code (CreditsSql.sealChain) then hashes every entry already
-- here, in the order of their numbers, in the same run, so no entry is
-- left without them.
ALTER TABLE CreditEntry ADD COLUMN prevHash TEXT;
ALTER TABLE CreditEntry ADD COLUMN hash TEXT;
