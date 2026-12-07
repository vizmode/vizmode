/**
 * The gallery: submitting a story, withdrawing it, review's decisions,
 * and reading what is published, found by the site's own semantics
 * (search.ts) in the gallery's full-text index (publication-sql.ts).
 *
 * Every change of a submission is its owner's alone, as the studio
 * named on its row; review's decisions come from the maintainer's
 * routes (review-api.ts), which name no owner.
 */

import type { CategoryId } from "@vizmode/core/categories";
import { isCategoryId } from "@vizmode/core/categories";
import type { StoryLicense } from "@vizmode/core/licenses";
import { readStoryLicense } from "@vizmode/core/licenses";
import type {
  GalleryEntry,
  GalleryPage,
  GalleryQuery,
  GalleryStory,
  MadeFrom,
} from "@vizmode/site/contract";
import {
  decodeCursor,
  encodeCursor,
  pageLimit,
  queryTerms,
  searchKey,
  sortOf,
  toStory,
} from "@vizmode/site/search";
import type * as Public from "../public/public.ts";
import { randomId } from "../share/share.ts";
import { HttpError } from "../util/http.ts";
import {
  decodeKeyset,
  encodeKeyset,
  listScope,
  pageSize,
} from "../util/keyset.ts";
import * as Publication from "./publication.ts";
import * as PublicationSql from "./publication-sql.ts";

interface PublicationContextAccess {
  readonly context: Public.Context;
}

/**
 * A gallery story as this aspect knows it: all but its page's id,
 * which the share aspect keeps, and its views, which the view aspect
 * counts; the PublicDomain adds both.
 */
export type Card = Omit<GalleryStory, "page" | "views">;

/** A page of the gallery, of cards. */
export type CardPage = Omit<GalleryPage, "stories"> & {
  readonly stories: readonly Card[];
};

/** What a submission says of itself to its owner and to review. */
export interface Standing {
  readonly storyId: string;
  readonly galleryId: string;
  readonly state: Publication.State;
  readonly category: CategoryId;
  readonly submittedAt: string;
  readonly reason: string | null;
  /** Its license and credit, as its author chose them; null on older rows. */
  readonly license: StoryLicense | null;
}

export function standingOf(val: Publication.Val): Standing {
  return {
    storyId: val.storyId,
    galleryId: val.galleryId,
    state: val.state,
    category: val.category,
    submittedAt: new Date(val.submittedAt).toISOString(),
    reason: val.reason,
    license: val.license,
  };
}

/** A gallery id: 72 random bits, 12 characters, never the story's name. */
function newGalleryId(): string {
  return randomId(9);
}

/**
 * Submits the story, or submits it again (Publication.submitted says
 * where it then stands). Answers its standing, and the revision whose
 * snapshot nothing needs any more, for the caller to delete.
 */
export function submit(
  access: PublicationContextAccess,
  def: Publication.Def,
): { readonly standing: Standing; readonly superseded: string | null } {
  const { context } = access;
  const had = PublicationSql.select(context.sql, def);
  let next: ReturnType<typeof Publication.submitted>;
  try {
    next = Publication.submitted(had, def, newGalleryId(), Date.now());
  } catch (err) {
    throw new HttpError(403, (err as Error).message);
  }
  PublicationSql.upsert(context.sql, next.val);
  return { standing: standingOf(next.val), superseded: next.superseded };
}

/**
 * Takes the story out of the gallery, or out of review: its submission
 * is gone, and so its gallery id finds nothing. Answers the revision
 * whose snapshot nothing needs any more, if it had one.
 */
export function withdraw(
  access: PublicationContextAccess,
  owner: { readonly storyId: string; readonly studioId: string },
): string | null {
  const { context } = access;
  const had = PublicationSql.select(context.sql, owner);
  if (had === undefined || had.studioId !== owner.studioId) {
    return null;
  }
  PublicationSql.deleteByStory(context.sql, owner);
  return had.revision;
}

/** The standing of each of these stories that has been submitted. */
export function standings(
  access: PublicationContextAccess,
  storyIds: readonly string[],
): Standing[] {
  return PublicationSql.selectByStories(access.context.sql, storyIds).map(
    standingOf,
  );
}

