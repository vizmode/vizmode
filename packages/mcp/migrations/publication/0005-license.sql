-- Every published story carries a Creative Commons license (PLAN.md,
-- "Published stories carry a Creative Commons license"). The author
-- chooses it as they submit, with the name to credit them by:
--
-- - `license`, `licenseVersion`: Creative Commons' short code ('by',
--   'by-sa', 'by-nc', 'by-nc-sa', 'cc0') and its version ('4.0', or
--   '1.0' for CC0), one of the fixed set in core's licenses.ts;
-- - `credit`: the name the author asked to be credited by;
-- - `licensedAt`: when they confirmed it;
-- - `picturesAt`: when they said they have the right to publish the
--   pictures it shows from outside VizMode; null when it shows none;
-- - `origin`: for a fork, the story it was made from as the gallery
--   credits it, JSON {"title", "license"?: {"id", "version",
--   "credit"}}, kept as it was submitted, so the credit stays after the
--   original leaves the gallery, for as long as its license asks.
--
-- A row submitted before this has no license. The maintainer's curated
-- stories, the gallery's only stories so far, take CC BY 4.0, credited
-- to VizMode, as the user decided (2026-12-06). Any other studio's row
-- keeps none, and its author chooses one by submitting it again.
ALTER TABLE Publication ADD COLUMN license TEXT;
ALTER TABLE Publication ADD COLUMN licenseVersion TEXT;
ALTER TABLE Publication ADD COLUMN credit TEXT;
ALTER TABLE Publication ADD COLUMN licensedAt INTEGER;
ALTER TABLE Publication ADD COLUMN picturesAt INTEGER;
ALTER TABLE Publication ADD COLUMN origin TEXT;

UPDATE Publication
  SET license = 'by',
      licenseVersion = '4.0',
      credit = 'VizMode',
      licensedAt = coalesce(publishedAt, submittedAt)
  WHERE studioId = 'vizmode-curated' AND license IS NULL;
