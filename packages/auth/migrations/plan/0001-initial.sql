-- A person's plan: what billing last said of their subscription, and
-- what the maintainer granted. Entitlement is read from this row alone
-- (plan.ts), and only verified webhooks and the maintainer write it.
CREATE TABLE Plan (
  personId TEXT PRIMARY KEY,
  customerId TEXT,
  subscriptionId TEXT,
  status TEXT,
  priceId TEXT,
  currentPeriodEnd INTEGER,
  cancelAtPeriodEnd INTEGER NOT NULL DEFAULT 0,
  subscriptionEventAt INTEGER,
  paymentFailedAt INTEGER,
  grantedPlan TEXT,
  grantNote TEXT,
  updatedAt INTEGER NOT NULL
);
