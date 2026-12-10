/**
 * Series (PLAN.md, "Series"): one person's own stories, in an order,
 * with a title, a description and a cover, as the site shows them and
 * the service (vizmode-mcp's SiteRpc) answers for them.
 *
 * A series has one page, /series/<page>, by an id made only to be
 * unguessable, as a story's is, and is private, shared by link, or
 * published to the gallery, apart from its stories:
 *
 * - each viewer sees a story of it only if they could see that story
 *   anyway, and the stories they see are numbered from 1 with no gap;
 * - a published series lists only published stories, as review
 *   approved each, since its page is public and indexed and a story
 *   shared by link alone must never be found from it;
 * - a shared series lists the stories shared by link or published;
 * - its owner sees every story, each marked where it is narrower than
 *   the series;
 * - to anyone else, a series with nothing they may see in it is not
 *   found, word for word as one that is private or never was.
 *
 * Sharing a series never shares a story. Publishing one is the
 * person's one action for the whole series: its words go to review, and
 * so does every story of it not yet published or in review, each as
 * itself, under the one license and credit they chose (publishSeries).
 * A story is in one series at most, so its own page always says where
 * it stands (StoryInSeries), with nothing in its address.
 */

import type { CategoryId } from "./categories.ts";
import type {
  Byline,
  Deletion,
  MadeFrom,
  MyStory,
  Picture,
  PublicationState,
  Source,
} from "./contract.ts";
import type { LicenseId } from "./licenses.ts";

/**
 * A series' limits, as core keeps them (@vizmode/core's series.ts), so
 * the site refuses exactly what the model's tools refuse.
 */
export {
  SERIES_DESCRIPTION_LIMIT,
  SERIES_LIMIT,
  SERIES_STORY_LIMIT,
  SERIES_TITLE_LIMIT,
} from "@vizmode/core/series";

/**
 * Where a story stands, for its series' owner, when it is narrower than
 * the series: private in a series shared or published, shared by link
 * alone in a published one; and, in a series submitted to the gallery,
 * still in review, waiting its turn for review (the day's reviews are
 * used), held for a person, or declined. Null where it is not.
 */
export type Narrower =
  | "private"
  | "link-only"
  | "in-review"
  | "waiting"
  | "held"
  | "declined";

/** One story of a series, as the person looking may see it. */
export interface SeriesStory {
  /** Its page's id: the story's page is /story/<page>. */
  readonly page: string;
  /**
   * Its own id, as the person's own list names it: in its owner's view
   * alone, for the operations on it.
   */
  readonly id?: string;
  readonly title: string;
  readonly description: string | null;
  /** How long it plays, where the service can say. */
  readonly durationSeconds: number | null;
  /** Its gallery id while it is published; null otherwise. */
  readonly galleryId: string | null;
  /**
   * The revision its page plays for anyone but its owner, whose poster
   * is /story/<page>/r/<revision>/poster.png, kept for good: the one
   * review approved while it is published, else the snapshot kept while
   * it is shared. Absent in its owner's view, which follows the story
   * live at /story/<page>/poster.png.
   */
  readonly revision?: string;
  /** Its owner's view alone: where it is narrower than the series. */
  readonly narrower?: Narrower | null;
  /**
   * Its owner's view alone: why review held or declined it, as its own
   * page says; null otherwise.
   */
  readonly reason?: string | null;
}

/** Where a series stands in the gallery, for its owner. */
export interface SeriesPublication {
  readonly state: PublicationState;
  readonly submittedAt: string;
  /** Why it was held or declined, written for its owner. */
  readonly reason: string | null;
  /**
   * New words for a published series, while review decides on them;
   * the gallery shows the approved ones meanwhile.
   */
  readonly change: {
    readonly state: Exclude<PublicationState, "published">;
    readonly submittedAt: string;
    readonly reason: string | null;
  } | null;
}

/**
 * A series' page as the person looking may see it:
 *
 * - `owner`: their own, every story of it, with `own`;
 * - `published`: in the gallery, its words as review approved them, and
 *   its published stories alone;
 * - `shared`: shared by link and not published, as it stands, with its
 *   stories shared by link or published.
 */
