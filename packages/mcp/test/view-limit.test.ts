/**
 * The in-chat views' reads count against a person's VIEW_LIMIT, apart
 * from MCP_LIMIT, in workerd: a conversation full of views opening at
 * once reads by the hundred, and a view's Share and Claude's own calls
 * must not be refused for it (service.ts's VIEW_READS).
 *
 * Needs `pnpm build` (the viewer, then this package's isolates).
 */

import assert from "node:assert/strict";
import { after, before, suite, test } from "node:test";
import { inOneWindow } from "../../auth/test/limit-window.ts";
import type { Stack } from "./stack.ts";
import { BEAT, built, call, person, sessionOf, stack } from "./stack.ts";

void suite(
  "the views' own allowance",
  { skip: !built && "run pnpm build first" },
  () => {
    let s: Stack;

    before(async () => {
      s = await stack();
    });

    after(async () => {
      await s?.server.close();
    });

    void test("more view reads than MCP_LIMIT allows in a minute leave Claude's calls and Share answered", async () => {
      const di = await person(s, "di@example.com", true, "claude-ai");
      try {
        const committed = await call(di.client, "scene_beat", BEAT);
        assert.equal(committed.isError, false, committed.text);
        const session = sessionOf(committed.text);
        // Past MCP_LIMIT's 300 a minute, all reads a view makes, in one
        // of the limiter's minutes.
        const reads = await inOneWindow(() =>
          Promise.all(
            Array.from({ length: 320 }, (_, i) =>
              di.client
                .callTool({
                  name: i % 2 === 0 ? "scene_view_state" : "scene_view_sharing",
                  arguments: { session },
                })
                .then(
                  () => "ok",
                  (e: unknown) => String(e),
                ),
            ),
          ),
        );
        assert.deepEqual(
          reads.filter((r) => r !== "ok"),
          [],
          "no view read was refused",
        );
        // Claude's own calls, and what a view changes, are still answered.
        const got = await call(di.client, "scene_get", { session });
        assert.equal(got.isError, false, got.text);
        const event = await call(di.client, "scene_view_event", {
          session,
          kind: "open",
          beat: "b1",
        });
        assert.equal(event.isError, false, event.text);
      } finally {
        await di.client.close();
      }
    });

    void test("Claude's calls past MCP_LIMIT are refused, and a view's reads still answered", async () => {
      const ed = await person(s, "ed@example.com", true, "claude-ai");
      try {
        const committed = await call(ed.client, "scene_beat", BEAT);
        assert.equal(committed.isError, false, committed.text);
        const session = sessionOf(committed.text);
        // Past it in one of the limiter's minutes.
        const calls = await inOneWindow(() =>
          Promise.all(
            Array.from({ length: 310 }, () =>
              ed.client.listTools().then(
                () => "ok",
                (e: unknown) => String(e),
              ),
            ),
          ),
        );
        assert.ok(
          calls.some((c) => /too many requests/.test(c)),
          "MCP_LIMIT refused some",
        );
        const state = await ed.client.callTool({
          name: "scene_view_state",
          arguments: { session },
        });
        assert.notEqual(state.isError, true);
      } finally {
        await ed.client.close();
      }
    });
  },
);
