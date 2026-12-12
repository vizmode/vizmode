/**
 * Keeping an explainer's poster current. Every change a viewer hears of
 * (a beat committed, replaced or taken back, a reset, the story renamed,
 * narration landing) counts against the poster, and an alarm a moment
 * later draws it again if what it shows changed. The poster is core's
 * (Session.poster and posterFrame), drawn by the story's engine isolate
 * and rasterizer as any frame is; this decides only when.
 */

import type { Session } from "@vizmode/core/hosted";
import { BUILDS } from "../engine/isolates.ts";
import type * as Story from "../story/story.ts";
import { alarmBy } from "../util/alarm.ts";
import { digestOf } from "../util/digest.ts";
import type * as Poster from "./poster.ts";
import * as PosterR2 from "./poster-r2.ts";
import * as PosterSql from "./poster-sql.ts";

interface PosterContextAccess {
  readonly context: Story.Context;
}

/** The poster's width; its height follows the scene's 16:9 frame. */
export const POSTER_WIDTH = 1280;

/**
 * How long after a change the poster is looked at. A reply commits
 * several beats, and their narration lands over the seconds after, so
 * the alarm moves with each change and draws once they stop.
 */
export const POSTER_DELAY_MS = 2000;

/**
 * Counts a change against the poster, and puts its drawing off until a
 * moment after: each change moves the poster's own time, never the
 * story's alarm, which its other concerns share (util/alarm.ts).
 */
export function noteChange(access: PosterContextAccess): void {
  const { context } = access;
  const due = Date.now() + POSTER_DELAY_MS;
  PosterSql.markStale(context.sql, context.entity, due);
  alarmBy(context.storage, due).catch((err: unknown) => console.error(err));
}

/** Whether the alarm draws the poster now: stale, and its moment come. */
export function isDue(access: PosterContextAccess, now: number): boolean {
  const had = PosterSql.select(access.context.sql, access.context.entity);
  return had !== undefined && had.stale > 0 && (had.due ?? 0) <= now;
}

/**
 * When the alarm next draws the poster: while it is stale and its moment
 * is still to come. A drawing that failed asks for no time again; the
 * next change, or a page asking for the poster, draws it.
 */
export function nextDue(
  access: PosterContextAccess,
  now: number,
): number | null {
  const had = PosterSql.select(access.context.sql, access.context.entity);
  return had !== undefined && had.stale > 0 && had.due !== null && had.due > now
    ? had.due
    : null;
}

/** The poster as stored, without looking at whether it is current. */
export function stored(access: PosterContextAccess): Poster.Val | undefined {
  return PosterSql.select(access.context.sql, access.context.entity);
}

/**
 * Draws the poster again, dark and light, if anything changed since it
 * was drawn and what it shows changed with it; otherwise leaves it. With no beats
 * the story has no poster, and the one it had is removed.
 */
export async function refresh(
  access: PosterContextAccess,
  session: Session,
): Promise<Poster.Val> {
  const { context } = access;
  const ref = context.entity;
  const had = PosterSql.select(context.sql, ref);
  if (had?.stale === 0) {
    return had;
  }
  const seen = had?.stale ?? 0;
  const first = session.poster();
  if (first === undefined) {
    if (had?.stamp !== null && had?.stamp !== undefined) {
      await PosterR2.deletePoster(context.env.media, ref);
    }
    return PosterSql.save(
      context.sql,
      { ...ref, stamp: null, beat: null, at: null, bytes: null, drawn: null },
      seen,
    );
  }
  // A poster at a word is where the narration says it, so the beat's
  // narration is waited for, as a frame at a word waits.
  await session.speech(first.beat);
  const moment = session.poster() ?? first;
  const beats = session.record.beats;
  const index = beats.findIndex((b) => b.id === moment.beat);
  // What the picture shows follows from the beats up to its own (each
  // builds on the one before) and the moment in it, as this engine
  // draws them. A beat's entry changes with its narration's timing and
  // when it is replaced; a reset makes all of them new.
  // Both pictures, dark and light, share the stamp.
  const stamp = await digestOf(
    JSON.stringify({
      engine: BUILDS.engine,
      width: POSTER_WIDTH,
      looks: ["dark", "light"],
      at: moment.at,
      beats: beats.slice(0, index + 1),
    }),
  );
  if (had?.stamp === stamp) {
    return PosterSql.save(context.sql, had, seen);
  }
  const still = await session.posterFrame(POSTER_WIDTH);
  const light = await session.posterFrame(POSTER_WIDTH, { light: true });
  await PosterR2.putPoster(context.env.media, ref, still.png, stamp);
  await PosterR2.putPoster(context.env.media, ref, light.png, stamp, "light");
  return PosterSql.save(
    context.sql,
    {
      ...ref,
      stamp,
      beat: moment.beat,
      at: moment.at,
      bytes: still.png.length,
      drawn: Date.now(),
    },
    seen,
  );
}

/**
 * One look of the poster, drawn now from the session as `refresh` draws
 * it, for a snapshot whose story had none to copy (freeze-ops.ts,
 * shared-ops.ts).
 */
export async function drawLook(
  session: Session,
  look: PosterR2.Look,
): Promise<Uint8Array> {
  const still = await session.posterFrame(
    POSTER_WIDTH,
    look === "light" ? { light: true } : {},
  );
  return still.png;
}

export type { PosterContextAccess as ContextAccess };
