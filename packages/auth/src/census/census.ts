/**
 * The census: totals of what VizMode holds and does, for its
 * maintainer, with nothing of whom. Each total is a bare number in one
 * of two singletons, vizmode-auth's DirectoryDomain (accounts, usage)
 * and vizmode-mcp's PublicDomain (stories, series), by name and period:
 * a day, a month, or ALL_TIME. No row names a person, a story, or
 * anything else that could find one.
 *
 * The objects that hold the things counted, each person's and each
 * studio's, keep what they have told the census so far as the same bare
 * numbers (CensusSent). After any change they count what they hold now,
 * tell the census only the difference, and keep it as told once the
 * census has it (sync). So a change told twice is told once, a telling
 * that failed is told again with the next change, and the backfill is
 * the same sync run once on every object, which adds nothing for one
 * that already told everything. Deleting an object tells the census
 * its totals are gone before its storage goes.
 *
 * vizmode-mcp imports this module (`@vizmode/auth/census`) for its own
 * census, so both keep one rule.
 */

/** One bare total: a name, a period, and how many. */
export interface Count {
  readonly name: string;
  /** "YYYY-MM-DD", "YYYY-MM", or ALL_TIME. */
  readonly period: string;
  readonly count: number;
}

/** The period of a total kept without a date. */
export const ALL_TIME = "";

/** The families of objects a backfill visits, one per singleton. */
export type Family = "people" | "studios";

export const FAMILIES: readonly Family[] = ["people", "studios"];

const DAY_MS = 24 * 60 * 60 * 1000;

/** The UTC day of a time, as a period. */
export function dayOf(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** The UTC month of a time, as a period. */
export function monthOf(ms: number): string {
  return new Date(ms).toISOString().slice(0, 7);
}

/** The month before a time's, as a period. */
export function monthBefore(ms: number): string {
  const d = new Date(ms);
  return monthOf(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1));
}

/**
 * The first day of the `days` days that end today: "the last 7 days"
 * are today and the 6 before it. Periods compare as text.
 */
export function windowStart(now: number, days: number): string {
  return dayOf(now - (days - 1) * DAY_MS);
}

/** When windowStart's day begins, in ms, for counts kept by time. */
export function windowStartMs(now: number, days: number): number {
  return Date.parse(`${windowStart(now, days)}T00:00:00Z`);
}

function keyOf(c: Pick<Count, "name" | "period">): string {
  return `${c.name}\u0000${c.period}`;
}

/**
 * What to tell the census for an object that told it `told` and holds
 * `holds` now: each total's difference, those that changed alone.
 */
export function changes(
  told: readonly Count[],
  holds: readonly Count[],
): Count[] {
  const by = new Map<string, Count>();
  for (const c of holds) {
    const had = by.get(keyOf(c));
    by.set(keyOf(c), { ...c, count: (had?.count ?? 0) + c.count });
  }
  for (const c of told) {
    const had = by.get(keyOf(c));
    by.set(keyOf(c), { ...c, count: (had?.count ?? 0) - c.count });
  }
  return [...by.values()]
    .filter((c) => c.count !== 0)
    .sort((a, b) => keyOf(a).localeCompare(keyOf(b)));
}

/** Where an object keeps what it told the census (its CensusSent). */
export interface Told {
  told(): Count[];
  /** Adds what was just told to what had been. */
  add(changed: readonly Count[]): void;
}

/**
 * Tells the census what changed of what the object holds, and keeps it
 * as told only once `tell` succeeded; answers how many totals changed.
 * Run through the object's Serial, so two runs never tell one change.
 */
export async function sync(
  told: Told,
  holds: readonly Count[],
  tell: (changed: readonly Count[]) => Promise<void>,
): Promise<number> {
  const changed = changes(told.told(), holds);
  if (changed.length === 0) {
    return 0;
  }
  await tell(changed);
  told.add(changed);
  return changed.length;
}

/**
 * One run at a time, in the order asked: an object's census syncs go
 * through one, since each reads what was told before the last has
 * finished telling.
 */
export class Serial {
  #tail: Promise<unknown> = Promise.resolve();

  run<T>(f: () => Promise<T>): Promise<T> {
    const next = this.#tail.then(f, f);
    this.#tail = next.catch(() => undefined);
    return next;
  }
}

/**
 * Whether changes go untold as they happen, as before the census
 * existed, so a test sees the backfill count what it never heard of:
 * only where the tests run (VIZMODE_NO_NETWORK, which no deployed
 * Worker sets) and they ask, with VIZMODE_TEST_CENSUS "later".
 */
export function untold(env: {
  readonly VIZMODE_NO_NETWORK?: string | undefined;
  readonly VIZMODE_TEST_CENSUS?: string | undefined;
}): boolean {
  return (
    env.VIZMODE_NO_NETWORK !== undefined && env.VIZMODE_TEST_CENSUS === "later"
  );
}

/** Whether a changes list from a caller is well formed. */
export function isCounts(value: unknown, max = 1000): value is Count[] {
  return (
    Array.isArray(value) &&
    value.length <= max &&
    value.every(
      (c: unknown) =>
        typeof c === "object" &&
        c !== null &&
        typeof (c as Count).name === "string" &&
        /^[a-z][a-z.-]{0,40}$/.test((c as Count).name) &&
        typeof (c as Count).period === "string" &&
        /^(|\d{4}-\d{2}|\d{4}-\d{2}-\d{2})$/.test((c as Count).period) &&
        Number.isSafeInteger((c as Count).count),
    )
  );
}

/**
 * What vizmode-auth's census answers (AuthRpc's census): accounts and
 * what was used, as bare totals.
 */
export interface PeopleCensus {
  /**
   * Personal accounts there are now, by how they sign in ("google",
   * "github", or "standin" locally), from the census.
   */
  readonly personal: Readonly<Record<string, number>>;
  /** Personal accounts made in the last 7 and 30 days that are still here. */
  readonly personalNew7: number;
  readonly personalNew30: number;
  /** Work accounts, from the directory's own index of them: exact. */
  readonly work: number;
  readonly workNew7: number;
  readonly workNew30: number;
  /** Issuers with a work account now, and issuers registered. */
  readonly organizations: number;
  readonly registered: number;
  /** Usage by month: this month's and last month's, by kind. */
  readonly months: readonly {
    readonly month: string;
    readonly used: Readonly<Record<string, number>>;
  }[];
  /** When the backfill reached every person, or null if it never has. */
  readonly backfilledAt: number | null;
}

/** What a backfill's batch did, as counts alone. */
export interface Visited {
  /** Objects asked. */
  readonly asked: number;
  /** Objects that told the census anything it lacked. */
  readonly changed: number;
  /** Objects that could not be asked, with why, without which. */
  readonly failed: number;
  readonly errors: readonly string[];
}

/** An activity count over objects: how many were people, and active. */
export interface Activity {
  readonly people: number;
  readonly active: number;
  readonly failed: number;
}
