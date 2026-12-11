/**
 * What the model and the person read when costly work is refused: why,
 * until when, and what the user can do. Each is a line or two, names no
 * subject of any story, and fits well within a tool description's
 * budget (core's DESCRIPTION_BUDGET), as test/usage.test.ts holds.
 */

import type { Minutes, Refusal } from "@vizmode/auth/usage";
import {
  CHARS_PER_MINUTE,
  LIMITS,
  LOW_VOICE_MINUTES,
  storiesIn,
} from "@vizmode/auth/usage";

export { LOW_VOICE_MINUTES };

/** "8,600". */
function count(n: number): string {
  return n.toLocaleString("en-US");
}

/** "January 1", in UTC, when months turn. */
function day(ms: number): string {
  return new Date(ms).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
}

/** "about 12 minutes", rounded up, never less than a minute. */
function wait(ms: number, now: number): string {
  const minutes = Math.max(1, Math.ceil((ms - now) / 60_000));
  return minutes === 1 ? "about a minute" : `about ${minutes} minutes`;
}

/** Where the person's voice minutes are, on the site. */
export function accountUrl(site: string): string {
  return `${new URL(site).origin}/account#minutes`;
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
    ][n] ?? count(n)
  );
}

/** "about two stories", for the characters left. */
function storiesWords(chars: number): string {
  const n = storiesIn(chars, CHARS_PER_MINUTE);
  return n === 0
    ? "less than a story"
    : `about ${few(n)} ${n === 1 ? "story" : "stories"}`;
}

/**
 * The readout's voice line (after "voice: "), while new lines are not
 * voiced: why, until when, what becomes of the lines left with captions
 * and when (feedback 2026-12-09T04:05:27.784Z-fcbacd6d and
 * 04:07:06.218Z-98942214: the model couldn't tell whether they would
 * ever be voiced), and what to tell the user: once in the conversation,
 * in a sentence, since the player says it too
 * (packages/site/design/upgrade/DECISIONS.md). A pause within the hour
 * ends with the story's alarm voicing them (usage-ops.ts's speechMeter);
 * a longer one, with the story's next opening or play after it
 * (Session.revoice). Where to get more is said only where the user can
 * buy.
 */
export function voicePaused(
  r: Refusal,
  site: string,
  now: number,
  month?: number,
): string {
  switch (r.reason) {
    case "minutes": {
      const free = Math.round(r.limit / CHARS_PER_MINUTE);
      const used =
        free > 0
          ? `this month's free ${count(free)}, and none bought`
          : "none free, and none bought";
      const once =
        free > 0 && r.buy
          ? `Once the free minutes refill on ${day(r.until)}, or the user gets more at ${accountUrl(site)}, `
          : free > 0
            ? `Once the free minutes refill on ${day(r.until)}, `
            : r.buy
              ? `Once the user gets more at ${accountUrl(site)}, `
              : "Once the user has minutes again, ";
      const told =
        free > 0 && r.buy
          ? "with the date and the link"
          : free > 0
            ? "with the date"
            : r.buy
              ? "with the link"
              : "";
      return `paused: the user's voice minutes are used up (${used}), so new lines show captions in the player. ${once}those lines are voiced the next time the story is opened or played. Tell the user once in this conversation, in one sentence beside your answer${told === "" ? "" : `, ${told}`}; don't repeat it in later replies, and keep building.`;
    }
    case "off":
      return `off: the user turned off "Narrate new beats" on their account, so new lines show captions and spend no voice minutes. They can narrate this story from the captions button in the player, or turn narration back on at ${accountUrl(site)}. Mention it only if the user asks why there is no voice; keep building.`;
    case "rate":
      return `paused for ${wait(r.until, now)}: narration was asked for faster than VizMode's hourly limit. New lines play with captions meanwhile, then are voiced on their own once it has room, in ${wait(r.until, now)}; nothing needs sending again.${month === undefined ? " Lines voiced already keep their voice." : ` ${capitalized(left(month))} left this month.`} Said once while it lasts; keep building.`;
  }
}

/** "about 3 minutes of voice", from characters, rounded down. */
function left(chars: number): string {
  const m = Math.max(0, Math.floor(chars / CHARS_PER_MINUTE));
  return m === 0
    ? "less than a minute of voice"
    : `about ${m} minute${m === 1 ? "" : "s"} of voice`;
}

