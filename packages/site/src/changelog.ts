/**
 * What the changelog's pages say about the collection: each change's
 * day and time in Pacific time, each day's number and whole count, the
 * pages ten changes long with the days a page boundary splits, and the
 * lede's totals. Everything here is derived from the entries, so the
 * page never states a number of its own (src/pages/changelog/).
 */

/** The zone every day and time is told in, as the lede says once. */
export const ZONE = "America/Los_Angeles";

/** Changes to a page; a page boundary may split a day. */
export const PAGE_SIZE = 10;

/** The first commit, where the timeline ends: Day 1 is its day. */
export const START = new Date("2026-12-05T14:08:00-08:00");

/** What the start of the project says, under its time. */
export const START_LINE = "Work on VizMode began.";
export const START_NOTE =
  "The first commit: a brief, a plan, and the foundations.";

/** What the changelog needs to know of an entry. */
export interface Dated {
  readonly date: Date;
  readonly title: string;
}

const dayParts = new Intl.DateTimeFormat("en-US", {
  timeZone: ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const clock = new Intl.DateTimeFormat("en-US", {
  timeZone: ZONE,
  hour: "numeric",
  minute: "2-digit",
});
// A day's key is a calendar date, so its names are read in UTC.
const weekday = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  weekday: "long",
});
const monthDay = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "long",
  day: "numeric",
});
const fullDate = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "long",
  day: "numeric",
  year: "numeric",
});

/** The Pacific calendar day of a moment, as YYYY-MM-DD. */
export function dayOf(date: Date): string {
  const part = (type: string) =>
    dayParts.formatToParts(date).find((p) => p.type === type)!.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

/** A day's key as midnight UTC, for naming it and counting days. */
function utc(day: string): Date {
  return new Date(`${day}T00:00:00Z`);
}

/** A day's number: the first commit's day is Day 1. */
export function dayNumber(day: string): number {
  const ms = utc(day).getTime() - utc(dayOf(START)).getTime();
  return Math.round(ms / 86_400_000) + 1;
}

/** A moment's time of day in Pacific time, as "2:50 PM". */
export function timeOf(date: Date): string {
  // ICU puts a narrow no-break space before AM and PM.
  return clock.format(date).replace(/\s/g, " ");
}

/** A day's weekday, "Monday". */
export function weekdayOf(day: string): string {
  return weekday.format(utc(day));
}

/** A day's month and date, "December 7". */
export function dateOf(day: string): string {
  return monthDay.format(utc(day));
}

/** A number of things: "1 change", "5 changes". */
export function counted(n: number, thing: string): string {
  return `${n} ${n === 1 ? thing : `${thing}s`}`;
}

/** A day's tally, "Day 3 · 5 changes"; the start's day may have none. */
export function tallyOf(day: string, count: number): string {
  const n = `Day ${dayNumber(day)}`;
  return count === 0 ? n : `${n} · ${counted(count, "change")}`;
}

/** A day's heading's id, which split-day links go to. */
export function dayId(day: string): string {
  return `d-${day}`;
}

/** An entry's anchor: its day and its title's words, "2026-12-07-series". */
export function anchorOf(entry: Dated): string {
  const slug = entry.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `${dayOf(entry.date)}-${slug}`;
}

/**
 * The entries newest first, ties by title, each anchor checked to be
 * its own: two changes with one title on one day would share a link.
 */
export function newestFirst<T extends Dated>(entries: readonly T[]): T[] {
  const sorted = [...entries].sort(
    (a, b) =>
      b.date.getTime() - a.date.getTime() || a.title.localeCompare(b.title),
  );
  const seen = new Set<string>();
  for (const e of sorted) {
    const anchor = anchorOf(e);
    if (seen.has(anchor)) {
      throw new Error(
        `changelog: two entries on ${dayOf(e.date)} are titled "${e.title}"; give one another title`,
      );
    }
    seen.add(anchor);
  }
  return sorted;
}

/** How many pages the changes fill; one, even with none. */
export function pageCount(total: number): number {
  return Math.max(1, Math.ceil(total / PAGE_SIZE));
}

/** A page's address: /changelog, then /changelog/2 and on. */
export function pageHref(page: number): string {
  return page === 1 ? "/changelog" : `/changelog/${page}`;
}

/** A day as one page shows it. */
export interface DayRun<T> {
  /** YYYY-MM-DD, Pacific. */
  readonly day: string;
  /** This page's part of the day, newest first. */
  readonly entries: readonly T[];
  /** The whole day's count, across every page. */
  readonly count: number;
  /** The page the day began on, where it began on an earlier one. */
  readonly from?: number;
  /** The page the day goes on to, where it goes on to a later one. */
  readonly to?: number;
  /** Whether the start of the project closes this day. */
  readonly start: boolean;
}

/**
 * The days of one page (1-based) of `all`, newest first: each with the
 * page's part of it, the whole day's count, the pages a split day runs
 * on from and to, and on the last page the start of the project.
 */
export function daysOnPage<T extends Dated>(
  all: readonly T[],
  page: number,
): DayRun<T>[] {
  const counts = new Map<string, number>();
  for (const e of all) {
    const d = dayOf(e.date);
    counts.set(d, (counts.get(d) ?? 0) + 1);
  }
  const at = (i: number) => {
    const e = all[i];
    return e === undefined ? undefined : dayOf(e.date);
  };
  const first = (page - 1) * PAGE_SIZE;
  const shown = all.slice(first, first + PAGE_SIZE);
  const before = at(first - 1);
  const after = at(first + PAGE_SIZE);

  const groups: { day: string; entries: T[] }[] = [];
  for (const e of shown) {
    const day = dayOf(e.date);
    const last = groups.at(-1);
    if (last?.day === day) {
      last.entries.push(e);
    } else {
      groups.push({ day, entries: [e] });
    }
  }
  const last = page === pageCount(all.length);
  const startDay = dayOf(START);
  if (last && groups.at(-1)?.day !== startDay) {
    groups.push({ day: startDay, entries: [] });
  }
  return groups.map(({ day, entries }, i) => ({
    day,
    entries,
    count: counts.get(day) ?? 0,
    ...(i === 0 && before === day ? { from: page - 1 } : {}),
    ...(i === groups.length - 1 && after === day ? { to: page + 1 } : {}),
    start: last && i === groups.length - 1,
  }));
}

/** A span of days, "December 6–7", "November 30 – December 2". */
function spanOf(oldest: string, newest: string): string {
  if (oldest === newest) {
    return dateOf(newest);
  }
  const [om, od] = dateOf(oldest).split(" ");
  const [nm, nd] = dateOf(newest).split(" ");
  return om === nm
    ? `${om} ${od}–${nd}`
    : `${dateOf(oldest)} – ${dateOf(newest)}`;
}

/**
 * The line under the heading. Page 1 states the totals, through the
 * newest change's day; a later page says where it is and what it spans.
 */
export function ledeOf(all: readonly Dated[], page: number): string {
  if (page === 1) {
    const newest = all[0];
    const days = newest === undefined ? 1 : dayNumber(dayOf(newest.date));
    return `New in VizMode, newest first: ${counted(all.length, "change")} in the ${counted(days, "day")} since work began on ${fullDate.format(utc(dayOf(START)))}. Times are Pacific.`;
  }
  const shown = all.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const newest = dayOf(shown[0]!.date);
  const oldest = dayOf(shown.at(-1)!.date);
  return `Page ${page} of ${pageCount(all.length)}: ${spanOf(oldest, newest)}.`;
}
