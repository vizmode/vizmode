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
import * as PublicationR2 from "./publication-r2.ts";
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

/**
 * Where a change to a published story stands, as its owner is told:
 * the gallery shows the version review approved meanwhile.
 */
export interface ChangeStanding {
  readonly state: Publication.ChangeState;
  readonly submittedAt: string;
  readonly reason: string | null;
  readonly license: StoryLicense | null;
  /** Whether its snapshot is kept (Publication.Val's `prepared`). */
  readonly prepared: boolean;
}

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
  /**
   * Whether its snapshot is kept (Publication.Val's `prepared`): false
   * for a moment after it is submitted, and on one held because its
   * story could not keep it.
   */
  readonly prepared: boolean;
  /** The change waiting on it while it is published; null for none. */
  readonly change: ChangeStanding | null;
  /**
   * Whether its author said they may publish the pictures it shows from
   * outside VizMode, as they last submitted it: with the change waiting
   * on it, if one is in review or held, otherwise with it. Never public:
   * a rename sends the story to review again with their word.
   */
  readonly vouched: boolean;
}

export function standingOf(
  val: Publication.Val,
  change: Publication.Change | null = null,
): Standing {
  const latest = change !== null && change.state !== "declined" ? change : val;
  return {
    storyId: val.storyId,
    galleryId: val.galleryId,
    state: val.state,
    category: val.category,
    submittedAt: new Date(val.submittedAt).toISOString(),
    reason: val.reason,
    license: val.license,
    vouched: latest.picturesAt !== null,
    prepared: val.prepared,
    change:
      change === null
        ? null
        : {
            state: change.state,
            submittedAt: new Date(change.submittedAt).toISOString(),
            reason: change.reason,
            license: change.license,
            prepared: change.prepared,
          },
  };
}

/** A gallery id: 72 random bits, 12 characters, never the story's name. */
function newGalleryId(): string {
  return randomId(9);
}

/**
 * The digest of a published story's content (Publication.contentDigest)
 * where its row, from before there were digests, has none: read from
 * the snapshot review approved, its form and content, and kept. Those
 * are what the public sees, so what it shows counts as approved, and
 * the story submitted again unchanged waits for nothing. A row whose
 * form was never kept stays without one, and so anything submitted
 * again waits for review. Asked before `submit`, which can't wait.
 */
export async function digestApproved(
  access: PublicationContextAccess,
  ref: Publication.Ref,
): Promise<void> {
  const { context } = access;
  const had = PublicationSql.select(context.sql, ref);
  if (had?.state !== "published" || had.content !== null) {
    return;
  }
  const media = context.env.media;
  const form = await PublicationR2.getPublicStory(media, ref, had.revision);
  const content =
    form === null
      ? null
      : await PublicationR2.getContent(media, ref, had.revision);
  if (form === null || content === null) {
    return;
  }
  PublicationSql.setContent(
    context.sql,
    ref,
    had.revision,
    await Publication.contentDigest(form, content),
  );
}

/**
 * Writes a step's rows together, the story's and its change's, with no
 * await between them, so the object commits them as one.
 */
function put(sql: SqlStorage, step: Publication.Step): void {
  PublicationSql.upsert(sql, step.val);
  PublicationSql.putChange(sql, step.val, step.change);
}

/** A submission recorded: where it stands, and what its caller does next. */
export interface Submitted {
  readonly standing: Standing;
  /** Revisions whose snapshots nothing needs any more, for the caller to delete. */
  readonly superseded: readonly string[];
  /**
   * Whether the revision submitted waits to be prepared, for the caller
   * to ask its story to keep its snapshot (StoryDomain's prepare).
   */
  readonly prepare: boolean;
}

/**
 * Submits the story, or submits it again (Publication.submitted says
 * where it then stands), at once: its snapshot is kept after, in the
 * background, and until then review neither reads nor decides on it.
 */
