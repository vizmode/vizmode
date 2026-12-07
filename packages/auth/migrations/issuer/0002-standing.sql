-- What the maintainer has done about an issuer beyond registering it,
-- for any issuer, Claude's included, which are never registered: at
-- most one row, in the issuer's own object.
--
-- - blockedAt: its assertions are refused, and its members' sessions
--   on the site were ended, from then on.
-- - proofCode, proofContact, proofIssuedAt: a one-time code the
--   maintainer gave whoever asked to administer the organization's
--   connection, to enter as the Tenant ID in Claude's auto-connect
--   setup, and whom it was given to.
-- - provenAt: when an assertion of the issuer's first carried that code
--   as its aud_tenant, which only someone who can edit the setup can
--   cause.
CREATE TABLE Standing (
  issuer TEXT PRIMARY KEY,
  blockedAt INTEGER,
  proofCode TEXT,
  proofContact TEXT,
  proofIssuedAt INTEGER,
  provenAt INTEGER
);
