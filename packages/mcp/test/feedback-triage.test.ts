/**
 * Triage of the hosted service's feedback, as the PublicDomain runs it,
 * over Node's own SQLite (sqlite.ts) and an R2 bucket over a Map: the
 * rules of each step, the index's lists a page at a time, the steps
 * taken by runs racing for one report, what clearing deletes and what
 * its record keeps, a deleted account's reports, and the backfill from
 * what R2 held before the index. Much of it is attack: an id that is no
 * report's, a cursor carried from another list or made up, a link that
 * is no URL, an escalation cleared without the maintainer's word, and a
 * record searched for any word of the message or whose it was.
 *
 * The review command's own refusals, which never reach the service, are
 * at the end; feedback.test.ts drives the routes end to end in workerd.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import * as Feedback from "../src/feedback/feedback.ts";
import { applyAspectMigrations } from "../src/util/migrations.ts";
import { runReview } from "../scripts/review.ts";
import { memorySql } from "./sqlite.ts";

// Loaded after sqlite.ts, which teaches Node to load their `.sql`. The
// ops are typed here by what the tests call: their own types bring in
// the Worker's, which this project leaves out.
const FeedbackSql = await import("../src/feedback/feedback-sql.ts");

interface Access {
  readonly context: {
    readonly sql: SqlStorage;
    readonly storage: { transactionSync<T>(f: () => T): T };
    readonly env: { readonly media: R2Bucket };
  };
}
interface Ops {
  file(access: Access, def: Feedback.Def): boolean;
  reports(
    access: Access,
    state: Feedback.State,
    ask?: { cursor?: unknown; limit?: unknown },
  ): Promise<Feedback.ReportPage>;
  report(access: Access, ref: Feedback.Ref): Promise<Feedback.View | null>;
  acknowledge(
    access: Access,
    ref: Feedback.Ref,
    now?: number,
  ): Feedback.Outcome;
  clear(
    access: Access,
    ref: Feedback.Ref,
    how: Feedback.Disposition,
    resolve: boolean,
    now?: number,
  ): Promise<Feedback.Outcome>;
  dispositions(
    access: Access,
    ask?: { cursor?: unknown; limit?: unknown },
  ): Feedback.DispositionPage;
  forgetPerson(access: Access, personId: string, now?: number): number;
  backfill(
    access: Access,
    at: Feedback.BackfillStep,
    now?: number,
  ): Promise<Feedback.Backfilled>;
  BACKFILL_PAGE: number;
}
const FeedbackOps = (await import(
  new URL("../src/feedback/feedback-ops.ts", import.meta.url).href
)) as Ops;

/** As much of an R2 bucket as feedback uses, over a Map, listing in pages. */
class Bucket {
  readonly objects = new Map<
    string,
    { text: string; customMetadata?: Record<string, string> }
  >();

  get(key: string): Promise<R2ObjectBody | null> {
    const o = this.objects.get(key);
    if (o === undefined) {
      return Promise.resolve(null);
    }
    return Promise.resolve({
      key,
      text: () => Promise.resolve(o.text),
      json: <T>() => Promise.resolve(JSON.parse(o.text) as T),
    } as unknown as R2ObjectBody);
  }

  put(
    key: string,
    value: string,
    options?: { customMetadata?: Record<string, string> },
  ): Promise<R2Object> {
    this.objects.set(key, {
      text: value,
      ...(options?.customMetadata === undefined
        ? {}
        : { customMetadata: options.customMetadata }),
    });
    return Promise.resolve({ key } as R2Object);
  }

  delete(keys: string | string[]): Promise<void> {
    for (const k of typeof keys === "string" ? [keys] : keys) {
      this.objects.delete(k);
    }
    return Promise.resolve();
  }

  list(o: { prefix?: string; cursor?: string; limit?: number } = {}) {
    // A cursor goes on after the last key listed, as R2's does, so
    // deleting what was listed skips nothing.
    const keys = [...this.objects.keys()]
      .filter((k) => k.startsWith(o.prefix ?? ""))
      .filter((k) => o.cursor === undefined || k > o.cursor)
      .sort();
    const limit = o.limit ?? 1000;
    const page = keys.slice(0, limit);
    const truncated = limit < keys.length;
    return Promise.resolve({
      objects: page.map((key) => ({
        key,
        customMetadata: this.objects.get(key)!.customMetadata,
      })) as R2Object[],
      truncated,
      ...(truncated ? { cursor: page.at(-1)! } : {}),
    });
  }
}

