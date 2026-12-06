/**
 * What vizmode.ai asks of the stories behind it: the gallery, the
 * stories shared by link, and a signed-in person's own stories, with
 * the share and publish operations on them.
 *
 * The site holds no stories. In production, vizmode-mcp implements
 * `StoryService` on an RPC entrypoint the site's Worker binds (its
 * `SiteRpc`, with `props: { caller: "vizmode" }`), as vizmode-auth's
 * `AuthRpc` serves vizmode-mcp. In development, and until vizmode-mcp
 * has it, `fixtures/` implements it over a handful of public stories.
 * Both are held to the same semantics, written down here and in
 * search.ts, and tested in test/contract.test.ts.
 *
 * Every page a person sees is the site's, on the apex (PLAN.md,
 * "Domains"): the gallery's, a share link's, the person's own list,
 * and the pictures and players in them. So the service answers with
 * data, and with Responses for the bytes (a poster, a page that plays
 * a story), which the site serves under its own paths.
 *
 * Sharing and publishing are two operations, at the user's word: a
 * share is a link anyone holding it can play, and nothing lists it; a
 * publication puts the story in the gallery, after review, where
 * anyone can find it. Either can exist without the other, and undoing
 * one leaves the other as it was.
 *
 * Everything here crosses a service binding, so it is plain data
 * (strings, numbers, booleans, arrays and records) or a Response,
 * which Workers RPC carries with its body streamed. Times are ISO 8601
 * strings in UTC.
 */

import type { CategoryId } from "./categories.ts";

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
 * A story as the gallery shows it, on a card and on its own page.
 * Only an approved publication is ever a GalleryStory.
 */
export interface GalleryStory {
  /**
   * The gallery's id for it: stable, URL-safe ([A-Za-z0-9_-], at most
   * 64 characters), and not the story's own id, so a gallery page
   * says nothing about the author's studio. Its page is /gallery/<id>.
   */
  readonly id: string;
  readonly title: string;
  /** A sentence or two: the story's `story.description`. */
  readonly description: string;
  /** The one category the author chose when publishing. */
  readonly category: CategoryId;
  readonly audience: Audience;
  /** How many beats, and how long it plays, for the card's line. */
  readonly beats: number;
  readonly durationSeconds: number;
  readonly sources: readonly Source[];
  /** When review approved it; the gallery lists newest first. */
  readonly publishedAt: string;
  /**
   * The gallery story this one was forked from (#102), if that is
   * still in the gallery, so its page can credit the original.
   */
  readonly forkedFrom: { readonly id: string; readonly title: string } | null;
}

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
  /** Opaque, from a previous page's `next`. */
  readonly cursor?: string;
  /** At most this many stories; the service may give fewer. */
  readonly limit?: number;
}

/** One page of the gallery. */
export interface GalleryPage {
  readonly stories: readonly GalleryStory[];
  /**
   * How many stories each category holds under the same `q`, ignoring
   * `category`, so the filter can show its counts; categories with
   * none are left out.
   */
  readonly counts: Readonly<Partial<Record<CategoryId, number>>>;
  /** How many stories match in all, in the chosen category. */
  readonly total: number;
  /** The cursor of the next page, or null on the last. */
  readonly next: string | null;
}

/**
 * A story shared by link, as /s/<shareId> plays it for anyone who has
 * the link. Unlisted: the page asks search engines to leave it out.
 */
export interface SharedStory {
  readonly shareId: string;
  readonly title: string | null;
  readonly description: string | null;
  readonly audience: Audience;
  readonly sources: readonly Source[];
  /** The gallery page too, if the story is also published. */
  readonly galleryId: string | null;
}

/**
 * Where a publication stands. Review is planned, not built (PLAN.md):
 * an agent reads the story's text and frames and approves it, declines
 * it with a reason, or holds it for a person.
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
}

/** A link anyone holding it can play: /s/<shareId> on the site. */
export interface Share {
  readonly shareId: string;
  readonly sharedAt: string;
}

/** One of the signed-in person's own stories. */
export interface MyStory {
  /** The story's own id, as vizmode-mcp names its explainers. */
  readonly id: string;
  readonly title: string | null;
  readonly description: string | null;
  readonly audience: Audience;
  readonly beats: number;
  /**
   * Whether every line of narration has its audio; null where the
   * service can't say yet.
   */
  readonly voiced: boolean | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly share: Share | null;
  readonly publication: Publication | null;
}

/** One page of the person's stories, most recently changed first. */
export interface MyStoryPage {
  readonly stories: readonly MyStory[];
  readonly next: string | null;
}

/** What publishing asks of the author. */
export interface PublishRequest {
  readonly category: CategoryId;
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
 *   with an ETag.
 * - `play`: an HTML page that plays the whole story with its voice,
 *   as an exported story does (core's storyPage), needing nothing else.
 *   The site serves it under `Content-Security-Policy: sandbox
 *   allow-scripts`, and frames it in a sandbox too, because a story
 *   carries code Claude wrote, which must never run as vizmode.ai.
 */
export type MediaPart = "poster" | "play";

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
   * A story's poster or player page, if `of` names one the asker may
   * see (published, shared, or the person's own); null otherwise. A
   * redirect may stand for the bytes.
   */
  media(of: MediaOf, part: MediaPart): Promise<Response | null>;

  myStories(personId: string, cursor?: string): Promise<MyStoryPage>;
  myStory(personId: string, storyId: string): Promise<MyStory | null>;
  /**
   * Makes a link, or returns the one there is: sharing twice gives the
   * same link. Refused for a story with no beat committed.
   */
  share(personId: string, storyId: string): Promise<Outcome>;
  /** The link stops working at once; a new share makes a new link. */
  unshare(personId: string, storyId: string): Promise<Outcome>;
  /**
   * Submits the story for review in a category. Refused unless it has
   * a title, a description, a committed beat, and voice on every line
   * (published stories are always voiced). Publishing again while in
   * review changes the category; after a decline, it asks again.
   */
  publish(
    personId: string,
    storyId: string,
    request: PublishRequest,
  ): Promise<Outcome>;
  /** Takes it out of the gallery, or withdraws it from review. */
  unpublish(personId: string, storyId: string): Promise<Outcome>;
}

/** The most stories one page of the gallery holds. */
export const GALLERY_PAGE_LIMIT = 24;
