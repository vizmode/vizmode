/**
 * What vizmode.ai asks of the stories behind it: the gallery, the
 * stories shared by link, and a signed-in person's own stories, with
 * the share and publish operations on them.
 *
 * The site holds no stories. In production, vizmode-mcp implements
 * `StoryService` on an RPC entrypoint the site's Worker binds (its
 * `SiteRpc`, with `props: { caller: "vizmode" }`), as vizmode-auth's
 * `AuthRpc` serves vizmode-mcp (its src/site/). In development,
 * `fixtures/` implements it over a handful of public stories. Both are
 * held to the same semantics, written down here and in search.ts, and
 * tested in test/contract.test.ts here and vizmode-mcp's
 * test/sharing.test.ts.
 *
 * Every story has one page on the site, /story/<page>, by an id made
 * only to be unguessable (`MyStory.page`). Who sees what there is the
 * service's to decide (`story`): the owner sees the story as it stands
 * and its controls; anyone else sees it only while it is published
 * (what review approved) or shared by link (as it stands), and
 * otherwise nothing, as if there were no such story.
 *
 * Only what a viewer needs crosses for a shared or published story:
 * its card's fields, its content, assets and poster, never its author,
 * the story's own id, or anything else of their studio.
 *
 * Every page a person sees is the site's, on the apex (PLAN.md,
 * "Domains"): the gallery's, a share link's, the person's own list,
 * and the pictures and players in them. So the service answers with
 * data, and with Responses for the bytes (a poster, a story's content
 * and its assets), which the site serves under its own paths to the
 * one player every story page frames.
 *
 * Sharing and publishing are two operations, at the user's word: a
 * share is a link anyone holding it can play, and nothing lists it; a
 * publication puts the story in the gallery, after review, where
 * anyone can find it. Either can exist without the other, and undoing
 * one leaves the other as it was.
 *
 * Every published story carries a Creative Commons license its author
 * chose as they published it, crediting them by the name they gave
 * (licenses.ts says which licenses, and how a copy's follows its
 * original's). A story only shared by link carries none.
 *
 * Everything here crosses a service binding, so it is plain data
 * (strings, numbers, booleans, arrays and records) or a Response,
 * which Workers RPC carries with its body streamed. Times are ISO 8601
 * strings in UTC.
 */

import type { CategoryId } from "./categories.ts";
import type { LicenseId, StoryLicense } from "./licenses.ts";
import type { StoryName } from "./naming.ts";
import type { GallerySort, Tally } from "./ranking.ts";
import type { StoryInSeries, StoryPlace } from "./series.ts";

export type { GallerySort, Tally } from "./ranking.ts";

/** Who a story is told to, as its `story.audience` says (core). */
export type Audience = "child" | "general" | "expert";

/** A source the story cites, as core's SourceEntry has it. */
export interface Source {
  readonly title: string;
  readonly by?: string;
  readonly year?: string;
  readonly url?: string;
}

/**
 * The story another was made from (a fork, #102), as the copy credits
 * it: what its license asks of the copy, and a link while there is one.
 */
export interface MadeFrom {
  /** Its title, as the gallery shows it now or as it was copied. */
  readonly title: string | null;
  /** Its gallery id while it is in the gallery, to link to; null once not. */
  readonly id: string | null;
  /**
   * The license it was published under when it was copied, and whom it
   * credits; null for one copied while it was not published.
   */
  readonly license: StoryLicense | null;
}

/**
 * A story as the gallery shows it, on a card and on its own page.
 * Only an approved publication is ever a GalleryStory.
 */
