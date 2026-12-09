-- A refund or chargeback Stripe told of before the payment it is of
-- was credited here (its events arrive in any order, and a delivery
-- that failed is retried later): kept, and applied once, when the
-- payment is credited. `cents` is what was refunded in all, for a
-- refund, or what is disputed, for a chargeback.
CREATE TABLE PendingRefund (
  seq INTEGER PRIMARY KEY,
  personId TEXT NOT NULL,
  paymentIntent TEXT NOT NULL,
  kind TEXT NOT NULL,
  cents INTEGER NOT NULL,
  receivedAt INTEGER NOT NULL
);

CREATE INDEX PendingRefundByPayment ON PendingRefund (personId, paymentIntent);
