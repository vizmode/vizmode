/**
 * A story's audience as the author meets it: what to write for it, said
 * in every readout so it stays in view, and the check of the setting
 * itself. What the audience changes in the telling is in the scene's
 * audience.ts.
 */

import type { Audience } from "@vizmode/scene/fold";
import { AUDIENCE, AUDIENCES } from "@vizmode/scene/fold";

/** How to write for an audience, in a line. */
export function audienceAdvice(audience: Audience): string {
  const a = AUDIENCE[audience];
  switch (audience) {
    case "child":
      return `lines of ${a.maxWords} words or fewer, one idea each, in everyday words; text ${a.minText} or larger; few things on screen at once, each named as it appears; the voice rests longer between lines`;
    case "expert":
      return "the field's own terms without defining them, denser pictures, and a quicker pace";
    case "general":
      return "plain words, terms defined as they come";
  }
}

/** The problem with a story's "audience", written for its author, if any. */
export function audienceError(value: unknown): string | undefined {
  return AUDIENCES.includes(value as Audience)
    ? undefined
    : `story.audience: who the story is told to, one of ${AUDIENCES.map((a) => `"${a}"`).join(", ")}; "child" slows the narration, asks for larger text and shorter lines`;
}
