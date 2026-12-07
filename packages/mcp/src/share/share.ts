/**
 * A share link: a story anyone holding its id may play, by that id
 * alone. The id is the only secret, so it is made to be unguessable
 * (newShareId), and it is never derived from the story's own name.
 */

interface ShareRef {
  readonly shareId: string;
}

interface ShareDef extends ShareRef {
  readonly storyId: string;
  /** The studio whose story it is, which alone may unshare it. */
  readonly studioId: string;
}

interface ShareVal extends ShareDef {
  readonly sharedAt: number;
}

/** A share id: 128 random bits, base64url, 22 characters. */
export function newShareId(): string {
  return randomId(16);
}

/** `bytes` random bytes, as base64url without padding. */
export function randomId(bytes: number): string {
  const raw = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...raw))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

/**
 * Whether a string could be a share or gallery id at all, checked
 * before any lookup: the site's own test (embed.ts's isShareId).
 */
export function isPublicId(id: string): boolean {
  return /^[\w-]{1,64}$/.test(id);
}

export type { ShareRef as Ref, ShareDef as Def, ShareVal as Val };
