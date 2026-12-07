-- Every Stripe event applied to this person, by id, so that a
-- redelivery changes nothing twice.
CREATE TABLE StripeEvent (
  personId TEXT NOT NULL,
  eventId TEXT NOT NULL,
  type TEXT NOT NULL,
  created INTEGER NOT NULL,
  receivedAt INTEGER NOT NULL,
  PRIMARY KEY (personId, eventId)
);
