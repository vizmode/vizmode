/**
 * Keeping the read model in step with the PublicDomain (mirror.ts):
 * draining the outbox into D1, revoking before a change that takes
 * something out of view, purging the edge, and the backfill and the
 * verification the maintainer runs (review's `reads`).
 *
 * The PublicDomain runs one drain at a time (its own chain), so D1 is
 * written in the order its rows were read, and the last write of an
 * entity is always what the writer held when it was read.
 */

import type * as Public from "../public/public.ts";
import type { Purger } from "../purge/purge.ts";
import { PurgeError, TAGS_PER_PURGE } from "../purge/purge.ts";
import * as HandleOps from "../handle/handle-ops.ts";
import * as RankOps from "../rank/rank-ops.ts";
import * as RankSql from "../rank/rank-sql.ts";
import * as ShareOps from "../share/share-ops.ts";
import * as StoryClient from "../story/story-client.ts";
import { rows } from "../util/sql.ts";
import type { Revocation } from "./mirror.ts";
import { LISTS, handleTag, keyOf, seriesTag } from "./mirror.ts";
import * as MirrorD1 from "./mirror-d1.ts";
import * as MirrorSql from "./mirror-sql.ts";

interface MirrorContextAccess {
  readonly context: Public.Context;
}

/** What a drain needs of its PublicDomain besides its storage. */
export interface Mirroring {
  readonly db: D1Database;
  readonly purger: Purger;
  /** Revocations under way, which every batch applies again last. */
  readonly holds: readonly Revocation[];
}

/** How many entities one drain writes at most; the alarm does the rest. */
export const DRAIN_KEYS = 200;

/** How many statements one batch to D1 holds at most. */
const BATCH_STATEMENTS = 100;

/**
 * How long a failed entity or tag waits before its next try: seconds
 * at first, then ten minutes at most, for as long as it fails.
 */
export function backoffMs(attempts: number): number {
  const steps = [1_000, 5_000, 30_000, 2 * 60_000, 10 * 60_000];
  return steps[Math.min(Math.max(attempts, 1), steps.length) - 1]!;
}

/** Applies the read model's schema, if this object has not yet. */
export async function ensureSchema(
  access: MirrorContextAccess,
  db: D1Database,
): Promise<void> {
  const { sql } = access.context;
  const had = MirrorSql.selectSchema(sql);
  if (had < MirrorD1.SCHEMA_VERSION) {
    await MirrorD1.applySchema(db, had);
    MirrorSql.upsertSchema(sql, MirrorD1.SCHEMA_VERSION);
  }
}

/**
 * What the read model needs the writer to have made before it is read,
 * since nothing that reads it may write: a page for every story in the
 * gallery or in review (one published before stories had pages), a
 * handle for everyone with a page, and a ranking of the gallery once a
 * story joined it, which was taken as the gallery was read before.
 * Changes nothing when everything is in place.
 */
export function ensureWritten(access: MirrorContextAccess, now: number): void {
  const { context } = access;
  const { sql } = context;
  context.storage.transactionSync(() => {
    for (const owner of rows<{ storyId: string; studioId: string }>(
      sql,
      "SELECT p.storyId AS storyId, p.studioId AS studioId " +
        "FROM Publication AS p LEFT JOIN Share AS s ON s.storyId = p.storyId " +
        "WHERE s.storyId IS NULL LIMIT 100",
    )) {
      ShareOps.page({ context }, owner);
    }
    for (const { studioId } of rows<{ studioId: string }>(
      sql,
      "SELECT DISTINCT s.studioId AS studioId FROM Share AS s " +
        "LEFT JOIN Handle AS h ON h.personId = s.studioId " +
        "AND h.releasedAt IS NULL WHERE h.handle IS NULL LIMIT 100",
    )) {
      HandleOps.ensure({ context }, studioId);
    }
    if (RankSql.selectChanged(sql).has("members")) {
      RankOps.take({ context }, now);
    }
  });
}

/**
 * Writes what is due of the outbox to D1, and then, once nothing due
 * is left unwritten, purges the tags due. Answers when the outbox is
 * next due, for the alarm; null when it is empty.
 */
