/**
 * When a story voices its narration again (narration.ts). Core's
 * session says when a failure that may pass leaves lines silent
 * (Host.voiceLater); this keeps, in the story's own storage, when that
 * run of failures began and when the alarm next voices the lines, so a
 * story evicted from memory, or a Worker deployed meanwhile, still
 * tries again. The alarm then narrates the whole story, which voices
 * every line still without voice, and the row goes once a try leaves
 * nothing to try again.
 */

import { voiceRetryDelay } from "@vizmode/core/hosted";
import type * as Story from "../story/story.ts";
import * as NarrationSql from "./narration-sql.ts";

interface NarrationContextAccess {
  readonly context: Story.Context;
}

/**
 * Notes that lines were left silent by a failure that may pass, and
 * sets the alarm for when to voice them again: `pause` ms from now
 * (voiceRetryDelay by default), or sooner if a try is due sooner.
 * After a day of failing it stops, and the row goes: the lines are
 * then voiced again only as they are needed. Answers when, or null.
 */
export async function later(
  access: NarrationContextAccess,
  now: number = Date.now(),
  pause?: number,
): Promise<number | null> {
  const { context } = access;
  if (context.deleted) {
    return null;
  }
  const had = NarrationSql.selectRetry(context.sql, context.entity);
  const since = had?.since ?? now;
  const ms = voiceRetryDelay(now - since);
  if (ms === undefined) {
    NarrationSql.deleteRetry(context.sql, context.entity);
    return null;
  }
  const at = now + (pause ?? ms);
  const due =
    had?.due !== null && had?.due !== undefined && had.due > now
      ? Math.min(had.due, at)
      : at;
  NarrationSql.saveRetry(context.sql, {
    storyId: context.entity.storyId,
    since,
    due,
  });
  const set = await context.storage.getAlarm();
  if (set === null || set > due) {
    await context.storage.setAlarm(due);
  }
  return due;
}

/**
 * Whether the lines are due to be voiced again by `now`: if so, the
 * try is taken (its due cleared) until `settle` says how it went.
 */
export function take(access: NarrationContextAccess, now: number): boolean {
  const { context } = access;
  const had = NarrationSql.selectRetry(context.sql, context.entity);
  const due = had?.due ?? null;
  if (had === undefined || due === null || due > now) {
    return false;
  }
  NarrationSql.saveRetry(context.sql, { ...had, due: null });
  return true;
}

/**
 * After a try: done with, unless a failure during it set the next one,
 * which keeps the run's start, so its pauses keep growing.
 */
export function settle(access: NarrationContextAccess): void {
  const { context } = access;
  const had = NarrationSql.selectRetry(context.sql, context.entity);
  if (had?.due === null) {
    NarrationSql.deleteRetry(context.sql, context.entity);
  }
}

/** When the lines are next voiced again, or null if none waits. */
export function nextDue(access: NarrationContextAccess): number | null {
  const { context } = access;
  return NarrationSql.selectRetry(context.sql, context.entity)?.due ?? null;
}

export type { NarrationContextAccess as ContextAccess };
