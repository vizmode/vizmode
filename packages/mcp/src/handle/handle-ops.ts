/**
 * The one index of handles: giving a person their first, checking and
 * claiming another, finding whose a handle is, and letting go of a
 * deleted account's. Each runs in one synchronous step of the
 * PublicDomain, with no await between reading a handle and writing it,
 * so the object, which runs one step at a time, is the lock: two people
 * asking for one handle at the same moment are answered in turn, and
 * the second finds it taken. The table's keys refuse a second claim
 * too, whatever this checks.
 *
 * The rules, as Toolcog's account store has them: a handle of the
 * right form (the site's handles.ts), never reserved, and no one
 * else's; claimedAt is stamped on every claim; a new account is given
 * a generated one, taking another where one is taken. Added here, since
 * handles appear on shared stories and in links: a handle given up
 * leads to its person's new one, and is theirs alone, for
 * HANDLE_HOLD_DAYS; and a person holds at most HANDLE_HELD_MAX at once.
 */

import {
  HANDLE_HELD_MAX,
  HANDLE_HOLD_MS,
  handleProblem,
  isHandleForm,
} from "@vizmode/site/handles";
import type * as Public from "../public/public.ts";
import type * as Handle from "./handle.ts";
import { CURATED_HANDLE, CURATED_STUDIO } from "./handle.ts";
import * as HandleSql from "./handle-sql.ts";
import { generateHandle } from "./handle-words.ts";

interface HandleContextAccess {
  readonly context: Public.Context;
}

/** How many generated handles a new person is offered before giving up. */
const GENERATE_TRIES = 32;

/** What is said of a handle someone else has, or holds. */
export const TAKEN = "That handle is taken.";

/** Whether a row still stands at `now`: its person's own, or held. */
function standing(val: Handle.Val | undefined, now: number): boolean {
  return val !== undefined && (val.heldUntil === null || val.heldUntil > now);
}

/**
 * The person's handle, given them now if they have none: a generated
 * one, another tried at once if it is anyone's or held; VizMode's own
 * name for its curated studio.
 */
export function ensure(
  access: HandleContextAccess,
  personId: string,
  now = Date.now(),
): Handle.Val {
  const { sql } = access.context;
  const own = HandleSql.selectOwn(sql, personId);
  if (own !== undefined) {
    return own;
  }
  if (personId === CURATED_STUDIO) {
    const had = HandleSql.select(sql, { handle: CURATED_HANDLE });
    if (had === undefined || !standing(had, now)) {
      if (had !== undefined) {
        HandleSql.delete(sql, had);
      }
      return HandleSql.insertOwn(
        sql,
        { handle: CURATED_HANDLE, personId },
        now,
      );
    }
  }
  for (let i = 0; i < GENERATE_TRIES; i++) {
    const handle = generateHandle();
    const had = HandleSql.select(sql, { handle });
    if (standing(had, now)) {
      continue;
    }
    if (had !== undefined) {
      HandleSql.delete(sql, had);
    }
    return HandleSql.insertOwn(sql, { handle, personId }, now);
  }
  throw new Error("no free handle in " + GENERATE_TRIES + " tries");
}

/** Whether the person could claim `wanted` now, as a list of what stops it. */
export function check(
  access: HandleContextAccess,
  personId: string,
  wanted: string,
  now = Date.now(),
): string[] {
  const form = typeof wanted === "string" ? handleProblem(wanted) : null;
  if (typeof wanted !== "string" || form !== null) {
    return [form ?? "Choose a handle."];
  }
  const { sql } = access.context;
  const had = HandleSql.select(sql, { handle: wanted });
  if (standing(had, now) && had!.personId !== personId) {
    return [TAKEN];
  }
  const own = HandleSql.selectOwn(sql, personId);
  // Their own already, or one of theirs still held: taking it back
  // holds no more handles than they hold now.
  if (own?.handle === wanted || standing(had, now)) {
    return [];
  }
  const held = HandleSql.selectHeld(sql, personId, now);
  if (own !== undefined && held.length >= HANDLE_HELD_MAX) {
    const free = new Date(held[0]!.heldUntil!);
    return [
      `You've changed your handle ${HANDLE_HELD_MAX} times recently. You can change it again on ${dayOf(free)}.`,
    ];
  }
  return [];
}

