-- "Narrate new beats": 1, as for everyone who never touched it, while
-- new beats are narrated as they are committed; 0 once the person turns
-- it off, when they show captions and spend no voice minutes until the
-- person narrates a story by hand.
ALTER TABLE CreditAccount ADD COLUMN narrateNew INTEGER NOT NULL DEFAULT 1;
