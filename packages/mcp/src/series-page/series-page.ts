/**
 * A series as the public may see it, in the PublicDomain (PLAN.md,
 * "Series"): its page (SeriesPage), the mirror of its stories in
 * order while it is shared or submitted (the listing), and its
 * submission to the gallery, with the rules of where that stands.
 *
 * A published series' title and description are the author's words on
 * a public page and card of their own, so review reads them, as text,
 * by the same standards and agent as a story's (verdict/). A change to
 * them waits in review while the gallery keeps the approved words, as a
 * story's change does. Its shelf, cover, order and stories never wait:
 * they carry no words of the author's, and each story is reviewed as
 * itself.
 *
 * Who sees what is decided here, from the rows alone (visibleOf):
 * every story by its own state, never by the series'.
 */

import type { CategoryId } from "@vizmode/core/categories";
import { isCategoryId } from "@vizmode/core/categories";
import { REASON_LIMIT } from "../publication/publication.ts";
import type * as Publication from "../publication/publication.ts";
import { canonicalJson, digestOf } from "../util/digest.ts";

interface PageRef {
  readonly pageId: string;
}

interface PageDef extends PageRef {
  readonly studioId: string;
  readonly seriesId: string;
}

/** What the studio last told of a series, kept while it is shared or submitted. */
interface Live {
  readonly title: string;
  readonly description: string | null;
  readonly category: CategoryId | null;
  readonly coverStoryId: string | null;
}

interface PageVal extends PageDef {
  readonly shared: boolean;
  readonly sharedAt: number | null;
  readonly createdAt: number;
  /** Null while the series is neither shared nor submitted. */
  readonly live: Live | null;
}

interface PageRow extends PageDef {
  readonly shared: number;
  readonly sharedAt: number | null;
  readonly createdAt: number;
  readonly title: string | null;
  readonly description: string | null;
  readonly category: string | null;
  readonly coverStoryId: string | null;
}

function fromPageRow(row: PageRow): PageVal {
  return {
    pageId: row.pageId,
    studioId: row.studioId,
    seriesId: row.seriesId,
    shared: row.shared === 1,
    sharedAt: row.sharedAt,
    createdAt: row.createdAt,
    live:
      row.title === null
        ? null
        : {
            title: row.title,
            description: row.description,
            category: isCategoryId(row.category) ? row.category : null,
            coverStoryId: row.coverStoryId,
          },
  };
}

/** A series' words as review reads them. */
interface Entry {
  readonly title: string;
  readonly description: string;
}

/** The digest of an entry, which a verdict names as its revision. */
function entryRevision(entry: Entry): Promise<string> {
  return digestOf(
    canonicalJson({ title: entry.title, description: entry.description }),
  );
}

interface Change {
  readonly entry: Entry;
  readonly revision: string;
  readonly state: Publication.ChangeState;
  readonly submittedAt: number;
  readonly decidedAt: number | null;
  readonly reason: string | null;
}

interface SubmissionVal extends PageRef {
  readonly studioId: string;
  readonly state: Publication.State;
  readonly entry: Entry;
  readonly revision: string;
  readonly submittedAt: number;
  readonly decidedAt: number | null;
  readonly publishedAt: number | null;
  readonly reason: string | null;
  /** New words waiting on a published series; null for none. */
  readonly change: Change | null;
}

interface SubmissionRow extends PageRef {
  readonly studioId: string;
  readonly state: string;
  readonly entry: string;
  readonly revision: string;
  readonly submittedAt: number;
  readonly decidedAt: number | null;
  readonly publishedAt: number | null;
  readonly reason: string | null;
  readonly change: string | null;
  readonly changeRevision: string | null;
  readonly changeState: string | null;
  readonly changeSubmittedAt: number | null;
  readonly changeDecidedAt: number | null;
  readonly changeReason: string | null;
}

function fromSubmissionRow(row: SubmissionRow): SubmissionVal {
  return {
    pageId: row.pageId,
    studioId: row.studioId,
    state: row.state as Publication.State,
    entry: JSON.parse(row.entry) as Entry,
    revision: row.revision,
    submittedAt: row.submittedAt,
    decidedAt: row.decidedAt,
    publishedAt: row.publishedAt,
    reason: row.reason,
    change:
      row.change === null ||
      row.changeRevision === null ||
      row.changeState === null ||
      row.changeSubmittedAt === null
        ? null
        : {
            entry: JSON.parse(row.change) as Entry,
            revision: row.changeRevision,
            state: row.changeState as Publication.ChangeState,
            submittedAt: row.changeSubmittedAt,
            decidedAt: row.changeDecidedAt,
            reason: row.changeReason,
          },
  };
}

/**
 * Where a series stands after its owner submits these words (again):
 *
 * - published, the same words: any change waiting is withdrawn, since
 *   the owner has gone back to what the gallery shows;
 * - published, other words: the gallery keeps the approved words, and
 *   these wait as its change, in review; the same change submitted
 *   again keeps its place and state, unless it was declined;
 * - not published, the same words, and not declined: as it was;
 * - otherwise a new submission in review.
 */