export function submit(
  access: PublicationContextAccess,
  def: Publication.Def,
): Submitted {
  const { context } = access;
  const had = PublicationSql.select(context.sql, def);
  const waiting = PublicationSql.selectChange(context.sql, def);
  let next: Publication.Step;
  try {
    next = Publication.submitted(had, waiting, def, newGalleryId(), Date.now());
  } catch (err) {
    throw new HttpError(403, (err as Error).message);
  }
  put(context.sql, next);
  const named = next.change?.revision === def.revision ? next.change : next.val;
  return {
    standing: standingOf(next.val, next.change),
    superseded: next.superseded,
    prepare:
      named.revision === def.revision &&
      named.state === "in-review" &&
      !named.prepared,
  };
}

/**
 * Records that the story kept the snapshot of `revision`: the
 * submission or change that names it is prepared, if it waits in
 * review (Publication.prepared). Answers whether either names it, so
 * its snapshot is to stay, and whether review may now read one.
 */
export function prepared(
  access: PublicationContextAccess,
  owner: { readonly storyId: string; readonly studioId: string },
  revision: string,
): { readonly wanted: boolean; readonly ready: boolean } {
  const { context } = access;
  const had = PublicationSql.select(context.sql, owner);
  if (had === undefined || had.studioId !== owner.studioId) {
    return { wanted: false, ready: false };
  }
  const next = Publication.prepared(
    had,
    PublicationSql.selectChange(context.sql, owner),
    revision,
  );
  if (next === undefined) {
    return { wanted: false, ready: false };
  }
  if (next.ready) {
    put(context.sql, { ...next, superseded: [] });
  }
  return { wanted: next.wanted, ready: next.ready };
}

/**
 * Records that the story could not keep the snapshot of `revision`:
 * the submission or change that names it, if it waits in review
 * unprepared, is held with `reason`, for its author to read and
 * submit it again (Publication.unprepared). Answers whether one was.
 */
export function unprepared(
  access: PublicationContextAccess,
  owner: { readonly storyId: string; readonly studioId: string },
  revision: string,
  reason: string,
): boolean {
  const { context } = access;
  const had = PublicationSql.select(context.sql, owner);
  if (had === undefined || had.studioId !== owner.studioId) {
    return false;
  }
  const next = Publication.unprepared(
    had,
    PublicationSql.selectChange(context.sql, owner),
    revision,
    reason,
  );
  if (next === undefined) {
    return false;
  }
  put(context.sql, next);
  return true;
}

/**
 * What waits in review to be prepared, submitted at `before` or
 * earlier, oldest first: for PublicDomain's alarm, to ask each story
 * again should the first ask be lost.
 */
export function preparing(
  access: PublicationContextAccess,
  before: number,
  limit: number,
): PublicationSql.Preparing[] {
  return PublicationSql.selectPreparing(access.context.sql, before, limit);
}

/**
 * Takes the story out of the gallery, or out of review: its submission
 * is gone, and any change waiting on it, and so its gallery id finds
 * nothing. Answers the revisions whose snapshots nothing needs any more.
 */
export function withdraw(
  access: PublicationContextAccess,
  owner: { readonly storyId: string; readonly studioId: string },
): string[] {
  const { context } = access;
  const had = PublicationSql.select(context.sql, owner);
  if (had === undefined || had.studioId !== owner.studioId) {
    return [];
  }
  const waiting = PublicationSql.selectChange(context.sql, owner);
  PublicationSql.deleteByStory(context.sql, owner);
  return [
    ...new Set([
      had.revision,
      ...(waiting === undefined ? [] : [waiting.revision]),
    ]),
  ];
}