function capitalized(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/**
 * The characters the hourly limit has room for now, from what it had
 * `elapsed` ms ago: it refills evenly over its hour (usage-limit.ts).
 */
export function hourLeft(chars: number, elapsed: number): number {
  const limit = LIMITS.voice;
  return Math.min(
    limit.capacity,
    chars + (Math.max(0, elapsed) * limit.capacity) / limit.windowMs,
  );
}

/**
 * The readout's voice line (after "voice: ") while voice is not paused
 * but little is left, this month or this hour; undefined while there is
 * room for a good many beats. This month's is low at LOW_VOICE_MINUTES
 * whole minutes or fewer, as the player's pill is; the hour's under
 * them. The player says the month's too, so the model mentions it only
 * before something long. `minutes`, where known, say when the free
 * minutes refill and whether the user can buy more.
 */
export function voiceLeft(
  budget: { readonly month: number; readonly hour: number },
  minutes?: Pick<Minutes, "refillsAt" | "buy" | "allowance">,
): string | undefined {
  const monthLow =
    Math.floor(budget.month / CHARS_PER_MINUTE) <= LOW_VOICE_MINUTES;
  const hourLow = budget.hour < LOW_VOICE_MINUTES * CHARS_PER_MINUTE;
  if (!monthLow && !hourLow) {
    return undefined;
  }
  if (monthLow && budget.month <= budget.hour) {
    const refill =
      minutes === undefined
        ? "the free minutes refill"
        : minutes.allowance > 0
          ? `the free minutes refill on ${day(minutes.refillsAt)}`
          : "";
    const until = [refill, minutes?.buy !== false ? "more are bought" : ""]
      .filter((p) => p !== "")
      .join(" or ");
    return `low: ${left(budget.month)} left this month (${storiesWords(budget.month)}); past that, new lines show captions${until === "" ? "" : ` until ${until}`}. The player shows this; mention it only if the user is about to make something long, once, and keep building.`;
  }
  return `low: ${left(budget.hour)} left under VizMode's hourly limit, which refills as the hour goes on; lines past it play with captions meanwhile, and are then voiced on their own. Said once; keep building.`;
}

/**
 * Why a new story was not started, for the model, as the error of the
 * call that would have started it (a first beat, or a copy): the
 * hourly limit, and what to do instead.
 */
export function storyRefused(
  r: Refusal,
  now: number,
  tool: "scene_beat" | "scene_new",
): string {
  const what = tool === "scene_beat" ? "this first beat" : "this copy";
  return `${tool}: ${what} would start a new story, and ${count(r.limit)} were started in the last hour, VizMode's limit. Try again in ${wait(r.until, now)}, or continue an earlier story with scene_open.`;
}

/** Why a page was not exported afresh, for the model and the person. */
export function exportRefused(r: Refusal, now: number): string {
  return `export: ${count(r.limit)} pages were exported in the last hour, VizMode's limit. Try again in ${wait(r.until, now)}; a page exported before, unchanged since, downloads at once.`;
}

/**
 * Why a picture was not taken in, fetched or given as data, for the
 * model, after "could not be used: " or "error: ": the hourly limit,
 * and what still works.
 */
export function pictureRefused(r: Refusal, now: number): string {
  return `${count(r.limit)} pictures were added from outside VizMode in the last hour, VizMode's limit, so this one was not taken. Try again in ${wait(r.until, now)}; pictures the story holds already show at once`;
}

/** Why a vote was not taken, for the person who cast it. */
export function voteRefused(r: Refusal, now: number): string {
  return `You've voted ${count(r.limit)} times in the last hour, VizMode's limit. Try again in ${wait(r.until, now)}.`;
}

/** Why a story was not submitted to the gallery, for the person. */
export function publishRefused(r: Refusal, now: number): string {
  return `You've published ${count(r.limit)} stories in the last hour, VizMode's limit. Try again in ${wait(r.until, now)}.`;
}

/**
 * Why a published series' new words weren't taken: each goes to review,
 * and counts against publishing's limit, which stories share.
 */
export function seriesWordsRefused(r: Refusal, now: number): string {
  return `You've sent ${count(r.limit)} stories and series to review in the last hour, VizMode's limit. Try again in ${wait(r.until, now)}.`;
}

/**
 * Why a published story still lacks voice, for its author on the site,
 * while voice is paused: gallery stories are always voiced.
 */
export function publishUnvoiced(lines: string, r: Refusal): string {
  switch (r.reason) {
    case "minutes":
      return `Gallery stories are always voiced, and ${lines} no voice. You're out of voice minutes${r.buy ? ": buy minutes on your account to voice it now, or" : ";"} publish it after the free minutes refill on ${day(r.until)}.`;
    case "off":
      return `Gallery stories are always voiced, and ${lines} no narration. Narrate it from the captions button on its player, then publish again.`;
    case "rate":
      return `Gallery stories are always voiced, and ${lines} no voice yet. Voice is paused for a few minutes: publish it again shortly.`;
  }
}

/**
 * The readout's voice line, said once: in the first readout after a
 * pause begins, or after little is left, and not again while it lasts,
 * since the readout names the lines still waiting meanwhile. `told` is
 * what was said last, kept by the caller and given back each time.
 * `left` is the latest admission's, `at` when it was read.
 */
export function voiceNote(
  told: string | undefined,
  refusal: Refusal | undefined,
  left: { month: number; hour: number; at: number } | undefined,
  site: string,
  now: number,
  minutes?: Pick<Minutes, "refillsAt" | "buy" | "allowance">,
): { text: string | undefined; told: string | undefined } {
  const budget =
    left === undefined
      ? undefined
      : { month: left.month, hour: hourLeft(left.hour, now - left.at) };
  if (refusal !== undefined) {
    const key = `paused ${refusal.reason} ${refusal.until}`;
    return key === told
      ? { text: undefined, told }
      : { text: voicePaused(refusal, site, now, budget?.month), told: key };
  }
  const low = budget === undefined ? undefined : voiceLeft(budget, minutes);
  if (low === undefined) {
    return { text: undefined, told: undefined };
  }
  return told === "low"
    ? { text: undefined, told }
    : { text: low, told: "low" };
}
