/**
 * A story's page, and whether it is shared: the one id the site's
 * canonical page (/story/<id>) and its embeds are known by. The id is
 * made for a story once, the first time its page is asked for, and
 * kept for good, so sharing is a switch on the same address, as with a
 * document anyone with the link can open. Shared, anyone holding the
 * id may play the story by that id alone; not shared, it names nothing
 * to anyone but the story's owner. The id is the only secret, so it is
 * made to be unguessable (newShareId), and it is never derived from
 * the story's own name, which its author's assistant shows and which
 * holds only 32 random bits.
 */

import type { CategoryId } from "@vizmode/core/categories";
import type { ForkOrigin } from "@vizmode/core/hosted";
import type { Audience } from "@vizmode/scene/fold";
import type * as Publication from "../publication/publication.ts";

interface ShareRef {
  readonly shareId: string;
}

interface ShareDef extends ShareRef {
  readonly storyId: string;
  /** The studio whose story it is, which alone may share or unshare it. */
  readonly studioId: string;
}

interface ShareVal extends ShareDef {
  /** When it was last shared, or when its page was made if never. */
  readonly sharedAt: number;
  /** Whether anyone holding the id may watch the story. */
  readonly shared: boolean;
  /**
   * While it is shared, the snapshot visitors play (shared/ in R2,
   * kept by its StoryDomain as it changes): its digest, and what its
   * page shows besides. Null until the first is kept.
   */
  readonly revision: string | null;
  readonly about: SharedAbout | null;
}

/**
 * What a shared story's page, card and series show besides the story,
 * as its snapshot was kept: what its story's About says (story-ops.ts,
 * only what its own exported page says too), its shelf, how long it
 * plays, and its poster's stamp, which its card is drawn from.
 */
export interface SharedAbout {
  readonly title: string | null;
  readonly description: string | null;
  readonly audience: Audience;
  readonly sources: readonly Publication.Source[];
  /** What a copy credits of its original; never the link it was copied by. */
  readonly forkedFrom: Omit<ForkOrigin, "share"> | null;
  readonly category: CategoryId | null;
  readonly durationSeconds: number;
  readonly poster: string | null;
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
export type { SharedAbout as About };
