/**
 * The reports Claude files with scene_feedback on the hosted service,
 * kept for VizMode's developers. Each is core's FeedbackEntry, the
 * shape a local install writes to feedback.jsonl, with the fields a
 * hosted report always has made required, so that one lister reads
 * both (scripts/feedback.ts).
 *
 * Pure: the lister, which runs in Node, imports the key scheme too.
 */

import type { FeedbackEntry } from "@vizmode/core/hosted";

interface FeedbackVal extends FeedbackEntry {
  /** The person's opaque id, their studio's; never their email. */
  readonly person: string;
  readonly beats: number;
}

/** Where reports live in the media bucket, apart from what viewers fetch. */
const PREFIX = "feedback/";

/**
 * A report's key: its time first, so that keys sort as the reports were
 * filed, then a random suffix, since two may be filed in one moment.
 */
function objectKey(at: string): string {
  const bytes = crypto.getRandomValues(new Uint8Array(4));
  const suffix = [...bytes].map((b) => b.toString(16).padStart(2, "0"));
  return `${PREFIX}${at}-${suffix.join("")}.json`;
}

/** When the report under a key was filed, from the key alone. */
function filedAt(key: string): number | undefined {
  const m = /^feedback\/(.+)-[0-9a-f]{8}\.json$/.exec(key);
  const at = m === null ? Number.NaN : Date.parse(m[1]!);
  return Number.isNaN(at) ? undefined : at;
}

export type { FeedbackVal as Val };
export { PREFIX, objectKey, filedAt };
