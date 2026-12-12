/**
 * How the site words what the service answers: lengths, dates, an
 * audience, and where one of the person's stories stands. Words belong
 * to the page that shows them, so they are made here and never sent by
 * the service.
 */

import type { Audience, MyStory } from "./contract/contract.ts";

/** A length as a player shows it: 2:13, or 1:02:05 past an hour. */
export function duration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** A date as a person reads it: "December 5, 2026", in UTC. */
export function day(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
}

/** Who a story is for, when that is worth saying; general goes unsaid. */
export function audienceLabel(audience: Audience): string | null {
  return audience === "child"
    ? "For kids"
    : audience === "expert"
      ? "For experts"
      : null;
}

/**
 * A count as a card says it: in full below ten thousand ("1,240"),
 * shortened past it ("12K", "1.2M").
 */
export function shortCount(n: number): string {
  const whole = Math.max(0, Math.floor(n));
  return whole < 10_000
    ? whole.toLocaleString("en-US")
    : new Intl.NumberFormat("en-US", {
        notation: "compact",
        maximumFractionDigits: 1,
      }).format(whole);
}

/** "No views yet", "1 view", "1,240 views", "12K views". */
export function views(n: number): string {
  return n <= 0
    ? "No views yet"
    : `${shortCount(n)} ${n === 1 ? "view" : "views"}`;
}

/** "1 thumbs up", "3 thumbs down": how the totals are said aloud. */
export function thumbs(n: number, way: "up" | "down"): string {
  return `${Math.max(0, Math.floor(n)).toLocaleString("en-US")} thumbs ${way}`;
}

/**
 * Whether a story's totals are worth showing its owner: once anyone
 * else could watch it (shared or published), or did. A story only ever
 * private has none to show.
 */
export function received(
  story: Pick<MyStory, "share" | "publication" | "tally">,
): boolean {
  const { up, down, views } = story.tally;
  return (
    story.share !== null ||
    story.publication?.state === "published" ||
    up + down + views > 0
  );
}

/** "1 beat", "4 beats". */
export function beats(n: number): string {
  return `${n} ${n === 1 ? "beat" : "beats"}`;
}

/**
 * How much of the story is narrated, as its owner's page says it:
 * "Narrated", "9 of 12 lines narrated", or "Captions only"; for a story
 * whose counts its studio was not yet told, "Narrated" or "Not all
 * narrated". Null where nothing is known, or the story says nothing.
 */
export function narrationWords(
  story: Pick<MyStory, "voiced" | "narration">,
): string | null {
  const n = story.narration;
  if (n === null) {
    return story.voiced === null
      ? null
      : story.voiced
        ? "Narrated"
        : "Not all narrated";
  }
  if (n.lines === 0) {
    return null;
  }
  return n.narrated >= n.lines
    ? "Narrated"
    : n.narrated === 0
      ? "Captions only"
      : `${n.narrated} of ${n.lines} lines narrated`;
}

/**
 * A story's name, or what stands in for one it lacks: what it says
 * first, or, for a story that says nothing, "Untitled story".
 */
export function titleOf(story: Pick<MyStory, "title" | "opening">): string {
  return story.title ?? story.opening ?? "Untitled story";
}

/** The tone of a status: quiet, current (cue blue), or needing a look. */
export type Tone = "quiet" | "cue" | "attention";

export interface Status {
  readonly label: string;
  readonly tone: Tone;
}

/**
 * Where a story stands, as short labels, most public first. Sharing and
 * publishing are independent, so a story can carry one of each, and a
 * story with neither is private.
 */
export function statuses(
  story: Pick<MyStory, "share" | "publication">,
): Status[] {
  const out: Status[] = [];
  switch (story.publication?.state) {
    case "published":
      out.push({ label: "In the gallery", tone: "cue" });
      switch (story.publication.change?.state) {
        case "in-review":
          out.push({ label: "Changes in review", tone: "quiet" });
          break;
        case "held":
          out.push(
            story.publication.change.prepared
              ? { label: "Changes held for a person", tone: "quiet" }
              : { label: "Changes not submitted", tone: "attention" },
          );
          break;
        case "declined":
          out.push({ label: "Changes not accepted", tone: "attention" });
          break;
        case undefined:
          break;
      }
      break;
    case "in-review":
      out.push({ label: "In review", tone: "quiet" });
      break;
    case "held":
      // Held as it could not be kept for review: its author submits it again.
      out.push(
        story.publication.prepared
          ? { label: "Held for a person", tone: "quiet" }
          : { label: "Not submitted", tone: "attention" },
      );
      break;
    case "declined":
      out.push({ label: "Not accepted", tone: "attention" });
      break;
    case undefined:
      break;
  }
  if (story.share !== null) {
    out.push({ label: "Shared by link", tone: "quiet" });
  }
  if (out.length === 0) {
    out.push({ label: "Private", tone: "quiet" });
  }
  return out;
}

/** One thing a story needs before it can go to the gallery. */
export interface Requirement {
  /** Which it is, for the sheet to offer what meets it. */
  readonly key: "title" | "description" | "voiced";
  readonly label: string;
  readonly met: boolean;
  /** What to do about it, when it is not met and that needs saying. */
  readonly help?: string;
}

/**
 * What the gallery asks of a story that has beats, each met or not, so
 * the share sheet can show the list whole rather than only what is
 * missing, each unmet one with what the person can do about it there
 * and then: a title or description, which the sheet offers to add in
 * the story's Edit details dialog, and lines without voice, which
 * submitting voices. The service checks again and has the last word.
 */
export function publishRequirements(
  story: Pick<MyStory, "title" | "description" | "voiced">,
): Requirement[] {
  return [
    { key: "title", label: "A title", met: story.title !== null },
    {
      key: "description",
      label: "A description",
      met: story.description !== null,
    },
    {
      key: "voiced",
      label: "Narration on every line",
      met: story.voiced !== false,
      help: VOICING,
    },
  ];
}

/**
 * What a story with lines not yet voiced needs, as the share sheet says
 * it: submitting voices them, and says so if they aren't ready yet.
 */
export const VOICING =
  "Some lines have no voice yet. Submitting voices them; if they aren't ready, submit again in a minute.";
