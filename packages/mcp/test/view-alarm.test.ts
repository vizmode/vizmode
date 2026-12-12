/**
 * A view that comes in while the PublicDomain's alarm runs is counted
 * at the next tick, never put off to the day's end. The alarm works out
 * its next time before its awaits (the reviews' sweep, the read model's
 * mirror), which let requests in; a view then asks for its own time, and
 * the alarm's must not be set over it (util/alarm.ts). Here the alarm is
 * held (public-alarm-ms) so the view surely lands while it runs.
 *
 * Needs `pnpm build` (the viewer, then this package's isolates).
 */

import assert from "node:assert/strict";
import { after, before, suite, test } from "node:test";
import type { MyStory, Outcome } from "@vizmode/site/contract";
import { narrated, recordNarration, replay, seed } from "./narration.ts";
import type { Stack } from "./stack.ts";
import {
  MCP,
  afterPrepared,
  built,
  call,
  person,
  stack,
  viewPage,
} from "./stack.ts";

const STEPS: readonly Record<string, unknown>[] = [
  {
    story: {
      title: "A dot that people look at",
      description: "A test of a view counted while the alarm runs.",
      category: "math",
    },
    script: [
      { say: "One dot sits alone in the middle." },
      { add: { id: "a", use: "Dot", props: { at: [0, 0] } } },
    ],
  },
];

const CHROME =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36";

/** How long the alarm is held once it has worked out its next time. */
const HOLD_MS = 2000;

void suite(
  "a view while the PublicDomain's alarm runs",
  { skip: !built && "run pnpm build first" },
  () => {
    let s: Stack;
    let ada: Awaited<ReturnType<typeof person>>;
    let adaId: string;
    let story: { id: string; page: string };

    const stories = async <T>(method: string, ...args: unknown[]) => {
      const r = await s.site(`/stories/${method}`, {
        method: "POST",
        body: JSON.stringify(args),
      });
      assert.equal(r.status, 200, `${method}: ${r.status}`);
      return afterPrepared(s, method, args, (await r.json()) as T);
    };
    const view = (address: string) =>
      stories<null>("view", story.page, { address, agent: CHROME }, null);
    const views = async () =>
      (await stories<MyStory>("myStory", adaId, story.id)).tally.views;
    const until = async (want: number, ms: number) => {
      const end = Date.now() + ms;
      while (Date.now() < end) {
        if ((await views()) >= want) {
          return;
        }
        await new Promise((r) => setTimeout(r, 100));
      }
      assert.fail(`waited ${ms} ms for ${want} views; ${await views()}`);
    };

    before(async () => {
      const recorded = await recordNarration(STEPS);
      s = await stack({
        speechKey: "a-key-the-network-guard-never-lets-out",
        mcpVars: {
          VIZMODE_TTS: "",
          VIZMODE_RANK_EVERY_MS: "300",
          VIZMODE_TEST_FAULTS: `public-alarm-ms:${HOLD_MS}`,
        },
      });
      await seed(s, recorded);
      ada = await person(s, "ada@example.com", true, "claude-ai");
      const first = (await call(ada.client, "scene_get")).text;
      const named = /^session: ([\w-]+)$/m.exec(first)![1]!;
      await viewPage(ada.browser, `/s/${named}`);
      adaId = (ada.browser.cookie(MCP, "__Host-vizmode-viewer") ?? "").split(
        ".",
      )[0]!;
      const id = await replay(ada.client, STEPS);
      await narrated(ada.browser, id);
      const shared = await stories<Outcome>("share", adaId, id);
      assert.ok(shared.ok, JSON.stringify(shared));
      story = { id, page: shared.story.page };
    });

    after(async () => {
      await ada?.client.close();
      await s?.server.close();
    });

    void test("is counted at the next tick, not put off to the day's end", async () => {
      // The first view sets the alarm a tick out; once it runs, it counts
      // this one and is held, and the second comes in while it is.
      await view("203.0.113.7");
      await new Promise((r) => setTimeout(r, 300 + HOLD_MS / 2));
      await view("203.0.113.8");
      await until(1, HOLD_MS * 2);
      // Held once more as it counts the second, then a tick: well inside
      // this, and hours before the day's end the alarm had worked out.
      await until(2, HOLD_MS * 4);
    });
  },
);
