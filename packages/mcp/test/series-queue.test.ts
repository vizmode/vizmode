/**
 * A published series' stories waiting their turn for review
 * (series-queue/), over SQLite in Node (sqlite.ts): put in line in their
 * series' order, sent a pass at a time as there is room, the rest left
 * waiting with when to ask again, a story that found no answer put back
 * and given up on after a few tries, and a story that left its series,
 * or a series unpublished, never sent.
 */

import assert from "node:assert/strict";
import { beforeEach, suite, test } from "node:test";
import type * as Series from "../src/series/series.ts";
import type * as Queued from "../src/series-queue/series-queue.ts";
import type { Sent } from "../src/series-queue/series-queue-ops.ts";
import { applyAspectMigrations } from "../src/util/migrations.ts";
import { memorySql } from "./sqlite.ts";

// Loaded after sqlite.ts, which teaches Node to load their `.sql`.
const SeriesSql = await import("../src/series/series-sql.ts");
const QueueSql = await import("../src/series-queue/series-queue-sql.ts");
const QueueOps = await import("../src/series-queue/series-queue-ops.ts");
interface StudioSqlT {
  readonly migrations: readonly import("../src/util/migrations.ts").Migration[];
  insertExplainer(
    sql: SqlStorage,
    ref: { studioId: string; storyId: string },
  ): unknown;
}
const StudioSql = (await import(
  new URL("../src/studio/studio-sql.ts", import.meta.url).href
)) as StudioSqlT;
type Step<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly problems: readonly string[] };
interface SeriesOpsT {
  createRows(
    sql: SqlStorage,
    studioId: string,
    making: { title: string; stories?: readonly string[]; by: Series.By },
    now: number,
  ): Step<Series.Held>;
  placeRows(
    sql: SqlStorage,
    studioId: string,
    storyId: string,
    seriesId: string | null,
    by: Series.By,
    now: number,
  ): Step<Series.Held | null>;
  deleteRows(sql: SqlStorage, ref: Series.Ref): Step<Series.Ref>;
}
const SeriesOps = (await import(
  new URL("../src/series/series-ops.ts", import.meta.url).href
)) as SeriesOpsT;

const ADA = "a".repeat(32);
const NOW = Date.parse("2026-12-08T12:00:00Z");

let sql: SqlStorage;
let access: QueueAccess;
let made = 0;

type QueueAccess = Parameters<typeof QueueOps.drain>[0];

beforeEach(() => {
  ({ sql } = memorySql());
  applyAspectMigrations(sql, [
    ...StudioSql.migrations,
    ...SeriesSql.migrations,
    ...QueueSql.migrations,
  ]);
  access = { context: { sql, entity: { studioId: ADA } } };
});

function story(): string {
  const storyId = `20261208-120000-${String(++made).padStart(8, "0")}`;
  StudioSql.insertExplainer(sql, { studioId: ADA, storyId });
  return storyId;
}

function series(stories: readonly string[]): Series.Held {
  const step = SeriesOps.createRows(
    sql,
    ADA,
    { title: `Series ${++made}`, stories, by: "person" },
    NOW,
  );
  assert.ok(step.ok);
  return step.value;
}

/** Puts a series' stories in line, as its publishing does. */
function queue(held: Series.Held, stories: readonly string[]): void {
  QueueOps.queue(
    access,
    stories.map((storyId) => ({
      storyId,
      seriesId: held.series.seriesId,
      license: "by-sa" as const,
      credit: "Ada",
      pictures: false,
      category: "science" as const,
    })),
    NOW,
  );
}

/** A drainer with this much room, which records what it sent. */
function drainer(
  room: number | null,
  answer: (q: Queued.Val) => Sent = () => "done",
) {
  const sent: Queued.Val[] = [];
  let asked = 0;
  return {
    sent,
    asked: () => asked,
    drainer: {
      room: () => {
        asked++;
        return Promise.resolve({
          room,
          retryAt: room === 0 ? NOW + 3_600_000 : null,
        });
      },
      submit: (q: Queued.Val) => {
        sent.push(q);
        return Promise.resolve(answer(q));
      },
    },
  };
}

