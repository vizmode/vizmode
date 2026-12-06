/**
 * Feedback on the hosted service, end to end in workerd: a report Claude
 * files is kept in R2 for VizMode's developers, with whose it was by
 * opaque id and never by email, which client sent it, and the story it
 * was about; the tool says so truthfully; and the maintainer's lister
 * (scripts/feedback.ts) reads it back, printed as `vizmode feedback`
 * prints a local report.
 *
 * Needs `pnpm build` (the viewer, then this package's isolates).
 */

import assert from "node:assert/strict";
import { after, before, suite, test } from "node:test";
import type { FeedbackEntry } from "@vizmode/core";
import { formatFeedback } from "@vizmode/host-local";
import type { FeedbackBucket } from "../scripts/feedback.ts";
import { readFeedback } from "../scripts/feedback.ts";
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
        const entries = await readFeedback(harnessBucket(media));
        assert.deepEqual(entries, [report]);
        assert.equal(
          formatFeedback(entries),
          `${report.at}  ${id} b1  ("Two dots", 1 beat, claude-ai, person ${report.person})\n` +
            `  The arrow's label overlapped its head.\n  A second line.\n\n`,
        );
        assert.equal(formatFeedback(entries, true), `${raw}\n`);
        const later = Date.parse(report.at) + 1;
        assert.deepEqual(await readFeedback(harnessBucket(media), later), []);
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
        const reports = (await readFeedback(harnessBucket(media))).filter((r) =>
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
  },
);