function setup(): { access: Access; bucket: Bucket; sql: SqlStorage } {
  const { sql } = memorySql();
  applyAspectMigrations(sql, FeedbackSql.migrations);
  const bucket = new Bucket();
  return {
    sql,
    bucket,
    access: {
      context: {
        sql,
        storage: { transactionSync: (f) => f() },
        env: { media: bucket as unknown as R2Bucket },
      },
    },
  };
}

const ADA = "a".repeat(32);
const BOB = "b".repeat(32);
const ISSUE = "https://github.com/vizmode/vizmode/issues/1";

/** A report's id, filed `n` seconds into the day. */
function idAt(n: number, hex = "0a0b0c0d"): string {
  const at = new Date(Date.UTC(2026, 11, 6, 12, 0, n)).toISOString();
  return `${at}-${hex}`;
}

/** Files a report as the sink does: its content in R2, then its row. */
async function fileReport(
  setup: { access: Access; bucket: Bucket },
  n: number,
  person = ADA,
  message = `Report ${n}: the arrow overlapped its label.`,
): Promise<string> {
  const id = idAt(n);
  const report: Feedback.Val = {
    session: "s1",
    beat: "b1",
    message,
    at: id.slice(0, id.lastIndexOf("-")),
    person,
    beats: 1,
  };
  await setup.bucket.put(Feedback.reportKey(id), JSON.stringify(report), {
    customMetadata: { person },
  });
  assert.equal(
    FeedbackOps.file(setup.access, {
      reportId: id,
      personId: person,
      filedAt: Feedback.filedAtOf(id),
    }),
    true,
  );
  return id;
}

/** A report's row, as a plain object (Node's SQLite gives rows no prototype). */
function row(sql: SqlStorage, reportId: string): Feedback.Indexed | undefined {
  const found = FeedbackSql.select(sql, { reportId });
  return found === undefined ? undefined : { ...found };
}

