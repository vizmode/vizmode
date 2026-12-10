/**
 * The snapshot visitors play of a story shared by link (share-r2.ts),
 * kept by the story's own StoryDomain as it changes, so that a
 * visitor's page reads D1 and R2 and never the story's object: the
 * PublicDomain tells the story whether it is shared (mirror-ops.ts's
 * tell), and while it is, each change the story's alarm sees keeps a
 * snapshot of what it shows now, if that is new, and tells the
 * PublicDomain, whose page row then names it for visitors.
 *
 * A try that fails is tried again by the alarm, backing off; until one
 * succeeds, visitors play the snapshot before, which is the story as
 * it was shared a moment ago.
 */

import type { Session } from "@vizmode/core/hosted";
import { undated, undatedStory } from "@vizmode/core/hosted";
import { shownOf } from "../freeze/freeze-ops.ts";
import type * as Poster from "../poster/poster.ts";
import * as PosterOps from "../poster/poster-ops.ts";
import * as PosterR2 from "../poster/poster-r2.ts";
import type * as Share from "../share/share.ts";
import * as ShareR2 from "../share/share-r2.ts";
import type * as Story from "../story/story.ts";
import * as StoryOps from "../story/story-ops.ts";
import * as SharedSql from "./shared-sql.ts";

interface SharedContextAccess {
  readonly context: Story.Context;
}

/** What keeping a snapshot needs of its StoryDomain. */
export interface Current {
  readonly session: () => Promise<Session>;
  /** The poster, drawn now if it may have changed. */
  readonly poster: () => Promise<Poster.Val>;
}

/** Whom a snapshot is told to: the PublicDomain. */
export type Tell = (revision: string, about: Share.About) => Promise<boolean>;

/** How long after a failed try the next is made, by tries failed. */
export function retryMs(attempts: number): number {
  const steps = [5_000, 30_000, 2 * 60_000, 10 * 60_000];
  return steps[Math.min(Math.max(attempts, 1), steps.length) - 1]!;
}

/** Notes whether the story is shared; unshared, its snapshots go. */
export async function setShared(
  access: SharedContextAccess,
  shared: boolean,
  now: number,
): Promise<void> {
  const { context } = access;
  SharedSql.upsert(context.sql, context.entity, shared, now);
  if (!shared) {
    await ShareR2.prune(context.env.media, context.entity, 0);
  }
}

/**
 * Whether the alarm should look at the snapshot now: shared, and not
 * backing off after a failed try. Looking when nothing changed costs a
 * digest of what the story shows.
 */
export function mayTry(access: SharedContextAccess, now: number): boolean {
  const row = SharedSql.select(access.context.sql, access.context.entity);
  return row?.shared === true && (row.due === null || row.due <= now);
}

/** When the alarm should look next, as asked or after a failure; null for none. */
export function nextDue(access: SharedContextAccess): number | null {
  const row = SharedSql.select(access.context.sql, access.context.entity);
  return row?.shared === true ? row.due : null;
}

/**
 * Keeps the snapshot of what the story shows now, if it is shared and
 * that is not kept and told already, and tells the PublicDomain.
 * Answers the revision visitors play, or null for none: unshared, or
 * with no beat to show. Throws on a failure, for the caller to try
 * again; one that is told the story is unshared lets its snapshots go.
 */
export async function keep(
  access: SharedContextAccess,
  current: Current,
  tell: Tell,
): Promise<string | null> {
  const { context } = access;
  const ref = context.entity;
  const row = SharedSql.select(context.sql, ref);
  if (row?.shared !== true || context.deleted) {
    return null;
  }
  const session = await current.session();
  if (session.record.beats.length === 0) {
    SharedSql.updateKept(context.sql, ref, row.revision ?? "");
    return null;
  }
  const shown = await shownOf(session);
  if (shown.revision === row.revision && row.told) {
    SharedSql.updateKept(context.sql, ref, shown.revision);
    return shown.revision;
  }
  const poster = await current.poster();
  const media = context.env.media;
  if (!(await ShareR2.has(media, ref, shown.revision))) {
    // Kept as they leave their author: no beat says when it was made.
    await ShareR2.put(
      media,
      ref,
      shown.revision,
      {
        content: { ...shown.content, beats: undated(shown.content.beats) },
        form: undatedStory(shown.form),
        poster: poster.stamp === null ? null : PosterR2.posterKey(ref),
        posterLight:
          poster.stamp === null ? null : PosterR2.posterKey(ref, "light"),
      },
      (look) => PosterOps.drawLook(session, look),
    );
  }
  if (context.deleted) {
    return null;
  }
  const record = session.record;
  const about: Share.About = {
    ...StoryOps.aboutOf(record),
    category: record.category?.id ?? null,
    durationSeconds: Math.round(await session.duration()),
    poster: poster.stamp,
  };
  if (!(await tell(shown.revision, about))) {
    // Unshared meanwhile: the PublicDomain tells it so, and it lets go.
    return null;
  }
  SharedSql.updateKept(context.sql, ref, shown.revision);
  await ShareR2.prune(media, ref, ShareR2.KEPT_SNAPSHOTS);
  return shown.revision;
}

/** Puts the next try off after a failed one. */
export function failed(access: SharedContextAccess, now: number): void {
  const { context } = access;
  const row = SharedSql.select(context.sql, context.entity);
  SharedSql.updateDue(
    context.sql,
    context.entity,
    now + retryMs((row?.attempts ?? 0) + 1),
    true,
  );
}

export type { SharedContextAccess as ContextAccess };
