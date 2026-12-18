/**
 * The review agent's call to Claude in the isolate that holds
 * Anthropic's SDK (src/reviewer/entry.ts), as `pnpm build` wrote it to
 * dist/ and workerd runs it: the story and the key reach the API, and
 * an outcome, a refusal and a failure each come back as the workflow
 * tells them apart. The API is the harness's recorded one
 * (src/harness.ts), so nothing leaves this computer; what is sent and
 * read, turn by turn, is reviewer.test.ts's.
 */

import assert from "node:assert/strict";
import { after, before, suite, test } from "node:test";
import type { TestHarness } from "wrangler";
import { createTestHarness } from "wrangler";
import { built } from "./stack.ts";

/** An answer of Anthropic's API, as the harness takes it. */
interface RecordedAnswer {
  readonly status: number;
  readonly body: unknown;
}

const message = (body: Record<string, unknown>): RecordedAnswer => ({
  status: 200,
  body: {
    id: "msg_1",
    type: "message",
    role: "assistant",
    model: "claude-haiku-5-5",
    stop_details: null,
    usage: { input_tokens: 500, output_tokens: 50 },
    ...body,
  },
});

const error = (status: number, type: string, text: string): RecordedAnswer => ({
  status,
  body: { type: "error", error: { type, message: text } },
});

/** The first turn's: Claude reads the story with its tool. */
const READS = message({
  stop_reason: "tool_use",
  content: [
    { type: "tool_use", id: "toolu_1", name: "read_submission", input: {} },
  ],
});

void suite(
  "the reviewer's isolate",
  { skip: !built && "run pnpm build first" },
  () => {
    let server: TestHarness;
    let base: string;

    before(async () => {
      server = createTestHarness({
        workers: [
          { configPath: new URL("../wrangler.harness.jsonc", import.meta.url) },
        ],
      });
      base = (await server.listen()).url.origin;
    });

    after(async () => {
      await server?.close();
    });

    const review = (answers: readonly RecordedAnswer[]): Promise<Response> =>
      fetch(`${base}/review`, {
        method: "POST",
        body: JSON.stringify({ answers }),
      });

    void test("asks both turns, with the key it was called with, and answers the outcome", async () => {
      const res = await review([
        READS,
        message({
          stop_reason: "refusal",
          stop_details: {
            type: "refusal",
            category: "general_harms",
            explanation: null,
          },
          content: [],
        }),
      ]);
      const out = (await res.json()) as Record<string, unknown>;
      assert.equal(out["kind"], "refusal", JSON.stringify(out));
      assert.equal(out["refusal"], "general_harms");
      assert.deepEqual(out["usage"], {
        inputTokens: 1000,
        outputTokens: 100,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
      });
    });

    void test("says a request the API refuses is refused, so it is not asked again", async () => {
      const res = await review([
        error(401, "authentication_error", "invalid x-api-key"),
      ]);
      const { refused } = (await res.json()) as { refused: string };
      assert.match(refused, /^401 .*invalid x-api-key/);
    });

    void test("throws what may pass, an overloaded API, for the workflow to retry", async () => {
      const res = await review([error(529, "overloaded_error", "Overloaded")]);
      assert.equal(res.status, 500);
      assert.match(await res.text(), /Overloaded/);
    });
  },
);
