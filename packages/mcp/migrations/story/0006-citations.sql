-- How a story's citations read where they say nothing of how sure
-- they are, one of core's confidences or null for "reported"; and
-- whether the story closes on a card of its sources, 1 or null.
ALTER TABLE Story ADD COLUMN confidence TEXT;
ALTER TABLE Story ADD COLUMN sourcesCard INTEGER;
