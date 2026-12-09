-- A maintainer's decline that judged nothing of the story's content, as
-- when a duplicate is taken out for its replacement: kept beside the
-- agent's verdicts, and left out of their agreement (verdict-ops.ts's
-- status), since it says nothing about whether the agent judged right.
ALTER TABLE Verdict ADD COLUMN withdrawn INTEGER NOT NULL DEFAULT 0;
