/**
 * The read model's mirror: how the PublicDomain, the only writer of
 * what is public, keeps the global D1 the site reads (reads/) in step
 * with its own rows, and the edge's caches of the site's pages with
 * both (purge/).
 *
 * Every row the PublicDomain changes in a mirrored table marks its
 * entity dirty in an outbox, by triggers in the same transaction as the
 * change (mirror-sql.ts), so no write path can forget to: a story, its
 * counts, a vote, a series, a handle, a ranking snapshot, or a story
 * to be told whether it is shared. After each committed change the
 * PublicDomain drains the outbox (mirror-ops.ts): each dirty entity is
 * read whole from its own rows and written whole to D1, in one batch,
 * and only then is its mark cleared, and only if nothing marked it
 * again meanwhile. A batch that fails is tried again by the alarm,
 * backing off, until it lands; the read model is never left behind for
 * good.
 *
 * A change that takes something out of public view (unsharing,
 * unpublishing, deleting) is written to D1 first, before the
 * PublicDomain commits it (a Revocation), and the edge purged, so the
 * read model never shows more than the writer allows, even for the
 * moment a mirror is late or failing. A revocation that can't be
 * written refuses the change, which the person makes again.
 */

/** An entity of the read model, as the outbox names it. */
export type Key =
  | { readonly kind: "story"; readonly storyId: string }
  | { readonly kind: "count"; readonly storyId: string }
  | {
      readonly kind: "vote";
      readonly storyId: string;
      readonly personId: string;
    }
  | { readonly kind: "series"; readonly pageId: string }
  | { readonly kind: "handle"; readonly handle: string }
  | { readonly kind: "rank"; readonly snapshot: number }
  | { readonly kind: "tell"; readonly storyId: string };

/** A key as the outbox stores it: `story:<id>`, `vote:<story>:<person>`. */
export function keyText(key: Key): string {
  switch (key.kind) {
    case "story":
    case "count":
    case "tell":
      return `${key.kind}:${key.storyId}`;
    case "vote":
      return `vote:${key.storyId}:${key.personId}`;
    case "series":
      return `series:${key.pageId}`;
    case "handle":
      return `handle:${key.handle}`;
    case "rank":
      return `rank:${key.snapshot}`;
  }
}

/** A stored key, read back; undefined for one of no known kind. */
export function keyOf(text: string): Key | undefined {
  const at = text.indexOf(":");
  const kind = text.slice(0, at);
  const rest = text.slice(at + 1);
  switch (kind) {
    case "story":
    case "count":
    case "tell":
      return { kind, storyId: rest };
    case "vote": {
      const split = rest.lastIndexOf(":");
      return split < 0
        ? undefined
        : {
            kind,
            storyId: rest.slice(0, split),
            personId: rest.slice(split + 1),
          };
    }
    case "series":
      return { kind, pageId: rest };
    case "handle":
      return { kind, handle: rest };
    case "rank": {
      const snapshot = Number(rest);
      return Number.isInteger(snapshot) ? { kind, snapshot } : undefined;
    }
    default:
      return undefined;
  }
}

/**
 * What is taken out of public view before the PublicDomain commits it:
 * a story unshared, unpublished or deleted; a series unshared, taken
 * out of the gallery or deleted; or everything of a studio whose
 * account is being deleted.
 */
export type Revocation =
  | {
      readonly kind: "story";
      readonly storyId: string;
      readonly what: "unshare" | "unpublish" | "forget";
    }
  | {
      readonly kind: "series";
      readonly pageId: string;
      readonly what: "unshare" | "withdraw" | "forget";
    }
  | { readonly kind: "studio"; readonly studioId: string };

/**
 * The edge cache's tags (purge/), each naming what a cached page shows:
 *
 * - `p:<page>`: a story's page and every part of it (its revisions'
 *   content, posters, card and assets, its embed and oEmbed);
 * - `s:<page>`: a series' page and card, and the panel each of its
 *   stories' pages shows;
 * - `h:<handle>`: a person's public page, and the byline of their
 *   stories' pages;
 * - `lists`: every page that lists stories: the gallery, its search,
 *   gallery.json, and profiles.
 *
 * Tags name only ids that are public already: never a story's own id
 * or a person's.
 */
export const LISTS = "lists";

export function pageTag(page: string): string {
  return `p:${page}`;
}

export function seriesTag(page: string): string {
  return `s:${page}`;
}

export function handleTag(handle: string): string {
  return `h:${handle}`;
}
