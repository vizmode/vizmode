/**
 * A story voicing its narration again on its own: lines whose speech
 * failed for a reason that may pass (core's retry.ts), such as R2
 * unavailable for a moment, are voiced again from the story's alarm,
 * at longer and longer pauses, for a day; and every time the story is
 * opened or played, lines it has without voice are voiced again too.
 * The lines play with captions meanwhile, and the readout says so.
 */

import type * as Story from "../story/story.ts";

interface NarrationVal extends Story.Ref {
  /** When the run of failures began, in ms. */
  readonly since: number;
  /** When the alarm next voices the lines, in ms; null while it does. */
  readonly due: number | null;
}

export type { NarrationVal as Val };