export interface GalleryStory {
  /**
   * What the card is: a story. The gallery's pages hold series too
   * (GallerySeries), each standing in for its stories while browsing.
   */
  readonly kind?: "story";
  /**
   * The gallery's id for it: stable, URL-safe ([A-Za-z0-9_-], at most
   * 64 characters), and not the story's own id, so it says nothing
   * about the author's studio. /gallery/<id> leads to its page.
   */
  readonly id: string;
  /** Its page's id (`MyStory.page`): the story's page is /story/<page>. */
  readonly page: string;
  /**
   * The revision review approved, which its page plays: its card's
   * posters are at /story/<page>/r/<revision>/, kept for good.
   */
  readonly revision: string;
  readonly title: string;
  /** A sentence or two: the story's `story.description`. */
  readonly description: string;
  /** Its one category: the model's, or the author's if they chose one. */
  readonly category: CategoryId;
  readonly audience: Audience;
  /** How many beats, and how long it plays, for the card's line. */
  readonly beats: number;
  readonly durationSeconds: number;
  readonly sources: readonly Source[];
  /** When review approved it; Newest lists the latest first. */
  readonly publishedAt: string;
  /**
   * How many times it was started playing by anyone but its author,
   * at most once per browser a day (Viewing): what the gallery shows of
   * how it was received. Counted in batches, so a view shows here
   * within minutes. Its votes are shown to its author alone.
   */
  readonly views: number;
  /**
   * Its license, and the name its author is credited by; null only for
   * a story published before stories had licenses, and not since.
   */
  readonly license: StoryLicense | null;
  /**
   * The story this one was forked from (#102), so its page can credit
   * the original: while that is in the gallery, or for as long as its
   * license asks to be credited; otherwise null.
   */
  readonly forkedFrom: MadeFrom | null;
}

/**
 * What a compact gallery card shows: the poster, its length, and the
 * title, linking to its page. The home page's featured stories keep
 * only this (featured.ts).
 */
export type CompactStory = Pick<
  GalleryStory,
  "id" | "page" | "title" | "durationSeconds"
>;

/**
 * What a search of the gallery looks at besides the card: the words
 * the story says. vizmode-mcp indexes these and never sends them; the
 * fixtures carry them so search.ts can run over them.
 */
export interface GalleryEntry extends GalleryStory {
  /** Every line of narration, in order, as written (not as spoken). */
  readonly narration: readonly string[];
}

/** A request for one page of the gallery. */
export interface GalleryQuery {
  /** Only this category; absent for all of them. */
  readonly category?: CategoryId;
  /** Words to search for (search.ts); absent or blank lists everything. */
  readonly q?: string;
  /**
   * The order (ranking.ts): Popular when absent, Top, or Newest. With
   * `q`, the best matches come first, and this orders those that match
   * equally well.
   */
  readonly sort?: GallerySort;
  /** Opaque, from a previous page's `next`. */
  readonly cursor?: string;
  /** At most this many stories; the service may give fewer. */
  readonly limit?: number;
}

/**
 * A series as the gallery shows it, on a card in place of its stories
 * while browsing (Popular, Top, Newest, a shelf, a profile; never a
 * search, which finds each story): its title and description as review
 * approved them, counting only its published stories. Shown only while
 * it has two published stories or more (SERIES_SHOWN_FROM).
 */
export interface GallerySeries {
  readonly kind: "series";
  /** Its page's id, as the card's key: the series' page is /series/<id>. */
  readonly id: string;
  readonly title: string;
  readonly description: string;
  /** Its own shelf, the one shelf on which it stands in for its stories. */
  readonly category: CategoryId;
  /** How many of its stories are published: the ones the card stands for. */
  readonly stories: number;
  /** How long those play, together. */
  readonly durationSeconds: number;
  /**
   * The story whose poster is the cover: its gallery id, its page, and
   * the revision review approved (its poster is
   * /story/<page>/r/<revision>/poster.png).
   */
  readonly cover: {
    readonly id: string;
    readonly page: string;
    readonly revision: string;
  };
  /** When its newest story was published, which Newest dates it by. */
  readonly updatedAt: string;
}

/**
 * What a compact card of a series shows: its cover, its count and its
 * title, linking to its page. The home page's featured row keeps only
 * this of a series it features (featured.ts), with its own copy of the
 * cover's poster, so no revision.
 */
export type CompactSeries = Pick<
  GallerySeries,
  "kind" | "id" | "title" | "stories"
> & {
  readonly cover: Pick<GallerySeries["cover"], "id" | "page">;
};

/** A card of the gallery: a story, or a series standing in for its stories. */
export type GalleryItem = GalleryStory | GallerySeries;

/** Whether a gallery card is a series'. */
export function isSeriesCard(item: GalleryItem): item is GallerySeries {
  return item.kind === "series";
}

/** The stories among a page's cards, leaving out its series. */
export function storyCards(
  items: readonly GalleryItem[],
): readonly GalleryStory[] {
  return items.filter((i): i is GalleryStory => i.kind !== "series");
}