export async function drain(
  access: MirrorContextAccess,
  m: Mirroring,
  now = Date.now(),
): Promise<number | null> {
  const { context } = access;
  const { sql } = context;
  await ensureSchema(access, m.db);
  ensureWritten(access, now);
  let written = 0;
  let failed = false;
  while (written < DRAIN_KEYS && !failed) {
    const due = MirrorSql.selectDue(sql, Date.now(), DRAIN_KEYS - written);
    if (due.length === 0) {
      break;
    }
    // Stories told whether they are shared: no row of D1's.
    const tells = due.filter((d) => d.key.startsWith("tell:"));
    for (const d of tells) {
      if (await tell(access, d.key)) {
        MirrorSql.clear(sql, [d]);
      } else {
        MirrorSql.putOff(sql, [d], (n) => Date.now() + backoffMs(n));
      }
    }
    // Then the rest, read and written a batch at a time.
    let batch: MirrorSql.Dirty[] = [];
    let statements: MirrorD1.Stmt[] = [];
    const flush = async () => {
      if (batch.length === 0) {
        return;
      }
      const sent = batch;
      const all = [
        ...statements,
        ...m.holds.flatMap((h) => MirrorD1.revocationOf(h)),
      ];
      batch = [];
      statements = [];
      try {
        failForTest(access);
        await m.db.batch(MirrorD1.bound(m.db, all));
        MirrorSql.clear(sql, sent);
      } catch (err) {
        console.error(`mirroring ${sent.length} entities to D1 failed`, err);
        MirrorSql.putOff(sql, sent, (n) => Date.now() + backoffMs(n));
        failed = true;
      }
      written += sent.length;
    };
    for (const d of due.filter((d) => !d.key.startsWith("tell:"))) {
      const key = keyOf(d.key);
      if (key === undefined) {
        MirrorSql.clear(sql, [d]);
        continue;
      }
      // Read in one synchronous step: what the writer holds now.
      const writes = MirrorD1.writesOf(MirrorD1.project(sql, key));
      if (statements.length + writes.length > BATCH_STATEMENTS) {
        await flush();
        if (failed) {
          break;
        }
      }
      batch.push(d);
      statements.push(...writes);
    }
    if (!failed) {
      await flush();
    }
    written += tells.length;
  }
  if (!failed && MirrorSql.selectDue(sql, Date.now(), 1).length === 0) {
    await purgeDue(access, m.purger);
  }
  return MirrorSql.selectNextDue(sql);
}

/**
 * Tells a story whether it is shared, as its page's row now says: while
 * it is, it keeps the snapshot visitors play. Answers whether it was
 * told, or needs no telling (a story gone).
 */
async function tell(
  access: MirrorContextAccess,
  text: string,
): Promise<boolean> {
  const { context } = access;
  const key = keyOf(text);
  if (key?.kind !== "tell") {
    return true;
  }
  const row = rows<{ studioId: string; shared: number }>(
    context.sql,
    "SELECT studioId, shared FROM Share WHERE storyId = ?",
    key.storyId,
  )[0];
  if (row === undefined) {
    return true;
  }
  try {
    await StoryClient.setShared(
      context.env,
      { storyId: key.storyId },
      { studioId: row.studioId },
      row.shared === 1,
    );
    return true;
  } catch (err) {
    if (StoryClient.isGone(err)) {
      return true;
    }
    console.error(`telling ${key.storyId} whether it is shared failed`, err);
    return false;
  }
}

/**
 * Purges the tags due, a request at a time, until none is due or one
 * fails, which puts the rest off: the API's limits are the account's.
 */
export async function purgeDue(
  access: MirrorContextAccess,
  purger: Purger,
): Promise<void> {
  const { sql } = access.context;
  for (;;) {
    const due = MirrorSql.selectPurgesDue(sql, Date.now(), TAGS_PER_PURGE);
    if (due.length === 0) {
      return;
    }
    const tags = due.map((t) => t.tag);
    try {
      await purger.purge(tags);
      MirrorSql.clearPurges(sql, tags);
    } catch (err) {
      console.error("purging the edge failed", err);
      const after = err instanceof PurgeError ? err.retryAfterMs : null;
      MirrorSql.putOffPurges(
        sql,
        due,
        (n) => Date.now() + Math.max(after ?? 0, backoffMs(n)),
      );
      return;
    }
  }
}

