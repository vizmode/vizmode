-- The subject a Claude issuer's latest assertion named for the person,
-- kept for diagnosis only: their account is keyed by issuer and email,
-- as Claude's docs ask, since that subject is opaque. Null for anyone
-- else.
ALTER TABLE Person ADD COLUMN assertedSubject TEXT;
