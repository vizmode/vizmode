-- The assets an explainer holds: every content key it stored in R2 or
-- its record names (narration audio, pictures). R2 is keyed by content
-- and shared across explainers, so an asset is served through an
-- explainer only if its key is here (#77). Keys are only added: a key
-- that was once the explainer's stays fetchable through it.
CREATE TABLE Asset (
  storyId TEXT NOT NULL,
  key TEXT NOT NULL,
  PRIMARY KEY (storyId, key)
);

-- What the record already names, for an explainer made before this.
INSERT OR IGNORE INTO Asset (storyId, key)
SELECT Beat.storyId, json_extract(line.value, '$.audio')
FROM Beat, json_each(Beat.entry, '$.lines') AS line
WHERE json_extract(line.value, '$.audio') IS NOT NULL;

INSERT OR IGNORE INTO Asset (storyId, key)
SELECT Beat.storyId, json_extract(image.value, '$.key')
FROM Beat, json_each(Beat.entry, '$.images') AS image
WHERE json_extract(image.value, '$.key') IS NOT NULL;

INSERT OR IGNORE INTO Asset (storyId, key)
SELECT storyId, json_extract(entry, '$.key')
FROM Image
WHERE json_extract(entry, '$.key') IS NOT NULL;