/**
 * How many published stories a series needs before the gallery shows it,
 * or anyone sees it as published; and how many stories it must hold to
 * be published at all. A series of one is a story.
 */
export const SERIES_SHOWN_FROM = 2;

/** One page of the gallery. */
export interface GalleryPage {
  /**
   * Its cards: stories, and while browsing (no `q`) series standing in
   * for theirs (GallerySeries). A search lists stories alone.
   */
  readonly stories: readonly GalleryItem[];
  /**
   * How many stories each category holds under the same `q`, ignoring
   * `category`, so the filter can show its counts; categories with
   * none are left out.
   */
  readonly counts: Readonly<Partial<Record<CategoryId, number>>>;
  /** How many stories match in all, in the chosen category. */
  readonly total: number;
  /**
   * How many cards the listing holds in all: `total`, less the stories
   * series stand in for, plus those series. "Showing N of M" counts these.
   */
  readonly cards: number;
  /** The cursor of the next page, or null on the last. */
  readonly next: string | null;
}

/**
 * A story shared by link, as its page plays it for anyone who has the
 * link. Unlisted: the page asks search engines to leave it out.
 */
export interface SharedStory {
  readonly shareId: string;
  readonly title: string | null;
  readonly description: string | null;
  readonly audience: Audience;
  readonly sources: readonly Source[];
  /** The gallery page too, if the story is also published. */
  readonly galleryId: string | null;
  /** The story it was made from, as a published one's forkedFrom. */
  readonly madeFrom: MadeFrom | null;
}

/**
 * Where a publication stands. Review is the maintainer's, by hand
 * (vizmode-mcp's `review` script), until an agent reads the story's
 * text and frames and approves it, declines it with a reason, or holds
 * it for a person (#103). Until a decision, it waits in review.
 */
export type PublicationState = "in-review" | "held" | "published" | "declined";

export interface Publication {
  readonly state: PublicationState;
  readonly category: CategoryId;
  readonly submittedAt: string;
  /** Set once published: its /gallery/<id>. */
  readonly galleryId: string | null;
  /** Why it was declined or held, written for the author. */
  readonly reason: string | null;
  /**
   * The license its author chose as they submitted it, and the name
   * they are credited by; null for one submitted before there were.
   */
  readonly license: StoryLicense | null;
  /**
   * Whether the story as submitted is kept for review yet. Submitting
   * answers at once, in review, and the service keeps the story as
   * submitted a moment later; until then this is false. Held and still
   * false, it could not be (the reason says why), and its author
   * submits it again.
   */
  readonly prepared: boolean;
  /**
   * What its author submitted since it was published, while review
   * decides on it; null for none. Everyone else, and every copy made
   * meanwhile, sees the version review approved until then.
   */
  readonly change: PublicationChange | null;
}

/**
 * A change to a published story: in review, held for a person or
 * declined, with the reason written for its author, and the license
 * and credit it would be published under.
 */
export interface PublicationChange {
  readonly state: Exclude<PublicationState, "published">;
  readonly submittedAt: string;
  readonly reason: string | null;
  readonly license: StoryLicense | null;
  /** Whether the change is kept for review yet, as Publication's `prepared`. */
  readonly prepared: boolean;
}

/**
 * A story shared by link: anyone holding its page's address can watch.
 * `shareId` is the page's id (`MyStory.page`), so the link is the
 * story's one page, and sharing again after unsharing gives it back.
 */
export interface Share {
  readonly shareId: string;
  readonly sharedAt: string;
}

