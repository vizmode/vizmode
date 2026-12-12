-- How much of each explainer is narrated: its lines, and of them those
-- with narration, which its owner's page says ("9 of 12 lines
-- narrated", "Captions only"). Null until the story next tells its
-- studio, for those listed before; the page then says what `voiced`
-- does.
ALTER TABLE Explainer ADD COLUMN lines INTEGER;
ALTER TABLE Explainer ADD COLUMN narrated INTEGER;
