-- The voice a story is told in, by VizMode's own key (core's voices.ts),
-- never a provider's id; null for the catalog's default, which every
-- story so far is told in.
ALTER TABLE Story ADD COLUMN voice TEXT;