/** One of the signed-in person's own stories. */
export interface MyStory {
  /** The story's own id, as vizmode-mcp names its explainers. */
  readonly id: string;
  /**
   * Its page's id: the story's one page is /story/<page>. Made for the
   * story once and kept for good, and unguessable (128 random bits),
   * unlike the story's own id, which its author's assistant shows: the
   * page's address is the link the story is shared by.
   */
  readonly page: string;
  readonly title: string | null;
  /**
   * What an untitled story says first, its first line of narration,
   * trimmed, which its owner sees in place of the title it lacks
   * (present.ts's titleOf); null for a titled story, or one with no
   * narration.
   */
  readonly opening: string | null;
  readonly description: string | null;
  readonly audience: Audience;
  readonly beats: number;
  /**
   * Whether every line of narration has its audio; null where the
   * service can't say yet.
   */
  readonly voiced: boolean | null;
  /**
   * Its lines, and of them those narrated, which its page says ("9 of 12
   * lines narrated"); null where the service can't say yet.
   */
  readonly narration: {
    readonly lines: number;
    readonly narrated: number;
  } | null;
  /**
   * The story's category, which the model sets for every story as it
   * sets the title, so the share sheet can offer it already chosen;
   * null until it has. The person may choose another (setCategory, or
   * publishing in another), and the model keeps their choice.
   */
  readonly category: CategoryId | null;
  /** Whether `category` is the person's own choice rather than the model's. */
  readonly categoryChosen: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly share: Share | null;
  readonly publication: Publication | null;
  /**
   * What people gave it while it was shared or published: votes up and
   * down, which only its author ever sees, counted as they are cast,
   * and views, counted within minutes.
   */
  readonly tally: Tally;
  /** The series it is in, and its place there; null for none. */
  readonly series: StoryPlace | null;
}

/**
 * A picture a story shows that came from outside VizMode, as its owner
 * sees it: its name, and where it came from (a file's name, or the
 * address it was fetched from), which only its owner ever sees.
 */
export interface Picture {
  readonly name: string;
  readonly from: string;
}

/**
 * What publishing asks of a story beyond what MyStory says, for its
 * owner's Share sheet.
 */
export interface Publishing {
  /** The story it was made from, if it is a copy. */
  readonly madeFrom: MadeFrom | null;
  /**
   * The licenses it may be published under, in LICENSES' order: all of
   * them for a story of its own, fewer for a copy whose original's
   * license carries forward, and none for a copy of someone else's
   * story that was never published, which granted no license to.
   */
  readonly licenses: readonly LicenseId[];
  /**
   * The pictures it shows from outside VizMode, which its author must
   * have the right to publish: publishing asks them to say so.
   */
  readonly pictures: readonly Picture[];
}

/**
 * Who shared a story, as anyone else sees it: their handle (handles.ts),
 * never their name or email. `profile` says whether their public page
 * (/@handle) exists, which it does once they have a story in the
 * gallery, so a page links to it only then.
 */
export interface Byline {
  readonly handle: string;
  readonly profile: boolean;
}

/** A thumbs up, or a thumbs down. */
export type Vote = "up" | "down";

export function isVote(value: unknown): value is Vote {
  return value === "up" || value === "down";
}

/**
 * A story's page, as the person looking may see it (`story`):
 *
 * - `owner`: their own, as it stands, with its controls, and the
 *   sources it cites, which the list of their stories leaves out;
 * - `published`: in the gallery, as review approved it, whether or not
 *   it is also shared by link;
 * - `shared`: shared by link and not published, as it stands.
 *
 * Anyone else's view says who shared it (`by`): null only where the
 * service can't say.
 */
export type StoryView =
  | {
      readonly access: "owner";
      readonly story: MyStory;
      readonly sources: readonly Source[];
      readonly publishing: Publishing;
      /** Its series, with every story of it (series.ts's StoryInSeries). */
      readonly series?: StoryInSeries | null;
    }
  | {
      readonly access: "published";
      readonly story: GalleryStory;
      /**
       * The revision review approved, which the page plays from its
       * revision's address (`revision`): never anything else.
       */
      readonly revision: string;
      readonly by: Byline | null;
      /** The vote of the person looking, if signed in; null for none. */
      readonly vote: Vote | null;
      /** Its series while that is published, with its published stories. */
      readonly series?: StoryInSeries | null;
    }
  | {
      readonly access: "shared";
      readonly story: SharedStory;
      /**
       * The snapshot of it visitors play, kept as it changes, by its
       * revision's address (`revision`); null for a moment after it is
       * first shared, while its first is kept.
       */
      readonly revision: string | null;
      readonly by: Byline | null;
      /** The vote of the person looking, if signed in; null for none. */
      readonly vote: Vote | null;
      /**
       * Its series while that is shared or published, with the stories
       * anyone holding its link may watch.
       */
      readonly series?: StoryInSeries | null;
    };

