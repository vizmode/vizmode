/**
 * What a person uses of the costly work VizMode does for them, kept by
 * their PersonDomain: counted by calendar month (UTC), voice admitted
 * against their minutes (credits/), and limited in rate by a token
 * bucket per kind of work. Every count is the person's own, read from
 * and written to their object alone, and every amount comes from the
 * Worker that did the work (vizmode-mcp), never from a request.
 *
 * Voice is metered in characters spoken, exactly, as ElevenLabs bills
 * them, and said in minutes (CHARS_PER_MINUTE); the rest in units of
 * work. Admitting voice holds what it admits until the story that
 * asked reports what it spoke, so two stories speaking at once cannot
 * both spend what is left.
 */

export { CHARS_PER_MINUTE } from "../credits/credits.ts";
export { LIMITS } from "./usage-limit.ts";

/** Work that is counted by the month. */
export type MeteredKind = "voice" | "story" | "export" | "publish";

/**
 * Work whose rate is limited: the metered kinds, starting to pay,
 * voting on someone else's story, which costs nothing but would let a
 * script tilt the gallery, trying a promo code, which would let a
 * script guess them, and fetching a picture by address, which reaches
 * the web from VizMode's servers.
 */
export type LimitedKind =
  | MeteredKind
  | "checkout"
  | "vote"
  | "promo"
  | "picture";

export const METERED_KINDS: readonly MeteredKind[] = [
  "voice",
  "story",
  "export",
  "publish",
];

export function isLimitedKind(kind: unknown): kind is LimitedKind {
  return (
    kind === "checkout" ||
    kind === "vote" ||
    kind === "promo" ||
    kind === "picture" ||
    METERED_KINDS.some((k) => k === kind)
  );
}

/** Work about to be done: its kind, and how much (characters, or 1). */
export interface Work {
  readonly kind: LimitedKind;
  readonly amount: number;
}

/** Why less work was admitted than was asked. */
export interface Refusal {
  /**
   * `minutes`: the person is out of voice minutes, this month's free
   * ones and any bought;
   * `rate`: more of this work was asked for lately than its limit.
   */
  readonly reason: "minutes" | "rate";
  readonly kind: LimitedKind;
  /**
   * For `minutes`, the characters free each month; for `rate`, the
   * limit's size, in the work's units.
   */
  readonly limit: number;
  /**
   * When asking again can succeed, in ms since the epoch: when the free
   * minutes refill, next month, or when the limit has room again.
   */
  readonly until: number;
  /**
   * Whether buying minutes would lift it now: billing is open, and the
   * person's isn't a work account.
   */
  readonly buy: boolean;
}

/** How much of the work asked for may be done now. */
export interface Admission {
  /** At most what was asked; for voice, characters. */
  readonly granted: number;
  /** For voice, the hold its report closes; null when nothing was held. */
  readonly hold: string | null;
  /** Why less than was asked; null when all of it was admitted. */
  readonly refusal: Refusal | null;
  /**
   * For voice, the characters left once this is granted: of the month's
   * minutes, free and bought, and of the hourly limit, which refills as
   * the hour goes on.
   */
  readonly left?: { readonly month: number; readonly hour: number };
}

/**
 * One thing a story did, as it reports it: work done (characters
 * voiced, a story made, a page exported, a publication), or, with
 * `release`, the end of a hold, giving back what was admitted and not
 * spoken. Numbered by the story, from 1, so a report sent twice is
 * applied once.
 */
export interface UsageEntry {
  readonly seq: number;
  readonly kind: MeteredKind;
  readonly amount: number;
  /** When the work was done, in ms: it counts in that month. */
  readonly at: number;
  readonly hold: string | null;
  readonly release: boolean;
}

/** A story's entries not yet acknowledged, oldest first. */
export interface UsageReport {
  /** The story that did the work. */
  readonly source: string;
  readonly entries: readonly UsageEntry[];
}

/** A month's work, counted. */
export interface MonthUsage {
  /** "2026-12". */
  readonly month: string;
  /** Characters voiced this month, from whichever minutes. */
  readonly voiced: number;
  readonly stories: number;
  readonly exports: number;
  readonly publications: number;
}

/** The calendar month (UTC) a moment falls in, as "2026-12". */
export function monthOf(ms: number): string {
  return new Date(ms).toISOString().slice(0, 7);
}

/** When the month after the one `ms` falls in starts, in ms. */
export function nextMonthStart(ms: number): number {
  const d = new Date(ms);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
}

/** A person id, as vizmode-auth makes them (person-ops.ts): 32 hex digits. */
export function isPersonId(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{32}$/.test(value);
}
