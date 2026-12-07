/**
 * What a person uses of the costly work VizMode does for them, kept by
 * their PersonDomain: counted by calendar month (UTC), admitted against
 * their plan's allowance, and limited in rate by a token bucket per
 * kind of work. Every count is the person's own, read from and written
 * to their object alone, and every amount comes from the Worker that
 * did the work (vizmode-mcp), never from a request.
 *
 * Voice is metered in characters spoken, exactly, as ElevenLabs bills
 * them; the rest in units of work. Admitting voice holds what it
 * admits until the story that asked reports what it spoke, so two
 * stories speaking at once cannot both spend what is left.
 */

/** Work that is counted by the month. */
export type MeteredKind = "voice" | "story" | "export" | "publish";

/**
 * Work whose rate is limited: the metered kinds, starting to pay, and
 * voting on someone else's story, which costs nothing but would let a
 * script tilt the gallery.
 */
export type LimitedKind = MeteredKind | "checkout" | "vote";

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
   * `allowance`: the free plan's voice for the month is used;
   * `ceiling`: the paid plan's fair-use voice for the month is used;
   * `rate`: more of this work was asked for lately than its limit.
   */
  readonly reason: "allowance" | "ceiling" | "rate";
  readonly kind: LimitedKind;
  readonly plan: "free" | "paid";
  /** The month's allowance, or the limit's size, in the work's units. */
  readonly limit: number;
  /**
   * When asking again can succeed, in ms since the epoch: the next
   * month's start, or when the limit has room again.
   */
  readonly until: number;
  /** Whether paying would lift it: billing is open and the plan is free. */
  readonly upgrade: boolean;
}

/** How much of the work asked for may be done now. */
export interface Admission {
  /** At most what was asked; for voice, characters. */
  readonly granted: number;
  /** For voice, the hold its report closes; null when nothing was held. */
  readonly hold: string | null;
  /** Why less than was asked; null when all of it was admitted. */
  readonly refusal: Refusal | null;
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

/** A month's usage, as the person's account shows it. */
export interface MonthUsage {
  /** "2026-12". */
  readonly month: string;
  /** When the next month starts, as an ISO time. */
  readonly resetsAt: string;
  readonly voice: {
    /** Characters voiced this month. */
    readonly used: number;
    /** Characters admitted and still being voiced. */
    readonly held: number;
    /** The plan's characters for the month. */
    readonly allowance: number;
  };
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
