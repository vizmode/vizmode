/**
 * Feedback on the hosted service, end to end in workerd: a report Claude
 * files is kept in R2 for VizMode's developers, with whose it was by
 * opaque id and never by email, which client sent it, and the story it
 * was about; the tool says so truthfully; the maintainer's command
 * (scripts/feedback.ts) reads it back, printed as `vizmode feedback`
 * prints a local report; and triage takes reports through acknowledging
 * and clearing over R2's S3 API, as the local store does, here against
 * the harness's bucket served over S3.
 *
 * Needs `pnpm build` (the viewer, then this package's isolates).
 */

import assert from "node:assert/strict";
import { after, before, suite, test } from "node:test";
import type { FeedbackEntry } from "@vizmode/core";
import type { TriagedReport } from "@vizmode/host-local";
import { formatFeedback, listReports } from "@vizmode/host-local";
import { run, triageContract } from "../../host-local/test/triage-contract.ts";
import type { FeedbackBucket } from "../scripts/feedback.ts";
import { bucketStore } from "../scripts/feedback.ts";
import { s3Bucket } from "../scripts/r2-s3.ts";
import type { Stack } from "./stack.ts";
import {
  BEAT,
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
}

/** The lister's view of the harness's bucket, in place of the REST API. */
function harnessBucket(media: Bucket): FeedbackBucket {
  return {
    list: async (prefix, cursor) => {
      const page = await media.list({
        prefix,
        ...(cursor === undefined ? {} : { cursor }),
      });
      return {
        keys: page.objects.map((o) => o.key),
        ...(page.truncated && page.cursor !== undefined
          ? { cursor: page.cursor }
          : {}),
      };
    },
    get: async (key) => (await media.get(key))?.text() ?? null,
  };
}

/** The reports the lister reads back, without what triage adds. */
async function readBack(
  media: Bucket,
  since?: number,
): Promise<FeedbackEntry[]> {
  const reports = await listReports(
    bucketStore(harnessBucket(media), "the harness's bucket"),
    since === undefined ? {} : { since },
  );
  return reports.map(({ id: _, state: __, ...entry }: TriagedReport) => entry);
}

/** The keys wrangler.jsonc gives the local bucket's S3 endpoint. */
const LOCAL_S3 = {
  accessKeyId: "vizmode-local",
  secretAccessKey: "vizmode-local-secret",
};

const KEPT =
  /^thank you: it is kept for VizMode's developers, who read every report/;

void suite(
  "feedback on the hosted service",
  { skip: !built && "run pnpm build first" },
  () => {
    let s: Stack;
    let media: Bucket;

    before(async () => {
      s = await stack();
      media = (
        await s.server.getWorker<{ media: Bucket }>("vizmode-mcp").getEnv()
      ).media;
    });

    after(async () => {
      await s?.server.close();
    });

    void test("a report is kept in R2 with its story, its client and its person's id, never their email, and lists back", async () => {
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

        const listed = await media.list({ prefix: "feedback/" });
        assert.equal(listed.objects.length, 1);
        const key = listed.objects[0]!.key;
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

        // The lister reads it back, printed as a local report is, with
        // what only a hosted report knows after its heading.
        const entries = await readBack(media);
        assert.deepEqual(entries, [report]);
        assert.equal(
          formatFeedback(entries),
          `${report.at}  ${id} b1  ("Two dots", 1 beat, claude-ai, person ${report.person})\n` +
            `  The arrow's label overlapped its head.\n  A second line.\n\n`,
        );
        assert.equal(formatFeedback(entries, true), `${raw}\n`);
        const later = Date.parse(report.at) + 1;
        assert.deepEqual(await readBack(media, later), []);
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
        const reports = (await readBack(media)).filter((r) =>
          r.message.includes("torus"),
        );
        assert.equal(reports.length, 1);
        const report = reports[0]!;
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

    void test("triage acknowledges and clears reports through R2's S3 API, and two runs never both take one", async () => {
      const { client } = await person(s, "ada@example.com", true);
      const messages = ["Triage one.", "Triage two.", "Triage three."];
      try {
        for (const message of messages) {
          const answer = await call(client, "scene_feedback", { message });
          assert.equal(answer.isError, false, answer.text);
        }
      } finally {
        await client.close();
      }
      const before = await readBack(media);
      const store = bucketStore(
        s3Bucket(
          new URL("/cdn-cgi/local/r2/s3", s.url).href,
          "vizmode-media",
          LOCAL_S3,
        ),
        "the harness's bucket",
      );
      const ids = (await listReports(store, { states: new Set(["new"]) }))
        .filter((r) => messages.includes(r.message))
        .map((r) => r.id);
      assert.equal(ids.length, 3);
      for (const id of ids) {
        assert.notEqual(await media.head(`feedback/${id}.json`), null);
      }

      await triageContract(store, [ids[0]!, ids[1]!, ids[2]!]);

      // In the bucket: each report's object is gone, its record kept,
      // and no record holds any of a message.
      for (const id of ids) {
        assert.equal(await media.head(`feedback/${id}.json`), null);
        const raw = await (await media.get(
          `feedback-triage/cleared/${id}.json`,
        ))!.text();
        for (const m of messages) {
          assert.ok(!raw.includes(m), `${m} in ${raw}`);
        }
      }
      // The other tests' reports are untouched and still new.
      const others = (await listReports(store)).filter(
        (r) => !ids.includes(r.id),
      );
      assert.deepEqual(
        others.map(({ id: _, state: __, ...entry }) => entry),
        before.filter((r) => !messages.includes(r.message)),
      );
      assert.ok(others.every((r) => r.state === "new"));

      // Without the S3 API's credentials, the command only reads.
      const readOnly = bucketStore(
        harnessBucket(media),
        "the harness's bucket",
        "writes need the S3 API's credentials",
      );
      assert.equal((await run(readOnly, "list", "--new")).code, 0);
      const write = await run(readOnly, "ack", others[0]!.id, "--yes");
      assert.equal(write.code, 2);
      assert.match(write.err, /writes need the S3 API's credentials/);
      assert.equal((await listReports(store))[0]?.state, "new");
      assert.deepEqual(refused(s.server), []);
    });
  },
);
