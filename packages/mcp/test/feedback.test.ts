/**
 * Feedback on the hosted service, end to end in workerd: a report Claude
 * files is kept in R2 for VizMode's developers, with whose it was by
 * opaque id and never by email, which client sent it, and the story it
 * was about; the tool says so truthfully; the PublicDomain indexes it;
 * and the maintainer triages it through the review routes, with the
 * `review feedback` command (scripts/review.ts), and no R2 credentials.
 *
 * Most of it is attack on the routes: every one asked without the token,
 * or with one nearly it, answers nothing of any report; ids and bodies
 * made to reach past a report are refused; runs racing for one report
 * never both take it; and what clearing keeps holds no word of the
 * report and no person. The backfill indexes what R2 held before the
 * index, once, and deleting an account clears its reports.
 *
 * Needs `pnpm build` (the viewer, then this package's isolates).
 */

import assert from "node:assert/strict";
import { after, before, suite, test } from "node:test";
import type { FeedbackEntry } from "@vizmode/core";
import type * as Feedback from "../src/feedback/feedback.ts";
import { runReview } from "../scripts/review.ts";
import type { Stack } from "./stack.ts";
import {
  BEAT,
  MCP,
  built,
  call,
  person,
  refused,
  sessionOf,
  stack,
} from "./stack.ts";

/** The bucket binding as the harness hands it to Node, as far as used. */
interface Bucket {
  list(o: { prefix: string; cursor?: string }): Promise<{
    objects: { key: string }[];
    truncated: boolean;
    cursor?: string;
  }>;
  get(key: string): Promise<{ text(): Promise<string> } | null>;
  head(key: string): Promise<object | null>;
  put(
    key: string,
    value: string,
    o?: { customMetadata?: Record<string, string> },
  ): Promise<unknown>;
}

const TOKEN = "review-token-for-the-feedback-tests-0123456789abcdef";

const KEPT =
  /^thank you: it is kept for VizMode's developers, who read every report/;

const ISSUE = "https://github.com/vizmode/vizmode/issues/1";