void suite("feedback triage's rules", () => {
  const base = Feedback.filed({
    reportId: idAt(1),
    personId: ADA,
    filedAt: 1000,
  });

  void test("a new report is acknowledged once, and no other state is", () => {
    const step = Feedback.acknowledged(base, 2000);
    assert.deepEqual(step, {
      ok: true,
      row: { ...base, state: "acknowledged", acknowledgedAt: 2000 },
    });
    for (const state of ["acknowledged", "escalated", "cleared"] as const) {
      assert.deepEqual(Feedback.acknowledged({ ...base, state }, 3000), {
        ok: false,
        error: `it is already ${state}`,
      });
    }
  });

  void test("clearing forgets whose the report was, and keeps its disposition", () => {
    const step = Feedback.cleared(
      base,
      { disposition: "issue", issue: ISSUE },
      false,
      2000,
    );
    assert.deepEqual(step, {
      ok: true,
      row: {
        ...base,
        personId: null,
        state: "cleared",
        clearedAt: 2000,
        disposition: "issue",
        issue: ISSUE,
        reason: null,
      },
    });
  });

  void test("an escalated report clears only with resolve, and its record keeps the escalation", () => {
    const up = Feedback.cleared(
      base,
      { disposition: "escalated", reason: " names a person " },
      false,
      2000,
    );
    assert.ok(up.ok);
    assert.equal(up.row.escalatedReason, "names a person");
    assert.equal(up.row.personId, ADA, "kept for the maintainer");
    const dismiss = { disposition: "dismissed", reason: "fine" } as const;
    assert.deepEqual(Feedback.cleared(up.row, dismiss, false, 3000), {
      ok: false,
      error: "it is escalated: it is the maintainer's to clear, with --resolve",
    });
    assert.deepEqual(
      Feedback.cleared(
        up.row,
        { disposition: "escalated", reason: "again" },
        true,
        3000,
      ),
      { ok: false, error: "it is already escalated" },
    );
    const resolved = Feedback.cleared(up.row, dismiss, true, 3000);
    assert.ok(resolved.ok);
    assert.deepEqual(Feedback.recordOf(resolved.row), {
      id: base.reportId,
      at: new Date(3000).toISOString(),
      disposition: "dismissed",
      reason: "fine",
      escalated: { at: new Date(2000).toISOString(), reason: "names a person" },
    });
  });

  void test("a disposition's link must be an http(s) URL, and a reason some words, each at most 500 characters", () => {
    const bad: Feedback.Disposition[] = [
      { disposition: "issue", issue: "javascript:alert(1)" },
      { disposition: "issue", issue: "https://" },
      { disposition: "issue", issue: "https://github.com/x y" },
      { disposition: "issue", issue: "ftp://example.com/1" },
      { disposition: "issue", issue: `https://x.example/${"a".repeat(500)}` },
      { disposition: "dismissed", reason: "" },
      { disposition: "dismissed", reason: " \n\t " },
      { disposition: "escalated", reason: "x".repeat(501) },
    ];
    for (const how of bad) {
      assert.notEqual(
        Feedback.dispositionProblem(how),
        undefined,
        JSON.stringify(how).slice(0, 80),
      );
    }
    assert.equal(
      Feedback.dispositionProblem({ disposition: "issue", issue: ISSUE }),
      undefined,
    );
    assert.equal(
      Feedback.dispositionProblem({
        disposition: "dismissed",
        reason: "x".repeat(500),
      }),
      undefined,
    );
  });

  void test("only a report's own key, under feedback/, names a report", () => {
    const id = idAt(1);
    assert.equal(Feedback.reportId(`feedback/${id}.json`), id);
    for (const key of [
      `feedback/${id}`,
      `feedback/x/${id}.json`,
      `assets/${id}.json`,
      `feedback/../${id}.json`,
      "feedback/2026-12-06-0a0b0c0d.json",
      `feedback/${id}0.json`,
    ]) {
      assert.equal(Feedback.reportId(key), undefined, key);
    }
    assert.deepEqual(
      Feedback.triageKeyOf(`feedback-triage/cleared/${id}.json`),
      {
        state: "cleared",
        id,
      },
    );
    assert.equal(
      Feedback.triageKeyOf(`feedback-triage/new/${id}.json`),
      undefined,
    );
  });
});

