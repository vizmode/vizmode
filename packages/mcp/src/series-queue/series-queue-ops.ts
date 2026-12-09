/**
 * The studio's side of a series' stories waiting their turn for review
 * (series-queue.ts): putting them in line as their series is published,
 * forgetting them as it is unpublished, and draining the line as the
 * day's reviews allow, a pass at a time, on the studio's alarm or as
 * the series is published.
 *
 * Draining is given its two steps (Drainer) by the StudioDomain: how
 * much room the person's reviews have (the PublicDomain's reviewRoom),
 * and the submission of one story (site-series-publish.ts's
 * submitQueued). Each story is taken out of line before it is sent, so
 * none goes twice; one whose submission found no answer is put back,
 * counted, and forgotten after MAX_ATTEMPTS.
 */

import type * as Queued from "./series-queue.ts";
import * as QueueSql from "./series-queue-sql.ts";

interface SeriesQueueContextAccess {
  readonly context: {
    readonly sql: SqlStorage;
    readonly entity: { readonly studioId: string };
  };
}

/** The most stories one pass sends. */
export const DRAIN_BATCH = 20;

/** How many of a pass's stories are sent at once. */
const DRAIN_AT_ONCE = 4;

/** How long a story whose submission found no answer waits to go again. */
export const DRAIN_RETRY_MS = 60_000;

/** Submissions of one story that may fail for want of an answer. */
const MAX_ATTEMPTS = 3;

/** What one submission came to. */
export type Sent =
  /** Submitted, or refused for a reason its owner sees on its row. */
  | "done"
  /** No answer: put back, to try again. */
  | "retry";

/** What a drain is given to do its work. */
export interface Drainer {
  /** How many more may go to review now; null for no limit. */
  room(): Promise<{
    readonly room: number | null;
    readonly retryAt: number | null;
  }>;
  submit(q: Queued.Val): Promise<Sent>;
}

/** Puts these stories in line for their series, after any already there. */
export function queue(
  access: SeriesQueueContextAccess,
  stories: readonly Omit<Queued.Def, "studioId">[],
  now: number,
): void {
  const { sql, entity } = access.context;
  for (const q of stories) {
    QueueSql.putQueued(sql, { ...q, studioId: entity.studioId }, now);
  }
}

/** The stories of one of the studio's series waiting their turn, in its order. */
export function waiting(
  access: SeriesQueueContextAccess,
  seriesId: string,
): string[] {
  const { sql, entity } = access.context;
  return QueueSql.selectOfSeries(sql, {
    studioId: entity.studioId,
    seriesId,
  });
}

/** Forgets the stories waiting for a series: they are never sent. */
export function cancel(
  access: SeriesQueueContextAccess,
  seriesId: string,
): void {
  const { sql, entity } = access.context;
  QueueSql.deleteOfSeries(sql, { studioId: entity.studioId, seriesId });
}

/**
 * One pass over the line: as many of its first stories as there is
 * room for, DRAIN_BATCH at most. Answers when to pass again: now while
 * more wait and room may be left, when room is due while none is, a
 * minute on for a story put back, or null once none waits.
 */
export async function drain(
  access: SeriesQueueContextAccess,
  drainer: Drainer,
  now: number,
): Promise<number | null> {
  const { sql, entity } = access.context;
  QueueSql.deleteOrphans(sql, entity.studioId);
  const next = QueueSql.selectNext(sql, entity.studioId, DRAIN_BATCH);
  if (next.length === 0) {
    return null;
  }
  const { room, retryAt } = await drainer.room();
  const n = room === null ? next.length : Math.min(room, next.length);
  if (n === 0) {
    return retryAt ?? now + DRAIN_RETRY_MS;
  }
  const taken = next.slice(0, n);
  for (const q of taken) {
    QueueSql.deleteQueued(sql, q);
  }
  let again = false;
  for (let i = 0; i < taken.length; i += DRAIN_AT_ONCE) {
    const sent = await Promise.all(
      taken.slice(i, i + DRAIN_AT_ONCE).map(async (q) => {
        try {
          return await drainer.submit(q);
        } catch (err) {
          console.error(`series queue: ${q.storyId} found no answer`, err);
          return "retry" as const;
        }
      }),
    );
    sent.forEach((s, j) => {
      const q = taken[i + j]!;
      if (s === "retry" && q.attempts + 1 < MAX_ATTEMPTS) {
        QueueSql.putBack(sql, q);
        again = true;
      }
    });
  }
  if (again) {
    return now + DRAIN_RETRY_MS;
  }
  return QueueSql.countQueued(sql, entity.studioId) > 0 ? now : null;
}

export type { SeriesQueueContextAccess as ContextAccess };
