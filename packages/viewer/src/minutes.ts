/**
 * What the owner's player says of their voice minutes (core's
 * ViewerVoice), as the design for running out of them has it
 * (packages/site/design/upgrade/DECISIONS.md): a quiet pill in the bar
 * while it matters, and its sheet. Plain functions the player's chrome
 * and the site's page, which opens the sheet on a phone, share. The
 * same pill says, in a view the sandbox sent, that its new lines play
 * with captions (BarPill's "sandbox").
 *
 * Nothing here guesses: every word is from the state the server sends.
 * Minutes are said whole and rounded down, so nothing promises a minute
 * that isn't there.
 */

import type { ViewerVoice } from "@vizmode/core";

/**
 * What the pill shows: `low`, a few stories' worth left; `out`, none,
 * and this story has lines showing captions for it; `voicing`, lines
 * that had no voice being voiced now. Null while none of these holds.
 */
export type MinutesPill = "low" | "out" | "voicing";

/**
 * What the bar's pill shows: the owner's voice minutes, or, in a view
 * the sandbox sent, that this version of VizMode makes no narration,
 * and where its sheet's button leads.
 */
export type BarPill =
  | { readonly pill: MinutesPill; readonly voice: ViewerVoice }
  | { readonly pill: "sandbox"; readonly href: string };

/**
 * Where a view the sandbox sent says narration comes from: the site's
 * page about adding VizMode, at its section on narration.
 */
export const NARRATION_PATH = "/mcp#narration";

/** The pill's words, its name and its sheet, whichever it is. */
export function barParts(b: BarPill): {
  readonly label: string;
  readonly name: string;
  readonly sheet: MinutesSheet | null;
} {
  if (b.pill === "sandbox") {
    return {
      label: "Captions only",
      name: "Captions only: this version of VizMode makes no narration",
      sheet: {
        title: "Captions only",
        text: "This version of VizMode makes no narration, so new lines play with captions. Narration recorded with the full VizMode still plays. To hear new lines narrated, add the full VizMode as a custom connector: it takes a minute.",
        primary: true,
        button: "Add narration",
        href: b.href,
      },
    };
  }
  return {
    label: pillLabel(b.pill, b.voice),
    name: pillName(b.pill, b.voice),
    sheet: sheetOf(b.pill, b.voice),
  };
}

/**
 * Whether a story's turns have a line with no audio, which plays with
 * captions: what the sandbox's pill is shown for. A story whose every
 * line has narration, recorded where narration is made, plays it, and
 * the sandbox's view says nothing.
 */
export function hasCaptionedLine(
  entries: readonly {
    readonly lines: readonly { readonly audio?: unknown }[];
  }[],
): boolean {
  return entries.some((e) => e.lines.some((l) => l.audio === undefined));
}

/** The pill the voice state calls for, or null for none. */
export function pillOf(v: ViewerVoice | null | undefined): MinutesPill | null {
  if (v === null || v === undefined) {
    return null;
  }
  if (v.voicing > 0) {
    return "voicing";
  }
  if (v.state === "out") {
    return v.held > 0 ? "out" : null;
  }
  return v.state === "low" ? "low" : null;
}

/** Whole minutes left, rounded down. */
export function minutesLeft(v: ViewerVoice): number {
  return v.perMinute > 0 ? Math.floor(Math.max(0, v.left) / v.perMinute) : 0;
}

/** "5 minutes left", "1 minute left", "Under a minute left". */
export function leftWords(v: ViewerVoice): string {
  const m = minutesLeft(v);
  return m === 0
    ? "Under a minute left"
    : `${m} ${m === 1 ? "minute" : "minutes"} left`;
}

/** What the pill says, as its words where it is wide. */
export function pillLabel(pill: MinutesPill, v: ViewerVoice): string {
  switch (pill) {
    case "out":
      return "Captions only";
    case "low":
      return leftWords(v);
    case "voicing":
      return "Voicing this story";
  }
}

/**
 * The pill's name, for a screen reader, and its tip where it is an icon:
 * its words where it shows them, as a name must hold what is seen, and
 * what they are of.
 */
export function pillName(pill: MinutesPill, v: ViewerVoice): string {
  switch (pill) {
    case "out":
      return "Captions only: out of voice minutes";
    case "low":
      return `Voice minutes: ${leftWords(v)}`;
    case "voicing":
      return "Voicing this story";
  }
}

/** "January 1", in UTC, when months turn. */
export function dayOf(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
}

/** "December": the month the minutes are of, the one before they refill. */
export function monthOf(iso: string): string {
  const refill = new Date(iso);
  return new Date(refill.getTime() - 86_400_000).toLocaleDateString("en-US", {
    month: "long",
    timeZone: "UTC",
  });
}

/** "two", for a few; the figure past nine. */
function few(n: number): string {
  return (
    [
      "no",
      "one",
      "two",
      "three",
      "four",
      "five",
      "six",
      "seven",
      "eight",
      "nine",
    ][n] ?? n.toLocaleString("en-US")
  );
}

/** "about two stories", or "less than a story". */
export function storiesWords(stories: number): string {
  return stories <= 0
    ? "less than a story"
    : `about ${few(stories)} ${stories === 1 ? "story" : "stories"}`;
}

/** The pill's sheet: its title, its sentences, and its one button. */
export interface MinutesSheet {
  readonly title: string;
  readonly text: string;
  /** Primary once the minutes are out; secondary while only low. */
  readonly primary: boolean;
  readonly button: string;
  /**
   * Where the button leads: the Account page's voice minutes, or, for
   * captions only, the site's section on narration.
   */
  readonly href: string;
}

/**
 * The sheet the pill opens, for `out` and `low`; null for `voicing`,
 * which is a status, not a button.
 */
export function sheetOf(
  pill: MinutesPill,
  v: ViewerVoice,
): MinutesSheet | null {
  const month = monthOf(v.refillsAt);
  const day = dayOf(v.refillsAt);
  const free = v.perMinute > 0 ? Math.round(v.allowance / v.perMinute) : 0;
  const base = { button: "Get more minutes", href: v.account };
  switch (pill) {
    case "voicing":
      return null;
    case "out":
      return {
        ...base,
        title: "Captions only, for now",
        text:
          free > 0
            ? `Your voice minutes for ${month} are used up, so new lines show captions. Once your free minutes refill on ${day}, or once you get more, they’re voiced the next time you open or play this story.`
            : "Your voice minutes are used up, so new lines show captions. Once you get more, they’re voiced the next time you open or play this story.",
        primary: true,
      };
    case "low": {
      const m = minutesLeft(v);
      const stories = storiesWords(v.stories);
      // All that is left is the month's free minutes: said of them, as
      // the design words it; else of the minutes as a whole.
      const ofFree = free > 0 && v.left <= v.free;
      const left =
        m === 0
          ? ofFree
            ? `Less than a minute of your ${free} free minutes is left for ${month}, ${stories}.`
            : `Less than a minute of voice is left, ${stories}.`
          : ofFree
            ? `${m} of your ${free} free minutes ${m === 1 ? "is" : "are"} left for ${month}, ${stories}.`
            : `${m} ${m === 1 ? "minute is" : "minutes are"} left, ${stories}.`;
      const after =
        free > 0
          ? ofFree
            ? ` When they run out, new lines show captions until they refill on ${day}.`
            : ` When they run out, new lines show captions until your free minutes refill on ${day}.`
          : " When they run out, new lines show captions.";
      return {
        ...base,
        title: "Your voice minutes",
        text: left + after,
        primary: false,
      };
    }
  }
}