/** The standing of each of these stories that has been submitted. */
export function standings(
  access: PublicationContextAccess,
  storyIds: readonly string[],
): Standing[] {
  const { sql } = access.context;
  const changes = new Map(
    PublicationSql.selectChanges(sql, storyIds).map((c) => [c.storyId, c]),
  );
  return PublicationSql.selectByStories(sql, storyIds).map((val) =>
    standingOf(val, changes.get(val.storyId) ?? null),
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
    revision: val.revision,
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
export function cardOf(row: PublicationSql.CardRow): Card {
  const card = JSON.parse(row.card) as Omit<Publication.Entry, "narration">;
  return {
    id: row.galleryId,
    revision: row.revision,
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
    // A search lists stories alone: a card for each.
    cards: total,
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

/**
 * The cards of these stories, by story, those that are published: as a
 * folded page of the gallery (rank/) and a series (series-page/) list
 * them.
 */
export function cardsByStory(
  access: PublicationContextAccess,
  storyIds: readonly string[],
): Map<string, Card> {
  return new Map(
    PublicationSql.selectCardsByStories(access.context.sql, storyIds).map(
      (row) => [row.storyId, cardOf(row)],
    ),
  );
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
 * Indexes the published stories the gallery's index has no row for:
 * those published before it was made, and all of them when the
 * categories' labels it holds have changed (PublicationSql.relabel).
 * Answers their story ids, for the read model to be written again.
 */
export function reindex(access: PublicationContextAccess): string[] {
  const { sql } = access.context;
  PublicationSql.relabel(sql);
  const missing = PublicationSql.selectUnindexed(sql);
  for (const val of missing) {
    PublicationSql.indexSearch(sql, val);
  }
  return missing.map((val) => val.storyId);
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
 * published under, or null for any other id: the version review
 * approved, never a change waiting on it. With its category as it
 * stands, which its snapshot does not keep.
 */
export function snapshotOf(
  access: PublicationContextAccess,
  galleryId: string,
): {
  readonly storyId: string;
  readonly revision: string;
  readonly category: CategoryId;
  readonly license: StoryLicense | null;
} | null {
  const val = PublicationSql.selectByGalleryId(access.context.sql, galleryId);
  return val?.state === "published"
    ? {
        storyId: val.storyId,
        revision: val.revision,
        category: val.category,
        license: val.license,
      }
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
  readonly storyId: string;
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
    storyId: val.storyId,
    title: val.entry.title,
    published,
    license: published ? val.license : null,
  };
}

/**
 * What review reads of what it decides on: a story's own submission,
 * or the change waiting on a published one (`target`), with what it
 * shows. For a change, its state, time, reason, license, revision and
 * entry are the change's, and `changed` names what it shows the public
 * that the published version does not.
 */
export interface Submission extends Standing {
  /** The studio's id, as feedback names a person; never an address. */
  readonly author: string;
  readonly revision: string;
  readonly publishedAt: string | null;
  readonly entry: Publication.Entry;
  readonly target: Publication.Target;
  /** For a change, Publication.changedOf; empty for a story's own. */
  readonly changed: readonly string[];
}

function submissionOf(
  val: Publication.Val,
  change: Publication.Change | null,
  target: Publication.Target,
): Submission {
  const base = {
    ...standingOf(val, change),
    author: val.studioId,
    publishedAt:
      val.publishedAt === null ? null : new Date(val.publishedAt).toISOString(),
  };
  if (target === "story" || change === null) {
    return {
      ...base,
      revision: val.revision,
      entry: val.entry,
      target: "story",
      changed: [],
    };
  }
  return {
    ...base,
    state: change.state,
    submittedAt: new Date(change.submittedAt).toISOString(),
    reason: change.reason,
    license: change.license,
    prepared: change.prepared,
    revision: change.revision,
    entry: change.entry,
    target: "change",
    changed: Publication.changedOf(val, change),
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
 * One page of what is in a state, oldest submitted first, for review:
 * stories' own submissions and changes waiting on published ones
 * (PublicationSql.listByState). The first page, or the one after the
 * page whose `next` is `cursor` (util/keyset.ts), which names the last
 * one shown. A cursor of another state's list, or one that cannot be
 * read, gives the first page. A submission submitted again moves to
 * the end of its queue, as it waits again.
 */
export function submissions(
  access: PublicationContextAccess,
  state: Publication.State,
  ask: { readonly cursor?: unknown; readonly limit?: unknown } = {},
): SubmissionPage {
  const { sql } = access.context;
  const list = `review:${state}`;
  const at = decodeKeyset(ask.cursor, list, ["int", "id"] as const);
  const limit = pageSize(ask.limit, REVIEW_PAGE, MAX_REVIEW_PAGE);
  const found = PublicationSql.listByState(
    sql,
    state,
    at === undefined ? undefined : { submittedAt: at[0], storyId: at[1] },
    limit + 1,
  );
  const page = found.slice(0, limit);
  const last = page.at(-1);
  const ids = page.map((q) => q.storyId);
  const vals = new Map(
    PublicationSql.selectByStories(sql, ids).map((v) => [v.storyId, v]),
  );
  const changes = new Map(
    PublicationSql.selectChanges(sql, ids).map((c) => [c.storyId, c]),
  );
  return {
    submissions: page.flatMap((q) => {
      const val = vals.get(q.storyId);
      return val === undefined
        ? []
        : [submissionOf(val, changes.get(q.storyId) ?? null, q.target)];
    }),
    next:
      found.length > limit && last !== undefined
        ? encodeKeyset(list, [last.submittedAt, last.storyId])
        : null,
  };
}

/**
 * What review would decide on by a gallery id, whatever its state: the
 * change waiting on the story while one waits, else the story's own
 * submission (Publication.targetOf), unless `target` says which. Null
 * for no such submission, or a change asked for where none is.
 */
export function submission(
  access: PublicationContextAccess,
  galleryId: string,
  target?: Publication.Target,
): Submission | null {
  const { sql } = access.context;
  const val = PublicationSql.selectByGalleryId(sql, galleryId);
  if (val === undefined) {
    return null;
  }
  const waiting = PublicationSql.selectChange(sql, val);
  const on = Publication.targetOf(waiting, target);
  if (on === "change" && waiting === undefined) {
    return null;
  }
  return submissionOf(val, waiting ?? null, on);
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
  const { sql } = access.context;
  const val = PublicationSql.selectByStudioTitle(sql, studioId, title);
  return val === undefined
    ? null
    : submissionOf(val, PublicationSql.selectChange(sql, val) ?? null, "story");
}

/** Review's decision, or why it was refused, as a route answers it. */
export type Decided =
  | {
      readonly ok: true;
      readonly submission: Submission;
      /** Revisions whose snapshots nothing shows any more, to delete. */
      readonly superseded: readonly string[];
    }
  | {
      readonly ok: false;
      readonly status: 400 | 404 | 409;
      readonly error: string;
    };

/**
 * Review's decision on a story, or on the change waiting on it
 * (`target`, as `submission` resolves it); refused without a reason
 * where one is due. Answered rather than thrown, since an error's kind
 * does not survive the call from the route.
 */
export function decide(
  access: PublicationContextAccess,
  galleryId: string,
  decision: Publication.Decision,
  reason: string | null,
  target?: Publication.Target,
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
  const waiting = PublicationSql.selectChange(context.sql, had);
  const on = Publication.targetOf(waiting, target);
  const shown = on === "change" ? waiting : had;
  let next: Publication.Step;
  try {
    next = Publication.judged(
      had,
      waiting,
      on,
      decision,
      reason,
      Date.now(),
      () => PublicationSql.nextPublishedSeq(context.sql),
    );
  } catch (err) {
    // Still being prepared, it can be decided on in a moment.
    const preparing = shown?.state === "in-review" && !shown.prepared;
    return {
      ok: false,
      status: preparing ? 409 : 400,
      error: (err as Error).message,
    };
  }
  put(context.sql, next);
  return {
    ok: true,
    submission: submissionOf(
      next.val,
      next.change,
      on === "change" && next.change !== null ? "change" : "story",
    ),
    superseded: next.superseded,
  };
}

export type { PublicationContextAccess as ContextAccess };
