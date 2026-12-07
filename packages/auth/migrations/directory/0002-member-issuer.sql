-- An issuer's members, a page at a time, for its proven admin's list
-- and for ending their sessions when the issuer is blocked.
CREATE INDEX MemberByIssuer ON Member (issuer, personId);