/**
 * The original a fork credits, while it is still in the gallery: its
 * gallery id and its title as the gallery shows it now.
 */
type Credit = (
  galleryId: string,
) => { readonly id: string; readonly title: string } | null;

/**
 * What a fork credits of its original: a link while the original is in
 * the gallery (`live`), and the title, license and credit it was
 * copied under for as long as there is one to keep (Publication.Origin).
 * Null where there is neither, as for a story begun by its author.
 */
function madeFrom(
  origin: Publication.Origin | null,
  live: { readonly id: string; readonly title: string } | null,
): MadeFrom | null {
  const license = origin?.license ?? null;
  if (live === null && license === null) {
    return null;
  }
  return {
    id: live?.id ?? null,
    title: live?.title ?? origin?.title ?? null,
    license,
  };
}

function entryOf(
  val: Publication.Val,
  credit: Credit,
): Omit<GalleryEntry, "page" | "views"> {
  return {
    id: val.galleryId,
    title: val.entry.title,
    description: val.entry.description,
    category: val.category,
    audience: val.entry.audience,
    beats: val.entry.beats,
    durationSeconds: val.entry.durationSeconds,
    sources: val.entry.sources,
    publishedAt: new Date(val.publishedAt ?? val.submittedAt).toISOString(),
    license: val.license,
    forkedFrom: madeFrom(
      val.origin,
      val.forkedFrom === null ? null : credit(val.forkedFrom),
    ),
    narration: val.entry.narration,
  };
}

/** A card from its row, crediting the original while it is published. */
function cardOf(row: PublicationSql.CardRow): Card {
  const card = JSON.parse(row.card) as Omit<Publication.Entry, "narration">;
  return {
    id: row.galleryId,
    title: card.title,
    description: card.description,
    category: row.category as CategoryId,
    audience: card.audience,
    beats: card.beats,
    durationSeconds: card.durationSeconds,
    sources: card.sources,
    publishedAt: new Date(row.publishedAt).toISOString(),
    license:
      readStoryLicense({
        id: row.license,
        version: row.licenseVersion,
        credit: row.credit,
      }) ?? null,
    forkedFrom: madeFrom(
      Publication.originColumn(row.origin),
      row.forkedFrom === null || row.forkedTitle === null
        ? null
        : { id: row.forkedFrom, title: row.forkedTitle },
    ),
  };
}

/**
 * One page of the gallery: approved stories only, found in its
 * full-text index (publication-sql.ts) as search.ts says, in the order
 * asked for (the site's ranking.ts), from where a cursor left a search
 * begun earlier, as the gallery stood then. Popular and Top are read
 * from a snapshot of the ranking (rank/), which `snapshotFor` gives:
 * the one the cursor names while it is kept, else the newest.
 */
export function gallery(
  access: PublicationContextAccess,
  query: GalleryQuery,
  snapshotFor: (asked: number | undefined) => number,
): CardPage {
  const { sql } = access.context;
  // Words only, never FTS5 syntax; quoted as phrases in util/fts.ts.
  const terms = queryTerms(query.q);
  const sort = sortOf(query);
  const search = searchKey(terms, query.category, sort);
  const given = decodeCursor(query.cursor, search);
  const order: PublicationSql.Order =
    sort === "newest"
      ? {
          sort,
          asOf: given?.asOf ?? PublicationSql.selectGalleryTop(sql),
        }
      : { sort, snapshot: snapshotFor(given?.asOf) };
  const asOf = order.sort === "newest" ? order.asOf : order.snapshot;
  const limit = pageLimit(query.limit);
  // One more than the page, to know whether another follows.
  const found = PublicationSql.selectGalleryPage(sql, {
    terms,
    category: query.category,
    order,
    after:
      given === undefined ? undefined : { score: given.score, at: given.at },
    limit: limit + 1,
  });
  const counts: Partial<Record<CategoryId, number>> = {};
  for (const c of PublicationSql.countGallery(sql, terms, order)) {
    if (isCategoryId(c.category)) {
      counts[c.category] = c.stories;
    }
  }
  const total =
    query.category === undefined
      ? Object.values(counts).reduce((a, b) => a + b, 0)
      : (counts[query.category] ?? 0);
  const page = found.slice(0, limit);
  const last = page.at(-1);
  return {
    stories: page.map(cardOf),
    counts,
    total,
    next:
      found.length > limit && last !== undefined
        ? encodeCursor({
            search,
            asOf,
            score: last.score,
            at: last.at ?? last.publishedSeq,
            id: last.galleryId,
          })
        : null,
  };
}

