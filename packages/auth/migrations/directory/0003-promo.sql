-- Every promo code the maintainer made, for listing them; each code's
-- own object keeps the rest (src/promo/).
CREATE TABLE PromoListing (
  code TEXT PRIMARY KEY,
  createdAt INTEGER NOT NULL
);
