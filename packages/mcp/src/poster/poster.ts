/**
 * An explainer's poster: the moment that stands for it (core's
 * Session.poster), drawn by its engine isolate and kept in R2, for the
 * person's list of explainers and, later, a gallery.
 */

import type * as Story from "../story/story.ts";

interface PosterVal extends Story.Ref {
  /** A digest of what the picture shows; null when there is none. */
  readonly stamp: string | null;
  /** The moment drawn: a beat, and "start", "end" or a word. */
  readonly beat: string | null;
  readonly at: string | null;
  readonly bytes: number | null;
  /** When it was drawn, in ms. */
  readonly drawn: number | null;
  /** Changes since that may have changed it, not yet looked at. */
  readonly stale: number;
  /**
   * When the alarm draws it, while it is stale: a moment after the last
   * change. Null on a row from before this was kept, due at once.
   */
  readonly due: number | null;
}

/** A poster as the Worker serves it. */
interface PosterServed {
  readonly stamp: string;
  readonly bytes: number;
}

export type { PosterVal as Val, PosterServed as Served };
