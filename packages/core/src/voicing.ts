/**
 * Lines whose speech failed, as a session keeps them: for the readout,
 * which tells the model plainly which lines are still being voiced and
 * which never will be, and for trying the passing failures again.
 *
 * A failure that may pass (retry.ts's whenToRetry) leaves its line
 * silent, with captions, until the session voices it again on its own
 * or when the line is next needed; nothing about the beat is wrong, so
 * the model is told not to send it again. A failure that will not pass
 * says so, with what failed, so the model can tell the user.
 */

import { whenToRetry } from "./retry.ts";

/** The steps of making a line's speech, as the readout names them. */
export type VoiceStep =
  | "finding speech made before"
  | "checking the voice allowance"
  | "making the speech"
  | "storing the audio";

export interface VoiceFailure {
  readonly beat: string;
  /** The version of the beat it failed for (BeatEntry.committed). */
  readonly committed: string;
  readonly line: string;
  /** Whether it may pass, so the line is voiced again on its own. */
  readonly passing: boolean;
  /** What failed, in words for the model: the step, and the error's own. */
  readonly reason: string;
}

/** The most of an error's own words a readout repeats. */
const SAID = 200;

/** A line's failure at `step`, judged by whether it may pass. */
export function voiceFailure(
  at: {
    readonly beat: string;
    readonly committed: string;
    readonly line: string;
  },
  step: VoiceStep,
  err: unknown,
): VoiceFailure {
  const words = (err instanceof Error ? err.message : String(err))
    .replace(/\s+/g, " ")
    .trim();
  const said = words.length > SAID ? `${words.slice(0, SAID - 1)}…` : words;
  return {
    ...at,
    passing: whenToRetry(err) !== "never",
    reason: `${step} failed${said === "" ? "" : `: ${said}`}`,
  };
}

/** "b4 l1, l2; b5 l3", beats in the order given. */
function which(
  failures: readonly { readonly beat: string; readonly line: string }[],
): string {
  const byBeat = new Map<string, string[]>();
  for (const f of failures) {
    const lines = byBeat.get(f.beat) ?? [];
    lines.push(f.line);
    byBeat.set(f.beat, lines);
  }
  return [...byBeat]
    .map(([beat, lines]) => `${beat} ${lines.join(", ")}`)
    .join("; ");
}

/**
 * The readout's lines for lines without voice yet: those whose speech
 * is `slow`, still being made after longer than usual (waiting its
 * turn, or being retried), then those whose speech failed, one line
 * for each reason, those that may pass first, then those `held` with
 * captions while the meter pauses voice, which it voices once it allows,
 * then those `kept` with captions, as for want of minutes, which are
 * voiced only if the user asks, from the player's captions button.
 */
export function voiceLines(
  failures: readonly VoiceFailure[],
  slow: readonly { readonly beat: string; readonly line: string }[] = [],
  held: readonly { readonly beat: string; readonly line: string }[] = [],
  kept: readonly { readonly beat: string; readonly line: string }[] = [],
): string[] {
  const waiting =
    held.length === 0
      ? []
      : [
          `voice: not voiced yet: ${which(held)} (voice is paused). ${held.length === 1 ? "It plays" : "They play"} with captions until then, and ${held.length === 1 ? "is" : "are"} voiced on ${held.length === 1 ? "its" : "their"} own once voice resumes, when the pause's own voice line says. Nothing needs to be sent or committed again.`,
        ];
  const making =
    slow.length === 0
      ? []
      : [
          `voice: still being voiced: ${which(slow)}. ${slow.length === 1 ? "It is" : "They are"} taking longer than usual, and ${slow.length === 1 ? "it plays" : "they play"} with captions until the voice lands. Nothing needs to be sent again.`,
        ];
  const asked =
    kept.length === 0
      ? []
      : [
          `voice: no narration: ${which(kept)} (voice is paused, as its own voice line says). ${kept.length === 1 ? "It plays" : "They play"} with captions, and VizMode does not voice ${kept.length === 1 ? "it" : "them"} later on its own: the user can narrate the story from the captions button in the player. Nothing needs to be sent or committed again.`,
        ];
  return [...making, ...failureLines(failures), ...waiting, ...asked];
}

function failureLines(failures: readonly VoiceFailure[]): string[] {
  const groups = new Map<string, VoiceFailure[]>();
  for (const f of failures) {
    const k = `${f.passing ? 0 : 1}\u0000${f.reason}`;
    const group = groups.get(k) ?? [];
    group.push(f);
    groups.set(k, group);
  }
  return [...groups]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([, group]) => {
      const first = group[0]!;
      const one = group.length === 1;
      return first.passing
        ? `voice: not voiced yet: ${which(group)} (${first.reason}). That may pass, so VizMode is voicing ${one ? "it" : "them"} again on its own, and ${one ? "it plays" : "they play"} with captions until then. Nothing needs to be sent again.`
        : `voice: not voiced: ${which(group)} (${first.reason}). Trying again would not change that, so VizMode does not retry; ${one ? "the line plays" : "the lines play"} with captions.`;
    });
}