/** A date as a person reads it in a sentence: "March 6, 2027". */
function dayOf(at: Date): string {
  return at.toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** A claim's answer: the handle now theirs and the one it replaced, or why not. */
export type Claimed =
  | {
      readonly ok: true;
      readonly handle: Handle.Val;
      /** Their handle before, now held for them; null if unchanged. */
      readonly previous: string | null;
    }
  | { readonly ok: false; readonly problems: readonly string[] };

/**
 * Makes `wanted` the person's handle, if `check` allows it. Their old
 * one is held for them, leading to the new, for HANDLE_HOLD_MS; one of
 * theirs still held is simply theirs again. Lapsed holds are cleared
 * first, so a handle whose hold has run out is free to anyone. The
 * caller runs this in one transaction with whatever follows from it.
 */
export function claim(
  access: HandleContextAccess,
  personId: string,
  wanted: string,
  now = Date.now(),
): Claimed {
  const { sql } = access.context;
  HandleSql.deleteLapsed(sql, now);
  const own = ensure(access, personId, now);
  const problems = check(access, personId, wanted, now);
  if (problems.length > 0) {
    return { ok: false, problems };
  }
  if (own.handle === wanted) {
    return { ok: true, handle: own, previous: null };
  }
  const had = HandleSql.select(sql, { handle: wanted });
  if (had !== undefined) {
    // One of their own held handles, taken back.
    HandleSql.delete(sql, had);
  }
  HandleSql.releaseOwn(sql, personId, now, now + HANDLE_HOLD_MS);
  const handle = HandleSql.insertOwn(sql, { handle: wanted, personId }, now);
  return { ok: true, handle, previous: own.handle };
}

/**
 * Whose a handle is, as its page asks: the person's own, or one they
 * gave up that still leads to their handle now. Undefined for a handle
 * of no one, of a deleted account, or whose hold has lapsed.
 */
export function find(
  access: HandleContextAccess,
  handle: string,
  now = Date.now(),
): Handle.Found | undefined {
  if (!isHandleForm(handle)) {
    return undefined;
  }
  const { sql } = access.context;
  const had = HandleSql.select(sql, { handle });
  if (had === undefined || !standing(had, now)) {
    return undefined;
  }
  const personId = had.personId;
  if (personId === null) {
    return undefined;
  }
  if (had.releasedAt === null) {
    return { kind: "own", personId, handle: had.handle };
  }
  const own = HandleSql.selectOwn(sql, personId);
  return own === undefined
    ? undefined
    : { kind: "moved", personId, handle: own.handle };
}

/** The handles the person gave up that still lead to them. */
export function held(
  access: HandleContextAccess,
  personId: string,
  now = Date.now(),
): Handle.Val[] {
  return HandleSql.selectHeld(access.context.sql, personId, now);
}

/**
 * Lets go of the person's handles as their account is deleted: each is
 * held, leading nowhere, for HANDLE_HOLD_MS from now (or as long as it
 * was held already), and none says whose it was.
 */
export function forget(
  access: HandleContextAccess,
  personId: string,
  now = Date.now(),
): void {
  HandleSql.forgetPerson(
    access.context.sql,
    personId,
    now,
    now + HANDLE_HOLD_MS,
  );
}

/** How many people the backfill gives handles to in one step. */
const BACKFILL_BATCH = 200;

/**
 * Gives a handle to everyone with a story the PublicDomain knows of who
 * has none, as listed when handles were made (HandleBackfill); answers
 * how many were given. Run as the object wakes, a batch at a time,
 * until the list is empty, after which it costs one read.
 */
export function backfill(access: HandleContextAccess): number {
  const { sql } = access.context;
  const owed = HandleSql.selectBackfill(sql, BACKFILL_BATCH);
  for (const personId of owed) {
    ensure(access, personId);
    HandleSql.deleteBackfill(sql, personId);
  }
  return owed.length;
}

export type { HandleContextAccess as ContextAccess };