/**
 * One page of the person's stories, newest first: in the order each
 * first had a beat to show, latest first, which changing a story never
 * moves. A story nothing was ever shown in is not listed.
 */
export interface MyStoryPage {
  readonly stories: readonly MyStory[];
  /** The cursor of the next page, or null on the last. */
  readonly next: string | null;
}

/**
 * What publishing asks of the author, in one deliberate step: the
 * license, one of those Publishing.licenses allows; the name to credit
 * them by (creditOf), their handle, as their Account page sets it by
 * default, or any other; and, where
 * the story shows pictures from outside VizMode, that they have the
 * right to publish them. The category goes without saying where the
 * story has one already; one given that differs from the story's is
 * the person's choice, kept as setCategory keeps it.
 */
export interface PublishRequest {
  readonly category?: CategoryId;
  readonly license: LicenseId;
  readonly credit: string;
  /** The author has the right to publish the story's outside pictures. */
  readonly pictures?: boolean;
}

/**
 * An operation's answer: done, with the story as it now stands, or
 * refused, with every reason written for the person (say what is
 * missing and what to do), never a stack.
 */
export type Outcome =
  | { readonly ok: true; readonly story: MyStory }
  | { readonly ok: false; readonly problems: readonly string[] };

/**
 * A rename's answer: done, with the story as it now stands; or refused,
 * with every reason written for the person. Done, a story in the
 * gallery or in review has gone to review with its new name, unless
 * `unsent` says why it could not yet, each reason written for them:
 * empty when it went, or had no need to.
 */
export type RenameOutcome =
  | {
      readonly ok: true;
      readonly story: MyStory;
      readonly unsent: readonly string[];
    }
  | { readonly ok: false; readonly problems: readonly string[] };

/**
 * A vote's answer: the person's vote as it now stands (null once
 * withdrawn), or why it was refused, written for them.
 */
export type VoteOutcome =
  | { readonly ok: true; readonly vote: Vote | null }
  | { readonly ok: false; readonly problems: readonly string[] };

/**
 * The browser that started a story playing, as `view` is told of it:
 * its address and its user agent, neither of which is kept. The service
 * keeps only a one-way digest of them, with the story and a secret it
 * makes each day and throws away after, so a view counts once per
 * browser a day, nothing kept names anyone, and no two days can be
 * linked.
 */
export interface Viewing {
  readonly address: string;
  readonly agent: string;
}

/**
 * A deletion's answer: done, the story gone, or refused, with every
 * reason written for the person, as an Outcome's are.
 */
export type Deletion =
  | { readonly ok: true }
  | { readonly ok: false; readonly problems: readonly string[] };

/** A handle the person gave up, which still leads to them until `until`. */
export interface HeldHandle {
  readonly handle: string;
  readonly until: string;
}

/**
 * The signed-in person's account, as their Account page shows it: what
 * the service keeps of them besides their stories. Who they are and how
 * they signed in are vizmode-auth's (the site's Visitor).
 */
export interface Account {
  /** Their handle (handles.ts): given when the account was made, theirs to change. */
  readonly handle: string;
  /** When they took it, or were given it. */
  readonly claimedAt: string;
  /** Handles they gave up that still lead here, soonest to lapse first. */
  readonly previous: readonly HeldHandle[];
  /**
   * The name publishing offers to credit them by, which they set here;
   * null for their handle, the default.
   */
  readonly credit: string | null;
  /** Whether their public page (/@handle) exists: a story of theirs is in the gallery. */
  readonly profile: boolean;
}

/** Whether a handle can be the person's: free and well formed, or why not. */
export type HandleCheck =
  | { readonly ok: true; readonly handle: string }
  | { readonly ok: false; readonly problems: readonly string[] };

/** An account operation's answer: the account as it now stands, or why not. */
export type AccountOutcome =
  | { readonly ok: true; readonly account: Account }
  | { readonly ok: false; readonly problems: readonly string[] };

/**
 * One page of a person's public page (/@handle): their stories in the
 * gallery, newest published first, a page at a time. Only published
 * stories: a story shared by link alone never appears.
 */
export interface ProfilePage {
  readonly handle: string;
  /** Their stories, with each series of theirs standing in for its own. */
  readonly stories: readonly GalleryItem[];
  /** How many of their stories are in the gallery. */
  readonly total: number;
  /** The cursor of the next page, or null on the last. */
  readonly next: string | null;
}

