-- A person's studio: their viewer settings, their explainers, and the
-- explainer each of their MCP conversations is working on.
CREATE TABLE Studio (
  studioId TEXT PRIMARY KEY,
  createdAt INTEGER NOT NULL,
  captionsOn INTEGER,
  muted INTEGER
);

CREATE TABLE Explainer (
  studioId TEXT NOT NULL,
  storyId TEXT NOT NULL,
  title TEXT,
  beats INTEGER NOT NULL DEFAULT 0,
  createdAt INTEGER NOT NULL,
  updatedAt INTEGER NOT NULL,
  PRIMARY KEY (studioId, storyId)
);

CREATE TABLE Conversation (
  studioId TEXT NOT NULL,
  conversationId TEXT NOT NULL,
  storyId TEXT NOT NULL,
  views INTEGER NOT NULL DEFAULT 0,
  createdAt INTEGER NOT NULL,
  updatedAt INTEGER NOT NULL,
  PRIMARY KEY (studioId, conversationId)
);
