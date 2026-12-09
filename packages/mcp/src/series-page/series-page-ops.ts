/**
 * The PublicDomain's side of series (series-page.ts): their pages, the
 * mirror of each shared or submitted series that its studio sends after
 * every change, sharing, submitting and review, and who may see what.
 *
 * Every read for anyone but the owner is decided here from the rows
 * alone, in one object's SQL: a page id leads to its listing, joined
 * with each story's own page and submission (series-page-sql.ts), and
 * each story counts only by its own state. The hot path never reaches
 * a person's studio.
 */

import type { CategoryId } from "@vizmode/core/categories";
import { SERIES_SHOWN_FROM } from "@vizmode/site/contract";
import type * as Public from "../public/public.ts";
import type * as Publication from "../publication/publication.ts";
import type * as Series from "../series/series.ts";
import { newShareId } from "../share/share.ts";
import * as ShareOps from "../share/share-ops.ts";
import { isPublicId } from "../share/share.ts";
import * as SeriesPage from "./series-page.ts";
import * as SeriesPageSql from "./series-page-sql.ts";

interface SeriesPageContextAccess {
  readonly context: Pick<Public.Context, "sql">;
}

/** A series' owner, as its studio names it. */
export interface Owner {
  readonly studioId: string;
  readonly seriesId: string;
}

/** The series' page, made now if it has none. */
export function page(
  access: SeriesPageContextAccess,
  owner: Owner,
): SeriesPage.PageVal {
  const { sql } = access.context;
  return (
    SeriesPageSql.selectPageOf(sql, owner) ??
    SeriesPageSql.insertPage(
      sql,
      { ...owner, pageId: newShareId() },
      Date.now(),
    )
  );
}

/** A page by its id, if it names one; nothing for a malformed id. */
export function pageOf(
  access: SeriesPageContextAccess,
  pageId: string,
): SeriesPage.PageVal | undefined {
  return isPublicId(pageId)
    ? SeriesPageSql.selectPage(access.context.sql, { pageId })
    : undefined;
}

/**
 * Keeps what the studio told of a series while it is shared or
 * submitted, and forgets it otherwise: the studio alone holds a private
 * series. A series with no page yet is not mirrored.
 */
export function mirror(
  access: SeriesPageContextAccess,
  m: Series.Mirror,
): SeriesPage.PageVal | undefined {
  const { sql } = access.context;
  const found = SeriesPageSql.selectPageOf(sql, m);
  if (found === undefined) {
    return undefined;
  }
  const kept =
    found.shared || SeriesPageSql.selectSubmission(sql, found) !== undefined;
  SeriesPageSql.updateLive(
    sql,
    found,
    kept
      ? {
          title: m.title,
          description: m.description,
          category: m.category,
          coverStoryId: m.coverStoryId,
        }
      : null,
  );
  SeriesPageSql.putListing(sql, found, kept ? m.stories : []);
  return SeriesPageSql.selectPage(sql, found);
}

/**
 * Shares the series by its link, or stops sharing it, and keeps (or
 * forgets) its mirror to match. Never a story's sharing.
 */
export function share(
  access: SeriesPageContextAccess,
  m: Series.Mirror,
  shared: boolean,
): SeriesPage.PageVal {
  const found = page(access, m);
  SeriesPageSql.updateShared(access.context.sql, found, shared, Date.now());
  return mirror(access, m)!;
}

/** Forgets a deleted series: its page, listing and submission. */
export function forget(access: SeriesPageContextAccess, owner: Owner): void {
  const found = SeriesPageSql.selectPageOf(access.context.sql, owner);
  if (found !== undefined) {
    SeriesPageSql.deletePage(access.context.sql, found);
  }
}

/**
 * Every story of the series with what decides who may see it, each
 * visible one given its page if it had none (a story published before
 * stories had pages).
 */
function members(
  access: SeriesPageContextAccess,
  found: SeriesPage.PageVal,
): SeriesPage.Member[] {
  return SeriesPageSql.selectMembers(access.context.sql, found).map((m) =>
    m.page !== null || (m.galleryId === null && !m.shared)
      ? m
      : {
          ...m,
          page: ShareOps.page(
            { context: access.context as Public.Context },
            { storyId: m.storyId, studioId: found.studioId },
          ).shareId,
        },
  );
}

