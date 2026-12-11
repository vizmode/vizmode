/**
 * A call into the engine stopped at its CPU limit (engine/isolates.ts's
 * CPU_MS), in workerd: the model is told the work was too heavy and
 * nothing changed, never that VizMode failed, and the story goes on.
 * workerd does not enforce CPU limits locally, so the test fault
 * "engine-overrun" ends the calls of a beat that names ENGINE-OVERRUN
 * as the platform ends one past its limit.
 *
 * Needs `pnpm build` (the viewer, then this package's isolates).
 */

import assert from "node:assert/strict";
import { after, before, suite, test } from "node:test";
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

/** A beat whose every engine call the test fault ends at the limit. */
const HEAVY = {
  script: [
    { say: "A heavy beat." },
    { add: { id: "t", use: "Text", props: { text: "ENGINE-OVERRUN" } } },
  ],
};

void suite(
  "the engine's CPU limit",
  { skip: !built && "run pnpm build first" },
  () => {
    let s: Stack;

    before(async () => {
      s = await stack({ mcpVars: { VIZMODE_TEST_FAULTS: "engine-overrun" } });
    });

    after(async () => {
      await s?.server.close();
    });

    void test("a beat past the engine's limit is refused as too heavy, and nothing changes", async () => {
      const { client } = await person(s, "cpu-heavy@example.com", true);
      const first = await call(client, "scene_beat", BEAT);
      assert.equal(first.isError, false, first.text);
      const id = sessionOf(first.text);
      for (const draft of [{ draft: true }, {}]) {
        const heavy = await call(client, "scene_beat", {
          session: id,
          ...HEAVY,
          ...draft,
        });
        assert.equal(heavy.isError, true, heavy.text);
        assert.match(
          heavy.text,
          /Drawing or checking this took more than the 30 seconds of computation one call may use, so it was stopped and nothing was changed\. That is the size of what was asked, not a fault/,
        );
        assert.doesNotMatch(heavy.text, /fault in VizMode|exceeded/);
      }
      // Nothing committed, and the engine answers the next call.
      const read = await call(client, "scene_get", { session: id });
      assert.match(read.text, /after b1 \(1 beat\)/);
      const light = await call(client, "scene_beat", {
        session: id,
        script: [{ say: "And on." }],
      });
      assert.equal(light.isError, false, light.text);
      assert.match(
        (await call(client, "scene_get", { session: id })).text,
        /after b2 \(2 beats\)/,
      );
      assert.deepEqual(refused(s.server), []);
    });
  },
);
