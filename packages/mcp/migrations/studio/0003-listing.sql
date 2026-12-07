-- What a person's list of their stories shows of each beyond its title
-- and length, as the story tells its studio when they change: its
-- description, audience, category (and whether the person chose it),
-- and whether every line has its voice. Null until the story next
-- changes, for those listed before.
ALTER TABLE Explainer ADD COLUMN description TEXT;
ALTER TABLE Explainer ADD COLUMN audience TEXT;
ALTER TABLE Explainer ADD COLUMN category TEXT;
ALTER TABLE Explainer ADD COLUMN categoryChosen INTEGER;
ALTER TABLE Explainer ADD COLUMN voiced INTEGER;