/** How many stories a page of a person's public page holds. */
export const PROFILE_PAGE = 24;

/** One page of a person's published stories, as cards. */
export interface ProfileCards {
  readonly stories: readonly Card[];
  readonly total: number;
  readonly next: string | null;
}

/**
 * One page of the studio's stories in the gallery, newest published
 * first: the first, or the one after the page whose `next` is `cursor`
 * (util/keyset.ts), which names the last story shown by its place in
 * the order of publishing. A cursor of another list, or another
 * person's, gives the first page. Only published stories: one shared
 * by link alone has no row here to be found by.
 */
export function profile(
  access: PublicationContextAccess,
  studioId: string,
  cursor: unknown,
): ProfileCards {
  const { sql } = access.context;
  const list = listScope("profile", studioId);
  const at = decodeKeyset(cursor, list, ["int"] as const);
  const found = PublicationSql.selectProfilePage(
    sql,
    studioId,
    at?.[0],
    PROFILE_PAGE + 1,
  );
  const page = found.slice(0, PROFILE_PAGE);
  const last = page.at(-1);
  return {
    stories: page.map(cardOf),
    total: PublicationSql.countPublished(sql, studioId),
    next:
      found.length > PROFILE_PAGE && last !== undefined
        ? encodeKeyset(list, [last.publishedSeq])
        : null,
  };
}

/**
 * Indexes the published stories the gallery's index has no row for,
 * as those published before it was made; answers how many there were.
 */
export function reindex(access: PublicationContextAccess): number {
  const { sql } = access.context;
  const missing = PublicationSql.selectUnindexed(sql);
  for (const val of missing) {
    PublicationSql.indexSearch(sql, val);
  }
  return missing.length;
}

/** An approved story's card, or null for any other id. */
export function galleryStory(
  access: PublicationContextAccess,
  galleryId: string,
): Card | null {
  const { sql } = access.context;
  const val = PublicationSql.selectByGalleryId(sql, galleryId);
  if (val?.state !== "published") {
    return null;
  }
  const credit: Credit = (id) => {
    const original = PublicationSql.selectByGalleryId(sql, id);
    return original?.state === "published"
      ? { id, title: original.entry.title }
      : null;
  };
  return toStory(entryOf(val, credit));
}

/**
 * Where an approved story's snapshot is, and the license it is
 * published under, or null for any other id.
 */
export function snapshotOf(
  access: PublicationContextAccess,
  galleryId: string,
): {
  readonly storyId: string;
  readonly revision: string;
  readonly license: StoryLicense | null;
} | null {
  const val = PublicationSql.selectByGalleryId(access.context.sql, galleryId);
  return val?.state === "published"
    ? { storyId: val.storyId, revision: val.revision, license: val.license }
    : null;
}

/**
 * A fork's original as publishing the fork weighs it (site-ops.ts):
 * whose it is, and the license it is published under now, if it is
 * published; null for a gallery id that names no submission.
 */
export function originalOf(
  access: PublicationContextAccess,
  galleryId: string,
): {
  readonly studioId: string;
  readonly title: string;
  readonly published: boolean;
  /** Its license while it is published; null otherwise. */
  readonly license: StoryLicense | null;
} | null {
  const val = PublicationSql.selectByGalleryId(access.context.sql, galleryId);
  if (val === undefined) {
    return null;
  }
  const published = val.state === "published";
  return {
    studioId: val.studioId,
    title: val.entry.title,
    published,
    license: published ? val.license : null,
  };
}