/**
 * What a handle's page shows: the person's page; or, for a handle they
 * gave up and that still leads to them, the handle they have now.
 */
export type ProfileView =
  | { readonly kind: "profile"; readonly page: ProfilePage }
  | { readonly kind: "moved"; readonly handle: string };

/**
 * Whose bytes `media` is asked for: a published story by its gallery
 * id, a shared one by its link's id, or one of the person's own.
 */
export type MediaOf =
  | { readonly gallery: string }
  | { readonly share: string }
  | { readonly personId: string; readonly story: string };

/**
 * The bytes a story page shows:
 *
 * - `poster`: a PNG of the moment the story's `story.poster` names, or
 *   its last beat's end, 16:9, as vizmode-mcp draws posters already,
 *   with an ETag. Drawn on the scene's dark ground.
 * - `poster-light`: the same moment drawn as the player shows it in a
 *   light theme, on white, for a light page. A story whose light poster
 *   was never drawn (one published before there were any) answers with
 *   its dark one, so a light page never shows a broken image.
 * - `story`: the story's content as JSON (core's StoryContent): its
 *   beats, compiled components, name and poster, each narration and
 *   picture by its asset key (`asset` serves them). The site's one
 *   player plays it in a sandboxed frame, at the site's current build,
 *   and makes its video from it; a published story's is the revision
 *   review approved. A story carries code Claude wrote, which must
 *   never run as vizmode.ai, so the site serves it as data no browser
 *   runs, and the player under `Content-Security-Policy: sandbox
 *   allow-scripts`, in a sandboxed frame too.
 * - `page`: the story as one web page that needs nothing else (core's
 *   storyPage), for its Share sheet's download, which plays offline: a
 *   download only, never played on the site. A published story's is the
 *   page review saw.
 * - `fork`: the story's public form as JSON (core's fork.ts), with its
 *   narration and pictures inside, which a local VizMode copies into a
 *   new story of its own (#102); a published story's as review saw it.
 *   Only for a shared or published story: null for a person's own.
 * - `card`: the story's share card, the 1200 × 630 PNG a link to its
 *   page unfurls as (og:image): its poster framed as a player, with its
 *   title, category and running time beside it, drawn once each time
 *   one of those changes and kept, with an ETag. A published story's
 *   shows what review approved. Null when it can't be drawn, and the
 *   page offers the plain poster instead (story-page.ts).
 */
/**
 * A part of a story's revision, as anyone may see it at its revision's
 * address, /story/<page>/r/<revision>/ (`revision`): its content, its
 * posters, its share card and its public form. What is kept under a
 * revision never changes, so each is cached for good, by the visitor's
 * browser and by the edge until the story leaves view.
 */
export type RevisionPart =
  | "story"
  | "poster"
  | "poster-light"
  | "card"
  | "fork";

export type MediaPart =
  | "poster"
  | "poster-light"
  | "story"
  | "page"
  | "fork"
  | "card";

/**
 * The service. Gallery and share reads are public; every `personId`
 * call acts for the person the site's own sign-in found (session.ts),
 * which the service trusts because only the site's binding, whose
 * props name it, can make the call. A story that is not the person's
 * is answered as one that does not exist: null, or a refusal.
 */
export interface StoryService {
  /** One page of the approved gallery, filtered and searched (search.ts). */
  listGallery(query: GalleryQuery): Promise<GalleryPage>;
  /** A published story by its gallery id; null if unpublished or unknown. */
  galleryStory(id: string): Promise<GalleryStory | null>;
  /** A shared story by its link's id; null once unshared or unknown. */
  sharedStory(shareId: string): Promise<SharedStory | null>;
  /**
   * A story's page by its id, as `personId` may see it (StoryView), or
   * null: for the owner, always; for anyone else, null unless it is
   * published or shared, exactly as for an id that names nothing.
   */
  story(page: string, personId: string | null): Promise<StoryView | null>;
  /**
   * A story's poster, content, page or public form, if `of` names one the asker may
   * see (published, shared, or the person's own); null otherwise. A
   * redirect may stand for the bytes.
   */
  media(of: MediaOf, part: MediaPart): Promise<Response | null>;
  /**
   * A narration or picture of the story `of` names, by its asset key,
   * if the asker may see the story and its content names the key; null
   * otherwise. A redirect may stand for the bytes.
   */
  asset(of: MediaOf, key: string): Promise<Response | null>;
  /**
   * A part of a story's revision by its page's id and the revision a
   * StoryView names: the same for anyone, owner or not, and read by no
   * cookie. Null for a revision the story does not show anyone now:
   * one unshared or unpublished, or replaced by an approved change.
   */
  revision(
    page: string,
    revision: string,
    part: RevisionPart,
  ): Promise<Response | null>;
  /**
   * A narration or picture of a story's revision, by its asset key,
   * as `revision` decides: only a key that revision's content names.
   */
  revisionAsset(
    page: string,
    revision: string,
    key: string,
  ): Promise<Response | null>;