void suite("feedback triage in the index", () => {
  void test("filing indexes a report once, and refuses an id that is no report's", async () => {
    const s = setup();
    const id = await fileReport(s, 1);
    const again = {
      reportId: id,
      personId: BOB,
      filedAt: Feedback.filedAtOf(id),
    };
    assert.equal(FeedbackOps.file(s.access, again), false);
    assert.equal(row(s.sql, id)?.personId, ADA, "the first stands");
    for (const reportId of ["../feedback/x", "", "2026-12-06T12:00:00Z"]) {
      assert.throws(
        () => FeedbackOps.file(s.access, { ...again, reportId }),
        /is not a report id/,
      );
    }
  });

  void test("a state's reports list a page at a time, oldest first, with their content", async () => {
    const s = setup();
    const ids = [];
    for (const n of [3, 1, 2, 5, 4]) {
      ids.push(await fileReport(s, n));
    }
    ids.sort();
    const first = await FeedbackOps.reports(s.access, "new", { limit: 2 });
    assert.deepEqual(
      first.reports.map((r) => r.id),
      ids.slice(0, 2),
    );
    assert.equal(first.backfilled, false);
    const view = first.reports[0]!;
    assert.deepEqual(view, {
      id: ids[0],
      state: "new",
      filedAt: ids[0]!.slice(0, ids[0]!.lastIndexOf("-")),
      report: JSON.parse(
        s.bucket.objects.get(Feedback.reportKey(ids[0]!))!.text,
      ) as Feedback.Val,
      record: null,
    });
    assert.notEqual(first.next, null);
    const second = await FeedbackOps.reports(s.access, "new", {
      limit: 2,
      cursor: first.next,
    });
    assert.deepEqual(
      second.reports.map((r) => r.id),
      ids.slice(2, 4),
    );
    // A report acknowledged between pages moves no other.
    FeedbackOps.acknowledge(s.access, { reportId: ids[4]! });
    const third = await FeedbackOps.reports(s.access, "new", {
      limit: 2,
      cursor: second.next,
    });
    assert.deepEqual(third, { reports: [], next: null, backfilled: false });
    const acknowledged = await FeedbackOps.reports(s.access, "acknowledged");
    assert.deepEqual(
      acknowledged.reports.map((r) => r.id),
      [ids[4]],
    );
  });

  void test("a cursor made up, cut short or carried from another list reads as the first page", async () => {
    const s = setup();
    for (const n of [1, 2, 3]) {
      await fileReport(s, n);
    }
    const page = await FeedbackOps.reports(s.access, "new", { limit: 1 });
    const firstId = page.reports[0]!.id;
    const others = [
      FeedbackOps.dispositions(s.access, { limit: 1 }).next,
      page.next!.slice(0, -3),
      "not-a-cursor",
      `${page.next!}${"A".repeat(300)}`,
      // A cursor naming a place in the acknowledged list.
      Buffer.from(
        JSON.stringify([1, "feedback:acknowledged", idAt(2)]),
      ).toString("base64url"),
      // One whose key is not an id at all.
      Buffer.from(JSON.stringify([1, "feedback:new", "' OR 1=1 --"])).toString(
        "base64url",
      ),
      42,
    ];
    for (const cursor of others) {
      const read = await FeedbackOps.reports(s.access, "new", {
        limit: 1,
        cursor,
      });
      assert.equal(read.reports[0]?.id, firstId, String(cursor));
    }
    // And a page is never longer than the most there is.
    const all = await FeedbackOps.reports(s.access, "new", { limit: 10_000 });
    assert.equal(all.reports.length, 3);
  });

  void test("a cleared state is never listed, and a report whose content is gone is left out", async () => {
    const s = setup();
    const kept = await fileReport(s, 1);
    const gone = await fileReport(s, 2);
    s.bucket.objects.delete(Feedback.reportKey(gone));
    const page = await FeedbackOps.reports(s.access, "new");
    assert.deepEqual(
      page.reports.map((r) => r.id),
      [kept],
    );
    assert.deepEqual(await FeedbackOps.reports(s.access, "cleared"), {
      reports: [],
      next: null,
      backfilled: false,
    });
  });

  void test("of four runs acknowledging one report at once, exactly one does", async () => {
    const s = setup();
    const reportId = await fileReport(s, 1);
    const outcomes = await Promise.all(
      [0, 1, 2, 3].map(() =>
        Promise.resolve().then(() =>
          FeedbackOps.acknowledge(s.access, { reportId }, 5000),
        ),
      ),
    );
    const won = outcomes.filter((o) => o.ok);
    assert.equal(won.length, 1);
    assert.deepEqual(won[0], {
      ok: true,
      id: reportId,
      state: "acknowledged",
      record: { id: reportId, at: new Date(5000).toISOString() },
    });
    for (const o of outcomes.filter((x) => !x.ok)) {
      assert.deepEqual(o, {
        ok: false,
        id: reportId,
        state: "acknowledged",
        error: "it is already acknowledged",
        record: { id: reportId, at: new Date(5000).toISOString() },
      });
    }
  });

  void test("of three runs clearing one report at once, one disposition stands, and the content and person are gone", async () => {
    const s = setup();
    const message = "Grace's story about her mother's illness looked wrong.";
    const reportId = await fileReport(s, 1, ADA, message);
    const outcomes = await Promise.all([
      FeedbackOps.clear(
        s.access,
        { reportId },
        { disposition: "issue", issue: ISSUE },
        false,
        6000,
      ),
      FeedbackOps.clear(
        s.access,
        { reportId },
        { disposition: "dismissed", reason: "a duplicate" },
        false,
        6000,
      ),
      FeedbackOps.clear(
        s.access,
        { reportId },
        { disposition: "issue", issue: `${ISSUE}0` },
        false,
        6000,
      ),
    ]);
    assert.equal(outcomes.filter((o) => o.ok).length, 1);
    assert.deepEqual(outcomes[0], {
      ok: true,
      id: reportId,
      state: "cleared",
      record: {
        id: reportId,
        at: new Date(6000).toISOString(),
        disposition: "issue",
        issue: ISSUE,
      },
    });
    for (const o of outcomes.slice(1)) {
      assert.equal(o.ok ? "" : o.error, "it is already cleared");
    }
    assert.equal(s.bucket.objects.has(Feedback.reportKey(reportId)), false);
    const kept = row(s.sql, reportId)!;
    assert.equal(kept.personId, null);
    const everything = JSON.stringify([
      kept,
      await FeedbackOps.report(s.access, { reportId }),
      FeedbackOps.dispositions(s.access),
    ]);
    for (const word of ["Grace", "mother", "illness", ADA]) {
      assert.ok(!everything.includes(word), `${word} in ${everything}`);
    }
    const view = await FeedbackOps.report(s.access, { reportId });
    assert.equal(view?.report, null);
    assert.equal(view?.state, "cleared");
  });

  void test("asked to clear a cleared report again, it is refused, and deletes content a stopped clear left", async () => {
    const s = setup();
    const reportId = await fileReport(s, 1);
    const body = s.bucket.objects.get(Feedback.reportKey(reportId))!;
    await FeedbackOps.clear(
      s.access,
      { reportId },
      { disposition: "dismissed", reason: "not a bug" },
      false,
    );
    // As if the delete had failed after the row was cleared.
    s.bucket.objects.set(Feedback.reportKey(reportId), body);
    const again = await FeedbackOps.clear(
      s.access,
      { reportId },
      { disposition: "issue", issue: ISSUE },
      false,
    );
    assert.equal(again.ok ? "" : again.error, "it is already cleared");
    assert.equal(s.bucket.objects.has(Feedback.reportKey(reportId)), false);
    assert.equal(row(s.sql, reportId)?.disposition, "dismissed");
  });

  void test("an escalated report keeps its content until it is resolved", async () => {
    const s = setup();
    const reportId = await fileReport(s, 1);
    const up = await FeedbackOps.clear(
      s.access,
      { reportId },
      { disposition: "escalated", reason: "names a person" },
      false,
      7000,
    );
    assert.equal(up.ok, true);
    assert.equal(s.bucket.objects.has(Feedback.reportKey(reportId)), true);
    const listed = await FeedbackOps.reports(s.access, "escalated");
    assert.deepEqual(
      listed.reports.map((r) => [r.id, r.record]),
      [
        [
          reportId,
          {
            id: reportId,
            at: new Date(7000).toISOString(),
            disposition: "escalated",
            reason: "names a person",
          },
        ],
      ],
    );
    assert.equal(FeedbackOps.acknowledge(s.access, { reportId }).ok, false);
    const unresolved = await FeedbackOps.clear(
      s.access,
      { reportId },
      { disposition: "dismissed", reason: "fine" },
      false,
    );
    assert.equal(unresolved.ok, false);
    assert.equal(s.bucket.objects.has(Feedback.reportKey(reportId)), true);
    const resolved = await FeedbackOps.clear(
      s.access,
      { reportId },
      { disposition: "issue", issue: ISSUE },
      true,
      8000,
    );
    assert.equal(resolved.ok, true);
    assert.equal(s.bucket.objects.has(Feedback.reportKey(reportId)), false);
  });

  void test("no such report is refused, and nothing is recorded", async () => {
    const s = setup();
    const reportId = idAt(9);
    assert.deepEqual(FeedbackOps.acknowledge(s.access, { reportId }), {
      ok: false,
      id: reportId,
      error: "there is no such report",
    });
    assert.deepEqual(
      await FeedbackOps.clear(
        s.access,
        { reportId },
        { disposition: "issue", issue: ISSUE },
        true,
      ),
      { ok: false, id: reportId, error: "there is no such report" },
    );
    assert.equal(await FeedbackOps.report(s.access, { reportId }), null);
    assert.equal(row(s.sql, reportId), undefined);
  });

  void test("dispositions page newest first, with open escalations, never new or acknowledged reports", async () => {
    const s = setup();
    const ids = [];
    for (const n of [1, 2, 3, 4]) {
      ids.push(await fileReport(s, n));
    }
    const [a, b, c, d] = ids as [string, string, string, string];
    await FeedbackOps.clear(
      s.access,
      { reportId: a },
      { disposition: "issue", issue: ISSUE },
      false,
      1,
    );
    await FeedbackOps.clear(
      s.access,
      { reportId: b },
      { disposition: "escalated", reason: "serious" },
      false,
      2,
    );
    FeedbackOps.acknowledge(s.access, { reportId: c });
    await FeedbackOps.clear(
      s.access,
      { reportId: d },
      { disposition: "dismissed", reason: "spam" },
      false,
      3,
    );
    const first = FeedbackOps.dispositions(s.access, { limit: 2 });
    assert.deepEqual(
      first.records.map((r) => [r.id, r.disposition]),
      [
        [d, "dismissed"],
        [b, "escalated"],
      ],
    );
    const second = FeedbackOps.dispositions(s.access, {
      limit: 2,
      cursor: first.next,
    });
    assert.deepEqual(
      second.records.map((r) => [r.id, r.disposition]),
      [[a, "issue"]],
    );
    assert.equal(second.next, null);
  });

  void test("a deleted account's kept reports are cleared as deleted, naming no one, and others are untouched", async () => {
    const s = setup();
    const kept = await fileReport(s, 1, ADA);
    const up = await fileReport(s, 2, ADA);
    const done = await fileReport(s, 3, ADA);
    const bobs = await fileReport(s, 4, BOB);
    await FeedbackOps.clear(
      s.access,
      { reportId: up },
      { disposition: "escalated", reason: "serious" },
      false,
      10,
    );
    await FeedbackOps.clear(
      s.access,
      { reportId: done },
      { disposition: "dismissed", reason: "fine" },
      false,
      20,
    );
    assert.equal(FeedbackOps.forgetPerson(s.access, ADA, 30), 2);
    assert.deepEqual(row(s.sql, kept), {
      ...Feedback.filed({
        reportId: kept,
        personId: null,
        filedAt: Feedback.filedAtOf(kept),
      }),
      state: "cleared",
      clearedAt: 30,
      disposition: "deleted",
    });
    assert.deepEqual(Feedback.recordOf(row(s.sql, up)!), {
      id: up,
      at: new Date(30).toISOString(),
      disposition: "deleted",
      // When it was escalated, but not triage's words for why, which may
      // quote the report.
      escalated: { at: new Date(10).toISOString() },
    });
    assert.equal(row(s.sql, done)?.disposition, "dismissed");
    assert.equal(row(s.sql, bobs)?.state, "new");
    assert.equal(row(s.sql, bobs)?.personId, BOB);
    const named = JSON.stringify([kept, up, done].map((id) => row(s.sql, id)));
    assert.ok(!named.includes(ADA), named);
    // Again, there is nothing of theirs left to clear.
    assert.equal(FeedbackOps.forgetPerson(s.access, ADA, 40), 0);
    const late = FeedbackOps.acknowledge(s.access, { reportId: kept });
    assert.equal(late.ok ? "" : late.error, "it is already cleared");
  });
});

