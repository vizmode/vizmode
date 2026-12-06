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

/**
 * The report's id, from its key: its time and random suffix, the shape
 * of a local report's id (`vizmode feedback`). Undefined for a key that
 * holds no report.
 */
function reportId(key: string): string | undefined {
  return /^feedback\/([^/]+-[0-9a-f]{8})\.json$/.exec(key)?.[1];
}

function reportKey(id: string): string {
  return `${PREFIX}${id}.json`;
}

/**
 * Where triage keeps its records (scripts/feedback.ts): one object per
 * report in each state it reached, `acknowledged/`, `escalated/` or
 * `cleared/`, created only where none is. A cleared record names the
 * report and its disposition and nothing of its message. Apart from
 * `feedback/`, so that listing reports never pages through them.
 */
const TRIAGE_PREFIX = "feedback-triage/";

function triageKey(state: string, id: string): string {
  return `${TRIAGE_PREFIX}${state}/${id}.json`;
}

export type { FeedbackVal as Val };
export { PREFIX, TRIAGE_PREFIX, objectKey, reportId, reportKey, triageKey };