/**
 * What a revocation takes off the edge: the pages that showed what it
 * takes out of view, read from the writer before it commits.
 */
export function revocationTags(
  access: MirrorContextAccess,
  r: Revocation,
): string[] {
  const { sql } = access.context;
  const one = (q: string, ...p: unknown[]) =>
    rows<{ tag: string }>(sql, q, ...p).map((t) => t.tag);
  switch (r.kind) {
    case "story":
      return [
        ...one(
          "SELECT 'p:' || shareId AS tag FROM Share WHERE storyId = ?",
          r.storyId,
        ),
        ...one(
          "SELECT 's:' || pageId AS tag FROM SeriesListing WHERE storyId = ?",
          r.storyId,
        ),
        LISTS,
      ];
    case "series":
      return [
        seriesTag(r.pageId),
        ...one(
          "SELECT 'p:' || s.shareId AS tag FROM SeriesListing AS l " +
            "JOIN Share AS s ON s.storyId = l.storyId WHERE l.pageId = ?",
          r.pageId,
        ),
        LISTS,
      ];
    case "studio":
      return [
        ...one(
          "SELECT 'p:' || shareId AS tag FROM Share WHERE studioId = ?",
          r.studioId,
        ),
        ...one(
          "SELECT 's:' || pageId AS tag FROM SeriesPage WHERE studioId = ?",
          r.studioId,
        ),
        ...one(
          "SELECT handle AS tag FROM Handle WHERE personId = ?",
          r.studioId,
        ).map(handleTag),
        LISTS,
      ];
  }
}

/**
 * Takes something out of view in the read model before the writer
 * commits it, then off the edge: throws if D1 can't be written, and
 * the caller then changes nothing. A purge that fails is left to the
 * outbox, which tries it again.
 */
export async function revoke(
  access: MirrorContextAccess,
  m: Pick<Mirroring, "db" | "purger">,
  r: Revocation,
): Promise<void> {
  await ensureSchema(access, m.db);
  const tags = [...new Set(revocationTags(access, r))];
  failForTest(access);
  await m.db.batch(MirrorD1.bound(m.db, MirrorD1.revocationOf(r)));
  for (let i = 0; i < tags.length; i += TAGS_PER_PURGE) {
    const some = tags.slice(i, i + TAGS_PER_PURGE);
    try {
      await m.purger.purge(some);
    } catch (err) {
      console.error("purging a revocation failed; the outbox tries again", err);
      MirrorSql.markPurges(access.context.sql, some);
    }
  }
}

/**
 * A write to the read model failing on purpose, for the tests alone
 * (VIZMODE_NO_NETWORK): while MirrorState's `fail-writes` is above
 * zero, which a test sets in the object's storage, each write to D1
 * counts it down and throws, as D1 throws when it is unavailable.
 */
function failForTest(access: MirrorContextAccess): void {
  const { context } = access;
  if (context.env.VIZMODE_NO_NETWORK === undefined) {
    return;
  }
  const left = rows<{ value: number }>(
    context.sql,
    "SELECT value FROM MirrorState WHERE name = 'fail-writes'",
  )[0]?.value;
  if (left !== undefined && left > 0) {
    context.sql.exec(
      "UPDATE MirrorState SET value = value - 1 WHERE name = 'fail-writes'",
    );
    throw new Error("D1_ERROR: the read model is unavailable (a test's fault)");
  }
}

/**
 * Starts the read model's first fill, once: the first time the
 * PublicDomain wakes with the outbox in place, as after the deploy that
 * adds it, every entity it holds is marked, for its alarm to write a
 * batch at a time, and the lists are purged once written, in case the
 * edge kept one while the read model was empty. Answers whether it
 * started one now, for the caller to set the alarm. The maintainer's
 * backfill (backfillStep) does the same, and more, by hand.
 */