void suite("the feedback backfill", () => {
  void test("it indexes what R2 held, applies triage's earlier records, deletes what a clear left, and the second time changes nothing", async () => {
    const s = setup();
    const put = (key: string, value: object, person?: string) =>
      s.bucket.put(
        key,
        JSON.stringify(value),
        person === undefined ? {} : { customMetadata: { person } },
      );
    const report = (id: string, person: string) => ({
      session: "s1",
      beat: "b1",
      message: `About ${id}`,
      at: id.slice(0, id.lastIndexOf("-")),
      person,
      beats: 1,
    });
    // Enough reports for more than one page.
    const many = Array.from({ length: FeedbackOps.BACKFILL_PAGE + 5 }, (_, i) =>
      idAt(i, "1a2b3c4d"),
    );
    for (const id of many) {
      await put(Feedback.reportKey(id), report(id, ADA), ADA);
    }
    // One from before reports named their person in metadata.
    const unnamed = idAt(200, "eeeeeeee");
    await put(Feedback.reportKey(unnamed), report(unnamed, BOB));
    // One indexed already, and acknowledged.
    const known = await fileReport(s, 300);
    FeedbackOps.acknowledge(s.access, { reportId: known }, 1);
    // One the index cleared, whose content a clear left behind.
    const left = await fileReport(s, 301);
    const body = s.bucket.objects.get(Feedback.reportKey(left))!;
    await FeedbackOps.clear(
      s.access,
      { reportId: left },
      { disposition: "dismissed", reason: "fine" },
      false,
    );
    s.bucket.objects.set(Feedback.reportKey(left), body);
    // Records triage wrote to R2 before the index: one acknowledged,
    // one escalated, and one cleared whose report is gone.
    const acked = many[0]!;
    const raised = many[1]!;
    const gone = idAt(400, "dddddddd");
    await put(`feedback-triage/acknowledged/${acked}.json`, {
      id: acked,
      at: "2026-12-06T13:00:00.000Z",
    });
    await put(`feedback-triage/acknowledged/${raised}.json`, {
      id: raised,
      at: "2026-12-06T13:00:00.000Z",
    });
    await put(`feedback-triage/escalated/${raised}.json`, {
      id: raised,
      at: "2026-12-06T14:00:00.000Z",
      disposition: "escalated",
      reason: "serious",
    });
    await put(`feedback-triage/cleared/${gone}.json`, {
      id: gone,
      at: "2026-12-06T15:00:00.000Z",
      disposition: "issue",
      issue: ISSUE,
    });
    // Records that would take a report back, or are not records.
    await put(`feedback-triage/acknowledged/${known}.json`, { at: "garbage" });
    await put("feedback-triage/cleared/not-an-id.json", { at: "x" });
    await put("feedback/not-a-report.json", { message: "x" });

    const run = async () => {
      const sum = {
        indexed: 0,
        applied: 0,
        deleted: 0,
        forgotten: 0,
        calls: 0,
      };
      let at: Feedback.BackfillStep | null = { phase: "reports" };
      while (at !== null) {
        const done: Feedback.Backfilled = await FeedbackOps.backfill(
          s.access,
          at,
          99,
        );
        sum.indexed += done.indexed;
        sum.applied += done.applied;
        sum.deleted += done.deleted;
        sum.forgotten += done.forgotten;
        sum.calls++;
        at = done.next;
      }
      return sum;
    };
    assert.deepEqual(await run(), {
      indexed: many.length + 1,
      applied: 4,
      deleted: 1,
      forgotten: 5,
      calls: 3,
    });
    assert.equal(row(s.sql, unnamed)?.personId, BOB, "read from the report");
    assert.equal(row(s.sql, many[2]!)?.personId, ADA);
    assert.equal(row(s.sql, acked)?.state, "acknowledged");
    assert.deepEqual(Feedback.recordOf(row(s.sql, raised)!), {
      id: raised,
      at: "2026-12-06T14:00:00.000Z",
      disposition: "escalated",
      reason: "serious",
    });
    assert.deepEqual(Feedback.recordOf(row(s.sql, gone)!), {
      id: gone,
      at: "2026-12-06T15:00:00.000Z",
      disposition: "issue",
      issue: ISSUE,
    });
    assert.equal(row(s.sql, known)?.acknowledgedAt, 1, "never taken back");
    assert.equal(s.bucket.objects.has(Feedback.reportKey(left)), false);
    // Each record the index now holds is deleted: the one that would
    // have taken a report back too, since the index is past it. What
    // names no report is not triage's to judge, and stays.
    assert.deepEqual(
      [...s.bucket.objects.keys()].filter((k) =>
        k.startsWith(Feedback.TRIAGE_PREFIX),
      ),
      ["feedback-triage/cleared/not-an-id.json"],
    );
    const page = await FeedbackOps.reports(s.access, "new", { limit: 200 });
    assert.equal(page.backfilled, true);
    assert.equal(page.reports.length, many.length - 2 + 1);

    assert.deepEqual(await run(), {
      indexed: 0,
      applied: 0,
      deleted: 0,
      forgotten: 0,
      calls: 3,
    });
  });
});

