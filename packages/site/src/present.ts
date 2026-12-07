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
          out.push({ label: "Changes held for a person", tone: "quiet" });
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
      out.push({ label: "Held for a person", tone: "quiet" });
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

/**
 * Why a story can't be submitted to the gallery yet, said before the
 * person tries, from what the list already knows. The service checks
 * again and has the last word.
 */
/** One thing a story needs before it can go to the gallery. */
export interface Requirement {
  readonly label: string;
  readonly met: boolean;
  /** What to do about it, when it is not met. */
  readonly help: string;
}

/**
 * What the gallery asks of a story, each met or not, so the share sheet
 * can show the list whole rather than only what is missing.
 */
export function publishRequirements(
  story: Pick<MyStory, "title" | "description" | "voiced" | "beats">,
): Requirement[] {
  return [
    {
      label: "A title",
      met: story.title !== null,
      help: "Ask your assistant to name the story.",
    },
    {
      label: "A description",
      met: story.description !== null,
      help: "Ask your assistant for a sentence on what it explains.",
    },
    {
      label: "Narration on every line",
      met: story.beats > 0 && story.voiced !== false,
      help:
        story.beats === 0
          ? "It has no beats yet."
          : "Ask your assistant to voice it again.",
    },
  ];
}

export function publishBlockers(
  story: Pick<MyStory, "title" | "description" | "voiced" | "beats">,
): string[] {
  const out: string[] = [];
  if (story.beats === 0) {
    out.push("It has no beats yet.");
    return out;
  }
  if (story.title === null) {
    out.push("It needs a title: ask your assistant to name the story.");
  }
  if (story.description === null) {
    out.push(
      "It needs a description: ask your assistant for a sentence on what it explains.",
    );
  }
  if (story.voiced === false) {
    out.push(
      "Gallery stories are always voiced, and some of its lines have no narration: ask your assistant to voice it again.",
    );
  }
  return out;
}