/** What review reads of a submission: its standing and what it shows. */
export interface Submission extends Standing {
  /** The studio's id, as feedback names a person; never an address. */
  readonly author: string;
  readonly revision: string;
  readonly publishedAt: string | null;
  readonly entry: Publication.Entry;
}

function submissionOf(val: Publication.Val): Submission {
  return {
    ...standingOf(val),
    author: val.studioId,
    revision: val.revision,
    publishedAt:
      val.publishedAt === null ? null : new Date(val.publishedAt).toISOString(),
    entry: val.entry,
  };
}

/** How many submissions a page of review's list holds unless asked. */
export const REVIEW_PAGE = 50;

/** The most submissions one page of review's list holds. */
export const MAX_REVIEW_PAGE = 200;

/** One page of a state's submissions. */
export interface SubmissionPage {
  readonly submissions: readonly Submission[];
  /** The cursor of the next page, or null on the last. */
  readonly next: string | null;
}

/**
 * One page of the submissions in a state, oldest submitted first, for
 * review: the first, or the one after the page whose `next` is
 * `cursor` (util/keyset.ts), which names the last submission shown. A
 * cursor of another state's list, or one that cannot be read, gives
 * the first page. A submission submitted again moves to the end of its
 * queue, as it waits again.
 */
export function submissions(
  access: PublicationContextAccess,
  state: Publication.State,
  ask: { readonly cursor?: unknown; readonly limit?: unknown } = {},
): SubmissionPage {
  const list = `review:${state}`;
  const at = decodeKeyset(ask.cursor, list, ["int", "id"] as const);
  const limit = pageSize(ask.limit, REVIEW_PAGE, MAX_REVIEW_PAGE);
  const found = PublicationSql.listByState(
    access.context.sql,
    state,
    at === undefined ? undefined : { submittedAt: at[0], storyId: at[1] },
    limit + 1,
  );
  const page = found.slice(0, limit);
  const last = page.at(-1);
  return {
    submissions: page.map(submissionOf),
    next:
      found.length > limit && last !== undefined
        ? encodeKeyset(list, [last.submittedAt, last.storyId])
        : null,
  };
}

/** One submission by its gallery id, whatever its state, for review. */
export function submission(
  access: PublicationContextAccess,
  galleryId: string,
): Submission | null {
  const val = PublicationSql.selectByGalleryId(access.context.sql, galleryId);
  return val === undefined ? null : submissionOf(val);
}

/**
 * A studio's submission by its title, whatever its state, so the
 * maintainer's import (review-ops.ts) does not put a story in twice.
 */
export function submissionTitled(
  access: PublicationContextAccess,
  studioId: string,
  title: string,
): Submission | null {
  const val = PublicationSql.selectByStudioTitle(
    access.context.sql,
    studioId,
    title,
  );
  return val === undefined ? null : submissionOf(val);
}

/** Review's decision, or why it was refused, as a route answers it. */
export type Decided =
  | { readonly ok: true; readonly submission: Submission }
  | { readonly ok: false; readonly status: 400 | 404; readonly error: string };

/**
 * Review's decision on a submission; refused without a reason where one
 * is due. Answered rather than thrown, since an error's kind does not
 * survive the call from the route.
 */
export function decide(
  access: PublicationContextAccess,
  galleryId: string,
  decision: Publication.Decision,
  reason: string | null,
): Decided {
  const { context } = access;
  const had = PublicationSql.selectByGalleryId(context.sql, galleryId);
  if (had === undefined) {
    return {
      ok: false,
      status: 404,
      error: `no submission has the gallery id ${galleryId}`,
    };
  }
  let next: Publication.Val;
  try {
    next = Publication.decided(had, decision, reason, Date.now(), () =>
      PublicationSql.nextPublishedSeq(context.sql),
    );
  } catch (err) {
    return { ok: false, status: 400, error: (err as Error).message };
  }
  PublicationSql.upsert(context.sql, next);
  return { ok: true, submission: submissionOf(next) };
}

export type { PublicationContextAccess as ContextAccess };
