-- How many messages the story has sent its viewers' sockets (#210),
-- one row. Each message carries its number, and the state a viewer
-- reads says the count it holds, so a viewer drops a message its state
-- holds already and catches up when it finds it missed one. Kept here,
-- not in memory, so the count goes on from where it was after the
-- object leaves memory with its sockets open, and wakes.
CREATE TABLE ViewerSeq (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  seq INTEGER NOT NULL
);
