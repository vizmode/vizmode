-- Posters are drawn twice now, dark and light, for the page's theme.
-- A poster drawn before had only its dark picture, so each counts one
-- change against it, and the next look draws both. Its stamp, which
-- now covers both pictures, will differ, so the drawing is not skipped.
UPDATE Poster SET stale = stale + 1 WHERE stamp IS NOT NULL;
