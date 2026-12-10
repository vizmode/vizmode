/**
 * Reading what is public, and a person's own standing, from the read
 * model in global D1 (mirror.ts): every visitor's read of the site, a
 * story's page, its parts, the gallery and its search, profiles,
 * series, oEmbed and embeds, and the owner's lists, reach D1 and R2
 * here and never a Durable Object. Its functions take a ReadEnv, which
 * has no Durable Object's binding, so the compiler holds them to it.
 *
 * Consistency: every read opens a D1 session at the primary
 * ("first-primary"), and so sees every change its writer committed and
 * mirrored before. The PublicDomain mirrors each change before it
 * answers the person who made it, so their next page shows it (read
 * your writes), and a change that takes something out of view is in D1
 * before it is in the writer (mirror.ts), so no read after it shows
 * what it took away. Replicas are not read: a replica a moment behind
 * would refill the edge's cache with what a purge had just taken out,
 * and the edge (purge/) is what keeps reads near the visitor.
 */

import type { CategoryId } from "@vizmode/core/categories";
import type { Byline, GalleryStory, Tally, Vote } from "@vizmode/site/contract";
import type { HeldHandle } from "@vizmode/site/contract";
import type { Env } from "../cloudflare.ts";
import type { Standing } from "../publication/publication-ops.ts";
import type * as SeriesPage from "../series-page/series-page.ts";
import type * as Share from "../share/share.ts";

/**
 * What a read may use: the read model, R2, and the isolates that draw a
 * share card. No Durable Object's binding is here, so no read reaches
 * one.
 */
export type ReadEnv = Pick<
  Env,
  "reads" | "media" | "LOADER" | "VIZMODE_APP_ORIGIN"
>;

/** The read model as one request reads it: a session at the primary. */
export type Db = Pick<D1DatabaseSession, "prepare" | "batch">;

/** A story's page, as its id finds it, for the caller to decide who may see it. */
export interface Page {
  readonly page: string;
  readonly storyId: string;
  readonly studioId: string;
  /** Whether anyone with the link may watch it as it stands. */
  readonly shared: boolean;
  /** Its gallery id while it is published: then anyone may watch that. */
  readonly galleryId: string | null;
  /** The revision review approved, while it is published. */
  readonly published: string | null;
  /** While it is shared, the snapshot visitors play, once one is kept. */
  readonly snapshot: {
    readonly revision: string;
    readonly about: Share.About;
  } | null;
  /** Who shared it, by handle, as anyone but its owner is told. */
  readonly by: Byline | null;
  /** The vote of the person asking, if they named themselves; else null. */
  readonly vote: Vote | null;
}

/** What a person's list needs of each story: its page, link and submission. */
export interface Status {
  readonly storyId: string;
  /** The story's page's id. */
  readonly page: string;
  readonly share: {
    readonly shareId: string;
    readonly sharedAt: string;
  } | null;
  readonly publication: Standing | null;
  /** Its votes and views, which its owner alone is shown. */
  readonly tally: Tally;
}

/** What the account page shows of a person's handles (the contract's Account). */
export interface Handles {
  readonly handle: string;
  readonly claimedAt: string;
  readonly previous: readonly HeldHandle[];
  /** Whether their public page exists: a story of theirs is in the gallery. */
  readonly profile: boolean;
}

/** A series' page as its owner and review know it, with its submission. */
export interface SeriesOwned {
  readonly page: string;
  readonly studioId: string;
  readonly seriesId: string;
  readonly shared: boolean;
  readonly createdAt: number;
  /** Its words as its studio last told them, while shared or submitted. */
  readonly live: SeriesPage.Live | null;
  readonly submission: SeriesPage.SubmissionVal | null;
}

/** A story of a series, as anyone but its owner may see it. */
export interface SeenMember {
  readonly storyId: string;
  /** Its page's id: /story/<page>. */
  readonly page: string;
  /** Its gallery card while it is published; null for one shared by link alone. */
  readonly card: GalleryStory | null;
  /** For one shared by link alone, its snapshot's words; null otherwise. */
  readonly about: Share.About | null;
  /** For one shared by link alone, its snapshot's revision; null otherwise. */
  readonly revision: string | null;
}

/**
 * A series as anyone but its owner may see it: its words, its maker by
 * handle, and the stories they may see, in order.
 */
export interface SeriesSeen {
  readonly seeing: SeriesPage.Seeing;
  readonly page: string;
  readonly studioId: string;
  readonly title: string;
  readonly description: string | null;
  readonly category: CategoryId | null;
  readonly coverStoryId: string | null;
  readonly by: Byline | null;
  readonly members: readonly SeenMember[];
}

/** A published story's revision and where it is, as its parts are read. */
export interface Snapshot {
  readonly storyId: string;
  readonly revision: string;
  readonly category: CategoryId;
  readonly license: GalleryStory["license"];
}
