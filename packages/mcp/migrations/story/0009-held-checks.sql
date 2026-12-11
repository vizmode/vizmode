-- The checks a story holds, oldest first, which scene_beat's "checked"
-- commits by id (core's CheckedBeat, as JSON), a row each: several are
-- held (#185), and each beat may be as large as a call. The latest
-- check, held alone before, comes along as the first; the session gives
-- it an id as it opens.
CREATE TABLE HeldCheck (
  storyId TEXT NOT NULL,
  position INTEGER NOT NULL,
  checked TEXT NOT NULL,
  PRIMARY KEY (storyId, position)
);

INSERT INTO HeldCheck (storyId, position, checked)
SELECT storyId, 0, checked FROM Checked;

DROP TABLE Checked;
