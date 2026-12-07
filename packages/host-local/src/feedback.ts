/**
 * Feedback as `vizmode feedback` prints it. The hosted service's
 * `review feedback` (packages/mcp/scripts/review.ts) prints with the
 * same functions, so
 * a report reads the same whether it was filed on this computer or on
 * mcp.vizmode.ai.
 */

import type { FeedbackEntry } from "@vizmode/core";

/**
 * The moment `--since` names: a span back from `now`, such as `7d`,
 * `12h` or `30m`, or a date or time as Date.parse reads it. Undefined
 * when it is neither.
 */
export function feedbackSince(
  given: string,
  now: number = Date.now(),
): number | undefined {
  const span = /^(\d+(?:\.\d+)?)([dhm])$/.exec(given.trim());
  if (span !== null) {
    const unit = { d: 86_400_000, h: 3_600_000, m: 60_000 }[span[2]!]!;
    return now - Number(span[1]) * unit;
  }
  const at = Date.parse(given);
  return Number.isNaN(at) ? undefined : at;
}

/** The reports filed at or after `since`, oldest first. */
export function feedbackFrom(
  entries: Iterable<FeedbackEntry>,
  since?: number,
): FeedbackEntry[] {
  return [...entries]
    .filter((e) => since === undefined || Date.parse(e.at) >= since)
    .sort((a, b) => a.at.localeCompare(b.at));
}

/**
 * The reports as text, each a heading line and its message indented
 * under it, or as JSON lines, one report each, as feedback.jsonl holds
 * them. A hosted report's heading also names its story's title and
 * length, its client and its person, which a local one does not have.
 */
export function formatFeedback(
  entries: readonly FeedbackEntry[],
  json = false,
): string {
  if (json) {
    return entries.map((e) => `${JSON.stringify(e)}\n`).join("");
  }
  return entries
    .map((e) => formatReport(`${e.at}  ${reportSubject(e)}`, e))
    .join("");
}

/**
 * What a report is about, for its heading: its session and beat, then
 * whatever else it knows of the story, its client and its person.
 */
export function reportSubject(e: FeedbackEntry): string {
  const about = [
    ...(e.title === undefined ? [] : [JSON.stringify(e.title)]),
    ...(e.beats === undefined
      ? []
      : [`${e.beats} beat${e.beats === 1 ? "" : "s"}`]),
    ...(e.client === undefined ? [] : [e.client]),
    ...(e.person === undefined ? [] : [`person ${e.person}`]),
  ];
  return `${e.session}${e.beat === "" ? "" : ` ${e.beat}`}${about.length === 0 ? "" : `  (${about.join(", ")})`}`;
}

/** A heading line, then the report's message indented under it. */
export function formatReport(heading: string, e: FeedbackEntry): string {
  return `${heading}\n  ${e.message.replace(/\n/g, "\n  ")}\n\n`;
}
