-- Minutes a promo code gave (src/redemption/): an entry of kind
-- 'promo', once per use, its lot the use. Those that never expire are
-- in bought minutes' pot; those that do are in the 'promo' pot, spent
-- from by entries naming the same lot, and counted only until the lot
-- expires.
ALTER TABLE CreditEntry ADD COLUMN lot TEXT;
ALTER TABLE CreditEntry ADD COLUMN expiresAt INTEGER;

CREATE UNIQUE INDEX CreditPromoOnce ON CreditEntry (personId, lot)
  WHERE kind = 'promo';
CREATE INDEX CreditEntryByLot ON CreditEntry (personId, lot)
  WHERE pot = 'promo';
