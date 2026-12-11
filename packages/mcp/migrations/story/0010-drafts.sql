-- A story's drafts (#209): beats checked and kept under an id, which the
-- user does not see and scene_beat's "commit" publishes (core's Draft,
-- as JSON), a row each, oldest first. They take the held checks' table.
-- Its rows go: a check's id names nothing now that "checked" is gone,
-- and a held check's beat leaned on components the story kept apart,
-- which a draft holds itself.
ALTER TABLE HeldCheck RENAME TO Draft;
ALTER TABLE Draft RENAME COLUMN checked TO draft;
DELETE FROM Draft;

-- What was pending is what scene_new carried in, or what a check left,
-- and the next beat took either way: carried, by name, from now on.
ALTER TABLE Pending RENAME TO Carried;
