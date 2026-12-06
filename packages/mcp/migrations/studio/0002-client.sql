-- The name a conversation's client gave when it began, which a 2025
-- client says only then, so that feedback filed later in the
-- conversation can say where it came from.
ALTER TABLE Conversation ADD COLUMN client TEXT;
