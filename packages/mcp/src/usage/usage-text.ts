/**
 * What the model and the person read when costly work is refused: why,
 * until when, and what the user can do. Each is a line or two, names no
 * subject of any story, and fits well within a tool description's
 * budget (core's DESCRIPTION_BUDGET), as test/usage.test.ts holds.
 */

import type { Refusal } from "@vizmode/auth/usage";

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

/** Where the person's plan is, on the site. */
export function accountUrl(site: string): string {
  return `${new URL(site).origin}/account`;
}

/**
 * The readout's voice line (after "voice: "), while new lines are not
 * voiced: why, until when, that what was voiced keeps its voice, and
 * what to tell the user.
 */
export function voicePaused(r: Refusal, site: string, now: number): string {
  const kept = "Lines voiced already keep their voice.";
  switch (r.reason) {
    case "allowance":
      return r.upgrade
        ? `paused: this month's free voice (${count(r.limit)} characters) is used, so new lines play with captions until ${day(r.until)}. ${kept} Tell the user once; they can upgrade at ${accountUrl(site)} for more voice.`
        : `paused: this month's free voice (${count(r.limit)} characters) is used, so new lines play with captions until ${day(r.until)}. ${kept} Tell the user once, and keep building.`;
    case "ceiling":
      return `paused: this month's fair-use voice (${count(r.limit)} characters) is used, so new lines play with captions until ${day(r.until)}. ${kept} Tell the user once; they can write to vizmodeai@gmail.com if they need more.`;
    case "rate":
      return `paused for ${wait(r.until, now)}: narration was asked for faster than VizMode's hourly limit, so new lines play with captions meanwhile. ${kept} Tell the user once, and keep building.`;
  }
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

/** Why a vote was not taken, for the person who cast it. */
export function voteRefused(r: Refusal, now: number): string {
  return `You've voted ${count(r.limit)} times in the last hour, VizMode's limit. Try again in ${wait(r.until, now)}.`;
}

/** Why a story was not submitted to the gallery, for the person. */
export function publishRefused(r: Refusal, now: number): string {
  return `You've published ${count(r.limit)} stories in the last hour, VizMode's limit. Try again in ${wait(r.until, now)}.`;
}

/**
 * Why a published story still lacks voice, for its author on the site,
 * while voice is paused: gallery stories are always voiced.
 */
export function publishUnvoiced(lines: string, r: Refusal): string {
  switch (r.reason) {
    case "allowance":
      return `Gallery stories are always voiced, and ${lines} no voice. This month's free voice is used${r.upgrade ? ": upgrade your plan to voice it now, or" : ";"} publish it after ${day(r.until)}.`;
    case "ceiling":
      return `Gallery stories are always voiced, and ${lines} no voice. This month's fair-use voice is used; publish it after ${day(r.until)}.`;
    case "rate":
      return `Gallery stories are always voiced, and ${lines} no voice yet. Voice is paused for a few minutes: publish it again shortly.`;
  }
}
