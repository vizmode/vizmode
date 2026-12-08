-- A work account's way onto the site (session-ops.ts's site links): a
-- code its in-chat view asked for, kept as its digest, that opens one
-- session on the issuer's origin. It works once, for 5 minutes; once
-- spent it names the session it opened, so a second use ends that
-- session. Kept for as long as that session could last, and for an hour
-- at least, which the hourly limit on new links counts over.
CREATE TABLE SiteLink (
  codeHash TEXT PRIMARY KEY,
  personId TEXT NOT NULL,
  -- The site's path it opens, fixed when it was made.
  destination TEXT NOT NULL,
  -- The latest assertion for the person when it was made: the session
  -- it opens ends 8 hours after this.
  vouchedAt INTEGER NOT NULL,
  createdAt INTEGER NOT NULL,
  expiresAt INTEGER NOT NULL,
  redeemedAt INTEGER,
  sessionHash TEXT
);
CREATE INDEX SiteLinkByCreated ON SiteLink (createdAt);