/** What anyone but the owner sees of a series: its words and its stories. */
export interface Seen {
  readonly seeing: SeriesPage.Seeing;
  readonly page: SeriesPage.PageVal;
  readonly title: string;
  readonly description: string | null;
  readonly category: CategoryId | null;
  /** The cover's story, if it is one of `members`; else the first's. */
  readonly coverStoryId: string | null;
  /** The stories they may see, in order. */
  readonly members: readonly SeriesPage.Member[];
}

/**
 * A series as anyone but its owner may see it, or undefined:
 *
 * - published, with SERIES_SHOWN_FROM published stories or more: its
 *   approved words, and its published stories alone, whether or not it
 *   is also shared, since its page is public. With fewer (its words
 *   approved before its stories, or its stories since unpublished) it
 *   is not seen as published: a series of one is a story.
 * - otherwise shared: its words as they stand, and its stories shared
 *   by link or published;
 * - otherwise, or with no story they may see, nothing, as if no series
 *   were there.
 */
export function seen(
  access: SeriesPageContextAccess,
  found: SeriesPage.PageVal,
): Seen | undefined {
  if (found.live === null) {
    return undefined;
  }
  return seenFrom(
    found,
    SeriesPageSql.selectSubmission(access.context.sql, found),
    members(access, found),
  );
}

/**
 * What `seen` decides, from the rows alone: the series' page, its
 * submission and its members, however they were read (the read model
 * reads them from D1, reads/).
 */
export function seenFrom(
  found: SeriesPage.PageVal,
  submission: SeriesPage.SubmissionVal | undefined,
  all: readonly SeriesPage.Member[],
): Seen | undefined {
  const live = found.live;
  if (live === null) {
    return undefined;
  }
  const seeing: SeriesPage.Seeing | null =
    submission?.state === "published" &&
    SeriesPage.visibleOf(all, "published").length >= SERIES_SHOWN_FROM
      ? "published"
      : found.shared
        ? "shared"
        : null;
  if (seeing === null) {
    return undefined;
  }
  const visible = SeriesPage.visibleOf(all, seeing);
  if (visible.length === 0) {
    return undefined;
  }
  const words =
    seeing === "published"
      ? submission!.entry
      : { title: live.title, description: live.description };
  return {
    seeing,
    page: found,
    title: words.title,
    description: words.description,
    category: live.category,
    coverStoryId: visible.some((m) => m.storyId === live.coverStoryId)
      ? live.coverStoryId
      : visible[0]!.storyId,
    members: visible,
  };
}

/**
 * The series a story is in as anyone looking at the story's page may
 * see it, or undefined. A published story's page is public, so it shows
 * its series only while that is published; a story seen by its link
 * shows its series while the person could see the series and finds the
 * story in it.
 */
export function seenFromStory(
  access: SeriesPageContextAccess,
  storyId: string,
  storyAccess: "published" | "shared",
): Seen | undefined {
  const found = SeriesPageSql.selectPageOfStory(access.context.sql, storyId);
  if (found === undefined) {
    return undefined;
  }
  const s = seen(access, found);
  if (
    s === undefined ||
    (storyAccess === "published" && s.seeing !== "published") ||
    !s.members.some((m) => m.storyId === storyId)
  ) {
    return undefined;
  }
  return s;
}

/** The page a story of a studio's is listed in, as its owner's page asks. */
export function pageOfStory(
  access: SeriesPageContextAccess,
  storyId: string,
): SeriesPage.PageVal | undefined {
  return SeriesPageSql.selectPageOfStory(access.context.sql, storyId);
}

/** A submission's answer: where it now stands, or why not. */
export type Submitted =
  | { readonly ok: true; readonly submission: SeriesPage.SubmissionVal }
  | { readonly ok: false; readonly problems: readonly string[] };

/**
 * Submits a series to the gallery's review, or new words for a
 * published one (SeriesPage.submitted), its mirror kept from now on.
 * Refused without a description, a shelf, or SERIES_SHOWN_FROM stories:
 * its stories go to review with it, each as itself (site-series-
 * publish.ts), and it is seen as published once SERIES_SHOWN_FROM of
 * them are (`seen`). `revision` is the entry's digest
 * (SeriesPage.entryRevision), made by the caller, since a digest is not
 * made in one synchronous step.
 */