void suite("a published series' stories waiting their turn", () => {
  void test("sent in the series' order as there is room; the rest wait, with when to ask again", async () => {
    const stories = [story(), story(), story(), story(), story()];
    const held = series(stories);
    queue(held, [stories[4]!, stories[1]!, stories[2]!, stories[3]!]);
    assert.deepEqual(QueueOps.waiting(access, held.series.seriesId), [
      stories[1],
      stories[2],
      stories[3],
      stories[4],
    ]);
    // Room for two: the first two in the series' order go, each with
    // what its owner chose for the series; the next pass is now.
    const two = drainer(2);
    assert.equal(await QueueOps.drain(access, two.drainer, NOW), NOW);
    assert.deepEqual(
      two.sent.map((q) => [q.storyId, q.license, q.credit, q.category]),
      [
        [stories[1], "by-sa", "Ada", "science"],
        [stories[2], "by-sa", "Ada", "science"],
      ],
    );
    // No room: nothing goes, and it asks again when room is due.
    const none = drainer(0);
    assert.equal(
      await QueueOps.drain(access, none.drainer, NOW),
      NOW + 3_600_000,
    );
    assert.deepEqual(none.sent, []);
    assert.deepEqual(QueueOps.waiting(access, held.series.seriesId), [
      stories[3],
      stories[4],
    ]);
    // No limit: the rest go, and nothing is left to ask about.
    const all = drainer(null);
    assert.equal(await QueueOps.drain(access, all.drainer, NOW), null);
    assert.deepEqual(
      all.sent.map((q) => q.storyId),
      [stories[3], stories[4]],
    );
    // Nothing waiting: room isn't asked.
    const idle = drainer(5);
    assert.equal(await QueueOps.drain(access, idle.drainer, NOW), null);
    assert.equal(idle.asked(), 0);
  });

  void test("a pass sends at most a batch, and comes back for the rest", async () => {
    const stories = Array.from({ length: QueueOps.DRAIN_BATCH + 3 }, story);
    const held = series(stories);
    queue(held, stories);
    const many = drainer(null);
    assert.equal(await QueueOps.drain(access, many.drainer, NOW), NOW);
    assert.equal(many.sent.length, QueueOps.DRAIN_BATCH);
    assert.equal(QueueOps.waiting(access, held.series.seriesId).length, 3);
  });

  void test("a story that found no answer goes back in line, and is given up after three tries", async () => {
    const [a, b] = [story(), story()];
    const held = series([a, b]);
    queue(held, [a, b]);
    const flaky = drainer(null, (q) => (q.storyId === a ? "retry" : "done"));
    assert.equal(
      await QueueOps.drain(access, flaky.drainer, NOW),
      NOW + QueueOps.DRAIN_RETRY_MS,
    );
    assert.deepEqual(QueueOps.waiting(access, held.series.seriesId), [a]);
    // A submission that throws is one that found no answer.
    const throwing = {
      room: () => Promise.resolve({ room: null, retryAt: null }),
      submit: () => Promise.reject(new Error("no answer")),
    };
    assert.equal(
      await QueueOps.drain(access, throwing, NOW),
      NOW + QueueOps.DRAIN_RETRY_MS,
    );
    assert.deepEqual(QueueOps.waiting(access, held.series.seriesId), [a]);
    // The third try that fails gives it up.
    assert.equal(await QueueOps.drain(access, throwing, NOW), null);
    assert.deepEqual(QueueOps.waiting(access, held.series.seriesId), []);
  });

  void test("a story that left its series, or a series unpublished or deleted, is never sent", async () => {
    const [a, b, c, d] = [story(), story(), story(), story()];
    const held = series([a, b, c]);
    const other = series([d]);
    queue(held, [a, b, c]);
    queue(other, [d]);
    // b taken out of the series; c moved to another.
    assert.ok(
      SeriesOps.placeRows(sql, ADA, b, null, "person", NOW).ok &&
        SeriesOps.placeRows(sql, ADA, c, other.series.seriesId, "person", NOW)
          .ok,
    );
    assert.deepEqual(QueueOps.waiting(access, held.series.seriesId), [a]);
    // The other series unpublished: its stories are forgotten.
    QueueOps.cancel(access, other.series.seriesId);
    assert.deepEqual(QueueOps.waiting(access, other.series.seriesId), []);
    // The first series deleted: a no longer waits either.
    assert.ok(SeriesOps.deleteRows(sql, held.series).ok);
    const any = drainer(null);
    assert.equal(await QueueOps.drain(access, any.drainer, NOW), null);
    assert.deepEqual(any.sent, []);
    assert.equal(QueueSql.countQueued(sql, ADA), 0);
  });
});