void suite("the review command's feedback", () => {
  /** Runs it with a fetch that records each request and answers `answer`. */
  const review = async (
    argv: string[],
    answer: (url: string, init: RequestInit) => Response = () => {
      throw new Error("the command reached the service");
    },
  ) => {
    let out = "";
    let err = "";
    const asked: { url: string; init: RequestInit }[] = [];
    const code = await runReview(argv, {
      fetch: (url, init = {}) => {
        asked.push({ url, init });
        return Promise.resolve(answer(url, init));
      },
      origin: "https://mcp.example",
      token: "t".repeat(40),
      out: (t) => (out += t),
      err: (t) => (err += t),
    });
    return { code, out, err, asked };
  };
  const id = idAt(1);

  void test("writes, ids and dispositions given wrongly are refused before anything is sent", async () => {
    for (const argv of [
      ["feedback", "ack", id],
      ["feedback", "clear", id, "--issue", ISSUE],
      ["feedback", "backfill"],
      ["feedback", "ack", "../../review/plans", "--yes"],
      ["feedback", "show", "2026-12-06"],
      ["feedback", "show"],
      ["feedback", "show", id, id],
      ["feedback", "list", id],
      ["feedback", "clear", id, "--yes"],
      ["feedback", "clear", id, "--issue", ISSUE, "--dismissed", "x", "--yes"],
      ["feedback", "clear", id, "--escalated", "x", "--resolve", "--yes"],
      ["feedback", "list", "--state", "cleared"],
      ["feedback", "list", "--limit", "0"],
      ["feedback", "frobnicate"],
    ]) {
      const r = await review(argv);
      assert.equal(r.code, 2, argv.join(" "));
      assert.equal(r.asked.length, 0);
    }
  });

  void test("clear sends the disposition with the token, and says a refusal and where the report stands", async () => {
    const outcome: Feedback.Outcome = {
      ok: false,
      id,
      state: "escalated",
      error: "it is escalated: it is the maintainer's to clear, with --resolve",
    };
    const r = await review(
      // Options before and after the id, as review's other commands take them.
      ["feedback", "--yes", "clear", id, "--dismissed", "a duplicate of #1"],
      () => Response.json(outcome, { status: 409 }),
    );
    assert.equal(r.code, 1);
    assert.match(r.err, /not cleared: .*maintainer's to clear/);
    assert.equal(r.asked.length, 1);
    const [{ url, init }] = r.asked as [{ url: string; init: RequestInit }];
    assert.equal(url, `https://mcp.example/review/feedback/${id}/clear`);
    assert.equal(init.method, "POST");
    assert.equal(
      (init.headers as Record<string, string>)["authorization"],
      `Bearer ${"t".repeat(40)}`,
    );
    assert.deepEqual(JSON.parse(init.body as string), {
      disposition: "dismissed",
      reason: "a duplicate of #1",
    });
  });

  void test("a wrong token's 404 is told apart from no such report", async () => {
    const wrong = await review(
      ["feedback", "show", id],
      () => new Response("not found", { status: 404 }),
    );
    assert.equal(wrong.code, 1);
    assert.match(wrong.err, /wrong token/);
    const none = await review(["feedback", "show", id], () =>
      Response.json(
        { ok: false, error: "there is no such report" },
        { status: 404 },
      ),
    );
    assert.equal(none.code, 1);
    assert.match(none.err, /no such report/);
  });

  void test("list gives the next page's command, and warns until the index is backfilled", async () => {
    const page: Feedback.ReportPage = {
      reports: [],
      next: "abc",
      backfilled: false,
    };
    const r = await review(["feedback", "list", "--limit", "5"], (url) => {
      assert.equal(
        url,
        "https://mcp.example/review/feedback?state=new&limit=5",
      );
      return Response.json(page);
    });
    assert.equal(r.code, 0);
    assert.match(
      r.out,
      /more: review feedback list --state new --cursor abc --limit 5/,
    );
    assert.match(r.err, /review feedback backfill --yes/);
  });
});
