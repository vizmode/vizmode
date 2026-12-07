-- Which of a story's title and description its person set, which the
-- model never changes afterward: a JSON array of "title" and
-- "description", or null for neither.
ALTER TABLE Story ADD COLUMN named TEXT;