void suite(
  "feedback on the hosted service",
  { skip: !built && "run pnpm build first" },
  () => {
    let s: Stack;
    let media: Bucket;

    before(async () => {
      s = await stack({ mcpVars: { VIZMODE_REVIEW_TOKEN: TOKEN } });
      media = (
        await s.server.getWorker<{ media: Bucket }>("vizmode-mcp").getEnv()
      ).media;
    });

    after(async () => {
      await s?.server.close();
    });

    const review = async (...argv: string[]) => {
      let out = "";
      let err = "";
      const code = await runReview(argv, {
        fetch: (url, init) => s.fetch(url, init),
        origin: MCP,
        token: TOKEN,
        out: (t) => (out += t),
        err: (t) => (err += t),
      });
      return { code, out, err };
    };
    /** A request to vizmode-mcp with the maintainer's token, unless said. */
    const route = (
      path: string,
      init: RequestInit = {},
      authorization: string | null = `Bearer ${TOKEN}`,
    ) =>
      s.fetch(`${MCP}${path}`, {
        ...init,
        headers: {
          ...(init.headers as Record<string, string> | undefined),
          ...(authorization === null ? {} : { authorization }),
        },
      });
    const post = (path: string, body: unknown, authorization?: string) =>
      route(
        path,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: typeof body === "string" ? body : JSON.stringify(body),
        },
        authorization,
      );
    /** Every report listed in a state, through the command, page by page. */
    const listed = async (
      state: Feedback.State = "new",
    ): Promise<Feedback.View[]> => {
      const all: Feedback.View[] = [];
      let cursor: string | null = null;
      do {
        const r = await review(
          "feedback",
          "list",
          "--state",
          state,
          "--json",
          ...(cursor === null ? [] : ["--cursor", cursor]),
        );
        assert.equal(r.code, 0, r.err);
        const page = JSON.parse(r.out) as Feedback.ReportPage;
        all.push(...page.reports);
        cursor = page.next;
      } while (cursor !== null);
      return all;
    };
    /** Files reports from a new person's conversation; their ids. */
    const filed = async (
      email: string,
      messages: readonly string[],
    ): Promise<string[]> => {
      const { client } = await person(s, email, true);
      try {
        for (const message of messages) {
          const answer = await call(client, "scene_feedback", { message });
          assert.equal(answer.isError, false, answer.text);
          assert.match(answer.text, KEPT);
        }
      } finally {
        await client.close();
      }
      const ids = (await listed())
        .filter((v) => messages.includes(v.report!.message))
        .map((v) => v.id);
      assert.equal(ids.length, messages.length);
      return ids;
    };

    void test("a report is kept in R2 with its story, its client and its person's id, never their email, and is listed for triage", async () => {
      // A 2025 client says its name only when it initializes; the
      // conversation keeps it for the report filed later.
      const { client } = await person(
        s,
        "grace@example.com",
        false,
        "claude-ai",
      );
      try {
        const committed = await call(client, "scene_beat", BEAT);
        assert.equal(committed.isError, false, committed.text);
        const id = sessionOf(committed.text);
        // The story forgets what it heard; the conversation remembers.
        await s.server.getWorker().evictDurableObject("StoryDomain", {
          name: id,
          webSockets: "close",
        });
        const message =
          "The arrow's label overlapped its head.\nA second line.";
        const answer = await call(client, "scene_feedback", {
          message,
          session: id,
        });
        assert.equal(answer.isError, false, answer.text);
        assert.match(answer.text, KEPT);

        const objects = await media.list({ prefix: "feedback/" });
        assert.equal(objects.objects.length, 1);
        const key = objects.objects[0]!.key;
        const raw = await (await media.get(key))!.text();
        assert.doesNotMatch(raw, /grace|example\.com|@/, "no email");
        const report = JSON.parse(raw) as FeedbackEntry;
        assert.equal(report.session, id);
        assert.equal(report.beat, "b1");
        assert.equal(report.message, message);
        assert.equal(report.client, "claude-ai");
        assert.equal(report.title, "Two dots");
        assert.equal(report.beats, 1);
        assert.match(report.person ?? "", /^[\w-]+$/);
        assert.match(
          key,
          /^feedback\/\d{4}-\d\d-\d\dT[\d:.]+Z-[0-9a-f]{8}\.json$/,
        );
        assert.ok(
          key.startsWith(`feedback/${report.at}-`),
          "keyed by its time",
        );
        const reportId = key.slice("feedback/".length, -".json".length);

        // Indexed as it was filed, and listed with its content.
        const json = await review("feedback", "list", "--json");
        assert.equal(json.code, 0, json.err);
        assert.match(json.err, /not backfilled/);
        const page = JSON.parse(json.out) as Feedback.ReportPage;
        assert.deepEqual(page, {
          reports: [
            {
              id: reportId,
              state: "new",
              filedAt: report.at,
              report,
              record: null,
            },
          ],
          next: null,
          backfilled: false,
        });
        // Printed as `vizmode feedback` prints a local report.
        const text = await review("feedback", "list");
        assert.equal(
          text.out,
          `${reportId}  new  ${id} b1  ("Two dots", 1 beat, claude-ai, person ${report.person})\n` +
            `  The arrow's label overlapped its head.\n  A second line.\n\n`,
        );
        const shown = await review("feedback", "show", reportId, "--json");
        assert.equal(shown.code, 0, shown.err);
        assert.deepEqual(JSON.parse(shown.out), page.reports[0]);
      } finally {
        await client.close();
      }
      assert.deepEqual(refused(s.server), []);
    });

    void test("a 2026 client names itself on every request, and a report before any beat is kept too", async () => {
      const { client } = await person(s, "hedy@example.com", true);
      try {
        const answer = await call(client, "scene_feedback", {
          message: "I could not find how to draw a torus.",
        });
        assert.equal(answer.isError, false, answer.text);
        assert.match(answer.text, KEPT);
        const views = (await listed()).filter((v) =>
          v.report!.message.includes("torus"),
        );
        assert.equal(views.length, 1);
        const report = views[0]!.report!;
        assert.equal(report.session, sessionOf(answer.text));
        assert.equal(report.client, "claude-code");
        assert.equal(report.beats, 0);
        assert.equal(report.beat, "");
        assert.equal(report.title, undefined);
      } finally {
        await client.close();
      }
      assert.deepEqual(refused(s.server), []);
    });

    void test("every feedback route answers nothing of any report without the maintainer's token", async () => {
      const secret = "A note only the maintainer may read.";
      const [id] = await filed("ida@example.com", [secret]);
      const reportId = id!;
      const wrong = [
        null,
        "",
        "Bearer",
        `Bearer ${TOKEN.slice(0, -1)}x`,
        `Bearer ${TOKEN.slice(0, 32)}`,
        `Bearer ${TOKEN}x`,
        `bearer ${TOKEN}`,
        `Bearer  ${TOKEN}`,
        `Basic ${Buffer.from(`maintainer:${TOKEN}`).toString("base64")}`,
        TOKEN,
      ];
      const asks: [string, RequestInit][] = [
        ["/review/feedback", {}],
        [`/review/feedback?state=new&token=${TOKEN}`, {}],
        ["/review/feedback?state=escalated", {}],
        ["/review/feedback/dispositions", {}],
        [`/review/feedback/${reportId}`, {}],
        [
          `/review/feedback/${reportId}/acknowledge`,
          { method: "POST", body: "{}" },
        ],
        [
          `/review/feedback/${reportId}/clear`,
          {
            method: "POST",
            body: JSON.stringify({ disposition: "issue", issue: ISSUE }),
          },
        ],
        ["/review/feedback/backfill", { method: "POST", body: "{}" }],
      ];
      for (const authorization of wrong) {
        for (const [path, init] of asks) {
          const r = await route(path, init, authorization);
          const body = await r.text();
          // 404 as for a path that does not exist; past the address's
          // limit on such attempts, 429. Either way, nothing of a report.
          assert.ok(
            r.status === 404 || r.status === 429,
            `${authorization} ${path}: ${r.status}`,
          );
          assert.ok(!body.includes(secret), `${path} leaked the message`);
          assert.ok(!body.includes(reportId), `${path} named the report`);
          assert.ok(
            !/application\/json/.test(r.headers.get("content-type") ?? ""),
            `${path} answered JSON`,
          );
        }
      }
      // A cookie or header the app sets is not the token either.
      const cookie = await route(
        "/review/feedback",
        { headers: { cookie: `token=${TOKEN}`, "x-review-token": TOKEN } },
        null,
      );
      assert.ok(cookie.status === 404 || cookie.status === 429);
      // Nothing was taken up, cleared or deleted by any of it.
      const view = await review("feedback", "show", reportId, "--json");
      assert.equal(view.code, 0, view.err);
      const shown = JSON.parse(view.out) as Feedback.View;
      assert.equal(shown.state, "new");
      assert.equal(shown.report?.message, secret);
      assert.deepEqual(refused(s.server), []);
    });

    void test("ids, paths and bodies made to reach past a report are refused, and change nothing", async () => {
      const [id] = await filed("joan@example.com", ["Reach past me."]);
      const reportId = id!;
      const key = `feedback/${reportId}.json`;
      const noSuch = async (r: Response, what: string) => {
        assert.equal(r.status, 404, what);
        const body = (await r.json()) as { ok: boolean; error: string };
        assert.equal(body.ok, false, what);
        assert.equal(body.error, "there is no such report", what);
      };
      for (const path of [
        `/review/feedback/..%2F..%2Ffeedback%2F${reportId}.json`,
        `/review/feedback/${encodeURIComponent(key)}`,
        `/review/feedback/${reportId}%2Facknowledge`,
        `/review/feedback/${reportId}.json`,
        // The same id in another case ("t" for its "T"), which always
        // differs from it, where uppercasing its suffix may not.
        `/review/feedback/${reportId.replace("T", "t")}`,
        "/review/feedback/%E0%A4%A",
        "/review/feedback/2001-01-01T00:00:00.000Z-00000000",
      ]) {
        await noSuch(await route(path), path);
      }
      await noSuch(
        await post(
          "/review/feedback/2001-01-01T00:00:00.000Z-00000000/acknowledge",
          {},
        ),
        "ack of no report",
      );
      for (const path of [
        `/review/feedback/${reportId}/acknowledge/again`,
        `/review/feedback/${reportId}/delete`,
        "/review/feedbackx",
      ]) {
        assert.equal((await route(path)).status, 404, path);
      }
      for (const [path, init] of [
        [`/review/feedback/${reportId}/clear`, {}],
        [`/review/feedback/${reportId}/acknowledge`, {}],
        [`/review/feedback/${reportId}`, { method: "POST" }],
        [`/review/feedback/${reportId}`, { method: "DELETE" }],
        ["/review/feedback", { method: "POST" }],
        ["/review/feedback/backfill", {}],
      ] as [string, RequestInit][]) {
        assert.equal((await route(path, init)).status, 405, path);
      }
      const clear = `/review/feedback/${reportId}/clear`;
      for (const body of [
        { disposition: "issue", issue: "javascript:alert(document.cookie)" },
        { disposition: "issue", issue: `https://x.example/${"a".repeat(600)}` },
        { disposition: "issue", reason: ISSUE },
        { disposition: "dismissed", reason: "   " },
        { disposition: "deleted", reason: "pretend the account went" },
        { disposition: "cleared" },
        { disposition: "dismissed", reason: "ok", resolve: "yes" },
        { disposition: "escalated", reason: "up", resolve: true },
        [{ disposition: "dismissed", reason: "an array" }],
        "not json",
        "",
      ]) {
        const r = await post(clear, body);
        assert.equal(r.status, 400, JSON.stringify(body));
      }
      const big = await post(clear, {
        disposition: "dismissed",
        reason: "x".repeat(10_000),
      });
      assert.equal(big.status, 413);
      for (const query of ["state=cleared", "state=", "state=new%27--"]) {
        assert.equal(
          (await route(`/review/feedback?${query}`)).status,
          400,
          query,
        );
      }
      for (const body of [
        { phase: "everything" },
        { phase: "reports", cursor: 7 },
        { phase: "reports", cursor: "c".repeat(2000) },
      ]) {
        assert.equal(
          (await post("/review/feedback/backfill", body)).status,
          400,
          JSON.stringify(body),
        );
      }
      // A cursor made up reads the first page, and a limit past the
      // most a page holds reads at most that.
      const made = await route(
        "/review/feedback?cursor=WzEsImZlZWRiYWNrOm5ldyIsIiciXQ&limit=100000",
      );
      assert.equal(made.status, 200);
      const page = (await made.json()) as Feedback.ReportPage;
      assert.ok(page.reports.some((v) => v.id === reportId));
      assert.ok(page.reports.length <= 200);
      // Still new, and still kept.
      const shown = JSON.parse(
        (await review("feedback", "show", reportId, "--json")).out,
      ) as Feedback.View;
      assert.equal(shown.state, "new");
      assert.notEqual(await media.head(key), null);
      assert.deepEqual(refused(s.server), []);
    });

    void test("triage takes each report once, clears it to a record without its words or person, and keeps an escalation until it is resolved", async () => {
      const messages = [
        "Triage one: Lena's diagram of her diagnosis was wrong.",
        "Triage two: a serious concern.",
        "Triage three: not a bug.",
      ];
      const [a, b, c] = (await filed("ken@example.com", messages)) as [
        string,
        string,
        string,
      ];
      const whose = (
        JSON.parse(
          (await review("feedback", "show", a, "--json")).out,
        ) as Feedback.View
      ).report!.person;

      // Writes ask for --yes, and send nothing without it.
      const unasked = await review("feedback", "ack", a);
      assert.equal(unasked.code, 2);

      // Four runs acknowledge one report at once: one takes it.
      const acks = await Promise.all(
        [0, 1, 2, 3].map(() => post(`/review/feedback/${a}/acknowledge`, {})),
      );
      assert.deepEqual(
        acks.map((r) => r.status).sort((x, y) => x - y),
        [200, 409, 409, 409],
      );
      const late = await review("feedback", "ack", a, "--yes", "--json");
      assert.equal(late.code, 1);
      assert.equal(
        (JSON.parse(late.out) as { error: string }).error,
        "it is already acknowledged",
      );
      assert.ok(!(await listed()).some((v) => v.id === a));
      assert.ok((await listed("acknowledged")).some((v) => v.id === a));

      // Three runs clear it at once, each its own way: one stands.
      const clears = await Promise.all(
        [
          { disposition: "issue", issue: ISSUE },
          { disposition: "dismissed", reason: "a duplicate" },
          { disposition: "issue", issue: `${ISSUE}0` },
        ].map((body) => post(`/review/feedback/${a}/clear`, body)),
      );
      assert.deepEqual(
        clears.map((r) => r.status).sort((x, y) => x - y),
        [200, 409, 409],
      );
      assert.equal(await media.head(`feedback/${a}.json`), null);
      const again = await review(
        "feedback",
        "clear",
        a,
        "--dismissed",
        "late",
        "--yes",
      );
      assert.equal(again.code, 1);
      assert.match(again.err, /already cleared/);

      // Escalated: kept, listed apart, and cleared only with --resolve.
      const up = await review(
        "feedback",
        "clear",
        b,
        "--escalated",
        "names a person",
        "--yes",
      );
      assert.equal(up.code, 0, up.err);
      assert.match(up.out, /kept until it is cleared with --resolve/);
      assert.notEqual(await media.head(`feedback/${b}.json`), null);
      const escalated = await listed("escalated");
      assert.deepEqual(
        escalated.map((v) => [v.id, v.report?.message]),
        [[b, messages[1]]],
      );
      const unresolved = await review(
        "feedback",
        "clear",
        b,
        "--dismissed",
        "fine",
        "--yes",
      );
      assert.equal(unresolved.code, 1);
      assert.match(unresolved.err, /maintainer's to clear, with --resolve/);
      assert.notEqual(await media.head(`feedback/${b}.json`), null);
      const resolved = await review(
        "feedback",
        "clear",
        b,
        "--issue",
        ISSUE,
        "--resolve",
        "--yes",
      );
      assert.equal(resolved.code, 0, resolved.err);
      assert.equal(await media.head(`feedback/${b}.json`), null);

      // A new report clears without being acknowledged first.
      const dismissed = await review(
        "feedback",
        "clear",
        c,
        "--dismissed",
        "not a bug",
        "--yes",
      );
      assert.equal(dismissed.code, 0, dismissed.err);
      assert.match(
        dismissed.out,
        /cleared .*: dismissed: not a bug; its message is deleted/,
      );

      // The records: each report once, its disposition, and nothing of
      // its message or whose it was, however they are read.
      const records = JSON.parse(
        (await review("feedback", "dispositions", "--json")).out,
      ) as Feedback.DispositionPage;
      const byId = new Map(records.records.map((r) => [r.id, r]));
      assert.equal(byId.get(b)?.disposition, "issue");
      assert.equal(byId.get(b)?.escalated?.reason, "names a person");
      assert.deepEqual(byId.get(c), {
        id: c,
        at: byId.get(c)!.at,
        disposition: "dismissed",
        reason: "not a bug",
      });
      const shown = await Promise.all(
        [a, b, c].map(async (id) =>
          (await route(`/review/feedback/${id}`)).text(),
        ),
      );
      const everything = [
        JSON.stringify(records),
        (await review("feedback", "dispositions")).out,
        ...shown,
      ].join("\n");
      for (const word of [
        "Lena",
        "diagnosis",
        "serious concern",
        "Triage",
        whose,
      ]) {
        assert.ok(!everything.includes(word), `${word} in a record`);
      }
      assert.deepEqual(
        (await listed()).filter((v) => [a, b, c].includes(v.id)),
        [],
      );
      assert.deepEqual(refused(s.server), []);
    });

    void test("the backfill indexes what R2 held before the index, once", async () => {
      const report = (at: string, message: string) => ({
        session: "20261201-000000-aabbccdd",
        beat: "b1",
        message,
        at,
        person: "f".repeat(32),
        beats: 1,
      });
      const old = "2026-12-01T09:00:00.000Z-0123abcd";
      const older = "2026-12-01T08:00:00.000Z-4567ef01";
      await media.put(
        `feedback/${old}.json`,
        JSON.stringify(report("2026-12-01T09:00:00.000Z", "From before.")),
        { customMetadata: { person: "f".repeat(32) } },
      );
      // From before reports named their person in metadata.
      await media.put(
        `feedback/${older}.json`,
        JSON.stringify(report("2026-12-01T08:00:00.000Z", "From long before.")),
      );
      // And triage's record of taking it up, from before the index.
      await media.put(
        `feedback-triage/acknowledged/${old}.json`,
        JSON.stringify({ id: old, at: "2026-12-01T10:00:00.000Z" }),
      );
      assert.ok(!(await listed()).some((v) => v.id === old));

      const unasked = await review("feedback", "backfill");
      assert.equal(unasked.code, 2);
      const first = await review("feedback", "backfill", "--yes", "--json");
      assert.equal(first.code, 0, first.err);
      assert.deepEqual(JSON.parse(first.out), {
        indexed: 2,
        applied: 1,
        deleted: 0,
        forgotten: 1,
      });
      // The record is spent once the index holds it, and goes.
      assert.deepEqual(
        (await media.list({ prefix: "feedback-triage/" })).objects,
        [],
      );
      const now = await review("feedback", "list", "--json");
      assert.doesNotMatch(now.err, /not backfilled/);
      assert.ok((await listed()).some((v) => v.id === older));
      // Moved on by the record, which is spent.
      assert.ok((await listed("acknowledged")).some((v) => v.id === old));
      const again = await review("feedback", "backfill", "--yes", "--json");
      assert.deepEqual(JSON.parse(again.out), {
        indexed: 0,
        applied: 0,
        deleted: 0,
        forgotten: 0,
      });
      // The person the older one names was read from it, so deleting
      // their account would find it.
      for (const id of [old, older]) {
        assert.equal(
          (await review("feedback", "clear", id, "--dismissed", "old", "--yes"))
            .code,
          0,
        );
      }
      assert.deepEqual(refused(s.server), []);
    });

    void test("deleting an account clears its reports as deleted, deletes their words, and keeps no record naming them", async () => {
      const [kept, up] = (await filed("lin@example.com", [
        "Lin's report, kept.",
        "Lin's report, escalated.",
      ])) as [string, string];
      const [other] = (await filed("ned@example.com", ["Ned's report."])) as [
        string,
      ];
      const lin = (
        JSON.parse(
          (await review("feedback", "show", kept, "--json")).out,
        ) as Feedback.View
      ).report!.person;
      assert.equal(
        (
          await review(
            "feedback",
            "clear",
            up,
            "--escalated",
            "serious",
            "--yes",
          )
        ).code,
        0,
      );
      const r = await s.site("/stories/deleteAccount", {
        method: "POST",
        body: JSON.stringify([lin]),
      });
      assert.equal(r.status, 200);
      assert.deepEqual(await r.json(), { ok: true });
      for (const id of [kept, up]) {
        assert.equal(await media.head(`feedback/${id}.json`), null, id);
        const shown = await review("feedback", "show", id, "--json");
        const view = JSON.parse(shown.out) as Feedback.View;
        assert.equal(view.state, "cleared");
        assert.equal(view.report, null);
        assert.equal(
          (view.record as Feedback.DispositionRecord).disposition,
          "deleted",
        );
        assert.ok(!shown.out.includes(lin), "the record names no one");
      }
      const upRecord = JSON.parse(
        (await review("feedback", "show", up, "--json")).out,
      ) as Feedback.View;
      // It was escalated, but triage's words for why are gone with it.
      const escalated = (upRecord.record as Feedback.DispositionRecord)
        .escalated;
      assert.ok(escalated !== undefined);
      assert.equal(escalated.reason, undefined);
      assert.ok(!JSON.stringify(upRecord).includes("serious"));
      // A run that had taken one up is told it is gone.
      const late = await review("feedback", "ack", kept, "--yes", "--json");
      assert.equal(late.code, 1);
      assert.equal(
        (JSON.parse(late.out) as { error: string }).error,
        "it is already cleared",
      );
      // Ned's report is untouched.
      assert.ok((await listed()).some((v) => v.id === other));
      assert.deepEqual(refused(s.server), []);
    });

    void test("a report's words stay out of the Worker's log, which clearing it can't reach", async () => {
      const marker = `pendulum-${Math.random().toString(36).slice(2)}`;
      const title = `Swings ${marker}`;
      const { client } = await person(s, "lin@example.com", true);
      try {
        const committed = await call(client, "scene_beat", {
          ...BEAT,
          story: { title },
        });
        assert.equal(committed.isError, false, committed.text);
        const answer = await call(client, "scene_feedback", {
          message: `The arrow is short (${marker}).`,
        });
        assert.match(answer.text, KEPT);
      } finally {
        await client.close();
      }
      // The Workers runtime's own log, as Workers Logs keeps it.
      const logged = s.server.getLogs().map((l) => JSON.stringify(l));
      assert.ok(
        logged.some((line) => line.includes("vizmode feedback")),
        "the log says a report was filed",
      );
      assert.ok(
        !logged.some((line) => line.includes(marker)),
        "the log holds no word of the report",
      );
    });
  },
);