export interface SeriesView {
  readonly access: "owner" | "published" | "shared";
  /** Its page's id: /series/<page>. */
  readonly page: string;
  readonly title: string;
  readonly description: string | null;
  readonly category: CategoryId | null;
  /** Who made it, by handle, as anyone else sees it; null for its owner. */
  readonly by: Byline | null;
  /** Its stories the person may see, in order: number n is stories[n - 1]. */
  readonly stories: readonly SeriesStory[];
  /** How long those play, together. */
  readonly durationSeconds: number;
  /** The story whose poster is the cover, one of `stories`; null if none. */
  readonly cover: SeriesStory | null;
  /** When its newest published story was published; null if none is. */
  readonly updatedAt: string | null;
  /** The sources its stories cite, each once, in the order first cited. */
  readonly sources: readonly Source[];
  /** Its owner's alone. */
  readonly own?: {
    readonly createdAt: string;
    readonly shared: boolean;
    readonly publication: SeriesPublication | null;
    /**
     * How many reviews one person's stories may have in a day, past
     * which the stories its publishing submits wait their turn
     * (Narrower's "waiting"); null where review has no such limit.
     */
    readonly reviewsPerDay: number | null;
  };
}

/**
 * Where a story stands in its series, on the story's own page: shown
 * only where the person looking may see the series, numbered among
 * the stories they may see.
 */
export interface StoryInSeries {
  /** The series' page's id: /series/<page>. */
  readonly page: string;
  readonly title: string;
  /** The story's place, from 1, among `stories`. */
  readonly position: number;
  /** How many stories the person may see: `stories.length`. */
  readonly count: number;
  /** How long those play, together. */
  readonly durationSeconds: number;
  readonly stories: readonly SeriesStory[];
}

/**
 * Where one of the person's own stories stands among their series, for
 * its row in My stories and its More menu: the series it is in, which
 * holds `count` stories, and its place there, from 1.
 */
export interface StoryPlace {
  /** The series' page's id: /series/<page>. */
  readonly page: string;
  readonly title: string;
  readonly position: number;
  readonly count: number;
}

/** One of the person's own series, as their list shows it. */
export interface MySeries {
  readonly page: string;
  readonly title: string;
  readonly description: string | null;
  readonly category: CategoryId | null;
  /** How many stories it holds, whatever each one's state. */
  readonly stories: number;
  /** The story whose poster is the cover: its page; null while it holds none. */
  readonly cover: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly shared: boolean;
  readonly publication: SeriesPublication | null;
}

/** What making a series asks: its title, and what else is known. */
export interface NewSeries {
  readonly title: string;
  readonly description?: string;
  readonly category?: CategoryId;
  /** The person's stories to put in it, in order, by their own ids. */
  readonly stories?: readonly string[];
}

/**
 * A change to a series: any of its words, its shelf, or its cover (a
 * story of it, by its own id). A field left out stays as it is.
 */
export interface SeriesChange {
  readonly title?: string;
  readonly description?: string | null;
  readonly category?: CategoryId;
  readonly cover?: string;
}

/**
 * Where one story of a series stands as its owner publishes the series,
 * for the publish sheet:
 *
 * - `submit`: publishing the series sends it to review, as itself;
 * - `needs`: it would, but it lacks a title or a description (`needs`
 *   says which), which the sheet offers to add; until then it is left
 *   out, and the rest go;
 * - `blocked`: it can't be published (`reason` says why, for the
 *   person): a copy of a story never published, or nothing in it yet;
 * - `published`, `in-review`, `held`, `declined`, `waiting`: it stays as
 *   it is. A declined one stays out, with review's reason; publishing
 *   it again is its own Share sheet's.
 */
export interface PublishingStory {
  readonly id: string;
  readonly page: string;
  readonly title: string | null;
  /** What it says first, for want of a title. */
  readonly opening: string | null;
  readonly description: string | null;
  /** Its own shelf; null where it has none, and takes the series'. */
  readonly category: CategoryId | null;
  readonly standing:
    | "submit"
    | "needs"
    | "blocked"
    | "published"
    | "in-review"
    | "held"
    | "declined"
    | "waiting";
  /** What `needs` lacks. */
  readonly needs: readonly ("title" | "description")[];
  /** Why it is blocked, held or declined, for the person; else null. */
  readonly reason: string | null;
  /** The licenses it may take (Publishing.licenses); only of one to submit. */
  readonly licenses: readonly LicenseId[];
  /** The story it was copied from, if a copy (Publishing.madeFrom). */
  readonly madeFrom: MadeFrom | null;
  /** The pictures it shows from outside VizMode (Publishing.pictures). */
  readonly pictures: readonly Picture[];
  /** Its own submission, for its details dialog's words. */
  readonly publication: MyStory["publication"];
}

