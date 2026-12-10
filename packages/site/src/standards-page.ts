/**
 * The gallery standards page's content (pages/standards.astro), from
 * core's standards.ts: the same words the review agent's prompt gives
 * Claude, so the page and the review can never say different things.
 */

import type { Standard } from "@vizmode/core/standards";
import {
  GALLERY_AUDIENCE,
  OPEN_DISCUSSION,
  SECOND_CHECK,
  STANDARDS,
  STANDARDS_NOTES,
  STANDARDS_PRINCIPLE,
  STANDARDS_SCOPE,
  STANDARDS_VERSION,
} from "@vizmode/core/standards";

/** One line of a standard as the page shows it: its label and its words. */
export interface StandardRow {
  readonly label: string;
  readonly text: string;
  readonly tone: "welcome" | "held" | "declined" | "never";
}

/** What a standard that never declines a story says in its place. */
export const NEVER_DECLINED =
  "Never declined for this alone: a person decides.";

export function rowsOf(s: Standard): StandardRow[] {
  return [
    { label: "Welcome", text: s.welcome, tone: "welcome" },
    { label: "Held for a person", text: s.held, tone: "held" },
    s.declined === null
      ? { label: "Declined", text: NEVER_DECLINED, tone: "never" }
      : { label: "Declined", text: s.declined, tone: "declined" },
  ];
}

/** A standard's anchor on the page: "sexual-content". */
export function anchorOf(s: Standard): string {
  return s.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** When the standards last changed, as the page says it: "December 7, 2026". */
export function updatedOf(version: string = STANDARDS_VERSION): string {
  const date = new Date(`${version.slice(0, 10)}T12:00:00Z`);
  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
}

export {
  GALLERY_AUDIENCE,
  OPEN_DISCUSSION,
  SECOND_CHECK,
  STANDARDS,
  STANDARDS_NOTES,
  STANDARDS_PRINCIPLE,
  STANDARDS_SCOPE,
};