export function startFill(access: MirrorContextAccess): boolean {
  const { sql } = access.context;
  const started = rows<{ value: number }>(
    sql,
    "SELECT value FROM MirrorState WHERE name = 'filled'",
  )[0];
  if (started !== undefined) {
    return false;
  }
  access.context.storage.transactionSync(() => {
    MirrorD1.markAll(sql);
    MirrorSql.markPurges(sql, [LISTS]);
    sql.exec(
      "INSERT OR REPLACE INTO MirrorState (name, value) VALUES ('filled', ?)",
      Date.now(),
    );
  });
  return true;
}

/** What the backfill and the verification answer, a page at a time. */
export interface Step {
  /** Keys marked, or compared, in this step. */
  readonly keys: number;
  /** Where the next step starts; null once every key was reached. */
  readonly next: string | null;
  /** What still waits in the outbox, after this step's drain. */
  readonly waiting: { readonly dirty: number; readonly purges: number };
  /** Where they differ (verify only): key, then each difference. */
  readonly differences: readonly string[];
}

/** How many keys one step of the backfill or verification reaches. */
export const STEP_KEYS = 200;

/**
 * One step of the backfill: marks a page of every key the writer holds
 * rows of, and every key the read model holds, so a row the writer no
 * longer has is deleted; then drains what that marked. Marking twice
 * marks once, and writing an entity writes what the writer holds, so
 * the backfill can run again at any time. `cursor` is the last key of
 * the step before, "" to begin; `side` says which side's keys.
 */
export async function backfillStep(
  access: MirrorContextAccess,
  m: Mirroring,
  side: "writer" | "read-model",
  cursor: string,
): Promise<Step> {
  const { sql } = access.context;
  await ensureSchema(access, m.db);
  ensureWritten(access, Date.now());
  const keys =
    side === "writer"
      ? MirrorD1.writerKeys(sql, cursor, STEP_KEYS)
      : await MirrorD1.mirroredKeys(m.db, cursor, STEP_KEYS);
  MirrorSql.mark(sql, keys);
  if (keys.length < STEP_KEYS && side === "read-model") {
    // The last step: whatever the edge kept of a list while the read
    // model was being written is purged, once it is.
    MirrorSql.markPurges(sql, [LISTS]);
  }
  await drain(access, m);
  const waiting = MirrorSql.countWaiting(sql);
  return {
    keys: keys.length,
    next: keys.length < STEP_KEYS ? null : keys.at(-1)!,
    waiting: { dirty: waiting.dirty, purges: waiting.purges },
    differences: [],
  };
}

/**
 * One step of the verification: compares a page of keys, the writer's
 * or the read model's, entity by entity, and answers each that differs.
 * Changes nothing. An entity marked dirty is skipped: the outbox writes
 * it next, and a difference there is a mirror still under way.
 */
export async function verifyStep(
  access: MirrorContextAccess,
  db: D1Database,
  side: "writer" | "read-model",
  cursor: string,
): Promise<Step> {
  const { sql } = access.context;
  const keys =
    side === "writer"
      ? MirrorD1.writerKeys(sql, cursor, STEP_KEYS)
      : await MirrorD1.mirroredKeys(db, cursor, STEP_KEYS);
  const pending = new Set(
    rows<{ key: string }>(
      sql,
      "SELECT key FROM MirrorDirty WHERE key IN (SELECT value FROM json_each(?))",
      JSON.stringify(keys),
    ).map((r) => r.key),
  );
  const out: string[] = [];
  for (const text of keys) {
    const key = keyOf(text);
    if (key === undefined || key.kind === "tell" || pending.has(text)) {
      continue;
    }
    const found = await MirrorD1.differences(db, MirrorD1.project(sql, key));
    for (const d of found) {
      out.push(`${text}: ${d}`);
    }
  }
  const waiting = MirrorSql.countWaiting(sql);
  return {
    keys: keys.length,
    next: keys.length < STEP_KEYS ? null : keys.at(-1)!,
    waiting: { dirty: waiting.dirty, purges: waiting.purges },
    differences: out,
  };
}

export type { MirrorContextAccess as ContextAccess };