  /**
   * An asset of the catalog, as the anatomy figures, by its file
   * ("knee/0c2657e8715e4bbd.json"), or the catalog's index of them
   * ("index.json"): the same for anyone, and read from R2. An asset
   * version never changes, so it is kept for good; the index is kept a
   * few minutes. Null for a file there is none of.
   */
  catalog(file: string): Promise<Response | null>;

  /**
   * One page of the person's stories: the first, or the one after the
   * page whose `next` is `cursor`, an opaque string the service made.
   * Pages follow one another by the last story shown, never by
   * counting, so a story begun, changed or deleted between two pages
   * never makes a later page skip or repeat one. A cursor the service
   * cannot read, or another person's, gives the first page.
   */
  myStories(personId: string, cursor?: string): Promise<MyStoryPage>;
  myStory(personId: string, storyId: string): Promise<MyStory | null>;
  /**
   * Shares the story's page by its link: sharing twice, or again after
   * unsharing, gives the same link. Refused for a story with no beat
   * committed.
   */
  share(personId: string, storyId: string): Promise<Outcome>;
  /**
   * The link stops working at once, for anyone but the owner; sharing
   * again turns the same link back on.
   */
  unshare(personId: string, storyId: string): Promise<Outcome>;
  /**
   * Chooses the story's category for the person: theirs from now on,
   * which the model's own setting never changes. A published story's
   * shelf changes only when it is published again.
   */
  setCategory(
    personId: string,
    storyId: string,
    category: CategoryId,
  ): Promise<Outcome>;
  /**
   * Names the story for the person: its title, its description, or both
   * (StoryName; a field left out stays as it is). A field they change is
   * theirs from now on, which the model's own naming never changes, as
   * with a category they chose; emptied, it is gone, and the model's to
   * name again. Refused past the limits the model has
   * (STORY_TITLE_LIMIT, STORY_DESCRIPTION_LIMIT), and refused empty for
   * a story in the gallery or in review, which must have both.
   *
   * A story in the gallery, or in review, goes to review again as it
   * now stands, under the license and credit, and with the word on its
   * pictures, it was last submitted with: the gallery keeps the name
   * review approved until review approves the new one. Where it can't
   * go yet (a line without voice, say), it is renamed all the same, and
   * the answer says why (RenameOutcome's `unsent`). Held for a person,
   * or declined, it is renamed only: what review holds, or declined, is
   * what was submitted, and submitting again is the author's to choose.
   */
  rename(
    personId: string,
    storyId: string,
    name: StoryName,
  ): Promise<RenameOutcome>;
  /**
   * Submits the story for review in its category, or the one the
   * request chooses, under the license and credit the request names.
   * Refused unless it has a title, a description, a category, a
   * committed beat, and voice on every line (published stories are
   * always voiced); unless the license is one Publishing allows and
   * the credit a name creditOf keeps; and, where it shows pictures from
   * outside VizMode, unless the author says they may publish them.
   * The license is granted to everyone once review approves it, and
   * stays with every copy made while it is published. Review sees the story as it is now,
   * and the gallery shows what review approved: a story changed since
   * leaves the gallery when it is published again, until review
   * approves the change. Publishing again unchanged changes only the
   * category; after a decline, it asks again.
   *
   * It answers as soon as the submission is recorded, in review: the
   * story as submitted is kept for review in the background, which the
   * answer's `prepared` follows, and one that cannot be is held with
   * the reason, for its author to publish again.
   */
  publish(
    personId: string,
    storyId: string,
    request: PublishRequest,
  ): Promise<Outcome>;
  /** Takes it out of the gallery, or withdraws it from review. */
  unpublish(personId: string, storyId: string): Promise<Outcome>;
  /**
   * Deletes the story, completely, at once, and for good: there is no
   * undo, so the page asks the person to confirm first. Gone with it
   * are its beats, its history and what its viewers did; its place in
   * the person's list; its link, so the link and every embed of it
   * stop working; its gallery page and its review; and its exported
   * page, its poster, and the narration and pictures no other story
   * uses. Narration and pictures another story uses too (a fork of
   * it, or the same words said in another) stay for that story, and a
   * fork of it keeps playing, linking to it no more, but still giving
   * the credit and license it was copied under, which its license asks
   * of every copy.
   * A conversation still working on it is told it was deleted.
   *
   * Refused, as every operation here is, for a story that is not the
   * person's, with the same answer as for one that does not exist; a
   * story deleted already is one that does not exist.
   */
  deleteStory(personId: string, storyId: string): Promise<Deletion>;