export function submit(
  access: SeriesPageContextAccess,
  m: Series.Mirror,
  revision: string,
  now: number,
): Submitted {
  const problems: string[] = [];
  if (m.description === null || m.description.trim() === "") {
    problems.push("Give the series a description.");
  }
  if (m.category === null) {
    problems.push("Choose the series' shelf.");
  }
  const found = page(access, m);
  const { sql } = access.context;
  const had = SeriesPageSql.selectSubmission(sql, found);
  // Its stories as they will stand, counted by their own rows.
  SeriesPageSql.putListing(sql, found, m.stories);
  const held = SeriesPageSql.selectMembers(sql, found).length;
  if (held < SERIES_SHOWN_FROM) {
    problems.push(
      held === 0
        ? `A series in the gallery has at least ${SERIES_SHOWN_FROM} stories; this one has none yet. Add its stories first.`
        : `A series in the gallery has at least ${SERIES_SHOWN_FROM} stories; this one has ${held}. Add another first: a series of one is a story.`,
    );
  }
  if (problems.length > 0) {
    // As it was: kept only while it was shared or submitted.
    mirror(access, m);
    return { ok: false, problems };
  }
  const entry = { title: m.title, description: m.description!.trim() };
  const next = SeriesPage.submitted(had, found, entry, revision, now);
  SeriesPageSql.putSubmission(sql, next);
  mirror(access, m);
  return { ok: true, submission: next };
}

/**
 * Takes a series out of the gallery, or out of review: its submission
 * goes, and its mirror with it unless it is shared.
 */
export function withdraw(
  access: SeriesPageContextAccess,
  m: Series.Mirror,
): void {
  const found = SeriesPageSql.selectPageOf(access.context.sql, m);
  if (found === undefined) {
    return;
  }
  SeriesPageSql.deleteSubmission(access.context.sql, found);
  mirror(access, m);
}

/** A series' submission, if it has one. */
export function submission(
  access: SeriesPageContextAccess,
  pageId: string,
): SeriesPage.SubmissionVal | undefined {
  return isPublicId(pageId)
    ? SeriesPageSql.selectSubmission(access.context.sql, { pageId })
    : undefined;
}

/** Review's decision on a series, or why it was refused. */
export type Decided =
  | { readonly ok: true; readonly submission: SeriesPage.SubmissionVal }
  | {
      readonly ok: false;
      readonly status: 400 | 404;
      readonly error: string;
    };

/**
 * Review's decision on a series: on its change while one waits, else
 * on the series itself (`own` asks for the series itself, as to take
 * it out of the gallery).
 */
export function decide(
  access: SeriesPageContextAccess,
  pageId: string,
  decision: Publication.Decision,
  reason: string | null,
  own: boolean,
  now: number,
): Decided {
  const had = submission(access, pageId);
  if (had === undefined) {
    return {
      ok: false,
      status: 404,
      error: `no series submission has the page id ${pageId}`,
    };
  }
  let next: SeriesPage.SubmissionVal;
  try {
    next = SeriesPage.judged(had, own, decision, reason, now);
  } catch (err) {
    return { ok: false, status: 400, error: (err as Error).message };
  }
  SeriesPageSql.putSubmission(access.context.sql, next);
  return { ok: true, submission: next };
}

/** The series' submissions in a state, for review's list. */
export function inState(
  access: SeriesPageContextAccess,
  state: Publication.State,
  limit: number,
): SeriesPage.SubmissionVal[] {
  return SeriesPageSql.selectByState(access.context.sql, state, limit);
}

/** How many of a closing account's series one call forgets. */
const FORGET_BATCH = 100;

/**
 * Forgets a batch of a studio's series; answers their page ids, for
 * their cards to go too, and none once none is left.
 */
export function forgetStudio(
  access: SeriesPageContextAccess,
  studioId: string,
): string[] {
  const pages = SeriesPageSql.selectPagesOf(
    access.context.sql,
    studioId,
    FORGET_BATCH,
  );
  for (const p of pages) {
    SeriesPageSql.deletePage(access.context.sql, p);
  }
  return pages.map((p) => p.pageId);
}

/** Takes a deleted story out of its series' listing. */
export function forgetStory(
  access: SeriesPageContextAccess,
  storyId: string,
): void {
  SeriesPageSql.deleteListingOf(access.context.sql, storyId);
}

export type { SeriesPageContextAccess as ContextAccess };
