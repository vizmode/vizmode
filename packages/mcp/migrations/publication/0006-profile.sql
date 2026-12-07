-- A person's public page (/@handle) lists their published stories,
-- newest published first, a page at a time: read along this.
CREATE INDEX PublicationByStudio ON Publication (studioId, publishedSeq)
  WHERE publishedSeq IS NOT NULL;
