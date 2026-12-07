-- The rest of what a beat's "story" sets, which the record kept only
-- in memory until now, so that an object that left memory lost it: the
-- lexicon, the sources, the audience, and the category with who chose
-- it, each as core's record has it, as JSON where it is not a string.
ALTER TABLE Story ADD COLUMN pronounce TEXT;
ALTER TABLE Story ADD COLUMN sources TEXT;
ALTER TABLE Story ADD COLUMN audience TEXT;
ALTER TABLE Story ADD COLUMN category TEXT;