/** What publishing a series asks of its owner beyond the series itself. */
export interface SeriesPublishing {
  /** Every story of it, in order. */
  readonly stories: readonly PublishingStory[];
  /**
   * The name publishing offers to credit them by: their account's
   * credit name, or their handle.
   */
  readonly credit: string | null;
}

/**
 * What publishing a series asks of its owner, once, for every story it
 * submits: a license, each story taking it where it may and otherwise
 * the nearest it may (closestLicense), as the sheet says first; the name
 * to credit them by; and, where any of them shows pictures from outside
 * VizMode, that they have the right to publish them. Each story keeps
 * its own title, description and shelf; one with no shelf takes the
 * series'.
 */
export interface SeriesPublishRequest {
  readonly license: LicenseId;
  readonly credit: string;
  readonly pictures?: boolean;
}

/**
 * An operation's answer: done, with the series as its owner now sees
 * it, or refused, with every reason written for the person.
 */
export type SeriesOutcome =
  | { readonly ok: true; readonly series: SeriesView }
  | { readonly ok: false; readonly problems: readonly string[] };

/**
 * The series side of the story service. Reads by page are public and
 * answered as the person looking may see them; every operation acts for
 * `personId`, as the story service's do, on their own series and
 * stories alone: anyone else's is answered as one that does not exist.
 */
export interface SeriesService {
  /** A series' page as the person may see it (SeriesView), or null. */
  series(page: string, personId: string | null): Promise<SeriesView | null>;
  /**
   * A series' share card, the PNG its link unfurls as: as anyone but
   * its owner sees it, or null where they may not see it.
   */
  seriesCard(page: string): Promise<Response | null>;
  /** The person's series, newest first. */
  mySeries(personId: string): Promise<readonly MySeries[]>;
  createSeries(personId: string, series: NewSeries): Promise<SeriesOutcome>;
  updateSeries(
    personId: string,
    page: string,
    change: SeriesChange,
  ): Promise<SeriesOutcome>;
  /**
   * Puts the story at the end of a series (`page`), taking it out of
   * any other; with null, takes it out of its series. A story is in one
   * series at a time.
   */
  placeStory(
    personId: string,
    storyId: string,
    page: string | null,
  ): Promise<SeriesOutcome>;
  /** Orders the series: exactly its stories, by their own ids, in order. */
  orderSeries(
    personId: string,
    page: string,
    stories: readonly string[],
  ): Promise<SeriesOutcome>;
  /** Deletes the series. Its stories stay, in no series. */
  deleteSeries(personId: string, page: string): Promise<Deletion>;
  /**
   * Shares the series by its link, or stops sharing it. Its stories are
   * shared or not as they were: people with the link see those shared.
   */
  shareSeries(
    personId: string,
    page: string,
    shared: boolean,
  ): Promise<SeriesOutcome>;
  /**
   * What publishing the series would do to each of its stories, for the
   * publish sheet; null for a series not the person's.
   */
  seriesPublishing(
    personId: string,
    page: string,
  ): Promise<SeriesPublishing | null>;
  /**
   * Publishes the series, one action against the publishing limit: its
   * words go to review, or new words for a published one, and every
   * story of it that is `submit` (PublishingStory) goes to review as
   * itself, under `request`'s license and credit. Past the day's
   * reviews, the rest wait their turn and go on their own. Refused
   * without a title, a description, a category and SERIES_SHOWN_FROM
   * stories, and for a work account.
   */
  publishSeries(
    personId: string,
    page: string,
    request: SeriesPublishRequest,
  ): Promise<SeriesOutcome>;
  /**
   * Takes it out of the gallery, or withdraws it from review. With
   * `stories`, its stories go too, each published, in review or held.
   * Either way, those waiting their turn are never submitted.
   */
  unpublishSeries(
    personId: string,
    page: string,
    stories: boolean,
  ): Promise<SeriesOutcome>;
}
