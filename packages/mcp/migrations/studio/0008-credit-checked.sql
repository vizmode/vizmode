-- Whether the credit name was checked, once, against the handles the
-- person held. Until 2026-12-10 the Account page's credit row kept
-- showing the handle the page loaded with after the handle row changed
-- it, and saving the row then stored that old handle as a credit of
-- their own, which no longer followed the handle. A credit stored
-- before then (0 here) that is exactly a handle they hold or held is
-- the default again the first time it is read (StudioOps.followCredit);
-- one saved since (setCredit) is theirs, whatever it says.
ALTER TABLE Studio ADD COLUMN creditChecked INTEGER NOT NULL DEFAULT 1;
UPDATE Studio SET creditChecked = 0 WHERE credit IS NOT NULL;