  /**
   * The person's vote on the story whose page this is: up, down, or
   * none (null), which withdraws theirs. One per person per story, and
   * a new one replaces it. Only on a story they may see that is not
   * theirs: one shared by link or published. Their own is refused, and
   * one they may not see is refused as one that does not exist. Limited
   * in rate per person, as costly work is. Its author sees the totals
   * (MyStory.tally); nobody else does.
   */
  vote(personId: string, page: string, vote: Vote | null): Promise<VoteOutcome>;
  /**
   * That the story whose page this is started playing in this browser
   * (Viewing), with the person signed in there, if any. Counted once
   * per browser a day, and never for its author, for a story nobody
   * but its author may see, or for a browser that says it is a robot.
   * Answers nothing either way, so nothing can be learned by asking.
   */
  view(page: string, viewing: Viewing, personId: string | null): Promise<void>;

  /**
   * The person's handle, given them now if they have none yet: as the
   * site's header names who is signed in.
   */
  handleOf(personId: string): Promise<string>;
  /** The person's account (Account), their handle given them now if none yet. */
  account(personId: string): Promise<Account>;
  /**
   * Whether the person could take this handle now: its form, and
   * whether anyone else has it or holds it. Their own handle, and one
   * they gave up that still leads to them, are theirs to take.
   */
  checkHandle(personId: string, handle: string): Promise<HandleCheck>;
  /**
   * Makes the handle the person's, if checkHandle allows it, at once
   * and for no one else: the one index of handles decides, so two
   * people asking for one handle at the same moment can't both have
   * it. Their old handle leads to the new one, and stays theirs, for
   * HANDLE_HOLD_DAYS. Published stories credited by their old handle
   * are credited by the new one.
   */
  changeHandle(personId: string, handle: string): Promise<AccountOutcome>;
  /**
   * The name publishing offers to credit them by (creditOf keeps it, as
   * it keeps a credit), or null to be credited by their handle. Stories
   * already published keep the credit they were published under.
   */
  setCredit(personId: string, credit: string | null): Promise<AccountOutcome>;
  /**
   * A handle's public page: the first page of the person's stories in
   * the gallery, or the one after `cursor`; their new handle, for one
   * they gave up that still leads to them; or null, for a handle no one
   * has, and for anyone with no story in the gallery.
   */
  profile(handle: string, cursor?: string): Promise<ProfileView | null>;
  /**
   * Deletes everything of the person's that the stories service keeps,
   * at once and for good: every story of theirs, as deleteStory deletes
   * one (so narration and pictures another story uses stay), their
   * links and gallery pages, their settings, the feedback filed for
   * them, and their handle, which stays held, leading nowhere, for
   * HANDLE_HOLD_DAYS. Their sign-in is vizmode-auth's to end. Safe to
   * ask again: a run that stopped part way is finished by the next.
   *
   * `last`, once their sign-in is gone: the last sweep, which the
   * service runs again on its own until it succeeds, since no one is
   * left to ask again.
   */
  deleteAccount(personId: string, last?: boolean): Promise<Deletion>;
}

/** The most stories one page of the gallery holds. */
export const GALLERY_PAGE_LIMIT = 24;
