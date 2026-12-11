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
  /**
   * For voice: the owner asked for it by hand ("Narrate this story"),
   * so it is admitted whatever "Narrate new beats" says.
   */
  readonly asked?: boolean;
}

/** Why less work was admitted than was asked. */
export interface Refusal {
  /**
   * `minutes`: the person is out of voice minutes, this month's free
   * ones and any bought;
   * `rate`: more of this work was asked for lately than its limit;
   * `off`: the person turned "Narrate new beats" off, so voice they
   * did not ask for by hand is not made (its limit 0, until never).
   */
  readonly reason: "minutes" | "rate" | "off";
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
  /** For voice, the person's minutes once this is granted. */
  readonly minutes?: Minutes;
}

/**
 * Minutes left, a few typical stories' narration, at or under which the
 * person's minutes are low: the player, the account menu and the
 * Account page say so, and the readout tells the model.
 */
export const LOW_VOICE_MINUTES = 5;

/**
 * A typical story's narration, in minutes, by which minutes left are
 * said as stories ("about two stories").
 */
export const STORY_MINUTES = 2.5;

/**
 * Where a person's voice minutes stand: `ok`; `low`, with
 * LOW_VOICE_MINUTES or fewer whole minutes left; or `out`, with none,
 * when new lines show captions.
 */
export type MinutesState = "ok" | "low" | "out";

/**
 * A person's voice minutes as the surfaces that remind them say them:
 * the player's pill, the account menu's badge and row.
 */
export interface Minutes {
  readonly state: MinutesState;
  /**
   * Characters left now, of every pot (free, from codes, bought), less
   * what is being voiced.
   */
  readonly left: number;
  /** Of them, this month's free characters left. */
  readonly free: number;
  /** The characters free this month. */
  readonly allowance: number;
  /** When the free minutes refill, the next month's start, in ms. */
  readonly refillsAt: number;
  /** Whether the person may buy minutes: billing is open, and not a work account. */
  readonly buy: boolean;
  /** About how many typical stories what is left narrates, rounded. */
  readonly stories: number;
  /**
   * Whether new beats are narrated as they are committed ("Narrate new
   * beats"), on unless the person turned it off. Off, they show
   * captions and spend nothing, until narrated by hand.
   */
  readonly narrateNew: boolean;
}

/** Where minutes stand with `left` characters left. */
export function minutesState(left: number, perMinute: number): MinutesState {
  if (left <= 0) {
    return "out";
  }
  return Math.floor(left / perMinute) <= LOW_VOICE_MINUTES ? "low" : "ok";
}

/** About how many typical stories `left` characters narrate. */
export function storiesIn(left: number, perMinute: number): number {
  return Math.round(Math.max(0, left) / perMinute / STORY_MINUTES);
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
