/**
 * vizmode-mcp's census: bare totals of the stories and series people
 * made, kept by the PublicDomain by the rule of `@vizmode/auth/census`,
 * which each studio tells as its stories and series change. Beside them,
 * what the PublicDomain already indexes and counts exactly: links,
 * the gallery's review, and feedback. Nothing here names anyone.
 */

import type { PeopleCensus } from "@vizmode/auth/census";
import type * as Gate from "../gate/gate.ts";

/**
 * The names a studio's counts go by: its stories by the day each was
 * begun, those of them that ever showed a beat by the same day, its
 * series, and its stories placed in one. No name begins another, since
 * totals are read by prefix.
 */
export const STORY = "story";
export const SHOWN = "shown";
export const SERIES = "series";
export const PLACED = "placed";

/** What the PublicDomain answers of stories, series and its queues. */
export interface StoriesCensus {
  /** Stories there are now, empty ones a conversation began included. */
  readonly stories: number;
  readonly storiesNew7: number;
  readonly storiesNew30: number;
  /** Stories that ever showed a beat, and of them, those begun lately. */
  readonly shown: number;
  readonly shownNew7: number;
  readonly shownNew30: number;
  /** Series, and stories placed in one. */
  readonly series: number;
  readonly placed: number;
  /**
   * From here on, exact, from the PublicDomain's own rows. Stories
   * anyone with the link may watch, and series likewise.
   */
  readonly shared: number;
  readonly seriesShared: number;
  /** Stories' own submissions by state, and changes waiting by state. */
  readonly reviews: {
    readonly stories: Readonly<Record<string, number>>;
    readonly changes: Readonly<Record<string, number>>;
    readonly series: Readonly<Record<string, number>>;
    readonly seriesChanges: Readonly<Record<string, number>>;
  };
  /** Feedback reports by state, cleared ones included. */
  readonly feedback: Readonly<Record<string, number>>;
  /** When the backfill reached every studio, or null if it never has. */
  readonly backfilledAt: number | null;
}

/** The VoiceDomain's (voice/): the gate. */
export interface VoiceStats {
  readonly gate: Gate.Status;
}

/** What `GET /review/stats` answers: both Workers' totals, and when. */
export interface Stats {
  readonly at: string;
  readonly people: PeopleCensus;
  readonly stories: StoriesCensus;
  /** Absent from a Worker deployed before the VoiceDomain. */
  readonly voice?: VoiceStats;
}
