/**
 * Counting views: a story starting to play, counted at most once per
 * browser per story per day, with no cookie and nothing kept that names
 * anyone.
 *
 * How a browser is told apart without being named: the site passes on
 * its address and its user agent, and this keeps only an HMAC-SHA-256
 * of them and the story, keyed by a secret made for the day (32 random
 * bytes). The same browser watching the same story again that day
 * gives the same digest, and is not counted again. The secret is
 * deleted once the day is over, with the day's digests, so:
 *
 * - nothing kept names anyone: a digest can't be turned back into an
 *   address, and once its day's secret is gone, no address can be
 *   tried against it either;
 * - no two days can be linked: each day's digests are under a secret
 *   the next day never sees;
 * - no two stories can be linked: the story is in every digest, so one
 *   browser's views of two stories look like two browsers'.
 *
 * Only the counts outlive the day. They are added up in batches, from
 * the alarm every few minutes (rollUp), never in the request.
 *
 * What isn't counted: a story nobody but its author may see; its
 * author's own plays; a user agent that says it is a robot or a
 * script, or gives none. And at most MAX_PER_ADDRESS browsers from one
 * address count for one story a day, so a script varying its user
 * agent can't inflate a count much, while a household or a classroom
 * still counts as more than one.
 */

import type { Viewing } from "@vizmode/site/contract";
import type * as Public from "../public/public.ts";
import * as ViewSql from "./view-sql.ts";

interface ViewContextAccess {
  readonly context: Public.Context;
}

/** The most browsers one address counts for one story in a day. */
export const MAX_PER_ADDRESS = 10;

/** The longest user agent read; the rest says nothing more. */
const MAX_AGENT = 512;

/** The longest address read: an IPv6 address with room to spare. */
const MAX_ADDRESS = 64;

/**
 * User agents that say they are no person watching: search and social
 * crawlers, link previews, monitors, headless browsers and the usual
 * HTTP libraries. Obvious ones only: a robot that hides is stopped by
 * the rest (it must run the player and press Play, and is capped by
 * address), not by this.
 */
const ROBOT =
  /bot\b|bot\/|crawl|spider|slurp|archiver|preview|facebookexternalhit|embedly|headless|phantomjs|puppeteer|playwright|selenium|lighthouse|pingdom|uptime|monitor|curl\/|wget\/|python|httpclient|http-client|okhttp|axios|node-fetch|undici|go-http|java\/|libwww|scrapy/i;

/** Whether a user agent says it is no person, or says nothing. */
export function isRobot(agent: string): boolean {
  return agent.trim() === "" || ROBOT.test(agent);
}

/** The day a moment falls in, in UTC: "2026-12-07". */
export function dayOf(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** When the day after the one `ms` falls in starts, in ms. */
export function nextDayStart(ms: number): number {
  const d = new Date(ms);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
}

function hex(bytes: ArrayBuffer | Uint8Array): string {
  return [...new Uint8Array(bytes)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function unhex(text: string): Uint8Array {
  return Uint8Array.from(text.match(/../g) ?? [], (h) => parseInt(h, 16));
}

/** The day's secret, made now if it has none. */
function saltOf(access: ViewContextAccess, day: string): Uint8Array {
  const { sql } = access.context;
  const kept = ViewSql.selectSalt(sql, day);
  if (kept !== undefined) {
    return unhex(kept);
  }
  ViewSql.insertSalt(sql, day, hex(crypto.getRandomValues(new Uint8Array(32))));
  return unhex(ViewSql.selectSalt(sql, day)!);
}

async function hmac(key: CryptoKey, parts: readonly string[]): Promise<string> {
  // JSON keeps the parts apart, whatever they hold.
  return hex(
    await crypto.subtle.sign(
      "HMAC",
      key,
      new TextEncoder().encode(JSON.stringify(parts)),
    ),
  );
}

/**
 * Counts a view of the story, if this browser's is not counted yet
 * today, and its address has room: answers whether it was. The caller
 * has decided the story may be seen and the viewer is not its author.
 */
export async function record(
  access: ViewContextAccess,
  storyId: string,
  viewing: Viewing,
  now: number,
): Promise<boolean> {
  const address = String(viewing.address).slice(0, MAX_ADDRESS);
  const agent = String(viewing.agent).slice(0, MAX_AGENT);
  if (isRobot(agent)) {
    return false;
  }
  const day = dayOf(now);
  const key = await crypto.subtle.importKey(
    "raw",
    saltOf(access, day),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const [visitor, from] = await Promise.all([
    hmac(key, ["visitor", storyId, address, agent]),
    hmac(key, ["address", storyId, address]),
  ]);
  // From here to the insert, nothing waits: the count and the insert
  // are one step, as the object runs one at a time.
  const { sql } = access.context;
  if (ViewSql.countAddress(sql, from) >= MAX_PER_ADDRESS) {
    return false;
  }
  return ViewSql.insertSeen(sql, {
    visitor,
    address: from,
    storyId,
    day,
  });
}

/**
 * Adds the views not yet counted to their stories' counts, then forgets
 * every day before today: its digests and its secret. Answers how many
 * views were added.
 */
export function rollUp(access: ViewContextAccess, now: number): number {
  const { sql } = access.context;
  const added = ViewSql.rollUp(sql);
  ViewSql.deleteBefore(sql, dayOf(now));
  return added;
}

export type { ViewContextAccess as ContextAccess };
