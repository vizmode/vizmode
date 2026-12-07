/**
 * A story submitted to the gallery, and the rules of where it stands.
 *
 * A submission is what review saw: the gallery's fields (`entry`) and
 * the page and poster as they were when it was submitted, kept apart
 * from the story as `revision` (publication-r2.ts). The gallery shows
 * that, and only once approved, so a story changed after approval
 * reaches the gallery again only through review: publishing it again
 * submits the new revision, and takes the old one out meanwhile.
 *
 * States, as the site's contract names them: in review until a
 * decision; held for a person, or declined, each with a reason written
 * for the author; published once approved. Review is the maintainer's,
 * by hand (scripts/review.ts), until the review agent (#103) does it.
 */

import type { CategoryId } from "@vizmode/core/categories";
import type { Audience } from "@vizmode/scene/fold";

export type State = "in-review" | "held" | "published" | "declined";

/** What review decides. */
export type Decision = "approve" | "hold" | "decline";

/** A source as the gallery shows it (the site's contract's Source). */
export interface Source {
  readonly title: string;
  readonly by?: string;
  readonly year?: string;
  readonly url?: string;
}

/** The gallery's fields of a story, as submitted. */
export interface Entry {
  readonly title: string;
  readonly description: string;
  readonly audience: Audience;
  readonly beats: number;
  readonly durationSeconds: number;
  readonly sources: readonly Source[];
  /** Every line, as written, for search; never sent to a page. */
  readonly narration: readonly string[];
}

interface PublicationRef {
  readonly storyId: string;
}

interface PublicationDef extends PublicationRef {
  readonly studioId: string;
  readonly category: CategoryId;
  readonly revision: string;
  readonly entry: Entry;
  /**
   * The gallery id of the story this one was forked from, if that was
   * in the gallery when this was submitted: the gallery credits it for
   * as long as it is still there.
   */
  readonly forkedFrom: string | null;
}

interface PublicationVal extends PublicationDef {
  /** The gallery's id for it, kept across resubmissions; not the story's. */
  readonly galleryId: string;
  readonly state: State;
  readonly submittedAt: number;
  readonly decidedAt: number | null;
  readonly publishedAt: number | null;
  /**
   * Its place in the order of publishing while published, a number
   * that only grows; null out of the gallery.
   */
  readonly publishedSeq: number | null;
  readonly reason: string | null;
}

interface PublicationRow {
  readonly storyId: string;
  readonly galleryId: string;
  readonly studioId: string;
  readonly state: string;
  readonly category: string;
  readonly submittedAt: number;
  readonly decidedAt: number | null;
  readonly publishedAt: number | null;
  readonly publishedSeq: number | null;
  readonly reason: string | null;
  readonly revision: string;
  readonly entry: string;
  readonly forkedFrom: string | null;
}

function fromRow(row: PublicationRow): PublicationVal {
  return {
    ...row,
    state: row.state as State,
    category: row.category as CategoryId,
    entry: JSON.parse(row.entry) as Entry,
  };
}

/**
 * Where a submission stands after its author submits (again): the
 * same revision changes only its category, and stays where it was,
 * published included; a new revision, or one declined, goes to review,
 * keeping its gallery id. `superseded` is a revision whose snapshot is
 * no longer needed.
 */
function submitted(
  had: PublicationVal | undefined,
  def: PublicationDef,
  galleryId: string,
  now: number,
): { readonly val: PublicationVal; readonly superseded: string | null } {
  if (had !== undefined && had.studioId !== def.studioId) {
    throw new Error("this story is another person's");
  }
  if (
    had !== undefined &&
    had.revision === def.revision &&
    had.state !== "declined"
  ) {
    return {
      val: {
        ...had,
        category: def.category,
        entry: def.entry,
        forkedFrom: def.forkedFrom,
      },
      superseded: null,
    };
  }
  return {
    val: {
      ...def,
      galleryId: had?.galleryId ?? galleryId,
      state: "in-review",
      submittedAt: now,
      decidedAt: null,
      publishedAt: null,
      publishedSeq: null,
      reason: null,
    },
    superseded:
      had !== undefined && had.revision !== def.revision ? had.revision : null,
  };
}

/** The longest reason review may give, as the author reads it. */
export const REASON_LIMIT = 500;

/**
 * Where a submission stands after review decides: approved, it is in
 * the gallery from now, newest, at `seq` in the order of publishing;
 * held or declined, out of it, with the reason for its author, which
 * holding and declining require.
 */
function decided(
  had: PublicationVal,
  decision: Decision,
  reason: string | null,
  now: number,
  seq: () => number,
): PublicationVal {
  const why = reason?.trim() ?? "";
  if (decision === "approve") {
    // Approved again while published, it keeps its place.
    const kept = had.state === "published" && had.publishedSeq !== null;
    return {
      ...had,
      state: "published",
      decidedAt: now,
      publishedAt: kept ? had.publishedAt : now,
      publishedSeq: kept ? had.publishedSeq : seq(),
      reason: null,
    };
  }
  if (why === "") {
    throw new Error(
      `to ${decision} a story, say why, for its author to read: --reason "…"`,
    );
  }
  if (why.length > REASON_LIMIT) {
    throw new Error(
      `a reason is at most ${REASON_LIMIT} characters; this one has ${why.length}`,
    );
  }
  return {
    ...had,
    state: decision === "hold" ? "held" : "declined",
    decidedAt: now,
    publishedAt: null,
    publishedSeq: null,
    reason: why,
  };
}

export type {
  PublicationRef as Ref,
  PublicationDef as Def,
  PublicationVal as Val,
  PublicationRow as Row,
};
export { fromRow, submitted, decided };
