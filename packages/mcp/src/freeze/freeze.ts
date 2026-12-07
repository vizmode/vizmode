/**
 * Keeping a submission's snapshot (publication-r2.ts) in the
 * background. Submit answers as soon as the submission is recorded;
 * its story then makes its page and poster current and copies them,
 * with its content and public form, under the revision submitted, the
 * digest of what it shows, and tells PublicDomain, which lets review
 * read it. A story that changed since it was submitted, or that fails
 * every try, gives up, and its submission is held with the reason for
 * its author.
 */

import type * as Story from "../story/story.ts";

/** Why it was given up, as the author reads it: the story moved on. */
const CHANGED =
  "The story changed while it was being submitted. Submit it again once your assistant has finished.";

/** Why it was given up, as the author reads it: every try failed. */
const FAILED =
  "VizMode couldn't prepare the story for review. Submit it again in a few minutes.";

interface FreezeRef extends Story.Ref {
  /** The digest of what the submission shows (Publication.contentDigest). */
  readonly revision: string;
}

/** How a try ended: kept, or given up with the reason for the author. */
type FreezeOutcome =
  | { readonly kind: "kept" }
  | { readonly kind: "failed"; readonly reason: string };

interface FreezeVal extends FreezeRef {
  readonly requestedAt: number;
  /** When the alarm next tries it, in ms. */
  readonly due: number;
  /** How many tries failed. */
  readonly attempts: number;
  /** Null until it is kept or given up; then kept until PublicDomain is told. */
  readonly outcome: FreezeOutcome | null;
}

interface FreezeRow {
  readonly storyId: string;
  readonly revision: string;
  readonly requestedAt: number;
  readonly due: number;
  readonly attempts: number;
  readonly outcome: string | null;
  readonly reason: string | null;
}

function fromRow(row: FreezeRow): FreezeVal {
  const { outcome, reason, ...rest } = row;
  return {
    ...rest,
    outcome:
      outcome === "kept"
        ? { kind: "kept" }
        : outcome === "failed"
          ? { kind: "failed", reason: reason ?? "" }
          : null,
  };
}

export type {
  FreezeRef as Ref,
  FreezeVal as Val,
  FreezeRow as Row,
  FreezeOutcome as Outcome,
};
export { CHANGED, FAILED, fromRow };