function submitted(
  had: SubmissionVal | undefined,
  def: { readonly studioId: string; readonly pageId: string },
  entry: Entry,
  revision: string,
  now: number,
): SubmissionVal {
  if (had !== undefined && had.studioId !== def.studioId) {
    throw new Error("this series is another person's");
  }
  if (had?.state === "published") {
    if (had.revision === revision) {
      return { ...had, change: null };
    }
    if (
      had.change !== null &&
      had.change.state !== "declined" &&
      had.change.revision === revision
    ) {
      return had;
    }
    return {
      ...had,
      change: {
        entry,
        revision,
        state: "in-review",
        submittedAt: now,
        decidedAt: null,
        reason: null,
      },
    };
  }
  if (
    had !== undefined &&
    had.state !== "declined" &&
    had.revision === revision
  ) {
    return had;
  }
  return {
    pageId: def.pageId,
    studioId: def.studioId,
    state: "in-review",
    entry,
    revision,
    submittedAt: now,
    decidedAt: null,
    publishedAt: null,
    reason: null,
    change: null,
  };
}

/**
 * What a decision is on unless review says: the change while one waits
 * (in review or held), else the series' own submission. `own` asks for
 * the series itself, as to take it out of the gallery.
 */
function onChange(had: SubmissionVal, own: boolean): boolean {
  return !own && had.change !== null && had.change.state !== "declined";
}

/** What review decides on now: the waiting change's words, or the series'. */
function waitingOf(had: SubmissionVal): {
  readonly state: Publication.State;
  readonly entry: Entry;
  readonly revision: string;
  readonly change: boolean;
} {
  return onChange(had, false)
    ? {
        state: had.change!.state,
        entry: had.change!.entry,
        revision: had.change!.revision,
        change: true,
      }
    : {
        state: had.state,
        entry: had.entry,
        revision: had.revision,
        change: false,
      };
}

/** The reason for holding or declining; refused if missing or too long. */
function reasonFor(
  decision: Publication.Decision,
  reason: string | null,
): string {
  const why = reason?.trim() ?? "";
  if (why === "") {
    throw new Error(
      `to ${decision} a series, say why, for its author to read: --reason "…"`,
    );
  }
  if (why.length > REASON_LIMIT) {
    throw new Error(
      `a reason is at most ${REASON_LIMIT} characters; this one has ${why.length}`,
    );
  }
  return why;
}

/**
 * Where a series stands after review decides: on its change, approved,
 * the change's words take the approved ones' place, keeping its place
 * in the gallery; held or declined, the gallery keeps what it showed.
 * On the series itself, approved, it is in the gallery from now (or
 * stays, if it was); held or declined, it leaves it, and any change
 * goes with it.
 */
function judged(
  had: SubmissionVal,
  own: boolean,
  decision: Publication.Decision,
  reason: string | null,
  now: number,
): SubmissionVal {
  if (onChange(had, own)) {
    const change = had.change!;
    if (decision === "approve") {
      return {
        ...had,
        entry: change.entry,
        revision: change.revision,
        submittedAt: change.submittedAt,
        decidedAt: now,
        reason: null,
        change: null,
      };
    }
    return {
      ...had,
      change: {
        ...change,
        state: decision === "hold" ? "held" : "declined",
        decidedAt: now,
        reason: reasonFor(decision, reason),
      },
    };
  }
  if (decision === "approve") {
    return {
      ...had,
      state: "published",
      decidedAt: now,
      publishedAt: had.state === "published" ? had.publishedAt : now,
      reason: null,
    };
  }
  return {
    ...had,
    state: decision === "hold" ? "held" : "declined",
    decidedAt: now,
    publishedAt: null,
    reason: reasonFor(decision, reason),
    change: null,
  };
}

/** A story of a series, with what decides who may see it. */
interface Member {
  readonly storyId: string;
  readonly position: number;
  /** Its page's id; null for a story that has none yet. */
  readonly page: string | null;
  /** Whether anyone with its link may watch it. */
  readonly shared: boolean;
  /** Its gallery id while it is published; null otherwise. */
  readonly galleryId: string | null;
  /** Its submission's state, if it has one. */
  readonly state: Publication.State | null;
}

/** Who is looking: anyone, by the series' published page or by its link. */
type Seeing = "published" | "shared";

/**
 * The members a viewer may see, in order: of a published series, only
 * its published stories, as review approved them; of a shared one, its
 * stories shared by link or published. Never one that is private.
 */
function visibleOf(members: readonly Member[], seeing: Seeing): Member[] {
  return members.filter((m) =>
    seeing === "published"
      ? m.galleryId !== null
      : m.galleryId !== null || m.shared,
  );
}

export type {
  PageRef,
  PageDef,
  PageVal,
  PageRow,
  Live,
  Entry,
  Change,
  SubmissionVal,
  SubmissionRow,
  Member,
  Seeing,
};
export {
  fromPageRow,
  fromSubmissionRow,
  entryRevision,
  submitted,
  judged,
  onChange,
  waitingOf,
  visibleOf,
};
