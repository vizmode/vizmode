/**
 * A signed-in browser, on one origin: the issuer's own, where sign-in
 * and consent happen, or a viewer's, which sign-in hands it to. Each is
 * a cookie holding `<personId>.<secret>`; the person's object keeps
 * only the digest of it, so its storage alone signs no one in.
 *
 * A work account's session is the same cookie on the issuer's origin,
 * opened by a sign-in link (SiteLinkDef) rather than by a provider, and
 * shorter (WORK_SESSION_MS). It is told apart by its person, whose
 * provider is an assertion's (person.ts's isWork), so a session carries
 * no kind of its own.
 */

interface SessionRef {
  /** The digest of the whole token (crypto.ts). */
  readonly tokenHash: string;
}

interface SessionDef extends SessionRef {
  readonly personId: string;
  /** The origin whose cookie it is; a session is valid only there. */
  readonly audience: string;
  readonly expiresAt: number;
}

interface SessionVal extends SessionDef {
  readonly createdAt: number;
}

/** A session as made: the token goes in a cookie and is never kept. */
interface SessionIssued {
  readonly token: string;
  readonly personId: string;
  readonly expiresAt: number;
}

interface HandoffDef {
  readonly codeHash: string;
  readonly personId: string;
  /** The origin the code was issued for; only it can redeem it. */
  readonly audience: string;
  /** S256 of a verifier only the browser that asked holds. */
  readonly challenge: string;
  readonly expiresAt: number;
}

/**
 * A sign-in link, for a work account: an account auto-connect made,
 * which no browser can sign in to with Google or GitHub. Its in-chat
 * view asks for one (vizmode-mcp's scene_view_site_link), and it opens
 * one session on the issuer's origin, which the site reads. Kept as the
 * digest of its code, which carries the person's id as a prefix.
 */
interface SiteLinkDef {
  readonly codeHash: string;
  readonly personId: string;
  /** The site's path it opens, fixed when it is made (destinationPath). */
  readonly destination: string;
  /**
   * When an assertion last vouched for the person, as the link was
   * made: the session it opens ends WORK_SESSION_MS after.
   */
  readonly vouchedAt: number;
  readonly createdAt: number;
  readonly expiresAt: number;
}

interface SiteLinkVal extends SiteLinkDef {
  /** When it was spent, opening a session; null until then. */
  readonly redeemedAt: number | null;
  /** The digest of the session it opened, which a second use ends. */
  readonly sessionHash: string | null;
}

/** Where a sign-in link may lead on the site, and nowhere else. */
type Destination =
  | {
      readonly kind: "story";
      readonly storyId: string;
      /** What its page opens on: its Share sheet, unless "narrate". */
      readonly then?: "narrate";
    }
  | { readonly kind: "mine" }
  | { readonly kind: "account" };

/** A story's id, as vizmode-mcp names them. */
const STORY_ID = /^[\w-]{1,64}$/;

/**
 * The site's path a destination opens: a story's own address, which
 * leads to its page with its Share sheet open (or its Narrate choice),
 * My stories, or Account.
 * Null for anything else, so a link can lead nowhere a caller chose.
 */
function destinationPath(d: unknown): string | null {
  if (typeof d !== "object" || d === null) {
    return null;
  }
  const { kind, storyId, then } = d as {
    kind?: unknown;
    storyId?: unknown;
    then?: unknown;
  };
  if (kind === "story") {
    return typeof storyId === "string" &&
      STORY_ID.test(storyId) &&
      (then === undefined || then === "narrate")
      ? `/mine/${storyId}?${then === "narrate" ? "narrate" : "share"}`
      : null;
  }
  return kind === "mine" ? "/mine" : kind === "account" ? "/account" : null;
}

/** How long a signed-in browser stays signed in, on any origin. */
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * How long a work account's session lasts on the site: 8 hours after
 * the assertion that last vouched for them when their link was made,
 * never longer, and renewed only by a new link from Claude. A member
 * their organization removed keeps the site for at most this long.
 */
const WORK_SESSION_MS = 8 * 60 * 60 * 1000;

/**
 * How recently an assertion must have vouched for a work account for
 * its view to get a sign-in link: within an access token's hour
 * (oauth.ts's accessTokenTTL), and a minute's skew. The view asks with
 * the token Claude holds for the member, which only an assertion in
 * that hour could have issued, so an account no assertion vouched for
 * lately gets none, whoever asks.
 */
const VOUCHED_WITHIN_MS = 61 * 60 * 1000;

/** How long a sign-in link works: Claude's link modal and a browser starting. */
const SITE_LINK_TTL_MS = 5 * 60 * 1000;

/** The most sign-in links one person's view may ask for in an hour. */
const SITE_LINKS_PER_HOUR = 30;

/** How long a handoff code works: one redirect's worth. */
const HANDOFF_TTL_MS = 60 * 1000;

/** The person a token or code names, before their object is asked. */
function personOf(token: string): string | undefined {
  const m = /^([0-9a-f]{32})\.[A-Za-z0-9_-]{43}$/.exec(token);
  return m?.[1];
}

export {
  SESSION_TTL_MS,
  WORK_SESSION_MS,
  VOUCHED_WITHIN_MS,
  SITE_LINK_TTL_MS,
  SITE_LINKS_PER_HOUR,
  HANDOFF_TTL_MS,
  personOf,
  destinationPath,
};

export type {
  SessionRef as Ref,
  SessionDef as Def,
  SessionVal as Val,
  SessionIssued as Issued,
  HandoffDef,
  SiteLinkDef,
  SiteLinkVal,
  Destination,
};
